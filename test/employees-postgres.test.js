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
});
