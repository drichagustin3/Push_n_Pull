const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

test('Employee Management over live HTTP and PostgreSQL', {
  skip: process.env.EMPLOYEE_INTEGRATION !== '1' ? 'Requires a fresh local hopedb_hr_*_test database.' : false,
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.match(process.env.PGDATABASE, /^hopedb_hr_[a-z0-9]+_test$/);
  const pool = new Pool({ connectionTimeoutMillis: 5000, query_timeout: 5000 });
  let app, server;
  t.after(async () => {
    if (server) await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    await app?.locals.closeAuthStore();
    await pool.end();
  });
  assert.equal((await pool.query("SELECT inet_server_addr()='127.0.0.1' AS local")).rows[0].local, true);
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM public.employee')).rows[0].count, 0);
  const origin = 'http://127.0.0.1:3000';
  const authConfig = readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: origin }, 'test');
  app = createApp({ pool, authConfig });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const site = 'http://127.0.0.1:' + server.address().port;
  const password = 'Aa1' + randomBytes(20).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  const ids = {}, cookies = {};
  function request(path, who, method = 'GET', body) {
    return fetch(site + path, { method, redirect: 'manual',
      headers: { Origin: origin, Accept: 'application/json', ...(cookies[who] ? { Cookie: cookies[who] } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  }
  async function setRight(who, code, allowed) {
    await pool.query(`INSERT INTO user_permission(user_id,right_code,is_deleted) VALUES($1,$2,$3)
      ON CONFLICT (user_id,right_code) DO UPDATE SET is_deleted=EXCLUDED.is_deleted`, [ids[who], code, !allowed]);
  }
  for (const [who, role] of [['admin', 'admin'], ['super', 'superadmin'], ['user', 'user'], ['none', 'user']]) {
    const email = who + '@employee-test.example.test';
    ids[who] = (await pool.query(`INSERT INTO app_user(first_name,last_name,email,password_hash,role,status)
      VALUES ('Employee','Test',$1,$2,$3,'active') RETURNING user_id`, [email, hash, role])).rows[0].user_id;
    const login = await request('/api/v1/auth/login', undefined, 'POST', { email, password });
    assert.equal(login.status, 200);
    cookies[who] = login.headers.getSetCookie()[0].split(';')[0];
  }
  await setRight('user', 'job.add', true);
  await pool.query(`INSERT INTO employee(empno,lastname,firstname,gender,birthdate,hiredate,sepdate,is_deleted)
    VALUES ('E-001','Reyes','Maria','F','1990-01-02','2020-01-02','2025-02-03',false),
           ('E-002','Reyes','Pedro','M','1992-01-02','2021-01-02',NULL,true),
           ('E-003','A_%','Ana','F','1993-01-02','2022-01-02',NULL,false)`);
  const endpoint = '/api/hr/employees';

  await t.test('module authorization, search, date formatting and counts', async () => {
    assert.equal((await request(endpoint)).status, 401);
    assert.equal((await request(endpoint, 'none')).status, 403);
    assert.equal((await request('/workspace/human_resources/employees', 'none')).status, 403);
    for (const who of ['admin', 'super']) {
      const res = await request(endpoint + '?status=all&search=reyes', who);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.deepEqual(data.counts, { active: 1, inactive: 1, all: 2 });
      assert.equal(data.employees[0].birthDate, '1990-01-02');
      assert.equal(data.employees[0].sepDate, '2025-02-03');
      assert.equal(data.employees[0].status, 'active');
      assert.equal(data.employees[1].status, 'inactive');
      assert.ok(Object.hasOwn(data.employees[1], 'stamp'));
      const page = await request('/workspace/human_resources/employees', who);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /employeeSearch/);
    }
    const search = async (value) => (await (await request(endpoint + '?search=' + encodeURIComponent(value), 'admin')).json()).employees;
    assert.deepEqual((await search('e-001 maria reyes')).map(({ empNo }) => empNo), ['E-001']);
    assert.deepEqual((await search('_%')).map(({ empNo }) => empNo), ['E-003']);
    assert.equal((await request(endpoint + '?status=invalid', 'admin')).status, 400);
  });

  await t.test('User filters fail closed and separation stays distinct from soft delete', async () => {
    for (const filter of ['all', 'inactive', 'active']) {
      const data = await (await request(endpoint + '?status=' + filter, 'user')).json();
      assert.equal(data.filter.status, 'active');
      assert.equal(Object.hasOwn(data, 'counts'), false);
      assert.deepEqual(data.employees.map(({ empNo }) => empNo).sort(), ['E-001', 'E-003']);
      for (const row of data.employees) {
        for (const field of ['birthDate', 'status', 'stamp', 'salary']) assert.equal(Object.hasOwn(row, field), false);
      }
      assert.equal(data.employees.find(({ empNo }) => empNo === 'E-001').sepDate, '2025-02-03');
    }
    await setRight('user', 'job.add', false);
    assert.equal((await request(endpoint, 'user')).status, 403);
    await setRight('user', 'job.add', true);
  });

  const profile = { empNo: 'E-010', firstName: 'Test', lastName: 'Employee', gender: 'F',
    birthDate: '1990-02-03', hireDate: '2020-02-03', sepDate: null };
  const employeeAudit = async (empNo) => (await pool.query(`SELECT action,action_by,new_values->>'stamp' AS stamp
    FROM audit_log WHERE table_name='employee' AND record_key=$1 ORDER BY audit_id`, [empNo])).rows;

  await t.test('Employee Add/Edit rights, invalid dates, exact stamps, no-op and redacted writes', async () => {
    assert.equal((await request(endpoint, undefined, 'POST', profile)).status, 401);
    assert.equal((await request(endpoint, 'none', 'POST', profile)).status, 403);
    assert.equal((await request(endpoint, 'user', 'POST', profile)).status, 403);
    await setRight('user', 'emp.add', true);
    for (const bad of [{ birthDate:'1990-02-30' }, { hireDate: '1980-01-01' }, { sepDate:'2019-12-31' },
      { hireDate: profile.birthDate }, { gender:'X' }, { empNo:'E/010' }, { lastName:' ' },
      { firstName: 'X'.repeat(16) }, { stamp:'forged' }, { actor:'forged' }, { role:'admin' },
      { is_deleted:true }, { status:'inactive' }, { salary:100 }]) {
      assert.equal((await request(endpoint, 'user', 'POST', { ...profile, ...bad })).status, 400);
    }
    const create = await request(endpoint, 'user', 'POST', profile);
    assert.equal(create.status, 201);
    const added = (await create.json()).employee;
    assert.equal(added.empNo, profile.empNo);
    for (const field of ['birthDate','status','stamp','salary']) assert.equal(Object.hasOwn(added, field), false);
    assert.equal((await request(endpoint, 'user', 'POST', profile)).status, 400);
    await setRight('user', 'emp.add', false);
    assert.equal((await request(endpoint, 'user', 'POST', { ...profile, empNo: 'E-011' })).status, 403);
    const { empNo, birthDate, ...edit } = profile;
    edit.lastName = 'Changed';
    edit.sepDate = '2025-01-01';
    const detail = endpoint + '/' + empNo;
    assert.equal((await request(detail, 'user', 'PUT', edit)).status, 403);
    await setRight('user', 'emp.edit', true);
    assert.equal((await request(detail, 'user', 'PUT', { ...edit, empNo: 'E-999' })).status, 400);
    assert.equal((await request(detail, 'user', 'PUT', { ...edit, birthDate: '1980-01-01' })).status, 403);
    assert.equal((await request(endpoint + '/%FF', 'user', 'PUT', edit)).status, 400);
    assert.equal((await request(endpoint + '/E-999', 'admin', 'PUT', edit)).status, 404);
    await pool.query("INSERT INTO public.employee(empno,firstname,lastname,gender,hiredate) VALUES ('E-015','Legacy','Fixture','F','2020-01-01')");
    assert.equal((await request(endpoint + '/E-015', 'admin', 'PUT', edit)).status, 400);
    const edited = await request(detail, 'user', 'PUT', edit);
    assert.equal(edited.status, 200);
    assert.equal(Object.hasOwn((await edited.json()).employee, 'birthDate'), false);
    assert.equal((await request(detail, 'user', 'PUT', edit)).status, 200);
    assert.equal((await request(endpoint + '/E-002', 'user', 'PUT', edit)).status, 404);
    assert.equal((await request(endpoint + '/E-002', 'admin', 'PUT', edit)).status, 404);
    const { sepDate, ...withoutSeparation } = edit;
    assert.equal((await request(detail, 'user', 'PUT', withoutSeparation)).status, 200);
    const saved = (await pool.query(`SELECT birthdate::text,sepdate::text,is_deleted
      FROM employee WHERE empno=$1`, [empNo])).rows[0];
    assert.deepEqual(saved, { birthdate: birthDate, sepdate: sepDate, is_deleted: false });
    const audits = await employeeAudit(empNo);
    assert.deepEqual(audits.map((row) => row.action), ['ADD','EDIT']);
    assert.match(audits[0].stamp, /^CREATED user@employee-test\.example\.test /);
    assert.match(audits[1].stamp, /^EDITED user@employee-test\.example\.test /);
    await setRight('user', 'emp.edit', false);
    assert.equal((await request(detail, 'user', 'PUT', { ...edit, lastName: 'Denied' })).status, 403);
    assert.deepEqual(await employeeAudit(empNo), audits);
  });

  await t.test('Concurrent creates, blocked sessions and late audit failures preserve employee integrity', async () => {
    await setRight('user', 'emp.add', true);
    await setRight('user', 'emp.edit', true);
    const target = { ...profile, empNo: 'E-012' };
    const results = await Promise.all([
      request(endpoint, 'user', 'POST', target),
      request(endpoint, 'user', 'POST', target),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 400]);
    assert.deepEqual((await employeeAudit(target.empNo)).map(({ action }) => action), ['ADD']);
    const { empNo, birthDate, ...edit } = target;
    const path = endpoint + '/' + empNo;
    await pool.query('UPDATE public.app_user SET blocked=true WHERE user_id=$1', [ids.user]);
    try {
      assert.ok([401,403].includes((await request(endpoint, 'user', 'POST', { ...target, empNo: 'E-014' })).status));
      assert.ok([401,403].includes((await request(path, 'user', 'PUT', edit)).status));
    } finally {
      await pool.query('UPDATE public.app_user SET blocked=false WHERE user_id=$1', [ids.user]);
    }

    // PostgreSQL runs triggers of the same kind in name order. Abort after the audit writer.
    await pool.query(`CREATE FUNCTION public.employee_test_after_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'synthetic audit failure'; END $$;
      CREATE TRIGGER zz_employee_test_after_audit AFTER INSERT OR UPDATE ON public.employee
        FOR EACH ROW EXECUTE FUNCTION public.employee_test_after_audit()`);
    try {
      const failed = await request(path, 'admin', 'PUT', { ...edit, lastName: 'Rollback' });
      assert.equal(failed.status, 503);
      assert.doesNotMatch(await failed.text(), /synthetic|trigger|postgres/i);
      assert.equal((await request(endpoint, 'admin', 'POST', { ...target, empNo: 'E-013' })).status, 503);
    } finally {
      await pool.query(`DROP TRIGGER zz_employee_test_after_audit ON public.employee;
        DROP FUNCTION public.employee_test_after_audit()`);
    }
    const rows = (await pool.query("SELECT empno,lastname FROM public.employee WHERE empno IN ('E-012','E-013','E-014')")).rows;
    assert.deepEqual(rows, [{ empno: empNo, lastname: target.lastName }]);
    assert.deepEqual((await employeeAudit(empNo)).map(({ action }) => action), ['ADD']);
    assert.deepEqual(await employeeAudit('E-013'), []);
  });

  await t.test('Employee lifecycle preserves profile, separation, Job History and Sales', async () => {
    const path = endpoint + '/E-010';
    const restore = path + '/restore';
    const login = await request('/api/v1/auth/login', undefined, 'POST', {
      email: 'user@employee-test.example.test', password,
    });
    assert.equal(login.status, 200);
    cookies.user = login.headers.getSetCookie()[0].split(';')[0];
    await pool.query(`INSERT INTO job(jobcode,jobdesc) VALUES('J010','Fixture job');
      INSERT INTO department(deptcode,deptname) VALUES('D10','Fixture department');
      INSERT INTO jobhistory(empno,jobcode,effdate,deptcode,salary)
        VALUES('E-010','J010','2022-01-01','D10',123.45);
      INSERT INTO sales(transno,custno,empno,salesdate) VALUES('HRS010',NULL,'E-010','2022-02-01');`);
    const saved = async () => (await pool.query("SELECT * FROM employee WHERE empno='E-010'")).rows[0];
    const history = async () => (await pool.query("SELECT * FROM jobhistory WHERE empno='E-010'")).rows;
    const sales = async () => (await pool.query("SELECT * FROM sales WHERE empno='E-010'")).rows;
    const directory = async (who, status) => (await (await request(endpoint + '?search=E-010&status=' + status, who)).json());
    const profileValues = ({ is_deleted, stamp, ...fields }) => fields;
    const original = await saved();
    const originalHistory = await history();
    const originalSales = await sales();
    assert.ok(original.sepdate);
    assert.deepEqual((await directory('admin', 'active')).counts, { active: 1, inactive: 0, all: 1 });
    assert.equal((await request(path, undefined, 'DELETE')).status, 401);
    assert.equal((await request(restore, undefined, 'POST')).status, 401);
    assert.equal((await request(path, 'none', 'DELETE')).status, 403);
    assert.equal((await request(path, 'user', 'DELETE')).status, 403);
    assert.equal((await request(restore, 'admin', 'POST')).status, 409);
    assert.equal((await request(endpoint + '/E-999', 'admin', 'DELETE')).status, 404);
    assert.equal((await request(endpoint + '/E-999/restore', 'admin', 'POST')).status, 404);
    assert.equal((await request(endpoint + '/%FF', 'admin', 'DELETE')).status, 400);
    assert.equal((await request(endpoint + '/%2F/restore', 'admin', 'POST')).status, 400);
    for (const field of ['actor', 'role', 'status', 'stamp', 'sepDate', 'is_deleted']) {
      assert.equal((await request(path, 'admin', 'DELETE', { [field]: 'forged' })).status, 400);
      assert.equal((await request(restore, 'admin', 'POST', { [field]: 'forged' })).status, 400);
    }

    await setRight('user', 'emp.delete', true);
    const removed = await request(path, 'user', 'DELETE');
    assert.equal(removed.status, 200);
    assert.deepEqual(await removed.json(), { employee: { empNo: 'E-010' } });
    const inactive = await saved();
    assert.equal(inactive.is_deleted, true);
    assert.match(inactive.stamp, /^DELETED user@employee-test\.example\.test /);
    assert.deepEqual(profileValues(inactive), profileValues(original));
    assert.deepEqual(await history(), originalHistory);
    assert.deepEqual(await sales(), originalSales);
    assert.deepEqual((await directory('admin', 'inactive')).counts, { active: 0, inactive: 1, all: 1 });
    assert.equal((await directory('user', 'inactive')).employees.length, 0);
    assert.equal((await request(path, 'user', 'DELETE')).status, 404);
    assert.equal((await request(path, 'admin', 'DELETE')).status, 409);
    assert.equal((await request(restore, 'user', 'POST')).status, 403);
    await assert.rejects(pool.query("DELETE FROM employee WHERE empno='E-010'"), { code: 'P0001' });

    const auditBeforeRestore = await employeeAudit('E-010');
    // Reproduce the legacy inactive-reference cases from the DBA verification script.
    for (const [relation, code] of [['job', 'J010'], ['department', 'D10']]) {
      const key = relation === 'job' ? 'jobcode' : 'deptcode';
      await pool.query("UPDATE jobhistory SET is_deleted=true WHERE empno='E-010'");
      await pool.query(`UPDATE ${relation} SET is_deleted=true WHERE ${key}=$1`, [code]);
      await pool.query("UPDATE jobhistory SET is_deleted=false WHERE empno='E-010'");
      const rejected = await request(restore, 'admin', 'POST');
      assert.equal(rejected.status, 409);
      assert.equal((await rejected.json()).error, 'employee_assignment_inactive');
      assert.deepEqual(await saved(), inactive);
      assert.deepEqual(await employeeAudit('E-010'), auditBeforeRestore);
      await pool.query(`UPDATE ${relation} SET is_deleted=false WHERE ${key}=$1`, [code]);
    }
    const historyBeforeRestore = await history();
    assert.equal((await request(restore, 'super', 'POST')).status, 200);
    const restored = await saved();
    assert.equal(restored.is_deleted, false);
    assert.match(restored.stamp, /^RESTORED super@employee-test\.example\.test /);
    assert.deepEqual(profileValues(restored), profileValues(original));
    assert.deepEqual(await history(), historyBeforeRestore);
    assert.deepEqual(await sales(), originalSales);
    assert.deepEqual((await directory('admin', 'active')).counts, { active: 1, inactive: 0, all: 1 });
    const audit = await employeeAudit('E-010');
    assert.deepEqual(audit.map(({ action }) => action), ['ADD','EDIT','DELETE','RESTORE']);
    assert.equal(audit[2].stamp, inactive.stamp);
    assert.equal(audit[3].stamp, restored.stamp);
    assert.equal(audit[2].action_by, 'user@employee-test.example.test');
    assert.equal(audit[3].action_by, 'super@employee-test.example.test');
    await setRight('user', 'emp.delete', false);
    assert.equal((await request(path, 'user', 'DELETE')).status, 403);
    assert.deepEqual(await employeeAudit('E-010'), audit);
  });

  await t.test('Concurrent state transitions and failed audit preserve an unseparated Employee', async () => {
    const path = endpoint + '/E-012';
    const restore = path + '/restore';
    const saved = async () => (await pool.query("SELECT * FROM employee WHERE empno='E-012'")).rows[0];
    const original = await saved();
    assert.equal(original.sepdate, null);

    await pool.query(`CREATE FUNCTION public.employee_test_state_audit() RETURNS trigger LANGUAGE plpgsql AS $body$
      BEGIN
        IF NEW.table_name='employee' AND NEW.record_key='E-012' THEN RAISE EXCEPTION 'fixture audit failure'; END IF;
        RETURN NEW;
      END $body$; CREATE TRIGGER employee_fixture_state_failure BEFORE INSERT ON public.audit_log
      FOR EACH ROW EXECUTE FUNCTION public.employee_test_state_audit()`);
    try {
      const rejected = await request(path, 'admin', 'DELETE');
      assert.equal(rejected.status, 503);
      assert.doesNotMatch(await rejected.text(), /fixture|trigger/i);
      assert.deepEqual(await saved(), original);
      assert.deepEqual((await employeeAudit('E-012')).map(({ action }) => action), ['ADD']);
    } finally {
      await pool.query('DROP TRIGGER employee_fixture_state_failure ON public.audit_log; DROP FUNCTION public.employee_test_state_audit()');
    }

    const deletes = await Promise.all([request(path, 'admin', 'DELETE'), request(path, 'super', 'DELETE')]);
    assert.deepEqual(deletes.map(({ status }) => status).sort(), [200, 409]);
    const inactive = await saved();
    assert.equal(inactive.is_deleted, true);
    assert.equal(inactive.sepdate, null);
    const restores = await Promise.all([request(restore, 'admin', 'POST'), request(restore, 'admin', 'POST')]);
    assert.deepEqual(restores.map(({ status }) => status).sort(), [200, 409]);
    const restored = await saved();
    assert.equal(restored.is_deleted, false);
    assert.equal(restored.sepdate, null);
    assert.match(restored.stamp, /^RESTORED admin@employee-test\.example\.test /);
    assert.deepEqual((await employeeAudit('E-012')).map(({ action }) => action), ['ADD','DELETE','RESTORE']);
  });

  await t.test('Job History composite identity, active references, audit and independently revoked write rights', async () => {
    const path = endpoint + '/E-010/history';
    const key = '/J010/2024-04-03';
    const input = { jobCode: 'J010', deptCode: 'D10', effDate: '2024-04-03', salary: '0.00' };
    assert.equal((await request(path, undefined, 'POST', input)).status, 401);
    assert.equal((await request(path, 'none', 'POST', input)).status, 403);
    assert.equal((await request(path, 'user', 'POST', input)).status, 403);
    await setRight('user', 'jobhistory.add', true);
    for (const bad of [{ salary: '-1' }, { salary: '1.234' }, { salary: '100000000.00' }, { salary: 'Infinity' },
      { effDate: '2024-02-30' }, { effDate: '2019-01-01' }, { actor: 'other' }, { stamp: 'forged' },
      { is_deleted: true }, { status: 'inactive' }, { deptCode: 'MISS' }]) {
      assert.equal((await request(path, 'user', 'POST', { ...input, ...bad })).status, 400);
    }
    assert.equal((await request(endpoint + '/E-999/history', 'user', 'POST', input)).status, 404);
    assert.equal((await request(endpoint + '/E-002/history', 'user', 'POST', input)).status, 404);
    assert.equal((await request(path, 'user', 'POST', { ...input, deptCode: 'MIS' })).status, 404);
    assert.equal((await request(path, 'user', 'POST', { ...input, jobCode: 'MISS' })).status, 404);
    await pool.query("INSERT INTO job(jobcode,jobdesc,is_deleted) VALUES ('J011','Inactive job',true),('J012','Other job',false)");
    await pool.query("INSERT INTO department(deptcode,deptname,is_deleted) VALUES ('D11','Inactive dept',true),('D12','Active dept',false)");
    assert.equal((await request(path, 'user', 'POST', { ...input, jobCode: 'J011' })).status, 409);
    assert.equal((await request(path, 'user', 'POST', { ...input, deptCode: 'D11' })).status, 409);
    const added = await request(path, 'user', 'POST', input);
    assert.equal(added.status, 201);
    const identity = { empNo: 'E-010', jobCode: input.jobCode, effDate: input.effDate };
    assert.deepEqual((await added.json()).entry, identity);
    assert.equal((await request(path, 'user')).status, 403);
    assert.equal((await request(path, 'user', 'POST', input)).status, 409);
    assert.equal((await request(path, 'user', 'POST', { ...input, jobCode: 'J012' })).status, 409);
    await setRight('user', 'jobhistory.add', false);
    assert.equal((await request(path, 'user', 'POST', { ...input, effDate: '2024-05-01' })).status, 403);
    const edit = { deptCode: 'D12', salary: '12345.67' };
    assert.equal((await request(path + key, 'user', 'PUT', edit)).status, 403);
    await setRight('user', 'jobhistory.edit', true);
    assert.equal((await request(endpoint + '/E-012/history' + key, 'user', 'PUT', edit)).status, 404);
    assert.equal((await request(path + key, 'user', 'PUT', { ...edit, jobCode: 'J012' })).status, 400);
    assert.equal((await request(path + key, 'user', 'PUT', { ...edit, effDate: input.effDate })).status, 400);
    assert.deepEqual((await (await request(path + key, 'user', 'PUT', edit)).json()).entry, identity);
    assert.equal((await request(path + key, 'user', 'PUT', edit)).status, 200);
    await setRight('user', 'jobhistory.edit', false);
    assert.equal((await request(path + key, 'user', 'PUT', edit)).status, 403);
    assert.equal((await request(path + key, 'user', 'DELETE')).status, 403);
    await setRight('user', 'jobhistory.delete', true);
    assert.equal((await request(path + key, 'user', 'DELETE', { actor: 'other' })).status, 400);
    assert.equal((await request(path + key, 'user', 'DELETE')).status, 200);
    assert.equal((await request(path + key + '/restore', 'user', 'POST')).status, 403);
    await setRight('user', 'jobhistory.delete', false);
    assert.equal((await request(path + key, 'user', 'DELETE')).status, 403);
    assert.equal((await request(path + key + '/restore', 'admin', 'POST')).status, 200);
    assert.equal((await request(path + key + '/restore', 'admin', 'POST')).status, 409);
    const events = (await pool.query(`SELECT action,new_values->>'stamp' AS stamp FROM audit_log
      WHERE table_name='jobhistory' AND record_key='E-010|J010|2024-04-03' ORDER BY audit_id`)).rows;
    assert.deepEqual(events.map((event) => event.action), ['ADD','EDIT','DELETE','RESTORE']);
    assert.deepEqual(events.map((event) => event.stamp.split(' ')[0]), ['CREATED','EDITED','DELETED','EDITED']);
  });

  await t.test('Job History view grants are independent and keep protected data out of other responses', async () => {
    const path = endpoint + '/E-010/history';
    const page = '/workspace/human_resources/employees/E-010/history';
    await setRight('user', 'jobhistory.add', true);
    assert.equal((await request(path, undefined)).status, 401);
    assert.equal((await request(path, 'user')).status, 403);
    assert.equal((await request(page, 'user')).status, 403);
    await pool.query(`INSERT INTO jobhistory(empno,jobcode,deptcode,effdate,salary,is_deleted)
      VALUES ('E-010','J012','D12','2025-01-01',70000,true)`);
    const privileged = await (await request(path, 'admin')).json();
    assert.deepEqual(privileged.history.map(({ effDate }) => effDate), ['2025-01-01','2024-04-03','2022-01-01']);
    assert.equal(privileged.history[0].status, 'inactive');
    assert.ok(privileged.history[0].stamp);
    assert.deepEqual(privileged.options.jobs.map(({ code }) => code), ['J010','J012']);
    assert.deepEqual(privileged.options.departments.map(({ code }) => code), ['D10','D12']);
    await setRight('user', 'jobhistory.add', false);
    await setRight('user', 'jobhistory.view', true);
    const allowed = await request(path, 'user');
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('cache-control'), 'no-store');
    const read = await allowed.json();
    assert.deepEqual(read.history.map(({ effDate }) => effDate), ['2024-04-03','2022-01-01']);
    assert.equal(read.history[0].salary, '12345.67');
    assert.equal(read.history[0].deptCode, 'D12');
    for (const entry of read.history) {
      for (const field of ['status','stamp','birthDate']) assert.equal(Object.hasOwn(entry, field), false);
    }
    assert.equal(Object.hasOwn(read, 'options'), false);
    const html = await request(page, 'user');
    assert.equal(html.status, 200);
    assert.equal(html.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(await html.text(), /12345\.67|70000\.00/);
    await setRight('user', 'jobhistory.view', false);
    for (const url of [path, page]) {
      const denied = await request(url, 'user');
      assert.equal(denied.status, 403);
      assert.doesNotMatch(await denied.text(), /12345\.67|70000\.00/);
    }
    const employeeList = await request(endpoint + '?search=E-010', 'user');
    assert.doesNotMatch(await employeeList.text(), /12345\.67|70000\.00|birthDate/);
  });

  await t.test('Job History concurrent writes, unique active dates and audit rollback preserve history', async () => {
    const path = endpoint + '/E-010/history';
    const other = endpoint + '/E-012/history';
    const date = '2100-05-01';
    const values = { jobCode: 'J012', deptCode: 'D10', effDate: date, salary: '99999999.99' };
    const target = path + '/J012/' + date;
    const original = (await pool.query("SELECT * FROM employee WHERE empno='E-010'")).rows[0];
    const prior = (await pool.query("SELECT * FROM jobhistory WHERE empno='E-010' AND effdate='2022-01-01'")).rows[0];
    const status = (responses) => responses.map((response) => response.status).sort();
    assert.deepEqual(status(await Promise.all([request(path, 'admin', 'POST', values),
      request(path, 'super', 'POST', values)])), [201,409]);
    assert.equal((await request(other, 'admin', 'POST', values)).status, 201);
    await setRight('user', 'jobhistory.add', true);
    await setRight('user', 'jobhistory.view', true);
    await pool.query('UPDATE app_user SET blocked=true WHERE user_id=$1', [ids.user]);
    assert.ok([401,403].includes((await request(path, 'user')).status));
    assert.ok([401,403].includes((await request(path, 'user', 'POST', { ...values, effDate: '2100-05-02' })).status));
    assert.deepEqual(status(await Promise.all([request(target, 'admin', 'DELETE'),
      request(target, 'super', 'DELETE')])), [200,409]);
    assert.equal((await request(path, 'admin', 'POST', values)).status, 409);
    assert.equal((await request(path, 'admin', 'POST', { ...values, jobCode: 'J010' })).status, 201);
    assert.equal((await request(target + '/restore', 'admin', 'POST')).status, 409);
    assert.equal((await request(path + '/J010/' + date, 'admin', 'DELETE')).status, 200);
    assert.deepEqual(status(await Promise.all([request(target + '/restore', 'admin', 'POST'),
      request(target + '/restore', 'super', 'POST')])), [200,409]);
    const row = async () => (await pool.query("SELECT * FROM jobhistory WHERE empno='E-010' AND jobcode='J012' AND effdate=$1", [date])).rows[0];
    const restored = await row();
    assert.equal(restored.salary, '99999999.99');
    assert.equal(restored.is_deleted, false);
    const audit = async () => (await pool.query(`SELECT action,old_values,new_values FROM audit_log
      WHERE table_name='jobhistory' AND record_key=$1 ORDER BY audit_id`, ['E-010|J012|' + date])).rows;
    const before = await audit();
    assert.deepEqual(before.map(({ action }) => action), ['ADD','DELETE','RESTORE']);
    assert.equal(before[2].old_values.is_deleted, true);
    assert.equal(before[2].new_values.is_deleted, false);
    await pool.query(`CREATE FUNCTION public.jobhistory_test_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.table_name='jobhistory' THEN RAISE EXCEPTION 'fixture audit failure'; END IF;
        RETURN NEW;
      END $$; CREATE TRIGGER jobhistory_test_audit_failure BEFORE INSERT ON public.audit_log
      FOR EACH ROW EXECUTE FUNCTION public.jobhistory_test_audit()`);
    try {
      const rejected = await request(target, 'admin', 'PUT', { deptCode: 'D12', salary: '11' });
      assert.equal(rejected.status, 503);
      assert.doesNotMatch(await rejected.text(), /fixture|trigger|99999999/);
      assert.deepEqual(await row(), restored);
      assert.deepEqual(await audit(), before);
    } finally {
      await pool.query('DROP TRIGGER jobhistory_test_audit_failure ON public.audit_log; DROP FUNCTION public.jobhistory_test_audit()');
    }
    assert.deepEqual((await pool.query("SELECT * FROM employee WHERE empno='E-010'")).rows[0], original);
    assert.deepEqual((await pool.query("SELECT * FROM jobhistory WHERE empno='E-010' AND effdate='2022-01-01'")).rows[0], prior);
  });

  await t.test('Job History rechecks a changing lookup row under lock', async () => {
    await pool.query("INSERT INTO public.job(jobcode,jobdesc) VALUES ('J013','Concurrent fixture')");
    const blocker = await pool.connect();
    let write;
    try {
      await blocker.query('BEGIN');
      const { rows: [{ pid }] } = await blocker.query('SELECT pg_backend_pid() AS pid');
      await blocker.query("UPDATE public.job SET is_deleted=true WHERE jobcode='J013'");
      write = request(endpoint + '/E-010/history', 'admin', 'POST', {
        jobCode: 'J013', deptCode: 'D10', effDate: '2025-06-01', salary: '1.00',
      });
      let waited = false;
      for (let attempt = 0; attempt < 60 && !waited; attempt++) {
        const activity = await pool.query('SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [pid]);
        waited = activity.rowCount > 0;
        if (!waited) await new Promise((resolve) => setTimeout(resolve, 25));
      }
      assert.equal(waited, true);
      await blocker.query('COMMIT');
      assert.equal((await write).status, 409);
      assert.equal((await pool.query("SELECT 1 FROM jobhistory WHERE empno='E-010' AND jobcode='J013'")).rowCount, 0);
    } finally {
      await blocker.query('ROLLBACK');
      blocker.release();
      await write;
    }
  });

  await t.test('Employee Profile filters fields independently of the authorized timeline', async () => {
    const profile = endpoint + '/E-010';
    const page = '/workspace/human_resources/employees/E-010';
    await pool.query('UPDATE app_user SET blocked=false WHERE user_id=$1', [ids.user]);
    await setRight('user', 'jobhistory.view', false);
    const login = await request('/api/v1/auth/login', undefined, 'POST', {
      email: 'user@employee-test.example.test', password,
    });
    assert.equal(login.status, 200);
    cookies.user = login.headers.getSetCookie()[0].split(';')[0];
    assert.equal((await request(profile)).status, 401);
    assert.equal((await request(profile, 'none')).status, 403);
    assert.equal((await request(page, 'none')).status, 403);

    const userProfile = await request(profile, 'user');
    assert.equal(userProfile.status, 200);
    assert.equal(userProfile.headers.get('cache-control'), 'no-store');
    const publicData = await userProfile.json();
    assert.equal(publicData.canViewHistory, false);
    assert.deepEqual(Object.keys(publicData.employee).sort(), ['empNo','firstName','gender','hireDate','lastName','sepDate']);
    assert.equal(publicData.employee.sepDate, '2025-01-01');
    assert.equal((await request(profile + '/history', 'user')).status, 403);
    assert.equal((await request(page + '/history', 'user')).status, 403);
    for (const who of ['admin', 'super']) {
      const { employee } = await (await request(profile, who)).json();
      assert.equal(employee.empNo, 'E-010');
      assert.equal(employee.birthDate, '1990-02-03');
      assert.equal(employee.status, 'active');
      assert.match(employee.stamp, /^RESTORED /);
      assert.equal((await request(endpoint + '/E-002', who)).status, 200);
      assert.equal((await request('/workspace/human_resources/employees/E-002', who)).status, 200);
    }
    for (const number of ['E-999','E-002']) {
      assert.equal((await request(endpoint + '/' + number, 'user')).status, 404);
      assert.equal((await request('/workspace/human_resources/employees/' + number, 'user')).status, 404);
    }
    assert.equal((await request(endpoint + '/E%2F', 'admin')).status, 400);
    assert.equal((await request('/workspace/human_resources/employees/E%2F', 'admin')).status, 400);
    const html = await request(page, 'admin');
    assert.equal(html.status, 200);
    assert.equal(html.headers.get('cache-control'), 'no-store');
    assert.match(await html.text(), /id="employeeProfile"/);
    const shell = await request(page, 'user');
    assert.doesNotMatch(await shell.text(), /1990-02-03|12345\.67|99999999\.99/);

    await setRight('user', 'jobhistory.view', true);
    const { history } = await (await request(profile + '/history', 'user')).json();
    assert.deepEqual(history.map(({ effDate }) => effDate), ['2100-05-01','2024-04-03','2022-01-01']);
    assert.equal(history.length, new Set(history.map(({ effDate, jobCode }) => `${effDate}|${jobCode}`)).size);
    const { jobCode, jobDescription, deptCode, departmentName } = history[1];
    assert.deepEqual({ jobCode, jobDescription, deptCode, departmentName },
      { jobCode: 'J010', jobDescription: 'Fixture job', deptCode: 'D12', departmentName: 'Active dept' });
    const empty = await (await request(endpoint + '/E-003/history', 'user')).json();
    assert.deepEqual(empty.history, []);
    const other = await (await request(endpoint + '/E-012/history', 'user')).json();
    assert.deepEqual(other.history.map(({ effDate }) => effDate), ['2100-05-01']);
    await setRight('user', 'jobhistory.view', false);
    assert.deepEqual(await (await request(profile, 'user')).json(), publicData);
    const denied = await request(profile + '/history', 'user');
    assert.equal(denied.status, 403);
    assert.doesNotMatch(await denied.text(), /12345\.67|99999999\.99/);
  });
});
