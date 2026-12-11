const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

const database = 'hopedb_sales_stamp_recovery_test';
const runtimeRole = 'sales_stamp_test_runtime';
const migration = readFileSync(join(__dirname, '../supabase/migrations/20261211083101_sales_family_stamp_contract.sql'), 'utf8');

test('Sales-family stamp recovery on disposable PostgreSQL without Product retirement', {
  skip: process.env.SALES_STAMP_RECOVERY_INTEGRATION !== '1' && 'Requires the dedicated local Sales stamp recovery fixture.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, database);
  const options = { query_timeout: 10000, connectionTimeoutMillis: 5000 };
  const fixture = new Pool(options);
  const runtime = new Pool({ ...options, user: runtimeRole });
  const client = await fixture.connect();
  let server;
  let app;
  t.after(async () => {
    if (server) await new Promise((done) => { server.close(done); server.closeAllConnections(); });
    await app?.locals.closeAuthStore();
    client.release();
    await Promise.all([fixture.end(), runtime.end()]);
  });
  const sql = (text, params) => client.query(text, params);
  const { rows: [identity] } = await sql(`SELECT current_database() AS db, inet_server_addr()='127.0.0.1' AS local,
    current_setting('server_version_num')::int/10000 AS version,
    (SELECT count(*) FROM app_user)+(SELECT count(*) FROM sales)+(SELECT count(*) FROM product) AS fixtures,
    to_regprocedure('public.salesdetail_require_active_product()') IS NULL AS restrictive
  `);
  assert.deepEqual(identity, { db: database, local: true, version: 17, fixtures: '0', restrictive: true });
  assert.deepEqual((await runtime.query(`SELECT current_user AS role, rolsuper
    FROM pg_roles WHERE rolname=current_user`)).rows, [{ role: runtimeRole, rolsuper: false }]);

  // Include view metadata and a table policy in preservation comparisons.
  await sql(`ALTER VIEW v_saleline SET (security_invoker=true);
    COMMENT ON VIEW v_saleline IS 'Synthetic Sales stamp fixture';
    GRANT SELECT ON v_saleline TO sales_stamp_test_runtime WITH GRANT OPTION;
    ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
    CREATE POLICY fixture_sales_read ON sales FOR SELECT TO sales_stamp_test_runtime USING (NOT is_deleted);
    INSERT INTO customer(custno,custname,payterm) VALUES ('C1001','Synthetic customer','COD');
    INSERT INTO employee(empno,firstname,lastname,gender,birthdate,hiredate)
      VALUES ('E1001','Synthetic','Seller','M','1980-01-01','2000-01-01');
    INSERT INTO product(prodcode,description,unit) VALUES ('P10001','Historic price','pc'),('P10002','Extra line','pc');
    INSERT INTO pricehist(prodcode,effdate,unitprice) VALUES
      ('P10001','2025-01-01',13.75),('P10001','2025-03-01',20),('P10002','2025-01-01',5);
    INSERT INTO sales(transno,salesdate,custno,empno) VALUES
      ('T-101','2025-02-01','C1001','E1001'),('T-102','2025-02-01','C1001','E1001');
    INSERT INTO salesdetail(transno,prodcode,quantity) VALUES ('T-101','P10001',2);
    INSERT INTO payment(orno,transno,paydate,amount) VALUES ('R-OLD','T-101','2025-02-01',5);
  `);

  const password = 'Aa1!' + randomBytes(20).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  const longEmail = 'l'.repeat(60) + '@example.test';
  const accounts = {
    staff: ['staff@example.test', 'user'],
    denied: ['denied@example.test', 'user'],
    admin: ['admin@example.test', 'admin'],
    long: [longEmail, 'admin'],
  };
  for (const [name, [email, role]] of Object.entries(accounts)) {
    const { rows: [actor] } = await sql(`INSERT INTO app_user(first_name,last_name,email,password_hash,role,status)
      VALUES ($1,'Fixture',$2,$3,$4,'active') RETURNING user_id`, [name, email, hash, role]);
    if (name === 'staff') await sql(`INSERT INTO user_permission(user_id,right_code)
      SELECT $1,right_code FROM rights_catalogue WHERE module_code IN ('sales','reports')`, [actor.user_id]);
  }
  server = require('node:http').createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  app = createApp({ pool: runtime, authConfig: readAuthConfig({
    APP_ORIGIN: origin, SESSION_SECRET: randomBytes(32).toString('hex'),
  }, 'test') });
  server.on('request', app);
  const cookies = {};
  async function request(actor, method, path, status, body) {
    const response = await fetch(origin + path, {
      method,
      headers: {
        Origin: origin, Accept: 'application/json',
        ...(cookies[actor] ? { Cookie: cookies[actor] } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    assert.ok([status].flat().includes(response.status), method + ' ' + path + ': ' + response.status + ' ' + JSON.stringify(data));
    return { data, status: response.status, cookie: response.headers.getSetCookie()[0]?.split(';')[0] };
  }
  for (const [name, [email]] of Object.entries(accounts)) {
    cookies[name] = (await request(name, 'POST', '/login', 200, { email, password })).cookie;
  }
  const sale = { salesDate: '2025-02-01', custNo: 'C1001', empNo: 'E1001' };
  const details = '/api/sales/T-101/details';
  const receipt = { ORNo: 'R-NEW', transNo: 'T-101', payDate: '2025-02-01', amount: '10.00' };
  const rows = async () => (await sql(`SELECT
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY transno) FROM sales r) AS sales,
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY transno,prodcode) FROM salesdetail r) AS details,
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY orno) FROM payment r) AS payments,
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY prodcode,effdate) FROM pricehist r) AS prices,
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY audit_id) FROM audit_log r) AS audit
  `)).rows[0];
  const metadata = async () => (await sql(`SELECT
    (SELECT jsonb_agg(jsonb_build_array(c.relname,c.relowner,c.reloptions,pg_get_viewdef(c.oid),
      obj_description(c.oid,'pg_class'),
      (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(coalesce(c.relacl,acldefault('r',c.relowner))) a))
      ORDER BY c.relname) FROM pg_class c WHERE c.oid IN ('payment_active'::regclass,'sales_active'::regclass,
      'salesdetail_active'::regclass,'v_saleline'::regclass,'v_sales_balance'::regclass,'v_sales_summary'::regclass)) AS views,
    (SELECT jsonb_agg(jsonb_build_array(relname,relowner,relacl,relrowsecurity,relforcerowsecurity) ORDER BY relname)
      FROM pg_class WHERE oid IN ('sales'::regclass,'salesdetail'::regclass,'payment'::regclass,'product'::regclass)) AS tables,
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY tablename,policyname)
      FROM pg_policies p WHERE tablename IN ('sales','salesdetail','payment')) AS policies,
    (SELECT jsonb_agg(pg_get_triggerdef(oid) ORDER BY tgrelid,tgname) FROM pg_trigger
      WHERE tgrelid IN ('sales'::regclass,'salesdetail'::regclass,'payment'::regclass,'product'::regclass)
        AND NOT tgisinternal AND (tgrelid='product'::regclass OR tgname NOT LIKE '%_biu_stamp')) AS triggers
  `)).rows[0];
  const initial = await rows();
  const originalMetadata = await metadata();

  await t.test('legacy profile reproduces all three API failures with a non-superuser runtime', async () => {
    for (const [actor, method, path, body, error] of [
      ['staff', 'POST', '/api/sales', sale, 'sales_audit_unavailable'],
      ['staff', 'POST', details, { prodCode: 'P10002', quantity: 1 }, 'salesdetail_audit_unavailable'],
      ['admin', 'POST', '/api/payments', receipt, 'payment_audit_unavailable'],
    ]) {
      assert.equal((await request(actor, method, path, 503, body)).data.error, error);
    }
    assert.deepEqual(await rows(), initial);
  });

  await t.test('unexpected profiles and dependent views leave data and schema unchanged', async () => {
    // An independently created function with the intended name is not an approved profile.
    await sql(`CREATE FUNCTION public.sales_family_set_stamp() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$`);
    await assert.rejects(sql(migration), /Mixed or unexpected Sales stamp profile/);
    await sql('ROLLBACK; DROP FUNCTION public.sales_family_set_stamp()');
    await sql('CREATE VIEW public.unexpected_sales_stamp_view AS SELECT * FROM public.v_sales_balance');
    await assert.rejects(sql(migration), /Unexpected Sales stamp view dependency inventory/);
    await sql('ROLLBACK; DROP VIEW public.unexpected_sales_stamp_view RESTRICT');
    assert.deepEqual(await rows(), initial);
    assert.deepEqual(await metadata(), originalMetadata);
  });

  await t.test('DDL failure after view drops rolls back the recovery transaction', async () => {
    await sql(`CREATE FUNCTION fixture_reject_sales_alter() RETURNS event_trigger
      LANGUAGE plpgsql AS $$ BEGIN
        IF to_regclass('public.v_saleline') IS NULL THEN RAISE EXCEPTION 'fixture late DDL failure'; END IF;
      END $$;
      CREATE EVENT TRIGGER fixture_reject_sales_alter ON ddl_command_end
        WHEN TAG IN ('ALTER TABLE') EXECUTE FUNCTION fixture_reject_sales_alter()`);
    try {
      await assert.rejects(sql(migration), /fixture late DDL failure/);
    } finally {
      await sql('ROLLBACK; DROP EVENT TRIGGER fixture_reject_sales_alter; DROP FUNCTION fixture_reject_sales_alter()');
    }
    assert.deepEqual(await rows(), initial);
    assert.deepEqual(await metadata(), originalMetadata);
  });

  await t.test('upgrade and reapplication preserve data, ACLs, RLS, audit triggers and view metadata', async () => {
    await sql(migration);
    const stamps = await sql(`SELECT c.relname,format_type(a.atttypid,a.atttypmod) AS type,p.proname AS trigger_function
      FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='stamp'
      JOIN pg_trigger t ON t.tgrelid=c.oid AND t.tgname=c.relname||'_biu_stamp' AND t.tgenabled='O'
      JOIN pg_proc p ON p.oid=t.tgfoid WHERE c.oid IN ('sales'::regclass,'salesdetail'::regclass,'payment'::regclass)
      ORDER BY c.relname`);
    assert.deepEqual(stamps.rows, ['payment','sales','salesdetail'].map((relname) => ({
      relname, type: 'text', trigger_function: 'sales_family_set_stamp',
    })));
    const viewIdentity = () => sql("SELECT 'v_saleline'::regclass::oid AS id");
    const before = (await viewIdentity()).rows;
    await sql(migration);
    assert.deepEqual((await viewIdentity()).rows, before);
    assert.deepEqual(await rows(), initial);
    assert.deepEqual(await metadata(), originalMetadata);
  });

  async function audit(table, key, actor, expected) {
    const { rows: events } = await sql(`SELECT action,new_values->>'stamp' AS stamp FROM audit_log
      WHERE table_name=$1 AND record_key=$2 AND action_by=$3 ORDER BY audit_id`, [table, key, accounts[actor][0]]);
    assert.deepEqual(events.map(({ action }) => action), expected.map(([action]) => action));
    for (let i = 0; i < expected.length; i += 1) {
      const prefix = expected[i][1] + ' ' + accounts[actor][0] + ' ';
      assert.ok(events[i].stamp.startsWith(prefix));
      assert.match(events[i].stamp.slice(prefix.length), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/);
    }
  }

  await t.test('exact rights, lifecycle stamps and one audit event per authorized write', async () => {
    for (const [method, path, body] of [
      ['POST', '/api/sales', sale], ['PUT', '/api/sales/T-102', { salesDate: '2025-02-02' }],
      ['DELETE', '/api/sales/T-102'], ['POST', details, { prodCode: 'P10002', quantity: 1 }],
      ['PUT', details + '/P10001', { quantity: 3 }], ['DELETE', details + '/P10001'],
    ]) await request('denied', method, path, 403, body);
    await request('staff', 'POST', '/api/payments', 403, receipt);
    assert.deepEqual(await rows(), initial);

    const created = (await request('staff', 'POST', '/api/sales', 201, sale)).data.sale.transNo;
    const path = '/api/sales/' + created;
    await request('staff', 'PUT', path, 200, { salesDate: '2025-02-02' });
    await request('staff', 'PUT', path, 200, { salesDate: '2025-02-02' });
    await request('staff', 'DELETE', path, 200);
    await request('staff', 'POST', path + '/restore', 403, {});
    await request('admin', 'POST', path + '/restore', 200, {});
    await audit('sales', created, 'staff', [['ADD','CREATED'], ['EDIT','EDITED'], ['DELETE','DELETED']]);
    await audit('sales', created, 'admin', [['RESTORE','RESTORED']]);

    const longSale = (await request('long', 'POST', '/api/sales', 201, sale)).data.sale;
    assert.ok(longSale.stamp.length > 60);
    await audit('sales', longSale.transNo, 'long', [['ADD','CREATED']]);

    await request('staff', 'POST', details, 201, { prodCode: 'P10002', quantity: 1 });
    await request('staff', 'PUT', details + '/P10002', 200, { quantity: 2 });
    await request('staff', 'DELETE', details + '/P10002', 200);
    await audit('salesdetail', 'T-101|P10002', 'staff', [['ADD','CREATED'], ['EDIT','EDITED'], ['DELETE','DELETED']]);
    const beforeProtectedDelete = await rows();
    const blocked = await request('staff', 'DELETE', '/api/sales/T-101', 503);
    assert.equal(blocked.data.error, 'sales_lifecycle_unavailable');
    assert.deepEqual(await rows(), beforeProtectedDelete);
    await request('admin', 'POST', '/api/payments', 201, receipt);
    await audit('payment', receipt.ORNo, 'admin', [['ADD','CREATED']]);
  });

  await t.test('historical pricing, balances and reports reconcile after authorized writes', async () => {
    const detail = (await request('staff', 'GET', details, 200)).data;
    assert.deepEqual(detail.details.map(({ prodCode, unitPrice, lineTotal }) => [prodCode, unitPrice, lineTotal]),
      [['P10001','13.75','27.50']]);
    const balance = (await request('staff', 'GET', '/api/sales/T-101/balance', 200)).data;
    assert.deepEqual([balance.totalAmount, balance.paidAmount, balance.balance], ['27.50','15.00','12.50']);
    for (const kind of ['customers','products','sales']) {
      const report = await request('staff', 'GET', '/api/reports/top-' + kind + '?fromDate=2025-02-01&toDate=2025-02-02', 200);
      assert.equal(report.data.grandTotalSales, '27.50');
    }
    const master = await request('staff', 'GET', '/api/reports/product-master', 200);
    assert.equal(master.data.rows.find((r) => r.prodCode === 'P10001').unitPrice, '20.00');
  });

  await t.test('concurrent receipts cannot overpay the historical sale', async () => {
    const keys = ['R-RACE1','R-RACE2'];
    const results = await Promise.all(keys.map((ORNo) => request('admin', 'POST', '/api/payments', [201,422], { ...receipt, ORNo })));
    assert.deepEqual(results.map((r) => r.status).sort(), [201,422]);
    for (let i = 0; i < keys.length; i += 1) {
      await audit('payment', keys[i], 'admin', results[i].status === 201 ? [['ADD','CREATED']] : []);
    }
    const { data } = await request('staff', 'GET', '/api/sales/T-101/balance', 200);
    assert.equal(data.balance, '2.50');
  });

  await t.test('audit-write failure rolls back Sales, Sales Detail and Payment', async () => {
    const before = await rows();
    await sql('REVOKE INSERT ON public.audit_log FROM sales_stamp_test_runtime');
    try {
      assert.equal((await runtime.query("SELECT has_table_privilege(current_user,'public.audit_log','INSERT') AS allowed")).rows[0].allowed, false);
      await request('staff', 'POST', '/api/sales', 503, sale);
      await request('staff', 'PUT', details + '/P10001', 503, { quantity: 4 });
      await request('admin', 'POST', '/api/payments', 503, { ...receipt, ORNo: 'R-FAIL', amount: '1.00' });
      assert.deepEqual(await rows(), before);
    } finally {
      await sql('GRANT INSERT ON public.audit_log TO sales_stamp_test_runtime');
    }
  });
});
