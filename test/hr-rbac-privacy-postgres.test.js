const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

const hr = '/api/hr';
const pages = '/workspace/human_resources';
const history = hr + '/employees/E-080/history';
const profile = pages + '/employees/E-080';
const jobHistoryKey = '/J080/2025-01-02';
const validEmployee = { empNo: 'E-081', firstName: 'Synthetic', lastName: 'New', gender: 'F',
  birthDate: '1995-02-03', hireDate: '2020-01-02' };
const historyInput = { jobCode: 'J080', deptCode: 'D80', effDate: '2025-01-02', salary: '21234.56' };
const actions = [
  ['dept.add', 'POST', hr + '/departments', { deptCode: 'D81', deptName: 'New department' }, pages, '#departmentAdd', 'D80'],
  ['dept.edit', 'PUT', hr + '/departments/D82', { deptName: 'Edited department' }, pages, 'Edit', 'D82'],
  ['dept.delete', 'DELETE', hr + '/departments/D82', undefined, pages, 'Delete', 'D82'],
  ['job.add', 'POST', hr + '/jobs', { jobCode: 'J081', jobDesc: 'New job' }, pages + '/jobs', '#jobAdd', 'J080'],
  ['job.edit', 'PUT', hr + '/jobs/J082', { jobDesc: 'Edited job' }, pages + '/jobs', 'Edit', 'J082'],
  ['job.delete', 'DELETE', hr + '/jobs/J082', undefined, pages + '/jobs', 'Delete', 'J082'],
  ['emp.add', 'POST', hr + '/employees', validEmployee, pages + '/employees', '#employeeAdd', 'E-080'],
  ['emp.edit', 'PUT', hr + '/employees/E-081', { firstName: 'Edited', lastName: 'New', gender: 'F', hireDate: '2020-01-02' },
    pages + '/employees', 'Edit', 'E-081'],
  ['emp.delete', 'DELETE', hr + '/employees/E-081', undefined, pages + '/employees', 'Delete', 'E-081'],
  ['jobhistory.view', 'GET', history, undefined, profile, '#employeeTable', '2024-01-02'],
  ['jobhistory.add', 'POST', history, historyInput, profile, '#historyAdd', '2024-01-02'],
  ['jobhistory.edit', 'PUT', history + jobHistoryKey, { deptCode: 'D80', salary: '22345.67' }, profile, 'Edit', '2025-01-02'],
  ['jobhistory.delete', 'DELETE', history + jobHistoryKey, undefined, profile, 'Delete', '2025-01-02'],
];

