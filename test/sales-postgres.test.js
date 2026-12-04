const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { test } = require('node:test');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

test('Sales Header API against disposable PostgreSQL', {
  skip: process.env.SALES_INTEGRATION !== '1' && 'Requires a disposable local hopedb_sales_header_test database.',
}, async (t) => {
  const host = process.env.PGHOST;
  assert.ok(host === '127.0.0.1' || host?.startsWith('/'));
  assert.equal(process.env.PGDATABASE, 'hopedb_sales_header_test');
  const options = { host, database: process.env.PGDATABASE, connectionTimeoutMillis: 5000, query_timeout: 10000 };
  const fixture = new Pool(options);
  const runtimeUser = process.env.SALES_INTEGRATION_RUNTIME;
  const pool = runtimeUser ? new Pool({ ...options, user: runtimeUser }) : fixture;
  const config = readAuthConfig({
    SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: 'http://localhost:3000',
  }, 'test');
  const app = createApp({ pool, authConfig: config, securityLogger: { warn() {} } });
  const server = createServer(app);
  t.after(async () => {
    if (server.listening) await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await app.locals.closeAuthStore();
    if (pool !== fixture) await pool.end();
    await fixture.end();
  });
  const serverIdentity = (await fixture.query(`
    SELECT current_database() AS db, inet_server_addr()::text AS address,
           current_setting('session_replication_role') AS replication_mode
  `)).rows[0];
  assert.equal(serverIdentity.db, 'hopedb_sales_header_test');
  assert.ok([null, '127.0.0.1/32', '127.0.0.1'].includes(serverIdentity.address));
  assert.equal(serverIdentity.replication_mode, 'origin');
  for (const table of ['customer', 'employee', 'sales', 'salesdetail', 'pricehist', 'app_user']) {
    assert.equal((await fixture.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n, 0, table);
  }
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const base = `http://127.0.0.1:${server.address().port}`;
  const password = 'Aa1' + randomBytes(16).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  const actors = {};
  const request = (path, who, options = {}) => fetch(base + path, {
    redirect: 'manual',
    ...options,
    headers: {
      Accept: 'application/json', Origin: config.origin,
      ...(actors[who]?.cookie ? { Cookie: actors[who].cookie } : {}),
      ...options.headers,
    },
  });
  const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  for (const [who, role, rights] of [
    ['admin', 'admin', []],
    ['superadmin', 'superadmin', []],
    ['creator', 'user', ['sale.add', 'saledetail.view']],
    ['viewer', 'user', ['saledetail.view']],
    ['none', 'user', ['customer.add']],
  ]) {
    const email = who === 'admin' ? `${'a'.repeat(63)}@example.test` : `${who}@example.test`;
    const { rows: [actor] } = await fixture.query(`
      INSERT INTO app_user (first_name, last_name, email, password_hash, role, status)
      VALUES ('Sales', 'Fixture', $1, $2, $3, 'active') RETURNING user_id
    `, [email, hash, role]);
    for (const right of rights) {
      await fixture.query('INSERT INTO user_permission (user_id, right_code) VALUES ($1, $2)', [actor.user_id, right]);
    }
    const login = await request('/login', who, json({ email, password }));
    assert.equal(login.status, 200, await login.text());
    actors[who] = { ...actor, email, cookie: login.headers.getSetCookie()[0].split(';')[0] };
  }

  const sales = '/api/sales';
  const customers = sales + '/lookups/customers';
  const employees = sales + '/lookups/employees';
  const payload = { salesDate: '2024-02-29', custNo: 'C0001', empNo: 'E0001' };
  const create = (who = 'creator', body = payload) => request(sales, who, json(body));
  const response = async (reply, status) => {
    const data = await reply.json();
    assert.equal(reply.status, status, JSON.stringify(data));
    return data;
  };
  const list = async (query = '', who = 'admin') => response(await request(sales + query, who), 200);
  const counts = async () => (await fixture.query(`
    SELECT (SELECT count(*)::int FROM sales) AS sales,
           (SELECT count(*)::int FROM audit_log WHERE table_name='sales') AS audit
  `)).rows[0];

  await t.test('requires session, Sales module access and the exact create right', async () => {
    for (const path of [sales, customers, employees]) {
      await response(await request(path), 401);
      await response(await request(path, 'none'), 403);
    }
    await response(await create('anonymous'), 401);
    await response(await create('none'), 403);
    await response(await create('viewer'), 403);
    assert.deepEqual((await list('', 'viewer')).sales, []);
    assert.equal((await request(sales, 'viewer')).headers.get('cache-control'), 'no-store');
  });

  await t.test('empty lookups succeed; populated lookups expose only active IDs and names', async () => {
    assert.deepEqual(await response(await request(customers, 'viewer'), 200), { customers: [] });
    assert.deepEqual(await response(await request(employees, 'viewer'), 200), { employees: [] });
    await fixture.query(`
      INSERT INTO customer(custno, custname, address, payterm, is_deleted)
      VALUES ('C0001','North_Star Trading','Private address','COD',false),
             ('C0002','Inactive Customer','Private address','COD',true);
      INSERT INTO employee(empno, firstname, lastname, gender, birthdate, hiredate, is_deleted)
      VALUES ('E0001','Ana','Reyes','F','1980-01-01','2001-01-01',false),
             ('E0002','Inactive','Employee','M','1980-01-01','2001-01-01',true);
    `);
    assert.deepEqual(await response(await request(customers, 'viewer'), 200), {
      customers: [{ custNo: 'C0001', customerName: 'North_Star Trading' }],
    });
    assert.deepEqual(await response(await request(employees, 'viewer'), 200), {
      employees: [{ empNo: 'E0001', employeeName: 'Ana Reyes' }],
    });
  });

  await t.test('rejects invalid JSON, invalid dates, unsupported fields and ineligible references without writes', async () => {
    for (const body of [
      {}, [], { ...payload, salesDate: undefined }, { ...payload, salesDate: '2023-02-29' },
      { ...payload, salesDate: '2024-02-29T00:00:00Z' }, { ...payload, custNo: '' },
      { ...payload, empNo: undefined }, { ...payload, empNo: 'E1000000' },
      { ...payload, transNo: 'T-999' }, { ...payload, status: 'inactive' },
      { ...payload, stamp: 'FORGED' }, { ...payload, is_deleted: true }, { ...payload, total: '1000.00' },
    ]) {
      assert.equal((await response(await create('creator', body), 400)).error, 'validation_error');
    }
    await response(await request(sales, 'creator', { ...json(payload), body: '{' }), 400);
    await response(await request(sales, 'creator', { ...json(payload), headers: { Origin: 'http://other.test' } }), 403);
    await response(await request(sales, 'creator', { method: 'POST', body: 'plain' }), 415);
    for (const custNo of ['C0002', 'C9999']) {
      assert.equal((await response(await create('creator', { ...payload, custNo }), 422)).error, 'active_customer_required');
    }
    for (const empNo of ['E0002', 'E9999']) {
      assert.equal((await response(await create('creator', { ...payload, empNo }), 422)).error, 'active_employee_required');
    }
    assert.deepEqual(await counts(), { sales: 0, audit: 0 });
    await response(await request(sales + '/T-001', 'admin', { ...json({ transNo: 'T-005' }), method: 'PUT' }), 404);
  });

  await t.test('legacy Sales stamp fails closed and rolls back the header and trigger audit', async () => {
    const result = await response(await create(), 503);
    assert.equal(result.error, 'sales_audit_unavailable');
    assert.deepEqual(await counts(), { sales: 0, audit: 0 });
  });

  // Demonstrate the minimum DBA contract on this disposable database only.
  // The generic Product stamp behavior is already approved for Product writes.
  await fixture.query(`
    DROP VIEW public.sales_active;
    ALTER TABLE public.sales ALTER COLUMN stamp TYPE text;
    CREATE VIEW public.sales_active AS SELECT transno, salesdate, custno, empno, is_deleted, stamp
      FROM public.sales WHERE NOT is_deleted;
    CREATE OR REPLACE TRIGGER sales_biu_stamp BEFORE INSERT OR UPDATE ON public.sales
      FOR EACH ROW EXECUTE FUNCTION public.product_set_stamp();
  `);

  await t.test('generates sequential IDs, persists the full actor stamp and audits once', async () => {
    const { sale } = await response(await create('admin'), 201);
    assert.equal(sale.transNo, 'T-001');
    assert.equal(sale.salesDate, payload.salesDate);
    assert.equal(sale.custNo, payload.custNo);
    assert.equal(sale.empNo, payload.empNo);
    assert.equal(sale.customerName, 'North_Star Trading');
    assert.equal(sale.employeeName, 'Ana Reyes');
    assert.equal(sale.total, '0.00');
    assert.equal(sale.status, 'active');
    assert.ok(sale.stamp.startsWith('CREATED ' + actors.admin.email + ' '));
    assert.match(sale.stamp, /\d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/);
    const { rows } = await fixture.query(`
      SELECT a.action, a.record_key, a.action_by, a.new_values->>'stamp' AS stamp
      FROM audit_log a WHERE a.table_name='sales'
    `);
    assert.deepEqual(rows, [{ action: 'ADD', record_key: 'T-001', action_by: actors.admin.email, stamp: sale.stamp }]);
    const second = (await response(await create(), 201)).sale;
    assert.equal(second.transNo, 'T-002');
    assert.equal(second.total, '0.00');
    assert.equal(Object.hasOwn(second, 'status'), false);
    assert.equal(Object.hasOwn(second, 'stamp'), false);
  });

  await t.test('12 simultaneous requests commit distinct consecutive numbers and one audit each', async () => {
    const expected = Array.from({ length: 12 }, (_, i) => 'T-' + String(i + 3).padStart(3, '0'));
    const created = await Promise.all(Array.from({ length: 12 }, async () => {
      const { sale } = await response(await create(), 201);
      return sale.transNo;
    }));
    assert.deepEqual(created.sort(), expected);
    assert.deepEqual(await counts(), { sales: 14, audit: 14 });
  });

  await t.test('a missing audit writer or database failure leaves no partial header or audit', async () => {
    const before = await counts();
    await fixture.query('ALTER TABLE public.sales DISABLE TRIGGER sales_aiu_audit');
    try {
      assert.equal((await response(await create(), 503)).error, 'sales_audit_unavailable');
      assert.deepEqual(await counts(), before);
    } finally {
      await fixture.query('ALTER TABLE public.sales ENABLE TRIGGER sales_aiu_audit');
    }

    await fixture.query(`
      CREATE FUNCTION public.reject_sales_fixture() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'Simulated failure after audit'; END $$;
      CREATE TRIGGER sales_zz_test_reject AFTER INSERT ON public.sales
      FOR EACH ROW EXECUTE FUNCTION public.reject_sales_fixture();
    `);
    try {
      await response(await create(), 503);
      assert.deepEqual(await counts(), before);
    } finally {
      await fixture.query('DROP TRIGGER sales_zz_test_reject ON public.sales');
    }
    assert.equal((await response(await create(), 201)).sale.transNo, 'T-015');
  });

  await t.test('historical totals use one active price per detail and exclude retired detail rows', async () => {
    await fixture.query(`
      INSERT INTO product(prodcode, description, unit) VALUES
      ('PROD01','First Product','pc'), ('PROD02','Second Product','pc'), ('PROD03','Third Product','pc');
      INSERT INTO pricehist(prodcode, effdate, unitprice, is_deleted) VALUES
      ('PROD01','2024-01-01',1.25,false), ('PROD01','2024-02-28',90.00,true),
      ('PROD01','2024-02-29',2.25,false), ('PROD01','2024-03-01',15.00,false),
      ('PROD02','2024-02-01',3.00,false), ('PROD03','2024-02-01',200.00,false);
      INSERT INTO salesdetail(transno, prodcode, quantity, is_deleted) VALUES
      ('T-001','PROD01',2.50,false), ('T-001','PROD02',2,false), ('T-001','PROD03',99,true);
      INSERT INTO sales(transno, salesdate, custno, empno, is_deleted) VALUES
      ('TR000999','2024-02-28','C0001','E0001',false),
      ('T-999','2024-02-29','C0001','E0001',true),
      ('UNPRICED','2023-01-01','C0001','E0001',false);
      INSERT INTO salesdetail(transno, prodcode, quantity, is_deleted) VALUES
      ('TR000999','PROD01',2,false), ('TR000999','PROD02',2,false),
      ('T-999','PROD02',2,false), ('UNPRICED','PROD02',2,false);
    `);
    assert.equal((await list('?search=t-001')).sales[0].total, '11.63');
    assert.equal((await list('?search=TR000999')).sales[0].total, '8.50');
    assert.equal((await list('?search=unpriced')).sales[0].total, null);
    assert.equal((await list('?search=t-002')).sales[0].total, '0.00');
    assert.equal((await list('?status=inactive&search=t-999')).sales[0].total, '0.00');
    assert.equal((await response(await create('superadmin'), 201)).sale.transNo, 'T-1000');
  });

  await t.test('case-insensitive search, stable pages and server-enforced visibility for each role', async () => {
    const ids = (data) => data.sales.map((sale) => sale.transNo);
    for (const query of ['?search=nOrTh_sTaR', '?search=AnA%20ReYeS', '?search=_']) {
      assert.ok(ids(await list(query)).includes('T-001'));
    }
    assert.deepEqual(ids(await list('?search=t-001')), ['T-001']);
    assert.deepEqual(ids(await list('?search=%25')), []);
    for (const who of ['admin', 'superadmin']) {
      const active = await list('?status=Active', who);
      const inactive = await list('?status=Inactive', who);
      const all = await list('?status=All', who);
      assert.deepEqual(ids(inactive), ['T-999']);
      assert.ok(active.sales.every((sale) => sale.status === 'active' && Object.hasOwn(sale, 'stamp')));
      assert.equal(inactive.sales[0].status, 'inactive');
      assert.equal(all.sales.length, active.sales.length + 1);
      const first = await list('?status=all&limit=2', who);
      const next = await list('?status=all&limit=2&offset=2', who);
      assert.deepEqual([...ids(first), ...ids(next)], ids(all).slice(0, 4));
      assert.deepEqual(first.pagination, { limit: 2, offset: 0, hasMore: true });
      assert.equal((await list('?offset=100', who)).pagination.hasMore, false);
    }
    for (const status of ['active', 'inactive', 'all']) {
      const visible = await list('?status=' + status, 'viewer');
      assert.equal(visible.filter.status, 'active');
      assert.deepEqual(ids(visible), ids(await list('?status=active')));
      for (const sale of visible.sales) {
        assert.equal(Object.hasOwn(sale, 'status'), false);
        assert.equal(Object.hasOwn(sale, 'stamp'), false);
      }
    }
    assert.deepEqual(ids(await list('?search=t-999&status=all', 'viewer')), []);
    for (const query of ['?status=all&role=admin', '?status=all&status=active', '?search=x&search=y',
      '?limit=0', '?limit=101', '?offset=-1', '?status=unknown']) {
      await response(await request(sales + query, 'viewer'), 400);
    }
  });

  await t.test('rights revocation and blocking take effect on the existing session', async () => {
    const creator = actors.creator.user_id;
    await fixture.query("UPDATE user_permission SET is_deleted=true WHERE user_id=$1 AND right_code='sale.add'", [creator]);
    await response(await create(), 403);
    await response(await request(sales, 'creator'), 200);
    await fixture.query('UPDATE user_permission SET is_deleted=true WHERE user_id=$1', [creator]);
    for (const path of [sales, customers, employees]) await response(await request(path, 'creator'), 403);
    await fixture.query('UPDATE app_user SET blocked=true WHERE user_id=$1', [actors.viewer.user_id]);
    await response(await request(sales, 'viewer'), 403);
  });
});
