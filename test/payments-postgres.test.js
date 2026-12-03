const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

test('Payments HTTP API on disposable PostgreSQL', {
  skip: process.env.PAYMENTS_INTEGRATION !== '1' && 'Requires a disposable local hopedb_payments_test database.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, 'hopedb_payments_test');
  const options = { query_timeout: 10000, connectionTimeoutMillis: 5000 };
  const fixture = new Pool(options);
  const runtimeUser = process.env.PAYMENTS_INTEGRATION_RUNTIME;
  const pool = runtimeUser ? new Pool({ ...options, user: runtimeUser }) : fixture;
  const config = readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: 'http://localhost:3000' }, 'test');
  const app = createApp({ pool, authConfig: config });
  let server;
  t.after(async () => {
    if (server) await new Promise((done) => { server.close(done); server.closeAllConnections(); });
    await app.locals.closeAuthStore();
    if (pool !== fixture) await pool.end();
    await fixture.end();
  });
  const { rows: [identity] } = await fixture.query(`
    SELECT current_database() AS db, inet_server_addr() = inet '127.0.0.1' AS local,
      inet_server_port() AS port, to_regprocedure('public.salesdetail_require_active_product()') IS NOT NULL AS retirement,
      (SELECT count(*) FROM app_user) + (SELECT count(*) FROM payment) + (SELECT count(*) FROM sales) AS fixtures
  `);
  assert.deepEqual(identity, { db: 'hopedb_payments_test', local: true, port: Number(process.env.PGPORT), retirement: true, fixtures: '0' });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  const actors = {};
  const request = async (path, statuses, who = 'admin', method = 'GET', body, headers = {}) => {
    const res = await fetch(url + path, {
      method, headers: {
        Accept: 'application/json', Origin: config.origin,
        ...(actors[who]?.cookie ? { Cookie: actors[who].cookie } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers,
      }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await res.json();
    assert.ok([statuses].flat().includes(res.status), `${method} ${path} returned ${res.status} ${JSON.stringify(data)}`);
    return { data, status: res.status, cookie: res.headers.getSetCookie()[0]?.split(';')[0], cache: res.headers.get('cache-control') };
  };
  const password = 'Aa1' + randomBytes(16).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  for (const [name, role, right] of [
    ['admin', 'admin'], ['super', 'superadmin'], ['viewer', 'user', 'saledetail.view'],
    ['creator', 'user', 'sale.add'], ['none', 'user', 'customer.add'],
  ]) {
    const email = name === 'super' ? `${'s'.repeat(50)}@example.test` : `${name}@example.test`;
    const { rows: [actor] } = await fixture.query(`
      INSERT INTO app_user(first_name,last_name,email,password_hash,role,status)
      VALUES ('Payments','Fixture',$1,$2,$3,'active') RETURNING user_id
    `, [email, hash, role]);
    if (right) await fixture.query('INSERT INTO user_permission(user_id,right_code) VALUES ($1,$2)', [actor.user_id, right]);
    actors[name] = { id: actor.user_id, email, cookie: (await request('/login', 200, name, 'POST', { email, password })).cookie };
  }
  await fixture.query(`
    INSERT INTO customer(custno,custname,payterm) VALUES ('C0001','Fixture','COD');
    INSERT INTO employee(empno,firstname,lastname,gender,birthdate,hiredate)
    VALUES ('E0001','Fixture','Seller','F','1980-01-01','2001-01-01');
    INSERT INTO product(prodcode,description,unit) VALUES
      ('PX001','Historical','pc'),('PX002','Unpriced','pc'),('PX003','Inactive line','pc');
    INSERT INTO pricehist(prodcode,effdate,unitprice) VALUES
      ('PX001','2024-01-01',50.05),('PX001','2024-02-01',999.00),('PX003','2024-01-01',750.00);
    INSERT INTO sales(transno,salesdate,custno,empno,is_deleted)
    SELECT transno,'2024-01-25','C0001','E0001',transno='T-006'
    FROM unnest(ARRAY['T-001','T-002','T-003','T-004','T-005','T-006','T-007']) transno;
    INSERT INTO salesdetail(transno,prodcode,quantity,is_deleted) VALUES
      ('T-001','PX001',2,false),('T-001','PX003',5,true),('T-002','PX001',2,false),
      ('T-003','PX001',2,false),('T-004','PX002',1,false),('T-007','PX001',2,false);
    UPDATE product SET is_deleted=true WHERE prodcode='PX001';
  `);

  const receipt = { ORNo: 'R-001', transNo: 'T-001', payDate: '2024-02-29', amount: '30.04' };
  const post = (status, body = receipt, who = 'admin') => request('/api/payments', status, who, 'POST', body);
  const ledger = (transNo = 'T-001', status = 200, who = 'admin') => request('/api/sales/' + transNo + '/payments', status, who);
  const totals = ({ transactionTotal, totalPaid, remainingBalance }) => [transactionTotal, totalPaid, remainingBalance];
  const counts = async () => (await fixture.query(`
    SELECT (SELECT count(*) FROM payment) AS payments,
           (SELECT count(*) FROM audit_log WHERE table_name='payment') AS audit
  `)).rows[0];

  await t.test('enforces session, record role, view right and safe input boundaries', async () => {
    await post(401, receipt, 'anonymous');
    for (const who of ['viewer', 'creator', 'none']) await post(403, receipt, who);
    await ledger('T-001', 401, 'anonymous');
    await ledger('T-001', 403, 'none');
    await ledger('T-001', 403, 'creator');
    await ledger('T-006', 404, 'viewer');
    await ledger('T-999', 404);
    await ledger('%20', 400);
    await request('/api/sales/T-001/payments?status=all', 400, 'viewer');
    await request('/api/payments', 403, 'admin', 'POST', receipt, { Origin: 'http://other.test' });
    for (const amount of [0, '0.00', -1, '-1.00', null, true, '1e1', 'NaN', 'Infinity', '1.001', '100000000', '', undefined]) {
      await post(400, { ...receipt, amount });
    }
    for (const fields of [
      { ORNo: '' }, { ORNo: '123456789' }, { ORNo: 'A\nB' }, { ORNo: undefined },
      { transNo: undefined }, { payDate: '2023-02-29' }, { payDate: undefined },
      { status: 'inactive' }, { stamp: 'FORGED' }, { actor: 'client' }, { remainingBalance: '0.00' },
    ]) await post(400, { ...receipt, ...fields });
    await post(404, { ...receipt, transNo: 'T-999' });
    await post(409, { ...receipt, transNo: 'T-006' });
    assert.deepEqual(await counts(), { payments: '0', audit: '0' });
  });

  await t.test('legacy stamp causes full rollback, then corrected fixture records the full actor', async () => {
    assert.equal((await post(503)).data.error, 'payment_audit_unavailable');
    assert.deepEqual(await counts(), { payments: '0', audit: '0' });
    await fixture.query(`
      DROP VIEW public.payment_active;
      ALTER TABLE public.payment ALTER COLUMN stamp TYPE text;
      CREATE VIEW public.payment_active AS SELECT * FROM public.payment WHERE NOT is_deleted;
      CREATE OR REPLACE TRIGGER payment_biu_stamp BEFORE INSERT OR UPDATE ON public.payment
      FOR EACH ROW EXECUTE FUNCTION public.product_set_stamp();
    `);
    const empty = await ledger();
    assert.equal(empty.cache, 'no-store');
    assert.deepEqual(empty.data.payments, []);
    assert.deepEqual(totals(empty.data), ['100.10', '0.00', '100.10']);
    const { data } = await post(201, { ...receipt, ORNo: ' R-001 ' }, 'super');
    assert.deepEqual(totals(data), ['100.10', '30.04', '70.06']);
    assert.deepEqual({ ...data.payment, stamp: undefined }, { ...receipt, status: 'active', stamp: undefined });
    assert.match(data.payment.stamp, /^CREATED .+ \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/);
    assert.ok(data.payment.stamp.startsWith('CREATED ' + actors.super.email + ' '));
    const { rows } = await fixture.query(`
      SELECT action, record_key, action_by, new_values->>'stamp' AS stamp
      FROM audit_log WHERE table_name='payment'
    `);
    assert.deepEqual(rows, [{ action: 'ADD', record_key: 'R-001', action_by: actors.super.email, stamp: data.payment.stamp }]);
  });

  await t.test('history excludes inactive amounts and protects metadata, then accepts exact final payment', async () => {
    await fixture.query(`
      INSERT INTO payment(orno,transno,paydate,amount,is_deleted)
      VALUES ('R-VOID','T-001','2024-03-01',80,true), ('R-OLD','T-006','2024-01-30',12,false);
    `);
    const { data: visible } = await ledger('T-001', 200, 'viewer');
    assert.deepEqual(visible.payments, [{ ORNo: 'R-001', payDate: receipt.payDate, amount: '30.04' }]);
    const { data: admin } = await ledger('T-001', 200, 'super');
    assert.deepEqual(admin.payments.map(({ ORNo, status }) => [ORNo, status]), [['R-VOID','inactive'],['R-001','active']]);
    assert.ok(admin.payments.every((p) => typeof p.stamp === 'string'));
    assert.deepEqual(totals(admin), totals(visible));
    assert.equal((await ledger('T-006')).data.payments[0].ORNo, 'R-OLD');
    await post(422, { ...receipt, ORNo: 'R-OVER', amount: '70.07' });
    assert.deepEqual(totals((await ledger()).data), ['100.10', '30.04', '70.06']);
    assert.deepEqual(totals((await post(201, { ...receipt, ORNo: 'R-002', amount: 10 })).data), ['100.10', '40.04', '60.06']);
    assert.deepEqual(totals((await post(201, { ...receipt, ORNo: 'R-003', amount: '60.06' })).data), ['100.10', '100.10', '0.00']);
    await post(422, { ...receipt, ORNo: 'R-004', amount: '0.01' });
    await post(409, { ...receipt, ORNo: 'R-VOID' });
    await post(409);
  });

  await t.test('concurrent payments cannot overpay or reuse a receipt across transactions', async () => {
    const before = await counts();
    const concurrent = await Promise.all(['R-A','R-B'].map((ORNo) => post([201,422], { ...receipt, ORNo, transNo: 'T-002', amount: '70.00' })));
    assert.deepEqual(concurrent.map((r) => r.status).sort(), [201,422]);
    assert.deepEqual(totals((await ledger('T-002')).data), ['100.10', '70.00', '30.10']);
    const duplicate = await Promise.all(['T-002','T-003'].map((transNo) => post([201,409], { ...receipt, transNo, ORNo: 'R-SHARED', amount: '5.01' })));
    assert.deepEqual(duplicate.map((r) => r.status).sort(), [201,409]);
    assert.deepEqual(await counts(), { payments: String(Number(before.payments) + 2), audit: String(Number(before.audit) + 2) });
  });

  await t.test('payment waits behind a Sales Detail writer and rechecks the committed total', async () => {
    const writer = await fixture.connect();
    try {
      await writer.query('BEGIN');
      await writer.query('LOCK TABLE public.salesdetail IN ROW EXCLUSIVE MODE');
      await writer.query("SELECT 1 FROM public.sales WHERE transno='T-007' FOR NO KEY UPDATE");
      await writer.query("UPDATE public.salesdetail SET quantity=1 WHERE transno='T-007' AND prodcode='PX001'");
      const pending = post(422, { ...receipt, transNo: 'T-007', ORNo: 'R-WAIT', amount: '80' })
        .then((value) => ({ value }), (error) => ({ error }));
      let waiting = false;
      for (let i = 0; i < 50 && !waiting; i++) {
        waiting = (await fixture.query(`
          SELECT EXISTS (SELECT 1 FROM pg_stat_activity
            WHERE datname=current_database() AND wait_event_type='Lock'
              AND query LIKE 'SELECT is_deleted FROM public.sales WHERE transno%') AS waiting
        `)).rows[0].waiting;
        if (!waiting) await delay(20);
      }
      await writer.query('COMMIT');
      const result = await pending;
      if (result.error) throw result.error;
      assert.ok(waiting, 'payment was blocked by the parent sale row lock');
    } finally {
      await writer.query('ROLLBACK');
      writer.release();
    }
    assert.deepEqual(totals((await ledger('T-007')).data), ['50.05', '0.00', '50.05']);
  });

  await t.test('unknown totals and audit failures preserve balances, and live revocation takes effect', async () => {
    assert.deepEqual(totals((await ledger('T-004')).data), [null, '0.00', null]);
    assert.equal((await post(409, { ...receipt, transNo: 'T-004', ORNo: 'R-UNKN' })).data.error, 'balance_unavailable');
    assert.deepEqual(totals((await ledger('T-005')).data), ['0.00', '0.00', '0.00']);
    await post(422, { ...receipt, transNo: 'T-005', ORNo: 'R-EMPTY' });
    await post(422, { ...receipt, transNo: 'T-003', ORNo: 'R-LIMIT', amount: '99999999.99' });
    await fixture.query("INSERT INTO payment(orno,transno,paydate,amount) VALUES ('R-NUL','T-007','2024-04-01',NULL)");
    assert.deepEqual(totals((await ledger('T-007')).data), ['50.05', null, null]);
    assert.equal((await post(409, { ...receipt, transNo: 'T-007', ORNo: 'R-NEXT' })).data.error, 'balance_unavailable');
    const before = await counts();
    await fixture.query('ALTER TABLE public.payment DISABLE TRIGGER payment_aiu_audit');
    try {
      assert.equal((await post(503, { ...receipt, transNo: 'T-003', ORNo: 'R-FAULT' })).data.error, 'payment_audit_unavailable');
    } finally {
      await fixture.query('ALTER TABLE public.payment ENABLE TRIGGER payment_aiu_audit');
    }
    assert.deepEqual(await counts(), before);
    await fixture.query("UPDATE user_permission SET is_deleted=true WHERE user_id=$1 AND right_code='saledetail.view'", [actors.viewer.id]);
    await ledger('T-001', 403, 'viewer');
    await fixture.query('UPDATE app_user SET blocked=true WHERE user_id=$1', [actors.super.id]);
    await post(403, receipt, 'super');
    assert.deepEqual(await counts(), before);
  });
});