test('All 13 HR rights and privacy over live HTTP and PostgreSQL', {
  skip: process.env.HR_PRIVACY_INTEGRATION !== '1' && 'Requires the combined checkout and a fresh local migrated HR test database.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.match(process.env.PGDATABASE, /^hopedb_hr_[a-z0-9]+_test$/);
  const { seedTestAccounts } = require('../scripts/seed-test-accounts');
  const [approved] = require('../database/seeds/dba05-superadmins.json');
  const pool = new Pool({ query_timeout: 10000, connectionTimeoutMillis: 5000 });
  let app, server, browser;
  t.after(async () => {
    await browser?.close();
    if (server) await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    await app?.locals.closeAuthStore();
    await pool.end();
  });
  assert.deepEqual((await pool.query("SELECT inet_server_addr()='127.0.0.1' AS local, (SELECT count(*)::int FROM employee) AS employees")).rows[0],
    { local: true, employees: 0 });

  const testPassword = () => 'Aa1' + randomBytes(24).toString('hex');
  const accounts = { lisa: ['admin@hope.com', testPassword()], david: ['manager@hope.com', testPassword()],
    alex: ['user@hope.com', testPassword()], super: [approved.email, testPassword()] };
  const dbUrl = new URL('postgresql://127.0.0.1');
  dbUrl.port = process.env.PGPORT;
  dbUrl.username = process.env.PGUSER;
  dbUrl.password = process.env.PGPASSWORD || '';
  dbUrl.pathname = '/' + process.env.PGDATABASE;
  await seedTestAccounts({ NODE_ENV: 'test', HOPE_TEST_SEED: '1', HOPE_TEST_SEED_DATABASE_URL: dbUrl.href,
    HOPE_TEST_SEED_LISA_PASSWORD: accounts.lisa[1], HOPE_TEST_SEED_DAVID_PASSWORD: accounts.david[1],
    HOPE_TEST_SEED_ALEX_EMAIL: accounts.alex[0], HOPE_TEST_SEED_ALEX_PASSWORD: accounts.alex[1] });

  server = require('node:http').createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  app = createApp({ pool, authConfig: readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: origin }, 'test') });
  server.on('request', app);
  const cookies = {};
  const request = (who, method, path, body) => fetch(origin + path, {
    method, redirect: 'manual', headers: { Origin: origin, Accept: 'application/json',
      ...(cookies[who] ? { Cookie: cookies[who] } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const cookie = (response) => response.headers.getSetCookie()[0].split(';')[0];
  const login = async (who) => {
    const [email, password] = accounts[who];
    const response = await request(undefined, 'POST', '/api/v1/auth/login', { email, password });
    assert.equal(response.status, 200, who + ' authentication');
    cookies[who] = cookie(response);
  };

  // The disposable fixture contains the approved DBA-05 roster. Exercise one pending identity via the real onboarding flow.
  const setupToken = randomBytes(32).toString('hex');
  const proof = createHash('sha256').update(setupToken).digest('hex');
  const pending = await pool.query(`UPDATE public.app_user SET setup_token_hash=$2, setup_token_expires_at=now()+interval '10 minutes'
    WHERE email=$1 AND role='superadmin' AND must_change_password AND password_hash IS NULL RETURNING user_id`, [approved.email, proof]);
  assert.equal(pending.rowCount, 1);
  const setupLogin = await request(undefined, 'POST', '/api/v1/auth/login', { email: approved.email, setup_token: setupToken });
  assert.equal(setupLogin.status, 200);
  assert.equal((await setupLogin.json()).redirect, '/set-password');
  cookies.setup = cookie(setupLogin);
  assert.equal((await request('setup', 'GET', history)).status, 403);
  const password = accounts.super[1];
  assert.equal((await request('setup', 'POST', '/api/v1/auth/set-password', { new_password: password, confirm_password: password })).status, 200);
  for (const who of Object.keys(accounts)) await login(who);
  const { rows: [{ user_id: alex }] } = await pool.query('SELECT user_id FROM app_user WHERE email=$1', [accounts.alex[0]]);
  const grant = (right, allowed) => pool.query(`INSERT INTO user_permission(user_id,right_code,is_deleted) VALUES ($1,$2,$3)
    ON CONFLICT(user_id,right_code) DO UPDATE SET is_deleted=EXCLUDED.is_deleted`, [alex, right, !allowed]);
  const catalogue = (await pool.query(`SELECT m.module_code,r.right_code FROM module m JOIN rights_catalogue r USING(module_code)
    WHERE NOT m.is_deleted AND NOT r.is_deleted ORDER BY right_code`)).rows;
  assert.equal(catalogue.length, 36);
  assert.equal(new Set(catalogue.map(({ module_code }) => module_code)).size, 5);
  assert.deepEqual(catalogue.filter(({ module_code }) => module_code === 'human_resources').map(({ right_code }) => right_code),
    actions.map(([right]) => right).sort());

  await pool.query(`INSERT INTO department(deptcode,deptname,is_deleted) VALUES
    ('D80','Primary department',false),('D82','Editable department',false),('D83','Inactive department',true);
    INSERT INTO job(jobcode,jobdesc,is_deleted) VALUES ('J080','Primary job',false),('J082','Editable job',false),('J083','Inactive job',true);
    INSERT INTO employee(empno,firstname,lastname,gender,birthdate,hiredate,is_deleted)
      VALUES ('E-080','Synthetic','Profile','F','1990-01-02','2020-01-02',false),
        ('E-082','Hidden','Profile','F','1991-02-03','2020-01-02',true),
        ('E-084','Empty','Profile','F','1991-02-03','2020-01-02',false);
    INSERT INTO jobhistory(empno,jobcode,deptcode,effdate,salary,is_deleted)
      VALUES ('E-080','J080','D80','2024-01-02',98765.43,false),('E-080','J080','D80','2023-01-02',87654.32,true)`);
  const snapshot = async () => (await pool.query(`SELECT
    (SELECT jsonb_agg(to_jsonb(d) ORDER BY deptcode) FROM department d) AS departments,
    (SELECT jsonb_agg(to_jsonb(j) ORDER BY jobcode) FROM job j) AS jobs,
    (SELECT jsonb_agg(to_jsonb(e) ORDER BY empno) FROM employee e) AS employees,
    (SELECT jsonb_agg(to_jsonb(h) ORDER BY empno,jobcode,effdate) FROM jobhistory h) AS history,
    (SELECT jsonb_agg(to_jsonb(a) ORDER BY audit_id) FROM audit_log a
      WHERE table_name IN ('department','job','employee','jobhistory')) AS audit`)).rows[0];
  const browserPath = process.env.HR_PRIVACY_PLAYWRIGHT;
  const evidence = process.env.HR_PRIVACY_EVIDENCE;
  if (evidence) mkdirSync(evidence, { recursive: true });
  async function signInPage(who) {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
    page.setDefaultTimeout(10000);
    await page.goto(origin + '/login');
    await page.locator('#loginForm [name=email]').fill(accounts[who][0]);
    await page.locator('#loginForm [name=password]').fill(accounts[who][1]);
    const response = page.waitForResponse((res) => res.url().endsWith('/api/v1/auth/login'));
    await page.locator('#loginForm button[type=submit]').click();
    assert.equal((await response).status(), 200);
    await page.waitForURL((url) => url.pathname !== '/login');
    return page;
  }
  let alexPage;
  if (browserPath) {
    const { chromium } = require(browserPath);
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    alexPage = await signInPage('alex');
  }

  await t.test('approved accounts, no HR access, and privileged views and Restore', async () => {
    for (const path of [hr + '/departments', hr + '/jobs', hr + '/employees', hr + '/employees/E-080', history]) {
      assert.equal((await request(undefined, 'GET', path)).status, 401);
      assert.equal((await request('alex', 'GET', path)).status, 403);
    }
    for (const who of ['lisa', 'david', 'super']) {
      assert.equal((await request(who, 'GET', '/api/navigation')).status, 200);
      const { employee } = await (await request(who, 'GET', hr + '/employees/E-082')).json();
      assert.equal(employee.status, 'inactive');
      assert.ok(employee.birthDate && employee.stamp);
      const { history: rows, capabilities } = await (await request(who, 'GET', history)).json();
      assert.equal(rows[1].status, 'inactive');
      assert.equal(rows[0].salary, '98765.43');
      assert.equal(capabilities.restore, true);
      if (browser) {
        const page = await signInPage(who);
        for (const [url, control] of [[pages, '#departmentAdd'], [pages + '/jobs', '#jobAdd'],
          [pages + '/employees', '#employeeAdd'], [profile, '#historyAdd']]) {
          await page.goto(origin + url);
          await page.locator(control).waitFor();
        }
        await page.getByRole('button', { name: 'Restore', exact: true }).waitFor();
        await page.locator('#employeeProfile').getByText('Birth date', { exact: true }).waitFor();
        await page.getByText('98765.43', { exact: true }).waitFor();
        if (evidence && who !== 'david') await page.locator('main').screenshot({ path: join(evidence, who + '-protected-profile.png') });
        await page.context().close();
      }
    }
    assert.equal((await request('david', 'POST', hr + '/employees/E-082/restore')).status, 200);
    assert.equal((await request('lisa', 'DELETE', hr + '/employees/E-082')).status, 200);
    assert.equal((await request('super', 'POST', history + '/J080/2023-01-02/restore')).status, 200);
    assert.equal((await request('super', 'DELETE', history + '/J080/2023-01-02')).status, 200);
    await grant('jobhistory.view', true);
    const viewOnly = await (await request('alex', 'GET', history)).json();
    assert.equal(viewOnly.history.length, 1);
    assert.equal(viewOnly.history[0].salary, '98765.43');
    assert.equal(Object.hasOwn(viewOnly.history[0], 'stamp'), false);
    assert.equal(Object.hasOwn(viewOnly.history[0], 'status'), false);
    assert.deepEqual(viewOnly.capabilities, { metadata: false, add: false, edit: false, delete: false, restore: false });
    await grant('jobhistory.view', false);
  });

  async function assertControl(page, selector, anchor, granted) {
    if (!alexPage) return;
    await alexPage.goto(origin + page);
    if (selector === '#employeeTable' && !granted) {
      await alexPage.getByText('Job History access is unavailable.', { exact: true }).waitFor();
    } else {
      await alexPage.getByRole('row').filter({ hasText: anchor }).first().waitFor();
    }
    const control = selector.startsWith('#') ? alexPage.locator(selector) :
      alexPage.getByRole('row').filter({ hasText: anchor }).getByRole('button', { name: new RegExp('^' + selector + '(?: |$)') });
    assert.equal(await control.isVisible(), granted);
  }
  for (const [right, method, path, body, page, control, anchor] of actions) {
    await t.test(right + ' is independently granted and revoked', async () => {
      const other = right === 'job.add' ? 'emp.add' : 'job.add';
      const historyWrite = right.startsWith('jobhistory.') && method !== 'GET';
      try {
        await grant(other, true);
        if (historyWrite) await grant('jobhistory.view', true);
        const before = await snapshot();
        assert.equal((await request('alex', method, path, body)).status, 403);
        assert.deepEqual(await snapshot(), before);
        await assertControl(page, control, anchor, false);
        await grant(right, true);
        await assertControl(page, control, anchor, true);
        if (historyWrite) {
          await grant('jobhistory.view', false);
          assert.equal((await request('alex', 'GET', history)).status, 403);
        }
        const granted = await request('alex', method, path, body);
        assert.equal(granted.status, method === 'POST' ? 201 : 200);
        if (historyWrite) assert.deepEqual(Object.keys((await granted.json()).entry).sort(), ['effDate', 'empNo', 'jobCode']);
        const after = await snapshot();
        if (method !== 'GET') assert.notDeepEqual(after, before);
        await grant(right, false);
        if (historyWrite) await grant('jobhistory.view', true);
        const denied = await request('alex', method, path, body);
        assert.equal(denied.status, 403);
        assert.doesNotMatch(await denied.text(), /98765\.43|87654\.32|22345\.67|1990-01-02/);
        const deleted = method === 'DELETE';
        const remaining = deleted ? { 'dept.delete': 'D80', 'job.delete': 'J080', 'emp.delete': 'E-080',
          'jobhistory.delete': '2024-01-02' }[right] : anchor;
        await assertControl(page, control, remaining, false);
        assert.deepEqual(await snapshot(), after);
      } finally {
        await grant(right, false);
        if (historyWrite) await grant('jobhistory.view', false);
        await grant(other, false);
      }
    });
  }

  await t.test('pending reads and mutations respect authorization changes under lock', async () => {
    for (const [right, method, path, body] of [
      ['jobhistory.view', 'GET', history],
      ['emp.edit', 'PUT', hr + '/employees/E-080', { firstName: 'Denied', lastName: 'Profile', gender: 'F', hireDate: '2020-01-02' }],
    ]) {
      await grant(right, true);
      const before = await snapshot();
      const blocker = await pool.connect();
      let pendingRequest;
      try {
        await blocker.query('BEGIN');
        const { rows: [{ pid }] } = await blocker.query('SELECT pg_backend_pid() AS pid');
        await blocker.query('SELECT 1 FROM app_user WHERE user_id=$1 FOR UPDATE', [alex]);
        pendingRequest = request('alex', method, path, body);
        let waiting = false;
        for (let attempt = 0; attempt < 60 && !waiting; attempt++) {
          waiting = (await pool.query('SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [pid])).rowCount > 0;
          if (!waiting) await new Promise((resolve) => setTimeout(resolve, 25));
        }
        assert.equal(waiting, true);
        await blocker.query('UPDATE user_permission SET is_deleted=true WHERE user_id=$1 AND right_code=$2', [alex,right]);
        await blocker.query('COMMIT');
        const denied = await pendingRequest;
        assert.equal(denied.status, 403);
        assert.doesNotMatch(await denied.text(), /98765\.43|87654\.32|1990-01-02/);
        assert.deepEqual(await snapshot(), before);
      } finally {
        await blocker.query('ROLLBACK');
        blocker.release();
        await pendingRequest;
      }
    }
  });

  await t.test('alternate responses, Restore and browser revalidation preserve privacy and integrity', async () => {
    for (const [right] of actions) await grant(right, true);
    assert.equal((await (await request('alex', 'GET', '/api/navigation')).json()).rightCodes.length, 13);
    const before = await snapshot();
    for (const route of [hr + '/departments/D82', hr + '/jobs/J082', hr + '/employees/E-081', history + jobHistoryKey]) {
      assert.equal((await request('alex', 'POST', route + '/restore')).status, 403);
    }
    for (const route of [hr + '/employees', hr + '/employees/E-080', profile, hr + '/departments', hr + '/jobs',
      '/api/dashboard/metrics', '/api/navigation', '/workspace/audit']) {
      assert.doesNotMatch(await (await request('alex', 'GET', route)).text(), /98765\.43|87654\.32|22345\.67|1990-01-02/);
    }
    assert.equal((await request('alex', 'GET', hr + '/employees/E-082')).status, 404);
    assert.equal((await request('alex', 'GET', hr + '/employees/E-082/history')).status, 404);
    const exposure = await pool.query(`WITH RECURSIVE protected(oid) AS (
      SELECT unnest(ARRAY['employee'::regclass::oid,'jobhistory'::regclass::oid,'audit_log'::regclass::oid])
      UNION SELECT r.ev_class FROM protected p JOIN pg_depend d ON d.refobjid=p.oid
        JOIN pg_rewrite r ON d.classid='pg_rewrite'::regclass AND d.objid=r.oid
        JOIN pg_class c ON c.oid=r.ev_class AND c.relkind IN ('v','m') WHERE d.refclassid='pg_class'::regclass
    )
    SELECT r.rolname FROM pg_roles r CROSS JOIN protected p WHERE r.rolname IN ('anon','authenticated')
      AND (has_table_privilege(r.oid,p.oid,'SELECT') OR has_any_column_privilege(r.oid,p.oid,'SELECT'))`);
    assert.equal((await pool.query("SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated')")).rowCount, 2);
    assert.equal(exposure.rowCount, 0);

    if (alexPage) {
      await alexPage.goto(origin + profile);
      await alexPage.getByText('98765.43', { exact: true }).waitFor();
      await alexPage.getByRole('button', { name: 'Edit', exact: true }).click();
      await alexPage.locator('#historyForm [name=salary]').waitFor();
      await alexPage.locator('#historyCancel').click();
      assert.equal(await alexPage.locator('#historyForm [name=salary]').inputValue(), '');
      await alexPage.getByRole('button', { name: 'Edit', exact: true }).click();
      await grant('jobhistory.view', false);
      await alexPage.evaluate(() => window.dispatchEvent(new Event('focus')));
      await alexPage.getByText('Job History access is unavailable.', { exact: true }).waitFor();
      assert.equal(await alexPage.locator('#historyForm [name=salary]').inputValue(), '');
      assert.equal(await alexPage.getByText('98765.43', { exact: true }).count(), 0);
      await alexPage.getByText('Job History and compensation are private.', { exact: false }).waitFor();
      if (evidence) await alexPage.locator('main').screenshot({ path: join(evidence, 'alex-view-revoked.png') });
      await alexPage.goto(origin + pages + '/employees');
      await alexPage.goBack();
      await alexPage.getByText('Job History access is unavailable.', { exact: true }).waitFor();
      assert.doesNotMatch(await alexPage.locator('main').textContent(), /98765\.43|1990-01-02/);
      await alexPage.reload();
      await alexPage.getByText('Job History access is unavailable.', { exact: true }).waitFor();
      await grant('jobhistory.view', true);
      await alexPage.goto(origin + pages + '/employees/E-084');
      await alexPage.getByText('No Job History entries are available.', { exact: true }).waitFor();
      assert.doesNotMatch(await alexPage.locator('main').textContent(), /98765\.43|E-080/);
      await alexPage.goto(origin + profile);
      await alexPage.getByText('98765.43', { exact: true }).waitFor();
      const storage = await alexPage.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
      assert.doesNotMatch(storage, /98765\.43|87654\.32|1990-01-02/);
      await alexPage.locator('#workspaceLogout').click();
      await alexPage.waitForURL((url) => url.pathname === '/');
      await alexPage.goBack().catch(() => {});
      await alexPage.waitForURL((url) => url.pathname === '/login');
      assert.equal(await alexPage.getByText('98765.43', { exact: true }).count(), 0);
    }
    for (const [right] of actions) await grant(right, false);
    assert.equal((await request('alex', 'GET', hr + '/employees/E-080')).status, 403);
    await grant('jobhistory.view', true);
    await pool.query('UPDATE app_user SET blocked=true WHERE user_id=$1', [alex]);
    assert.ok([401,403].includes((await request('alex', 'GET', history)).status));
    assert.ok([401,403].includes((await request('alex', 'DELETE', history + '/J080/2024-01-02')).status));
    assert.deepEqual(await snapshot(), before);
  });
});
