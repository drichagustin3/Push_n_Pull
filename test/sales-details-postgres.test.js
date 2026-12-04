const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

test('Sales Detail CRUD with PostgreSQL pricing, RBAC and retirement', {
  skip: process.env.SALES_DETAILS_INTEGRATION !== '1' && 'Requires a disposable PostgreSQL database with the Sales baseline and PR #179.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, 'hopedb_sales_details_test');
  const pool = new Pool({ query_timeout: 10000, connectionTimeoutMillis: 5000 });
  const config = readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: 'http://localhost:3000' }, 'test');
  const app = createApp({ pool, authConfig: config });
  let server;
  t.after(async () => {
    if (server) await new Promise((done) => { server.close(done); server.closeAllConnections(); });
    await app.locals.closeAuthStore();
    await pool.end();
  });
  const { rows: [identity] } = await pool.query(`
    SELECT current_database() AS db, inet_server_addr() = inet '127.0.0.1' AS local,
      inet_server_port() AS port, to_regprocedure('public.salesdetail_require_active_product()') IS NOT NULL AS retirement,
      (SELECT count(*) FROM public.app_user) + (SELECT count(*) FROM public.sales) AS fixtures
  `);
  assert.deepEqual(identity, { db: 'hopedb_sales_details_test', local: true, port: Number(process.env.PGPORT), retirement: true, fixtures: '0' });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  const credentials = {};
  const request = async (path, status, actor = 'admin', method = 'GET', body) => {
    const res = await fetch(url + path, {
      method, headers: {
        Origin: config.origin, Accept: 'application/json',
        ...(credentials[actor]?.cookie ? { Cookie: credentials[actor].cookie } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await res.json();
    assert.ok([status].flat().includes(res.status), `${method} ${path} returned ${res.status} ${JSON.stringify(data)}`);
    return { data, status: res.status, cookie: res.headers.getSetCookie()[0]?.split(';')[0] };
  };
  const password = 'Aa1' + randomBytes(18).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  for (const [name, role, rights] of [
    ['admin', 'admin', []], ['david', 'admin', []], ['super', 'superadmin', []],
    ['viewer', 'user', ['saledetail.view']], ['adder', 'user', ['saledetail.add']],
    ['editor', 'user', ['saledetail.edit']], ['remover', 'user', ['saledetail.delete']],
    ['none', 'user', ['sale.add']],
  ]) {
    const email = name + '@example.test';
    const [firstName, lastName] = { admin: ['Lisa', 'Park'], david: ['David', 'Kim'], viewer: ['Alex', 'Rivera'] }[name] ||
      ['Sales', 'Fixture'];
    const { rows: [actor] } = await pool.query(`
      INSERT INTO app_user(first_name,last_name,email,password_hash,role,status)
      VALUES ($1,$2,$3,$4,$5,'active') RETURNING user_id
    `, [firstName, lastName, email, hash, role]);
    for (const right of rights) await pool.query('INSERT INTO user_permission (user_id,right_code) VALUES ($1,$2)', [actor.user_id, right]);
    credentials[name] = { id: actor.user_id, cookie: (await request('/login', 200, name, 'POST', { email, password })).cookie };
  }
  await pool.query(`
    INSERT INTO customer(custno,custname,payterm) VALUES ('C0001','Fixture','COD');
    INSERT INTO employee(empno,firstname,lastname,gender,birthdate,hiredate)
    VALUES ('E0001','Fixture','Seller','F','1980-01-01','2001-01-01');
    INSERT INTO product(prodcode,description,unit) VALUES
    ('PX001','Historical product','pc'),('PX002','Future only','pc'),
    ('PX003','Concurrent duplicate','pc'),('PX004','Retirement race','pc');
    INSERT INTO pricehist(prodcode,effdate,unitprice,is_deleted) VALUES
    ('PX001','2024-01-01',100,false),('PX001','2024-01-10',999,true),
    ('PX001','2024-02-01',120,false),('PX001','2024-03-01',150,false),
    ('PX002','2024-04-01',99,false),('PX003','2024-01-01',7.35,false),('PX004','2024-01-01',12,false);
  `);
  for (const salesDate of ['2024-01-15','2024-02-01','2024-03-15']) {
    await request('/api/sales', 201, 'admin', 'POST', { salesDate, custNo: 'C0001', empNo: 'E0001' });
  }
  await pool.query("INSERT INTO sales(transno,salesdate,custno,empno,is_deleted) VALUES ('TR000004','2024-01-15','C0001','E0001',true)");
  const details = '/api/sales/T-001/details';
  const line = details + '/PX001';
  const item = { prodCode: 'PX001', quantity: 2 };
  const revoke = async (who, right) => pool.query(
    'UPDATE user_permission SET is_deleted=true WHERE user_id=$1 AND right_code=$2', [credentials[who].id, right]);

  await t.test('view right, inactive parent and input validation', async () => {
    await request(details, 401, 'anonymous');
    await request(details, 403, 'none');
    await request(details, 403, 'adder');
    await request(details, 200, 'viewer');
    await request(details, 200, 'david');
    await request(details, 200, 'super');
    await request('/api/sales/TR000004/details', 404, 'viewer');
    assert.equal((await request('/api/sales/TR000004/details', 200)).data.total, '0.00');
    await request('/api/sales/T-999/details', 404);
    await request('/api/sales/%20/details', 400);
    await request(details + '?status=all&role=admin', 400);
    await request('/api/sales/TR000004/details', 409, 'admin', 'POST', item);
    await request('/api/sales/T-999/details', 404, 'admin', 'POST', item);
    for (const quantity of [0, -1, 1.5, '', null, 'abc', '2', true, 100000000, undefined]) {
      await request(details, 400, 'admin', 'POST', { ...item, quantity });
      await request(line, 400, 'admin', 'PUT', { quantity });
    }
    await request(details, 400, 'admin', 'POST', { quantity: 1 });
    for (const key of ['unitPrice', 'total', 'status', 'stamp', 'transNo']) {
      await request(details, 400, 'admin', 'POST', { ...item, [key]: 1 });
    }
    await request(details, 422, 'admin', 'POST', { ...item, prodCode: 'PX002' });
    await request(details, 422, 'admin', 'POST', { ...item, prodCode: 'PX999' });
  });

  await t.test('legacy stamp rolls back, then eligible prices resolve on each sale date', async () => {
    assert.equal((await request(details, 503, 'adder', 'POST', item)).data.error, 'salesdetail_audit_unavailable');
    assert.equal((await pool.query('SELECT count(*) FROM salesdetail')).rows[0].count, '0');
    assert.equal((await pool.query("SELECT count(*) FROM audit_log WHERE table_name='salesdetail'")).rows[0].count, '0');
    // Test-only prospective fixture. The production stamp contract is DBA-owned.
    await pool.query(`
      DROP VIEW public.salesdetail_active;
      ALTER TABLE public.salesdetail ALTER COLUMN stamp TYPE text;
      CREATE VIEW public.salesdetail_active AS SELECT * FROM public.salesdetail WHERE NOT is_deleted;
      CREATE OR REPLACE TRIGGER salesdetail_biu_stamp BEFORE INSERT OR UPDATE ON public.salesdetail
        FOR EACH ROW EXECUTE FUNCTION public.product_set_stamp();
    `);
    await request(details, 403, 'viewer', 'POST', item);
    const { data: added } = await request(details, 201, 'adder', 'POST', item);
    assert.equal(added.total, '200.00');
    assert.equal(added.detail.unitPrice, '100.00');
    assert.equal(Object.hasOwn(added.detail, 'stamp'), false);
    assert.equal((await request('/api/sales/T-002/details', 201, 'super', 'POST', item)).data.detail.unitPrice, '120.00');
    assert.equal((await request('/api/sales/T-003/details', 201, 'admin', 'POST', item)).data.detail.unitPrice, '150.00');
    await request(details, 409, 'admin', 'POST', item);
    await revoke('adder', 'saledetail.add');
    await request(details, 403, 'adder', 'POST', { ...item, prodCode: 'PX003' });
  });

  await t.test('concurrent duplicate insert commits one row and one audit', async () => {
    const input = { prodCode: 'PX003', quantity: 3 };
    const results = await Promise.all(Array.from({ length: 8 }, () => request(details, [201,409], 'admin', 'POST', input)));
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal((await pool.query("SELECT count(*) FROM audit_log WHERE table_name='salesdetail' AND record_key='T-001|PX003'")).rows[0].count, '1');
  });

  await t.test('retirement preserves history and guards new links', async () => {
    await pool.query("INSERT INTO pricehist(prodcode,effdate,unitprice) VALUES ('PX001','2024-04-01',200)");
    await pool.query("UPDATE product SET is_deleted=true WHERE prodcode='PX001'");
    const historical = (await request(details, 200, 'viewer')).data.details[0];
    assert.equal(historical.description, 'Historical product');
    assert.equal(historical.unitPrice, '100.00');
    assert.equal(Object.hasOwn(historical, 'status'), false);
    await request(details, 422, 'admin', 'POST', item);
    await assert.rejects(pool.query("INSERT INTO salesdetail(transno,prodcode,quantity) VALUES ('T-001','PX001',1)"),
      { constraint: 'salesdetail_requires_active_product' });
    const retiring = await pool.connect();
    try {
      await retiring.query('BEGIN');
      await retiring.query('LOCK TABLE public.salesdetail IN SHARE MODE');
      await retiring.query("UPDATE product SET is_deleted=true WHERE prodcode='PX004'");
      const pending = request(details, 422, 'admin', 'POST', { prodCode: 'PX004', quantity: 1 })
        .then((result) => ({ result }), (error) => ({ error }));
      let waiting = false;
      for (let i = 0; i < 50 && !waiting; i++) {
        waiting = (await pool.query(`SELECT EXISTS (
          SELECT 1 FROM pg_locks WHERE relation = 'public.salesdetail'::regclass
          AND mode = 'RowExclusiveLock' AND NOT granted
        ) AS waiting`)).rows[0].waiting;
        if (!waiting) await delay(20);
      }
      await retiring.query('COMMIT');
      const outcome = await pending;
      if (outcome.error) throw outcome.error;
      assert.ok(waiting, 'the sale detail request waited behind Product retirement');
    } finally {
      await retiring.query('ROLLBACK');
      retiring.release();
    }
  });

  await t.test('backdated catalogue changes reprice existing lines and missing history stays explicit', async () => {
    const third = '/api/sales/T-003/details';
    await pool.query("INSERT INTO pricehist(prodcode,effdate,unitprice) VALUES ('PX001','2024-03-10',175)");
    assert.equal((await request(third, 200)).data.total, '350.00');
    await pool.query("UPDATE pricehist SET is_deleted=true WHERE prodcode='PX001' AND effdate <= '2024-03-15'");
    try {
      const { data } = await request(third, 200);
      assert.equal(data.details[0].unitPrice, null);
      assert.equal(data.details[0].lineTotal, null);
      assert.equal(data.total, null);
      assert.equal((await request('/api/sales?search=T-003', 200)).data.sales[0].total, null);
      await request(third + '/PX001', 422, 'admin', 'PUT', { quantity: 3 });
    } finally {
      await pool.query(`UPDATE pricehist SET is_deleted=false WHERE prodcode='PX001'
        AND effdate IN ('2024-01-01','2024-02-01','2024-03-01')`);
    }
    assert.equal((await request(third, 200)).data.total, '300.00');
  });

  await t.test('edit, soft-delete and revocation preserve accurate totals and audit', async () => {
    await request(line, 403, 'viewer', 'PUT', { quantity: 3 });
    await request(line, 400, 'editor', 'PUT', { quantity: 3, prodCode: 'PX003' });
    const edited = (await request(line, 200, 'editor', 'PUT', { quantity: 3 })).data;
    assert.equal(edited.detail.lineTotal, '300.00');
    assert.equal(edited.total, '322.05');
    assert.equal((await request('/api/sales?search=T-001', 200)).data.sales[0].total, edited.total);
    await revoke('editor', 'saledetail.edit');
    await request(line, 403, 'editor', 'PUT', { quantity: 5 });
    await request(line, 403, 'viewer', 'DELETE');
    assert.equal((await request(line, 200, 'remover', 'DELETE')).data.total, '22.05');
    await request(line, 409, 'admin', 'DELETE');
    await request(line, 404, 'remover', 'DELETE');
    await request(line, 409, 'admin', 'PUT', { quantity: 3 });
    await revoke('remover', 'saledetail.delete');
    await request(details + '/PX003', 403, 'remover', 'DELETE');
    assert.equal((await request(details + '?status=all', 200, 'viewer')).data.details.length, 1);
    const removed = (await request(details + '?status=inactive', 200)).data.details[0];
    assert.equal(removed.status, 'inactive');
    assert.ok(removed.stamp.startsWith('DELETED remover@example.test '));
    const { rows } = await pool.query(`
      SELECT action,action_by FROM audit_log WHERE table_name='salesdetail'
      AND record_key='T-001|PX001' ORDER BY audit_id
    `);
    assert.deepEqual(rows, [
      { action: 'ADD', action_by: 'adder@example.test' },
      { action: 'EDIT', action_by: 'editor@example.test' },
      { action: 'DELETE', action_by: 'remover@example.test' },
    ]);
    await revoke('viewer', 'saledetail.view');
    await request(details, 403, 'viewer');
    await pool.query('UPDATE app_user SET blocked=true WHERE user_id=$1', [credentials.super.id]);
    await request(details, 403, 'super');
    assert.equal((await request(details + '/PX003', 200, 'admin', 'DELETE')).data.total, '0.00');
  });
});
