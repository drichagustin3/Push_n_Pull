const bcrypt = require('bcrypt');
const { createPool } = require('../src/db/pool');
const { isStrongPassword } = require('../src/security/password');

const alexAddresses = ['alexrivera@hope.com', 'user@hope.com'];
class SeedConfigurationError extends Error {}
class SeedConflictError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function readSeedConfig(env) {
  if (!['development', 'test'].includes(env.NODE_ENV) || env.HOPE_TEST_SEED !== '1') {
    throw new SeedConfigurationError('Set NODE_ENV to development or test and HOPE_TEST_SEED=1 to opt in.');
  }
  let url;
  try { url = new URL(env.HOPE_TEST_SEED_DATABASE_URL); } catch {
    throw new SeedConfigurationError('Set HOPE_TEST_SEED_DATABASE_URL to your disposable local test database.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !['127.0.0.1', '[::1]'].includes(url.hostname) || !Number(url.port) || !url.username ||
      !/^\/hopedb_[a-z0-9_]*test$/.test(url.pathname) || url.search || url.hash) {
    throw new SeedConfigurationError('Use a loopback PostgreSQL URL with an explicit port and a hopedb_*test database.');
  }
  if (!alexAddresses.includes(env.HOPE_TEST_SEED_ALEX_EMAIL)) {
    throw new SeedConfigurationError('Set HOPE_TEST_SEED_ALEX_EMAIL to the confirmed Alex Rivera address.');
  }
  const accounts = [
    ['Lisa', 'Park', 'admin@hope.com', 'admin', 'HOPE_TEST_SEED_LISA_PASSWORD'],
    ['David', 'Kim', 'manager@hope.com', 'admin', 'HOPE_TEST_SEED_DAVID_PASSWORD'],
    ['Alex', 'Rivera', env.HOPE_TEST_SEED_ALEX_EMAIL, 'user', 'HOPE_TEST_SEED_ALEX_PASSWORD'],
  ].map(([firstName, lastName, email, role, key]) => {
    if (!isStrongPassword(env[key])) throw new SeedConfigurationError(`${key} must meet the application password policy.`);
    return { firstName, lastName, email, role, password: env[key] };
  });
  return { url, accounts };
}

async function seedTestAccounts(env) {
  const { url, accounts } = readSeedConfig(env);
  const alternate = alexAddresses.find((email) => email !== accounts[2].email);
  const pool = createPool({
    host: url.hostname.replace(/^\[|\]$/g, ''),
    port: Number(url.port),
    database: url.pathname.slice(1),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: false,
    connectionTimeoutMillis: 5000,
  });
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '5s'");
    // Freeze account writes while checking both Alex addresses and the expected identities.
    // A unique constraint on email alone cannot protect the alternate address.
    await client.query('LOCK TABLE public.app_user IN SHARE ROW EXCLUSIVE MODE');
    const existing = await client.query(`
      SELECT email, first_name, last_name, role, status, blocked, is_deleted,
             password_hash, must_change_password
      FROM public.app_user WHERE email = ANY($1)
    `, [[...accounts.map(({ email }) => email), alternate]]);
    const byEmail = new Map(existing.rows.map((row) => [row.email, row]));
    if (byEmail.has(alternate)) {
      throw new SeedConflictError('ALEX_ADDRESS_CONFLICT', 'The alternate Alex Rivera address already exists. Confirm the identity before seeding.');
    }
    for (const { firstName, lastName, email, role } of accounts) {
      const row = byEmail.get(email);
      if (!row) continue;
      const conflicts = [];
      if (row.first_name !== firstName || row.last_name !== lastName) conflicts.push('name');
      if (row.role !== role) conflicts.push('role');
      if (conflicts.length) {
        throw new SeedConflictError('ACCOUNT_CONFLICT', `${email} has a conflicting ${conflicts.join(' and ')}. Seed canceled.`);
      }
    }
    const results = [];
    for (const { firstName, lastName, email, role, password } of accounts) {
      const row = byEmail.get(email);
      if (row) {
        const reasons = [];
        if (row.is_deleted) reasons.push('deleted');
        if (row.blocked) reasons.push('blocked');
        if (row.status !== 'active') reasons.push(`status is ${row.status}`);
        if (!row.password_hash) reasons.push('passwordless');
        if (row.must_change_password) reasons.push('password setup required');
        if (!reasons.length && !(await bcrypt.compare(password, row.password_hash))) {
          reasons.push('supplied password does not match existing credentials');
        }
        results.push(reasons.length ? { email, result: 'preserved_unavailable', reasons } : { email, result: 'preserved' });
        continue;
      }
      const hash = await bcrypt.hash(password, 12);
      await client.query(`
        INSERT INTO public.app_user (first_name, last_name, email, role, status, password_hash)
        VALUES ($1, $2, $3, $4, 'active', $5)
      `, [firstName, lastName, email, role, hash]);
      results.push({ email, result: 'inserted' });
    }
    await client.query('COMMIT');
    return results;
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client?.release();
    await pool.end();
  }
}

if (require.main === module) {
  seedTestAccounts(process.env).then((results) => {
    for (const { email, result, reasons } of results) {
      if (reasons) {
        console.error(email, result, reasons.join(', '));
        process.exitCode = 1;
      } else console.log(email, result);
    }
  }).catch((error) => {
    if (error instanceof SeedConfigurationError || error instanceof SeedConflictError) console.error(error.message);
    else console.error('Test seed failed. Check the local database connection and migrations.');
    process.exitCode = 1;
  });
}

module.exports = { readSeedConfig, seedTestAccounts };
