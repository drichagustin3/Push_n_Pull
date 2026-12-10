const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

test('3TST-03: Employee Job History functionality across dates, salary, and lifecycle', {
  skip: process.env.JOB_HISTORY_INTEGRATION !== '1' ? 'Requires JOB_HISTORY_INTEGRATION=1 and a local test DB.' : false,
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.ok(process.env.PGDATABASE, 'PGDATABASE must be set');

  const pool = new Pool({ connectionTimeoutMillis: 5000, query_timeout: 5000 });
  let app;
  let server;

  t.after(async () => {
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
    await app?.locals.closeAuthStore().catch(() => {});
    await pool.end().catch(() => {});
    setTimeout(() => process.exit(process.exitCode || 0), 250).unref();
  });

  const origin = 'http://127.0.0.1:3000';
  const authConfig = readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: origin }, 'test');
  app = createApp({ pool, authConfig });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const site = 'http://127.0.0.1:' + server.address().port;

  const password = 'Aa1' + randomBytes(16).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  const cookies = {};
  const userIds = {};

  async function request(path, who, method = 'GET', body) {
    return fetch(site + path, {
      method,
      redirect: 'manual',
      headers: {
        Origin: origin,
        Accept: 'application/json',
        ...(cookies[who] ? { Cookie: cookies[who] } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  }

  async function setRight(who, code, allowed) {
    await pool.query(
      `INSERT INTO user_permission(user_id, right_code, is_deleted)
       VALUES($1, $2, $3)
       ON CONFLICT (user_id, right_code) DO UPDATE SET is_deleted = EXCLUDED.is_deleted`,
      [userIds[who], code, !allowed]
    );
  }

  for (const [who, role] of [['admin', 'admin'], ['user', 'user']]) {
    const email = `${who}.jh.${randomBytes(3).toString('hex')}@example.test`;
    const { rows } = await pool.query(
      `INSERT INTO app_user(first_name, last_name, email, password_hash, role, status)
       VALUES ('JH', 'Test', $1, $2, $3, 'active') RETURNING user_id`,
      [email, hash, role]
    );
    userIds[who] = rows[0].user_id;
    const login = await request('/api/v1/auth/login', undefined, 'POST', { email, password });
    assert.equal(login.status, 200, `Login failed for ${who}: ${await login.text()}`);
    cookies[who] = login.headers.getSetCookie()[0].split(';')[0];
  }

  for (const right of ['jobhistory.view', 'jobhistory.add', 'jobhistory.edit', 'jobhistory.delete']) {
    await setRight('admin', right, true);
  }
  await setRight('user', 'jobhistory.view', true);

  const empNo = 'JH-01';
  const jobCode1 = 'JR1';
  const jobCode2 = 'JR2';
  const deptCode1 = 'J01';
  const deptCode2 = 'J02';

  await pool.query(
    `INSERT INTO department(deptcode, deptname, is_deleted)
     VALUES ($1, 'JH Dept 1', false), ($2, 'JH Dept 2', false)
     ON CONFLICT (deptcode) DO NOTHING`,
    [deptCode1, deptCode2]
  );
  await pool.query(
    `INSERT INTO job(jobcode, jobdesc, is_deleted)
     VALUES ($1, 'Junior Role', false), ($2, 'Senior Role', false)
     ON CONFLICT (jobcode) DO NOTHING`,
    [jobCode1, jobCode2]
  );
  await pool.query(
    `INSERT INTO employee(empno, lastname, firstname, gender, birthdate, hiredate, is_deleted)
     VALUES ($1, 'TestLast', 'TestFirst', 'M', '1995-01-01', '2024-01-01', false)
     ON CONFLICT (empno) DO NOTHING`,
    [empNo]
  );

  async function resetHistory() {
    await pool.query('ALTER TABLE public.jobhistory DISABLE TRIGGER jobhistory_bd_block');
    try {
      await pool.query('DELETE FROM public.jobhistory WHERE empno = $1', [empNo]);
    } finally {
      await pool.query('ALTER TABLE public.jobhistory ENABLE TRIGGER jobhistory_bd_block');
    }
  }

  t.after(async () => {
    await resetHistory().catch(() => {});
    await pool.query('ALTER TABLE public.employee DISABLE TRIGGER employee_bd_block').catch(() => {});
    await pool.query('DELETE FROM public.employee WHERE empno = $1', [empNo]).catch(() => {});
    await pool.query('ALTER TABLE public.employee ENABLE TRIGGER employee_bd_block').catch(() => {});
    await pool.query('DELETE FROM public.job WHERE jobcode = ANY($1)', [[jobCode1, jobCode2]]).catch(() => {});
    await pool.query('DELETE FROM public.department WHERE deptcode = ANY($1)', [[deptCode1, deptCode2]]).catch(() => {});
    const allIds = Object.values(userIds);
    if (allIds.length) {
      await pool.query('DELETE FROM public.user_permission WHERE user_id = ANY($1)', [allIds]).catch(() => {});
      await pool.query('DELETE FROM public.app_user WHERE user_id = ANY($1)', [allIds]).catch(() => {});
    }
  });

  const base = `/api/hr/employees/${empNo}/history`;
  const entryPath = (jobCode, effDate) => `${base}/${encodeURIComponent(jobCode)}/${encodeURIComponent(effDate)}`;

  await t.test('add, list, edit, soft-delete, and restore job history', async () => {
    await resetHistory();

    const add1 = await request(base, 'admin', 'POST', {
      jobCode: jobCode1,
      effDate: '2024-06-01',
      deptCode: deptCode1,
      salary: '25000',
    });
    assert.equal(add1.status, 201, `Expected 201 on add1, got ${add1.status}: ${await add1.text()}`);

    const listRes = await request(base, 'admin', 'GET');
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.history.length, 1);
    assert.equal(listData.history[0].jobCode, jobCode1);
    assert.equal(listData.history[0].effDate, '2024-06-01');
    assert.equal(listData.history[0].deptCode, deptCode1);
    assert.equal(listData.history[0].salary, '25000.00');
    assert.equal(listData.history[0].status, 'active');

    const editRes = await request(entryPath(jobCode1, '2024-06-01'), 'admin', 'PUT', {
      deptCode: deptCode2,
      salary: '30000.50',
    });
    assert.equal(editRes.status, 200, `Expected 200 on edit, got ${editRes.status}: ${await editRes.text()}`);

    const afterEdit = await (await request(base, 'admin', 'GET')).json();
    assert.equal(afterEdit.history[0].deptCode, deptCode2);
    assert.equal(afterEdit.history[0].salary, '30000.50');

    const delRes = await request(entryPath(jobCode1, '2024-06-01'), 'admin', 'DELETE');
    assert.equal(delRes.status, 200, `Expected 200 on delete, got ${delRes.status}: ${await delRes.text()}`);

    const userList = await (await request(base, 'user', 'GET')).json();
    assert.equal(userList.history.length, 0, 'Soft-deleted entry should be hidden from non-privileged view');

    const adminListAfterDelete = await (await request(base, 'admin', 'GET')).json();
    assert.equal(adminListAfterDelete.history[0].status, 'inactive');

    const restoreRes = await request(`${entryPath(jobCode1, '2024-06-01')}/restore`, 'admin', 'POST');
    assert.equal(restoreRes.status, 200, `Expected 200 on restore, got ${restoreRes.status}: ${await restoreRes.text()}`);

    const afterRestore = await (await request(base, 'admin', 'GET')).json();
    assert.equal(afterRestore.history[0].status, 'active');
  });

  await t.test('rejects invalid dates, invalid salaries, and duplicate active effective dates', async () => {
    await resetHistory();

    const beforeHire = await request(base, 'admin', 'POST', {
      jobCode: jobCode1,
      effDate: '2023-12-31',
      deptCode: deptCode1,
      salary: '20000',
    });
    assert.equal(beforeHire.status, 400);

    const badSalary = await request(base, 'admin', 'POST', {
      jobCode: jobCode1,
      effDate: '2024-07-01',
      deptCode: deptCode1,
      salary: '-100',
    });
    assert.equal(badSalary.status, 400);

    const firstValid = await request(base, 'admin', 'POST', {
      jobCode: jobCode1,
      effDate: '2024-08-01',
      deptCode: deptCode1,
      salary: '28000.00',
    });
    assert.equal(firstValid.status, 201);

    const duplicateEffDate = await request(base, 'admin', 'POST', {
      jobCode: jobCode2,
      effDate: '2024-08-01',
      deptCode: deptCode1,
      salary: '32000.00',
    });
    assert.equal(duplicateEffDate.status, 409);
  });
});

