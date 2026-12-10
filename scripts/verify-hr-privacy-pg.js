const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { Pool } = require('pg');
const { loadConfig } = require('../src/config/env');

const REQUIRED_ROLES = ['anon', 'authenticated', 'service_role'];
const REQUIRED_FUNCTIONS = ['trg_set_stamp', 'trg_audit_log', 'trg_check_children', 'log_audit_event'];
const REQUIRED_TRIGGERS = [
  ['public.department', 'department_biu_stamp'],
  ['public.department', 'department_aiu_audit'],
  ['public.department', 'department_bu_check'],
  ['public.job', 'job_biu_stamp'],
  ['public.job', 'job_aiu_audit'],
  ['public.job', 'job_bu_check'],
];

async function verifyContract(pool) {
  const rolesRes = await pool.query(
    'SELECT rolname FROM pg_roles WHERE rolname = ANY($1::text[])',
    [REQUIRED_ROLES],
  );
  const foundRoles = new Set(rolesRes.rows.map((r) => r.rolname));
  for (const role of REQUIRED_ROLES) {
    assert.ok(foundRoles.has(role), `Missing required PostgreSQL role: ${role}`);
  }

  const fnRes = await pool.query(
    `SELECT proname FROM pg_proc
     WHERE pronamespace = 'public'::regnamespace
       AND proname = ANY($1::text[])`,
    [REQUIRED_FUNCTIONS],
  );
  const foundFns = new Set(fnRes.rows.map((r) => r.proname));
  for (const fn of REQUIRED_FUNCTIONS) {
    assert.ok(foundFns.has(fn), `Missing required public function: ${fn}`);
  }

  const trgRes = await pool.query(
    `SELECT format('%I.%I', n.nspname, c.relname) AS relname, t.tgname
     FROM pg_trigger t
     JOIN pg_class c ON c.oid = t.tgrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE NOT t.tgisinternal AND t.tgenabled IN ('O', 'R', 'A')`,
  );
  const activeTriggers = new Set(trgRes.rows.map((r) => `${r.relname}:${r.tgname}`));
  for (const [rel, trg] of REQUIRED_TRIGGERS) {
    assert.ok(activeTriggers.has(`${rel}:${trg}`), `Missing or disabled trigger ${trg} on ${rel}`);
  }
}

async function resetTestData(pool) {
  const [approved] = require('../database/seeds/dba05-superadmins.json');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const tbl of [
      'public.employee',
      'public.jobhistory',
      'public.sales',
      'public.salesdetail',
      'public.payment',
      'public.app_user',
      'public.user_permission',
      'public.password_reset_token',
      'public.department',
      'public.job',
    ]) {
      await client.query(`ALTER TABLE ${tbl} DISABLE TRIGGER USER`);
    }
    await client.query('TRUNCATE TABLE public.employee, public.department, public.job CASCADE');
    for (const tbl of [
      'public.employee',
      'public.jobhistory',
      'public.sales',
      'public.salesdetail',
      'public.payment',
      'public.app_user',
      'public.user_permission',
      'public.password_reset_token',
      'public.department',
      'public.job',
    ]) {
      await client.query(`ALTER TABLE ${tbl} ENABLE TRIGGER USER`);
    }
    if (approved && approved.email) {
      await client.query(
        `INSERT INTO public.app_user (
          first_name, last_name, email, password_hash, role, blocked, status, must_change_password, is_deleted, stamp
        ) VALUES ($1, $2, $3, NULL, 'superadmin', false, 'active', true, false, '')
        ON CONFLICT DO NOTHING`,
        [approved.first_name || 'Super', approved.last_name || 'Admin', approved.email],
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function main() {
  const cfg = loadConfig();
  const dbCfg = cfg.database;
  const host = process.env.PGHOST || dbCfg.host || '127.0.0.1';
  const port = Number(process.env.PGPORT || dbCfg.port || 5432);
  const database = process.env.PGDATABASE || dbCfg.database;

  assert.equal(host, '127.0.0.1', 'PGHOST must be 127.0.0.1 for local integration verification');
  assert.match(database, /^hopedb_hr_[a-z0-9]+_test$/, 'PGDATABASE must match hopedb_hr_<id>_test');

  const pool = new Pool({
    host,
    port,
    database,
    user: process.env.PGUSER || dbCfg.user,
    password: process.env.PGPASSWORD || dbCfg.password,
    ssl: false,
    query_timeout: 10000,
    connectionTimeoutMillis: 5000,
  });

  try {
    await verifyContract(pool);
    await resetTestData(pool);
  } finally {
    await pool.end();
  }

  const env = {
    ...process.env,
    PGHOST: host,
    PGPORT: String(port),
    PGDATABASE: database,
    HR_PRIVACY_INTEGRATION: '1',
  };
  if (!env.HR_PRIVACY_PLAYWRIGHT) {
    const pw = resolve('node_modules/playwright');
    const pwc = resolve('node_modules/playwright-core');
    if (existsSync(pw)) env.HR_PRIVACY_PLAYWRIGHT = pw;
    else if (existsSync(pwc)) env.HR_PRIVACY_PLAYWRIGHT = pwc;
  }

  const res = spawnSync(
    process.execPath,
    ['--test', '--test-reporter=spec', 'test/hr-rbac-privacy-postgres.test.js'],
    { stdio: 'inherit', env },
  );
  process.exitCode = res.status ?? 1;
}

main().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
