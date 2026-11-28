const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { readSeedConfig, seedTestAccounts } = require('../scripts/seed-test-accounts');
const { authenticate } = require('../src/auth/service');
const { readAuthConfig } = require('../src/auth/config');
const { createApp } = require('../src/create-app');

const password = () => 'Aa1' + randomBytes(24).toString('hex');
const fixture = {
  NODE_ENV: 'test',
  HOPE_TEST_SEED: '1',
  HOPE_TEST_SEED_DATABASE_URL: 'postgresql://fixture@127.0.0.1:55482/hopedb_issue122_test',
  HOPE_TEST_SEED_ALEX_EMAIL: 'alexrivera@hope.com',
  HOPE_TEST_SEED_LISA_PASSWORD: password(),
  HOPE_TEST_SEED_DAVID_PASSWORD: password(),
  HOPE_TEST_SEED_ALEX_PASSWORD: password(),
};

test('seed requires explicit opt-in, a loopback test target and a single Alex identity', () => {
  for (const override of [
    { NODE_ENV: 'production' }, { NODE_ENV: undefined }, { HOPE_TEST_SEED: '0' },
    { HOPE_TEST_SEED_DATABASE_URL: undefined },
    { HOPE_TEST_SEED_DATABASE_URL: 'postgresql://fixture@db.example.test:5432/hopedb_issue122_test' },
    { HOPE_TEST_SEED_DATABASE_URL: 'postgresql://fixture@127.0.0.1:55482/hopedb' },
    { HOPE_TEST_SEED_DATABASE_URL: fixture.HOPE_TEST_SEED_DATABASE_URL + '?host=db.example.test' },
    { HOPE_TEST_SEED_ALEX_EMAIL: undefined }, { HOPE_TEST_SEED_ALEX_EMAIL: 'someone@hope.com' },
    { HOPE_TEST_SEED_ALEX_PASSWORD: undefined }, { HOPE_TEST_SEED_DAVID_PASSWORD: 'weak' },
  ]) assert.throws(() => readSeedConfig({ ...fixture, ...override }));
  assert.deepEqual(readSeedConfig(fixture).accounts.map(({ email, role }) => [email, role]), [
    ['admin@hope.com', 'admin'], ['manager@hope.com', 'admin'], ['alexrivera@hope.com', 'user'],
  ]);
});

test('seed against disposable PostgreSQL rolls back, hashes, authenticates and preserves account state', {
  skip: process.env.HOPE_TEST_SEED_INTEGRATION !== '1' ? 'Requires a fresh migrated hopedb_issue122_test.' : false,
}, async (t) => {
  const env = { ...fixture, HOPE_TEST_SEED_DATABASE_URL: process.env.HOPE_TEST_SEED_DATABASE_URL };
  const { url, accounts } = readSeedConfig(env);
  assert.match(url.pathname, /^\/hopedb_issue122(?:_[a-z0-9]+)?_test$/);
  const pool = new Pool({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  t.after(() => pool.end());
  const emails = accounts.map(({ email }) => email);
  const users = () => pool.query('SELECT * FROM app_user WHERE email = ANY($1) ORDER BY email', [emails]);
  const fingerprint = async (table) => (await pool.query(`SELECT md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t))::text, '')) AS digest FROM ${table} t`)).rows[0].digest;
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM app_user')).rows[0].count, 0);

  await t.test('a failed third insert rolls back both Admins and their audit writes', async () => {
    await pool.query("UPDATE role SET is_deleted = TRUE WHERE role_code = 'user'");
    try {
      const auditBefore = await fingerprint('audit_log');
      await assert.rejects(seedTestAccounts(env), { code: '23514' });
      assert.equal((await users()).rowCount, 0);
      assert.equal(await fingerprint('audit_log'), auditBefore);
    } finally {
      await pool.query("UPDATE role SET is_deleted = FALSE WHERE role_code = 'user'");
    }
  });

  await t.test('a repeated and concurrent seed provisions one identity per address', async () => {
    const outcomes = await Promise.all([seedTestAccounts(env), seedTestAccounts(env)]);
    assert.deepEqual(outcomes.map((result) => result.map(({ result }) => result).join(',')).sort(), [
      'inserted,inserted,inserted', 'preserved,preserved,preserved',
    ]);
    const rows = (await users()).rows;
    assert.equal(rows.length, 3);
    for (const account of accounts) {
      const row = rows.find(({ email }) => email === account.email);
      assert.equal(row.first_name, account.firstName);
      assert.equal(row.last_name, account.lastName);
      assert.equal(row.role, account.role);
      assert.equal(row.status, 'active');
      assert.equal(row.blocked, false);
      assert.equal(bcrypt.getRounds(row.password_hash), 12);
      assert.ok(await bcrypt.compare(account.password, row.password_hash));
      assert.equal((await authenticate(pool, account)).restricted, false);
    }
  });

  await t.test('reruns preserve credentials, blocking, permissions and audit history', async () => {
    const alex = (await users()).rows.find(({ email }) => email === accounts[2].email);
    await pool.query('UPDATE app_user SET blocked = TRUE WHERE user_id = $1', [alex.user_id]);
    await pool.query("INSERT INTO user_permission (user_id, right_code) VALUES ($1, 'customer.add')", [alex.user_id]);
    const tables = ['app_user', 'user_permission', 'audit_log'];
    const before = await Promise.all(tables.map(fingerprint));
    const repeated = await seedTestAccounts({ ...env, HOPE_TEST_SEED_ALEX_PASSWORD: password() });
    assert.ok(repeated.every(({ result }) => result === 'preserved'));
    await assert.rejects(seedTestAccounts({ ...env, HOPE_TEST_SEED_ALEX_EMAIL: 'user@hope.com' }), { code: 'ALEX_ADDRESS_CONFLICT' });
    assert.deepEqual(await Promise.all(tables.map(fingerprint)), before);
    await assert.rejects(authenticate(pool, accounts[2]), { status: 403, code: 'account_blocked' });
  });

  await t.test('seeded Admin can unblock Alex through HTTP and restore sign-in', async () => {
    const origin = 'http://127.0.0.1:3000';
    const authConfig = readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: origin }, 'test');
    const app = createApp({ pool, authConfig });
    const server = app.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const request = (path, method, body, cookie) => fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method, body: JSON.stringify(body),
        headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      });
      const login = ({ email, password }) => request('/api/v1/auth/login', 'POST', { email, password });
      const blocked = await login(accounts[2]);
      assert.equal(blocked.status, 403);
      const manager = await login(accounts[0]);
      assert.equal(manager.status, 200);
      const cookie = manager.headers.getSetCookie()[0].split(';')[0];
      const alex = (await users()).rows.find(({ email }) => email === accounts[2].email);
      const unblocked = await request(`/api/users/${alex.user_id}/blocked`, 'PATCH', { blocked: false }, cookie);
      assert.equal(unblocked.status, 200);
      assert.equal((await login(accounts[2])).status, 200);
    } finally {
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
      await app.locals.closeAuthStore();
    }
  });
});
