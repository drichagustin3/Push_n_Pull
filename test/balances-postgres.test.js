const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

test('Live Sales and Customer balances share the Payment contract', {
  skip: process.env.BALANCES_INTEGRATION !== '1' && 'Requires a disposable local hopedb_balances_test database.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, 'hopedb_balances_test');
  const options = { query_timeout: 10000, connectionTimeoutMillis: 5000 };
  const fixture = new Pool(options);
  const runtime = process.env.BALANCES_RUNTIME;
  const pool = runtime ? new Pool({ ...options, user: runtime }) : fixture;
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
      inet_server_port() AS port, current_setting('server_version_num')::int AS version,
      (SELECT count(*) FROM app_user) + (SELECT count(*) FROM sales) AS fixtures
  `);
  assert.deepEqual(identity, { db: 'hopedb_balances_test', local: true, port: Number(process.env.PGPORT), version: 170012, fixtures: '0' });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  const actors = {};
  const request = async (path, expected, who = 'lisa', method = 'GET', body) => {
    const response = await fetch(url + path, {
      method,
      headers: {
        Accept: 'application/json', Origin: config.origin,
        ...(actors[who]?.cookie ? { Cookie: actors[who].cookie } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    assert.equal(response.status, expected, `${method} ${path} (${who}) returned ${response.status}: ${JSON.stringify(data)}`);
    if (path.endsWith('/balance')) {
      assert.equal(response.headers.get('cache-control'), 'no-store');
      if (expected !== 200) assert.deepEqual(Object.keys(data).sort(), ['error','message']);
    }
    return { data, cookie: response.headers.getSetCookie()[0]?.split(';')[0] };
  };
  const password = 'Aa1' + randomBytes(18).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  for (const [who, role, first, last, rights] of [
    ['lisa','admin','Lisa','Park',[]], ['david','admin','David','Kim',[]], ['super','superadmin','Approved','Superadmin',[]],
    ['alex','user','Alex','Rivera',['saledetail.view','customer.edit']],
    ['sales','user','Sales','Reader',['saledetail.view']], ['customer','user','Customer','Reader',['customer.edit']],
    ['noView','user','Sales','Writer',['sale.add','customer.edit']],
  ]) {
    const email = who.toLowerCase() + '@example.test';
    const { rows: [actor] } = await fixture.query(`
      INSERT INTO app_user(first_name,last_name,email,password_hash,role,status)
      VALUES ($1,$2,$3,$4,$5,'active') RETURNING user_id
    `, [first, last, email, hash, role]);
    for (const right of rights) await fixture.query('INSERT INTO user_permission(user_id,right_code) VALUES ($1,$2)', [actor.user_id, right]);
    actors[who] = { ...actor, cookie: (await request('/login', 200, who, 'POST', { email, password })).cookie };
  }
  const sale = (id) => `/api/sales/${id}/balance`;
  const customer = (id) => `/api/customers/${id}/balance`;
  const totals = ({ totalAmount, paidAmount, balance }) => [totalAmount, paidAmount, balance];
  const customerTotals = ({ totalBilled, totalPaid, outstandingBalance }) => [totalBilled, totalPaid, outstandingBalance];
  const get = async (path, who) => (await request(path, 200, who)).data;
  const compareHistory = async (id, expected, who) => {
    const balance = await get(sale(id), who);
    const ledger = await get(`/api/sales/${id}/payments`, who);
    assert.deepEqual(totals(balance), expected);
    assert.deepEqual(totals(balance), [ledger.transactionTotal, ledger.totalPaid, ledger.remainingBalance]);
    return balance;
  };
  const payment = (ORNo, transNo, amount, expected = 201) =>
    request('/api/payments', expected, 'lisa', 'POST', { ORNo, transNo, payDate: '2026-11-01', amount });

  await fixture.query(`
    INSERT INTO customer(custno,custname,address,payterm,is_deleted) VALUES
      ('C0001','Main','Private','COD',false),('C0002','Empty','Private','COD',false),('C0003','Inactive','Private','COD',true),
      ('C0004','Unknown prices','Private','COD',false),('C0005','Fractional','Private','COD',false),
      ('C0006','Unknown payments','Private','COD',false);
    INSERT INTO employee(empno,firstname,lastname,gender,birthdate,hiredate)
      VALUES ('E0001','Fixture','Seller','F','1980-01-01','2001-01-01');
    INSERT INTO product(prodcode,description,unit) VALUES
      ('PX001','Historical','pc'),('PX002','Extra','pc'),('PX003','Fractional','pc'),('PX004','Future price','pc');
    INSERT INTO pricehist(prodcode,effdate,unitprice,is_deleted) VALUES
      ('PX001','2026-09-01',1000,false),('PX001','2026-09-30',9999,true),('PX001','2026-10-10',9990,false),
      ('PX002','2026-10-01',2500,false),('PX003','2026-10-01',0.01,false),('PX004','2026-12-01',50,false);
    INSERT INTO sales(transno,salesdate,custno,empno,is_deleted) VALUES
      ('T-001','2026-10-01','C0001','E0001',false),('T-002','2026-10-02','C0001','E0001',false),
      ('T-003','2026-10-01',NULL,'E0001',false),('T-004','2026-10-02','C0001','E0001',true),
      ('T-005','2026-10-01','C0003','E0001',false),('T-006','2026-10-01','C0004','E0001',false),
      ('T-007','2026-10-01','C0004','E0001',false),('T-008','2026-10-01','C0005','E0001',false),
      ('T-009','2026-10-01','C0006','E0001',false);
    INSERT INTO salesdetail(transno,prodcode,quantity,is_deleted) VALUES
      ('T-001','PX001',10,false),('T-001','PX002',2,false),('T-001','PX004',99,true),
      ('T-002','PX001',10,false),('T-004','PX001',99,false),('T-005','PX002',1,false),
      ('T-006','PX004',1,false),('T-007','PX002',1,false),('T-008','PX003',0.50,false),
      ('T-009','PX002',1,false);
    UPDATE product SET is_deleted=true WHERE prodcode='PX001';
    INSERT INTO payment(orno,transno,paydate,amount,is_deleted) VALUES
      ('R001','T-001','2026-10-02',5000,false),('R002','T-001','2026-10-03',1000,false),
      ('RVOID','T-001','2026-10-03',9999,true),('R003','T-002','2026-10-02',4000,false),
      ('R004','T-004','2026-10-02',77,false),('R005','T-006','2026-10-02',1,false),
      ('R009','T-009','2026-10-03',NULL,false);
  `);

  await t.test('independent aggregates reconcile the transaction, ledger and Customer breakdown', async () => {
    await compareHistory('T-001',['15000.00','6000.00','9000.00'], 'alex');
    await compareHistory('T-002',['10000.00','4000.00','6000.00'], 'super');
    const main = await get(customer('C0001'), 'alex');
    assert.deepEqual(main, {
      custNo: 'C0001', totalBilled: '25000.00', totalPaid: '10000.00', outstandingBalance: '15000.00',
      transactions: [
        { transNo: 'T-002', salesDate: '2026-10-02', totalAmount: '10000.00', paidAmount: '4000.00', balance: '6000.00' },
        { transNo: 'T-001', salesDate: '2026-10-01', totalAmount: '15000.00', paidAmount: '6000.00', balance: '9000.00' },
      ],
    });
    assert.deepEqual(await get(customer('C0002')), {
      custNo: 'C0002', totalBilled: '0.00', totalPaid: '0.00', outstandingBalance: '0.00', transactions: [],
    });
    assert.equal((await compareHistory('T-003',['0.00','0.00','0.00'])).status, 'active');
    assert.equal((await compareHistory('T-004',['0.00','77.00','-77.00'], 'super')).status, 'inactive');
    assert.deepEqual(customerTotals(await get(customer('C0003'), 'super')), ['2500.00','0.00','2500.00']);
  });

  await t.test('confirmed payments immediately update both balances and overpayment leaves them unchanged', async () => {
    const posted = (await payment('RNEXT','T-001','3000.00')).data;
    assert.equal(posted.remainingBalance, '6000.00');
    await compareHistory('T-001',['15000.00','9000.00','6000.00']);
    assert.deepEqual(customerTotals(await get(customer('C0001'))), ['25000.00','13000.00','12000.00']);
    await payment('ROVER','T-002','6000.01',422);
    await compareHistory('T-002',['10000.00','4000.00','6000.00']);
    assert.deepEqual(customerTotals(await get(customer('C0001'))), ['25000.00','13000.00','12000.00']);
    await payment('RFINAL','T-002','6000.00');
    await compareHistory('T-002',['10000.00','10000.00','0.00']);
    assert.deepEqual(customerTotals(await get(customer('C0001'))), ['25000.00','19000.00','6000.00']);
    await fixture.query('ALTER TABLE public.payment DISABLE TRIGGER payment_aiu_audit');
    try {
      assert.equal((await payment('RFAULT','T-001','1.00',503)).data.error, 'payment_audit_unavailable');
    } finally {
      await fixture.query('ALTER TABLE public.payment ENABLE TRIGGER payment_aiu_audit');
    }
    await compareHistory('T-001',['15000.00','9000.00','6000.00']);
    assert.deepEqual(customerTotals(await get(customer('C0001'))), ['25000.00','19000.00','6000.00']);
  });

  await t.test('readers see committed snapshots, and live edits recalculate without invalidation', async () => {
    const writer = await fixture.connect();
    try {
      await writer.query('BEGIN');
      await writer.query("UPDATE payment SET amount=1200 WHERE orno='R002'");
      await writer.query("INSERT INTO payment(orno,transno,paydate,amount) VALUES ('RUNCM','T-001','2026-11-01',15)");
      const reads = await Promise.all([get(sale('T-001')), get(customer('C0001')), get(customer('C0001'))]);
      assert.deepEqual(totals(reads[0]), ['15000.00','9000.00','6000.00']);
      for (const summary of reads.slice(1)) assert.deepEqual(customerTotals(summary), ['25000.00','19000.00','6000.00']);
      await writer.query('ROLLBACK');
      assert.deepEqual(customerTotals(await get(customer('C0001'))), ['25000.00','19000.00','6000.00']);
      await writer.query("UPDATE payment SET amount=1200 WHERE orno='R002'");
    } finally {
      await writer.query('ROLLBACK');
      writer.release();
    }
    await compareHistory('T-001',['15000.00','9200.00','5800.00']);
    assert.deepEqual(customerTotals(await get(customer('C0001'))), ['25000.00','19200.00','5800.00']);
    await fixture.query("UPDATE payment SET is_deleted=true WHERE orno='R002'");
    await compareHistory('T-001',['15000.00','8000.00','7000.00']);
    await request('/api/sales/T-001/details/PX001', 200, 'lisa', 'PUT', { quantity: 9 });
    assert.deepEqual(customerTotals(await get(customer('C0001'))), ['24000.00','18000.00','6000.00']);
    await request('/api/sales/T-001/details/PX002', 200, 'lisa', 'DELETE');
    await compareHistory('T-001',['9000.00','8000.00','1000.00']);
    assert.deepEqual(customerTotals(await get(customer('C0001'))), ['19000.00','18000.00','1000.00']);
  });

  await t.test('unknown amounts are explicit, and legacy sub-cent billing and negative balances are preserved', async () => {
    await compareHistory('T-006',[null,'1.00',null]);
    await compareHistory('T-009',['2500.00',null,null]);
    const unresolved = await get(customer('C0004'));
    assert.deepEqual(customerTotals(unresolved), [null,'1.00',null]);
    assert.equal(unresolved.transactions.length, 2);
    assert.deepEqual(customerTotals(await get(customer('C0006'))), ['2500.00',null,null]);
    await fixture.query("UPDATE salesdetail SET quantity='NaN'::numeric WHERE transno='T-007'");
    await compareHistory('T-007',[null,'0.00',null]);
    await fixture.query("UPDATE payment SET amount='NaN'::numeric WHERE orno='R009'");
    await compareHistory('T-009',['2500.00',null,null]);
    await compareHistory('T-008',['0.01','0.00','0.01']);
    await payment('RFRACT','T-008','0.01');
    await compareHistory('T-008',['0.01','0.01','0.00']);
    await fixture.query("UPDATE payment SET amount=0.02 WHERE orno='RFRACT'");
    await compareHistory('T-008',['0.01','0.02','-0.01']);
    assert.deepEqual(customerTotals(await get(customer('C0005'))), ['0.01','0.02','-0.01']);
  });

  await t.test('filters cannot widen scope and both required grants are enforced and revocable', async () => {
    for (const path of [sale('T-001'), customer('C0001')]) {
      await request(path, 401, 'anonymous');
      await request(path, 403, 'customer');
      await request(path, 403, 'noView');
      await request(path + '?status=all', 400, 'alex');
    }
    await request(sale('T-001'), 200, 'sales');
    await request(customer('C0001'), 403, 'sales');
    await request(sale('T-004'), 404, 'alex');
    await request(customer('C0003'), 404, 'alex');
    await request(sale('TOOLONG01'), 400);
    await request(customer('TOOLONG'), 400);
    await request(sale('T-999'), 404);
    await request(customer('C9999'), 404);
    await fixture.query("UPDATE user_permission SET is_deleted=true WHERE user_id=$1 AND right_code='customer.edit'", [actors.alex.user_id]);
    await request(customer('C0001'), 403, 'alex');
    await request(sale('T-001'), 200, 'alex');
    await fixture.query("UPDATE user_permission SET is_deleted=false WHERE user_id=$1 AND right_code='customer.edit'", [actors.alex.user_id]);
    await fixture.query("UPDATE user_permission SET is_deleted=true WHERE user_id=$1 AND right_code='saledetail.view'", [actors.alex.user_id]);
    await request(sale('T-001'), 403, 'alex');
    await request(customer('C0001'), 403, 'alex');
    for (const who of ['david','super']) {
      await fixture.query('UPDATE app_user SET blocked=true WHERE user_id=$1', [actors[who].user_id]);
      await request(who === 'david' ? sale('T-001') : customer('C0001'), 403, who);
    }
  });
});
