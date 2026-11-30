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
});
