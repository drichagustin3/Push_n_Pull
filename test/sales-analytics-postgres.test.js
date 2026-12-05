const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

test('Sales analytics reconcile across all three HTTP reports on PostgreSQL', {
  skip: process.env.SALES_ANALYTICS_INTEGRATION !== '1' && 'Requires a disposable local hopedb_sales_analytics_test database.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, 'hopedb_sales_analytics_test');
  const options = { query_timeout: 10000, connectionTimeoutMillis: 5000 };
  const fixture = new Pool(options);
  const runtime = process.env.SALES_ANALYTICS_RUNTIME;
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
  assert.deepEqual(identity, { db: 'hopedb_sales_analytics_test', local: true, port: Number(process.env.PGPORT), version: 170012, fixtures: '0' });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  const base = '/api/reports/top-';
  const kinds = ['customers', 'products', 'sales'];
  const range = '?fromDate=2026-10-01&toDate=2026-10-08';
  const day = (date) => `?fromDate=${date}&toDate=${date}`;
  const actors = {};
  const request = async (path, expected, who = 'lisa', body) => {
    const res = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Accept: 'application/json', Origin: config.origin,
        ...(actors[who]?.cookie ? { Cookie: actors[who].cookie } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await res.json();
    assert.equal(res.status, expected, `${path} (${who}) returned ${res.status}: ${JSON.stringify(data)}`);
    if (path.startsWith(base)) {
      assert.equal(res.headers.get('cache-control'), 'no-store');
      if (expected !== 200) assert.deepEqual(Object.keys(data).sort(), ['error', 'message']);
    }
    return { data, cookie: res.headers.getSetCookie()[0]?.split(';')[0] };
  };
  const password = 'Aa1' + randomBytes(18).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  for (const [who, role, first, last, right] of [
    ['lisa','admin','Lisa','Park'], ['david','admin','David','Kim'], ['super','superadmin','Approved','Superadmin'],
    ['customers','user','Alex','Rivera','report.top_customers'],
    ['products','user','Product','Reader','report.top_products'],
    ['sales','user','Sales','Reader','report.top_sales'],
    ['none','user','Customer','Only','customer.add'],
  ]) {
    const email = who + '@example.test';
    const { rows: [actor] } = await fixture.query(`
      INSERT INTO app_user(first_name,last_name,email,password_hash,role,status)
      VALUES ($1,$2,$3,$4,$5,'active') RETURNING user_id
    `, [first, last, email, hash, role]);
    if (right) await fixture.query('INSERT INTO user_permission(user_id,right_code) VALUES ($1,$2)', [actor.user_id, right]);
    actors[who] = { ...actor, name: first + ' ' + last, cookie: (await request('/login', 200, who, { email, password })).cookie };
  }
  const report = async (kind, filters = range, who = 'lisa') => {
    const { data } = await request(base + kind + filters, 200, who);
    assert.equal(data.reportTitle, 'Top ' + kind[0].toUpperCase() + kind.slice(1));
    assert.equal(data.generatedBy, actors[who].name);
    assert.equal(new Date(data.generatedAt).toISOString(), data.generatedAt);
    assert.equal(data.recordCount, data.rows.length);
    assert.deepEqual(data.rows.map(({ rank }) => rank), data.rows.map((_, i) => i + 1));
    return data;
  };
  // Four exact decimal places are sufficient for NUMERIC(10,2) quantity × price.
  const units = (amount) => {
    const [whole, fraction = ''] = amount.split('.');
    return BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, '0'));
  };
  const reconcile = async (filters, expected) => {
    for (const kind of kinds) {
      const { rows, grandTotalSales } = await report(kind, filters);
      assert.equal(grandTotalSales, expected, kind);
      assert.equal(rows.reduce((sum, row) => sum + units(row.totalSales), 0n), units(expected), kind);
    }
  };

  await t.test('all endpoints validate the date range and Top N before querying data', async () => {
    for (const kind of kinds) {
      const path = base + kind;
      for (const invalid of ['', '?fromDate=2026-10-01', '?toDate=2026-10-08',
        '?fromDate=2026-02-29&toDate=2026-03-01', '?fromDate=2026-10-09&toDate=2026-10-08',
        '?fromDate=2026-10-01T00:00:00Z&toDate=2026-10-08', range + '&fromDate=2026-10-02',
        range + '&role=superadmin', ...['0','-1','1.5','1x','','1e2','2147483648','1&topN=2'].map((n) => range + '&topN=' + n)]) {
        assert.equal((await request(path + invalid, 400)).data.error, 'validation_error');
      }
    }
    await reconcile(range, '0.00');
  });

  await fixture.query(`
    INSERT INTO customer(custno,custname,payterm,is_deleted) VALUES
      ('C0001','Acme','COD',false),('C0002','Globe','COD',true),('C0003','Initech','COD',false);
    INSERT INTO employee(empno,firstname,lastname,gender,birthdate,hiredate,is_deleted) VALUES
      ('E0001','Juan','Reyes','M','1980-01-01','2001-01-01',true);
    INSERT INTO product(prodcode,description,unit) VALUES
      ('P00001','Widget','pc'),('P00002','Bracket','pc'),('P00003','Lubricant','pc'),
      ('P00004','Wire','pc'),('P00005','Fraction A','pc'),('P00006','Fraction B','pc'),('P00007','Unpriced','pc');
    INSERT INTO pricehist(prodcode,effdate,unitprice,is_deleted) VALUES
      ('P00001','2026-09-01',13.75,false),('P00001','2026-09-30',999,true),('P00001','2026-10-09',20,false),
      ('P00002','2026-10-01',48.50,false),('P00003','2026-10-01',14,false),('P00004','2026-10-01',4.70,false),
      ('P00005','2026-10-01',0.01,false),('P00006','2026-10-01',0.01,false),('P00007','2026-12-01',90,false);
    INSERT INTO sales(transno,salesdate,custno,empno,is_deleted) VALUES
      ('T-001','2026-10-01','C0001','E0001',false),('T-002','2026-10-05','C0002','E0001',false),
      ('T-003','2026-10-08','C0003','E0001',false),('T-004','2026-10-08','C0001','E0001',false),
      ('T-005','2026-10-03','C0001','E0001',true),('T-006','2026-09-30','C0001','E0001',false),
      ('T-007','2026-10-09','C0001','E0001',false),('T-008','2026-11-01','C0001','E0001',false),
      ('T-009','2026-11-01','C0002','E0001',false),('T-010','2026-11-02','C0003','E0001',false),
      ('T-011','2026-11-03','C0003','E0001',false);
    INSERT INTO salesdetail(transno,prodcode,quantity,is_deleted) VALUES
      ('T-001','P00001',10,false),('T-001','P00002',2,false),('T-002','P00003',10,false),
      ('T-003','P00001',20,false),('T-003','P00004',50,false),('T-003','P00002',99,true),
      ('T-005','P00001',99,false),('T-006','P00001',2,false),('T-007','P00001',1,false),
      ('T-008','P00005',0.50,false),('T-009','P00006',0.50,false),
      ('T-010','P00007',1,false),('T-011','P00006',NULL,false);
    UPDATE product SET is_deleted=true WHERE prodcode='P00001';
    INSERT INTO payment(orno,transno,paydate,amount,is_deleted) VALUES
      ('OR001','T-001','2026-10-02',234.50,false),('OR002','T-003','2026-10-08',10,false),
      ('OR003','T-002','2026-10-05',99,true);
  `);

  await t.test('all full rankings reconcile to 884.50 and preserve retired names and historical prices', async () => {
    await reconcile(range, '884.50');
    const customers = await report('customers', range, 'customers');
    assert.deepEqual(customers.filters, { fromDate: '2026-10-01', toDate: '2026-10-08', topN: null });
    assert.deepEqual(customers.rows.map((r) => [r.custNo,r.customerName,r.totalSales]), [
      ['C0003','Initech','510.00'],['C0001','Acme','234.50'],['C0002','Globe','140.00'],
    ]);
    const products = await report('products', range, 'products');
    assert.deepEqual(products.rows.map((r) => [r.prodCode,r.description,r.quantitySold,r.totalSales]), [
      ['P00001','Widget','30.00','412.50'],['P00004','Wire','50.00','235.00'],
      ['P00003','Lubricant','10.00','140.00'],['P00002','Bracket','2.00','97.00'],
    ]);
    const sales = await report('sales', range, 'sales');
    assert.deepEqual(sales.rows.map((r) => [r.transNo,r.salesDate,r.customerName,r.employeeName,r.totalSales]), [
      ['T-003','2026-10-08','Initech','Juan Reyes','510.00'],['T-001','2026-10-01','Acme','Juan Reyes','234.50'],
      ['T-002','2026-10-05','Globe','Juan Reyes','140.00'],['T-004','2026-10-08','Acme','Juan Reyes','0.00'],
    ]);
  });

  await t.test('Top N applies after ranking and the full aggregate remains independent of truncation', async () => {
    const counts = { customers: 3, products: 4, sales: 4 };
    for (const kind of kinds) {
      const top = await report(kind, range + '&topN=1', 'super');
      assert.equal(top.filters.topN, 1);
      assert.equal(top.grandTotalSales, '884.50');
      assert.equal(top.recordCount, 1);
      assert.equal((await report(kind, range + '&topN=20', 'david')).recordCount, counts[kind]);
    }
    await reconcile(day('2026-10-01'), '234.50');
    await reconcile(day('2026-10-08'), '510.00');
    await reconcile(day('2026-10-09'), '20.00');
    const extended = '?fromDate=2026-10-01&toDate=2026-10-09';
    await reconcile(extended, '904.50');
    assert.equal((await report('customers', extended)).rows.find((r) => r.custNo === 'C0001').totalSales, '254.50');
    const widget = (await report('products', extended)).rows[0];
    assert.deepEqual([widget.prodCode, widget.quantitySold, widget.totalSales], ['P00001', '31.00', '432.50']);
    await reconcile(day('2025-01-01'), '0.00');
  });

  await t.test('ties are stable and exact fractional legacy revenue reconciles across groupings', async () => {
    const filters = day('2026-11-01');
    await reconcile(filters, '0.01');
    for (const [kind, key, value] of [['customers','custNo','C0001'],['products','prodCode','P00005'],['sales','transNo','T-008']]) {
      const top = await report(kind, filters + '&topN=1');
      assert.equal(top.rows[0][key], value);
      assert.equal(top.rows[0].totalSales, '0.005');
      assert.equal(top.grandTotalSales, '0.01');
    }
  });

  await t.test('missing prices and invalid legacy quantities fail closed for every report', async () => {
    for (const kind of kinds) {
      for (const date of ['2026-11-02','2026-11-03']) {
        assert.equal((await request(base + kind + day(date), 409)).data.error, 'sales_revenue_unavailable');
      }
    }
    await fixture.query("UPDATE salesdetail SET quantity='NaN'::numeric WHERE transno='T-011'");
    for (const kind of kinds) await request(base + kind + day('2026-11-03'), 409);
    await reconcile(range, '884.50');
  });

  await t.test('each report isolates its right and denies revoked, blocked, and unauthenticated users', async () => {
    for (const kind of kinds) {
      await request(base + kind + range, 401, 'anonymous');
      await request(base + kind + range, 403, 'none');
      for (const right of kinds) await request(base + kind + range, right === kind ? 200 : 403, right);
    }
    for (const kind of kinds) {
      await fixture.query('UPDATE user_permission SET is_deleted=true WHERE user_id=$1 AND right_code=$2',
        [actors[kind].user_id, 'report.top_' + kind]);
      await request(base + kind + range, 403, kind);
    }
    await fixture.query('UPDATE app_user SET blocked=true WHERE user_id=$1', [actors.david.user_id]);
    await request(base + 'sales' + range, 403, 'david');
  });
});
