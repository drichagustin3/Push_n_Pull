const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

test('Sales lifecycle, cross-module integrity and all seven Sales rights', {
  skip: process.env.SALES_LIFECYCLE_INTEGRATION !== '1' && 'Requires a disposable local hopedb_sales_lifecycle_test database.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, 'hopedb_sales_lifecycle_test');
  const options = { query_timeout: 10000, connectionTimeoutMillis: 5000 };
  const fixture = new Pool(options);
  const runtime = process.env.SALES_LIFECYCLE_RUNTIME;
  const pool = runtime ? new Pool({ ...options, user: runtime }) : fixture;
  const config = readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: 'http://localhost:3000' }, 'test');
  const app = createApp({ pool, authConfig: config, securityLogger: { warn() {} } });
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
  assert.deepEqual(identity, { db: 'hopedb_sales_lifecycle_test', local: true, port: Number(process.env.PGPORT), version: 170012, fixtures: '0' });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  const actors = {};
  const request = async (path, expected, who = 'lisa', method = 'GET', body, headers = {}) => {
    const response = await fetch(url + path, {
      method, headers: { Accept: 'application/json', Origin: config.origin,
        ...(actors[who]?.cookie ? { Cookie: actors[who].cookie } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json();
    assert.ok([expected].flat().includes(response.status),
      `${method} ${path} (${who}) returned ${response.status}: ${JSON.stringify(data)}`);
    return { data, status: response.status, cookie: response.headers.getSetCookie()[0]?.split(';')[0] };
  };
  const password = 'Aa1' + randomBytes(18).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  for (const [who, role, first, last, rights] of [
    ['lisa','admin','Lisa','Park',[]], ['david','admin','David','Kim',[]], ['super','superadmin','Approved','Superadmin',[]],
    ['alex','user','Alex','Rivera',[]], ['viewer','user','Sales','Reader',['saledetail.view','customer.edit']],
    ['deleter','user','Sales','Deleter',['sale.delete']],
    ['other','user','Customer','Only',['customer.edit']],
  ]) {
    const email = who + '@example.test';
    const { rows: [actor] } = await fixture.query(`
      INSERT INTO app_user(first_name,last_name,email,password_hash,role,status)
      VALUES ($1,$2,$3,$4,$5,'active') RETURNING user_id
    `, [first, last, email, hash, role]);
    for (const right of rights) await fixture.query('INSERT INTO user_permission(user_id,right_code) VALUES ($1,$2)', [actor.user_id, right]);
    actors[who] = { ...actor, email, cookie: (await request('/login', 200, who, 'POST', { email, password })).cookie };
  }
  const rights = ['sale.add','sale.edit','sale.delete','saledetail.view','saledetail.add','saledetail.edit','saledetail.delete'];
  assert.deepEqual((await fixture.query("SELECT right_code FROM rights_catalogue WHERE module_code='sales' AND NOT is_deleted ORDER BY right_code")).rows
    .map((row) => row.right_code), [...rights].sort());

  await fixture.query(`
    INSERT INTO customer(custno,custname,payterm,is_deleted) VALUES
      ('C0001','Fixture','COD',false),('C0002','Other Customer','COD',false),('C0003','Inactive','COD',true);
    INSERT INTO employee(empno,firstname,lastname,gender,birthdate,hiredate,is_deleted) VALUES
      ('E0001','Fixture','Seller','F','1980-01-01','2001-01-01',false),
      ('E0002','Another','Seller','M','1980-01-01','2001-01-01',false),
      ('E0003','Former','Seller','F','1980-01-01','2001-01-01',true);
    INSERT INTO product(prodcode,description,unit) VALUES
      ('PX001','Historical','pc'),('PX002','Another','pc'),('PX003','Future only','pc');
    INSERT INTO pricehist(prodcode,effdate,unitprice) VALUES
      ('PX001','2026-10-01',1000),('PX001','2026-11-01',2000),('PX002','2026-09-01',2500),('PX003','2026-12-01',50);
    INSERT INTO sales(transno,salesdate,custno,empno,is_deleted) VALUES
      ('T-001','2026-10-01','C0001','E0001',false),('T-002','2026-10-02','C0002','E0001',false),
      ('T-003','2026-10-02','C0002','E0001',false),('T-004','2026-10-02','C0002','E0001',false),
      ('T-005','2026-10-02','C0002','E0001',false),('T-006','2026-10-02','C0002','E0001',false),
      ('T-007','2026-10-02','C0002','E0001',false),('T-008','2026-10-02','C0002','E0001',true),
      ('T-009','2026-10-02','C0002','E0001',false),('T-010','2026-10-03','C0002','E0001',false),
      ('TRBAD001','2026-10-02','C0003','E0001',true),('TRBAD002','2026-10-02','C0002','E0003',true),
      ('TRBAD003','2026-10-02','C0002','E0001',true);
    INSERT INTO salesdetail(transno,prodcode,quantity,is_deleted) VALUES
      ('T-001','PX001',10,false),('T-001','PX002',2,false),('T-001','PX003',3,true),
      ('T-003','PX002',1,false),('T-004','PX002',1,false),('T-006','PX002',1,false),
      ('T-007','PX002',1,false),('T-010','PX001',1,false),('TRBAD003','PX003',1,false);
    UPDATE product SET is_deleted=true WHERE prodcode='PX001';
    INSERT INTO payment(orno,transno,paydate,amount,is_deleted) VALUES
      ('R001','T-001','2026-10-02',6000,false),('RVOID','T-001','2026-10-03',9999,true);
  `);

  const sale = (id) => '/api/sales/' + id;
  const edit = (id, body, expected = 200, who = 'lisa') => request(sale(id), expected, who, 'PUT', body);
  const remove = (id, expected = 200, who = 'lisa') => request(sale(id), expected, who, 'DELETE');
  const restore = (id, expected = 200, who = 'lisa') => request(sale(id) + '/restore', expected, who, 'POST');
  const pay = (id, ORNo, expected = 201) => request('/api/payments', expected, 'lisa', 'POST',
    { ORNo, transNo: id, payDate: '2026-10-05', amount: '10.00' });
  const balance = async (id) => (await request(sale(id) + '/balance', 200)).data;
  const audit = async (id) => (await fixture.query(`
    SELECT action,action_by FROM audit_log WHERE table_name='sales' AND record_key=$1 ORDER BY audit_id
  `, [id])).rows;
  const editState = async (right, granted) => fixture.query(`
    INSERT INTO user_permission(user_id,right_code,is_deleted) VALUES ($1,$2,$3)
    ON CONFLICT (user_id,right_code) DO UPDATE SET is_deleted=EXCLUDED.is_deleted
  `, [actors.alex.user_id, right, !granted]);

  await t.test('legacy child and stamp contracts fail safely before the prospective fixture is enabled', async () => {
    const original = await audit('T-001');
    assert.equal((await remove('T-001',503)).data.error, 'sales_lifecycle_unavailable');
    assert.deepEqual(await audit('T-001'), original);
    assert.equal((await edit('T-002',{ empNo: 'E0002' },503)).data.error, 'sales_audit_unavailable');
    assert.equal((await fixture.query("SELECT empno FROM sales WHERE transno='T-002'")).rows[0].empno, 'E0001');
    // Test-only replacement of the Sales branch of the installed guard. Keep
    // the legacy function and every other table branch intact.
    const { rows: [{ source }] } = await fixture.query("SELECT pg_get_functiondef('public.trg_check_children()'::regprocedure) AS source");
    const salesGuard = /WHEN 'sales' THEN\s+SELECT count\(\*\) INTO v_n FROM \([\s\S]+?\) c;/;
    assert.match(source, salesGuard);
    await fixture.query(source.replace(salesGuard, "WHEN 'sales' THEN v_n := 0;"));
    await fixture.query(`
      DROP VIEW public.sales_active;
      ALTER TABLE public.sales ALTER COLUMN stamp TYPE text;
      CREATE VIEW public.sales_active AS
        SELECT transno,salesdate,custno,empno,is_deleted,stamp FROM public.sales WHERE NOT is_deleted;
      CREATE OR REPLACE TRIGGER sales_biu_stamp BEFORE INSERT OR UPDATE ON public.sales
        FOR EACH ROW EXECUTE FUNCTION public.product_set_stamp();
    `);
  });

  const summary = async () => (await request('/api/customers/C0001/balance', 200)).data;
  async function reportTotals(from, to, total) {
    if (process.env.SALES_LIFECYCLE_COMBINED !== '1') return;
    for (const kind of ['customers','products','sales']) {
      const { data } = await request(`/api/reports/top-${kind}?fromDate=${from}&toDate=${to}`, 200);
      assert.equal(data.grandTotalSales, total, kind);
    }
  }

  await t.test('delete and restore preserve children, Payment history and live financial visibility', async () => {
    assert.deepEqual(await balance('T-001'), { transNo:'T-001', status:'active', totalAmount:'15000.00', paidAmount:'6000.00', balance:'9000.00' });
    assert.equal((await summary()).outstandingBalance, '9000.00');
    await reportTotals('2026-10-01','2026-10-01','15000.00');
    const beforeMetrics = (await request('/api/dashboard/metrics',200)).data.metrics;
    const removed = (await remove('T-001')).data.sale;
    assert.equal(removed.status, 'inactive');
    assert.match(removed.stamp, /^DELETED lisa@example\.test /);
    const inactive = (await request('/api/sales?status=inactive&search=T-001',200)).data.sales[0];
    assert.equal(inactive.total, '0.00');
    assert.equal(inactive.stamp, removed.stamp);
    assert.deepEqual((await request('/api/sales?status=active&search=T-001',200)).data.sales, []);
    assert.deepEqual((await request('/api/sales?status=all&search=T-001',200,'viewer')).data.sales, []);
    assert.deepEqual(await balance('T-001'), { transNo:'T-001', status:'inactive', totalAmount:'0.00', paidAmount:'6000.00', balance:'-6000.00' });
    const ledger = (await request(sale('T-001') + '/payments',200)).data;
    assert.deepEqual(ledger.payments.map((row) => row.ORNo).sort(), ['R001','RVOID']);
    assert.equal(ledger.totalPaid, '6000.00');
    for (const suffix of ['/payments','/details','/balance']) await request(sale('T-001') + suffix,404,'viewer');
    assert.deepEqual((await summary()).transactions, []);
    await pay('T-001','RNO',409);
    await request(sale('T-001') + '/details/PX002',409,'lisa','PUT',{ quantity: 3 });
    await remove('T-001',409);
    await remove('T-001',404,'deleter');
    await restore('T-001',403,'deleter');
    await reportTotals('2026-10-01','2026-10-01','0.00');
    const hiddenMetrics = (await request('/api/dashboard/metrics',200)).data.metrics;
    assert.equal(BigInt(beforeMetrics.sales) - BigInt(hiddenMetrics.sales), 1n);
    assert.equal(BigInt(beforeMetrics.revenue.replace('.','')) - BigInt(hiddenMetrics.revenue.replace('.','')), 1500000n);
    const restored = (await restore('T-001',200,'super')).data.sale;
    assert.equal(restored.status, 'active');
    assert.match(restored.stamp, /^RESTORED super@example\.test /);
    assert.equal(restored.total, '15000.00');
    assert.equal((await balance('T-001')).balance, '9000.00');
    assert.equal((await summary()).outstandingBalance, '9000.00');
    assert.deepEqual((await fixture.query("SELECT prodcode,is_deleted FROM salesdetail WHERE transno='T-001' ORDER BY prodcode")).rows, [
      { prodcode:'PX001',is_deleted:false },{ prodcode:'PX002',is_deleted:false },{ prodcode:'PX003',is_deleted:true },
    ]);
    assert.deepEqual((await fixture.query("SELECT orno,is_deleted FROM payment WHERE transno='T-001' ORDER BY orno")).rows, [
      { orno:'R001',is_deleted:false },{ orno:'RVOID',is_deleted:true },
    ]);
    await reportTotals('2026-10-01','2026-10-01','15000.00');
    assert.deepEqual((await request('/api/dashboard/metrics',200)).data.metrics, beforeMetrics);
    assert.deepEqual((await audit('T-001')).slice(-2), [
      { action:'DELETE',action_by:'lisa@example.test' },{ action:'RESTORE',action_by:'super@example.test' },
    ]);
  });

  await t.test('edit and restore enforce the field rules and audit mutations atomically', async () => {
    for (const fields of [{}, { transNo:'T-900' }, { status:'inactive' }, { stamp:'forged' }, { salesDate:'2026-02-30' }]) {
      await edit('T-002',fields,400);
    }
    await edit('T-999',{ empNo:'E0002' },404);
    await edit('BAD-NUMBER',{ empNo:'E0002' },400);
    await edit('T-002',{ empNo:'E0003' },422);
    await edit('T-002',{ custNo:'C9999' },422);
    await edit('T-001',{ custNo:'C0002' },409);
    await edit('T-001',{ salesDate:'2026-11-01' },409);
    await restore('T-999',404);
    await restore('T-001',409);
    await restore('TRBAD001',422);
    await restore('TRBAD002',422);
    await restore('TRBAD003',409);
    await edit('TRBAD003',{ empNo:'E0002' },409);
    await remove('T-999',404);
    await remove('BAD-NUMBER',400);
    await request(sale('T-002'),403,'lisa','DELETE',undefined,{ Origin:'http://other.test' });
    const changed = (await edit('T-002',{ custNo:'C0001', empNo:'E0002' })).data.sale;
    assert.equal(changed.custNo,'C0001');
    assert.equal(changed.empNo,'E0002');
    assert.match(changed.stamp,/^EDITED lisa@example\.test /);
    const repeated = await audit('T-002');
    await edit('T-002',{ empNo:'E0002' });
    assert.deepEqual(await audit('T-002'), repeated);
    await reportTotals('2026-10-03','2026-10-03','1000.00');
    await edit('T-010',{ salesDate:'2026-09-30' },409);
    assert.equal((await balance('T-010')).totalAmount,'1000.00');
    assert.equal((await edit('T-010',{ salesDate:'2026-11-01' })).data.sale.total,'2000.00');
    await reportTotals('2026-10-03','2026-10-03','0.00');
    await reportTotals('2026-11-01','2026-11-01','2000.00');

    const auditBefore = await audit('T-002');
    await fixture.query('ALTER TABLE public.sales DISABLE TRIGGER sales_aiu_audit');
    try {
      for (const operation of [edit('T-002',{ empNo:'E0001' },503), remove('T-003',503), restore('T-008',503)]) {
        assert.equal((await operation).data.error,'sales_audit_unavailable');
      }
    } finally {
      await fixture.query('ALTER TABLE public.sales ENABLE TRIGGER sales_aiu_audit');
    }
    assert.deepEqual(await audit('T-002'),auditBefore);
    assert.equal((await fixture.query("SELECT empno FROM sales WHERE transno='T-002'")).rows[0].empno,'E0002');
    assert.equal((await balance('T-003')).status,'active');
    assert.equal((await balance('T-008')).status,'inactive');
  });

  await t.test('each canonical right independently grants, denies and revokes its real route', async () => {
    const header = { salesDate:'2026-10-04',custNo:'C0002',empNo:'E0001' };
    const actions = [
      ['sale.add','POST','/api/sales',header,201,'/api/sales',header],
      ['sale.edit','PUT',sale('T-003'),{ empNo:'E0002' },200,sale('T-004'),{ empNo:'E0002' }],
      ['sale.delete','DELETE',sale('T-005'),undefined,200,sale('T-004'),undefined],
      ['saledetail.view','GET',sale('T-003') + '/details',undefined,200,sale('T-004') + '/details',undefined],
      ['saledetail.add','POST',sale('T-003') + '/details',{prodCode:'PX005',quantity:1},201,
        sale('T-004') + '/details',{prodCode:'PX005',quantity:1}],
      ['saledetail.edit','PUT',sale('T-003') + '/details/PX002',{quantity:2},200,
        sale('T-004') + '/details/PX002',{quantity:2}],
      ['saledetail.delete','DELETE',sale('T-003') + '/details/PX002',undefined,200,sale('T-004') + '/details/PX002',undefined],
    ];
    // Use an active, priced Product that was never part of either test sale.
    await fixture.query("INSERT INTO product(prodcode,description,unit) VALUES ('PX005','Rights fixture','pc'); INSERT INTO pricehist(prodcode,effdate,unitprice) VALUES ('PX005','2026-10-01',12)");
    for (const [right, method, path, body, grantedStatus, revokedPath, revokedBody] of actions) {
      const fallback = right === 'saledetail.view' ? 'sale.add' : 'saledetail.view';
      await editState(fallback,true);
      await request(path,403,'alex',method,body);
      await editState(right,true);
      const result = await request(path,grantedStatus,'alex',method,body);
      if (right === 'sale.delete') assert.deepEqual(result.data.sale,{ transNo:'T-005' });
      if (right === 'sale.edit') {
        assert.equal(Object.hasOwn(result.data.sale,'stamp'),false);
        await edit('T-008',{ empNo:'E0002' },404,'alex');
      }
      await editState(right,false);
      await request(revokedPath,403,'alex',method,revokedBody);
      await editState(fallback,false);
    }
    await request(sale('T-004'),401,'anonymous','PUT',{ empNo:'E0002' });
    await remove('T-004',403,'other');
    await fixture.query('UPDATE app_user SET blocked=true WHERE user_id=$1',[actors.david.user_id]);
    await remove('T-004',403,'david');
  });

  await t.test('parent locking serializes Payment, Detail, delete, and restore requests', async () => {
    async function serialized(id, operations) {
      const blocker = await fixture.connect();
      const pending = [];
      try {
        await blocker.query('BEGIN');
        await blocker.query('SELECT 1 FROM sales WHERE transno=$1 FOR NO KEY UPDATE',[id]);
        for (const operation of operations) {
          pending.push(operation().then((value) => ({ value }), (error) => ({ error })));
          let queued = 0;
          for (let i = 0; i < 50 && queued < pending.length; i++) {
            queued = (await fixture.query(`
              SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database()
              AND wait_event_type='Lock' AND query LIKE '%FROM public.sales WHERE transno%FOR NO KEY UPDATE%'
            `)).rows[0].n;
            if (queued < pending.length) await delay(20);
          }
          assert.equal(queued,pending.length);
        }
        await blocker.query('COMMIT');
      } finally {
        await blocker.query('ROLLBACK');
        blocker.release();
        await Promise.all(pending);
      }
      for (const result of await Promise.all(pending)) if (result.error) throw result.error;
    }
    await serialized('T-006',[() => pay('T-006','RWIN'),() => remove('T-006')]);
    assert.equal((await balance('T-006')).paidAmount,'10.00');
    await serialized('T-007',[
      () => remove('T-007'), () => pay('T-007','RLOSE',409),
      () => request(sale('T-007') + '/details/PX002',409,'lisa','PUT',{ quantity:2 }),
    ]);
    assert.equal((await balance('T-007')).paidAmount,'0.00');
    assert.equal((await fixture.query("SELECT quantity FROM salesdetail WHERE transno='T-007'")).rows[0].quantity,'1.00');
    await serialized('T-008',[() => restore('T-008'),() => remove('T-008')]);
    assert.deepEqual((await audit('T-008')).slice(-2).map((row) => row.action),['RESTORE','DELETE']);
    assert.equal((await balance('T-008')).status,'inactive');
    const outcomes = await Promise.all([remove('T-009',[200,409]),remove('T-009',[200,409])]);
    assert.deepEqual(outcomes.map((row) => row.status).sort(),[200,409]);
    assert.equal((await audit('T-009')).filter((entry) => entry.action === 'DELETE').length,1);
    const created = (await request('/api/sales',201,'lisa','POST',{ salesDate:'2026-10-04',custNo:'C0002',empNo:'E0001' })).data.sale;
    assert.equal(created.transNo,'T-012');
  });
});
