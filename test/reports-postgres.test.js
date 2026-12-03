const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

test('Reports Part 1 with live PostgreSQL and granular permissions', {
  skip: process.env.REPORTS_INTEGRATION !== '1' && 'Requires a disposable local hopedb_reports_test database.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, 'hopedb_reports_test');
  const options = { query_timeout: 10000, connectionTimeoutMillis: 5000 };
  const fixture = new Pool(options);
  const runtimeUser = process.env.REPORTS_INTEGRATION_RUNTIME;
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
      inet_server_port() AS port, current_setting('server_version_num')::int AS version,
      (SELECT count(*) FROM app_user) + (SELECT count(*) FROM employee) + (SELECT count(*) FROM product) AS fixtures
  `);
  assert.deepEqual(identity, { db: 'hopedb_reports_test', local: true, port: Number(process.env.PGPORT), version: 170012, fixtures: '0' });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  const actors = {};
  const request = async (path, status, who = 'lisa', body) => {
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
    assert.equal(res.status, status, `${path} (${who}) returned ${res.status} ${JSON.stringify(data)}`);
    if (path.startsWith('/api/reports/')) {
      assert.equal(res.headers.get('cache-control'), 'no-store');
      if (status !== 200) assert.deepEqual(Object.keys(data).sort(), ['error', 'message']);
    }
    return { data, cookie: res.headers.getSetCookie()[0]?.split(';')[0] };
  };

  const product = '/api/reports/product-master';
  const active = '/api/reports/active-employees';
  const all = '/api/reports/all-employees';
  const history = '/api/reports/employee-job-history/';
  const routes = [product, active, all, history + 'E0001'];
  const rights = ['report.product_master', 'report.active_emp', 'report.all_emp', 'report.emp_job_history'];
  const password = 'Aa1' + randomBytes(18).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  for (const [who, role, firstName, lastName, grants] of [
    ['lisa', 'admin', 'Lisa', 'Park', []], ['david', 'admin', 'David', 'Kim', []],
    ['super', 'superadmin', 'Approved', 'Superadmin', []],
    ['alex', 'user', 'Alex', 'Rivera', [rights[3], 'jobhistory.view']],
    ['product', 'user', 'Product', 'Reader', [rights[0]]],
    ['active', 'user', 'Active', 'Reader', [rights[1]]],
    ['all', 'user', 'Roster', 'Reader', [rights[2]]],
    ['reportOnly', 'user', 'Report', 'Reader', [rights[3]]],
    ['hrOnly', 'user', 'HR', 'Reader', ['jobhistory.view']],
    ['unlinked', 'user', 'Unlinked', 'Reader', [rights[3], 'jobhistory.view']],
  ]) {
    const email = who.toLowerCase() + '@example.test';
    const { rows: [actor] } = await fixture.query(`
      INSERT INTO app_user(first_name,last_name,email,password_hash,role,status)
      VALUES ($1,$2,$3,$4,$5,'active') RETURNING user_id
    `, [firstName, lastName, email, hash, role]);
    for (const right of grants) await fixture.query('INSERT INTO user_permission(user_id,right_code) VALUES ($1,$2)', [actor.user_id, right]);
    actors[who] = { ...actor, name: firstName + ' ' + lastName, cookie: (await request('/login', 200, who, { email, password })).cookie };
  }
  const read = async (path, title, who = 'lisa') => {
    const before = Date.now();
    const { data } = await request(path, 200, who);
    assert.equal(data.reportTitle, title);
    assert.equal(data.generatedBy, actors[who].name);
    assert.ok(Date.parse(data.generatedAt) >= before && Date.parse(data.generatedAt) <= Date.now());
    assert.equal(new Date(data.generatedAt).toISOString(), data.generatedAt);
    assert.ok(Array.isArray(data.rows));
    assert.equal(data.recordCount, data.rows.length);
    assert.deepEqual(Object.keys(data).sort(), [
      'generatedAt', 'generatedBy', 'recordCount', 'reportTitle', 'rows', ...(path.startsWith(history) ? ['employee'] : []),
    ].sort());
    return data;
  };

  await t.test('empty reports have consistent metadata and missing history subjects return 404', async () => {
    for (const [path, title] of [[product, 'Product Master List'], [active, 'Active Employees'], [all, 'All Employees']]) {
      assert.deepEqual((await read(path, title)).rows, []);
    }
    await request(history + 'E0001', 404);
  });

  await fixture.query(`
    INSERT INTO product(prodcode,description,unit,is_deleted) VALUES
      ('P00001','Priced product','pc',false), ('P00002','Missing price','pcs',false),
      ('P00003','Future price only','ea',false), ('P00004','Retired product','box',true);
    INSERT INTO pricehist(prodcode,effdate,unitprice,is_deleted) VALUES
      ('P00001',CURRENT_DATE-2,25.01,false), ('P00001',CURRENT_DATE-1,88.88,true),
      ('P00001',CURRENT_DATE,99999999.99,false), ('P00001',CURRENT_DATE+1,65.13,false),
      ('P00003',CURRENT_DATE+1,15.00,false);
    INSERT INTO employee(empno,firstname,lastname,gender,birthdate,hiredate,sepdate,is_deleted) VALUES
      ('E0001','Alex','Rivera','M','1981-01-01','2001-05-01',NULL,false),
      ('E0002','Former','Employee','F','1982-02-02','2002-03-01','2024-03-07',false),
      ('E0003','Deleted','Employee','F','1983-03-03','2003-02-01',NULL,true),
      ('E0004','Unassigned','Staff','M','1984-04-04','2004-01-01',NULL,false),
      ('E0005','Old','Titles','M','1985-05-05','2005-01-01',NULL,false);
    INSERT INTO job(jobcode,jobdesc,is_deleted) VALUES
      ('J001','Analyst',false),('J002','Senior Analyst',false),('J003','Future Job',false),
      ('J004','Retired Title',true);
    INSERT INTO department(deptcode,deptname,is_deleted) VALUES
      ('D01','Support',false),('D02','Engineering',false),('D03','Former Department',true);
    INSERT INTO jobhistory(empno,jobcode,deptcode,effdate,salary,is_deleted) VALUES
      ('E0001','J001','D01','2020-01-01',75000.55,false),
      ('E0001','J002','D02',CURRENT_DATE,90000.05,false),
      ('E0001','J003','D02',CURRENT_DATE+1,95000.10,false),
      ('E0001','J004','D03','2023-10-01',91000.17,true),
      ('E0002','J004','D03','2020-01-01',85000.67,false),
      ('E0003','J001','D01','2020-01-01',86000.14,false),
      ('E0005','J004','D03','2020-01-01',92000.42,false);
  `);
  await fixture.query("UPDATE app_user SET empno='E0001' WHERE user_id=ANY($1::bigint[])", [[actors.alex.user_id, actors.reportOnly.user_id]]);

  await t.test('product report uses the exact current price and retains even unpriced active products', async () => {
    const expected = [
      { prodCode: 'P00001', description: 'Priced product', unit: 'pc', unitPrice: '99999999.99' },
      { prodCode: 'P00002', description: 'Missing price', unit: 'pcs', unitPrice: null },
      { prodCode: 'P00003', description: 'Future price only', unit: 'ea', unitPrice: null },
    ];
    assert.deepEqual((await read(product, 'Product Master List', 'product')).rows, expected);
    assert.deepEqual((await read(product, 'Product Master List', 'david')).rows, expected);
    await fixture.query("UPDATE pricehist SET is_deleted=true WHERE prodcode='P00001' AND effdate=CURRENT_DATE");
    try {
      assert.equal((await read(product, 'Product Master List', 'product')).rows[0].unitPrice, '25.01');
    } finally {
      await fixture.query("UPDATE pricehist SET is_deleted=false WHERE prodcode='P00001' AND effdate=CURRENT_DATE");
    }
  });

  await t.test('active and all rosters distinguish employment from deletion and omit private fields', async () => {
    const visible = (await read(active, 'Active Employees', 'active')).rows;
    assert.deepEqual(visible, [
      { empNo: 'E0001', firstName: 'Alex', lastName: 'Rivera', hireDate: '2001-05-01', jobDescription: 'Senior Analyst', departmentName: 'Engineering' },
      { empNo: 'E0004', firstName: 'Unassigned', lastName: 'Staff', hireDate: '2004-01-01', jobDescription: null, departmentName: null },
      { empNo: 'E0005', firstName: 'Old', lastName: 'Titles', hireDate: '2005-01-01', jobDescription: null, departmentName: null },
    ]);
    const roster = (await read(all, 'All Employees', 'all')).rows;
    assert.deepEqual(roster.map((r) => r.empNo), ['E0002', 'E0001', 'E0004', 'E0005']);
    assert.deepEqual(roster[0], {
      empNo: 'E0002', firstName: 'Former', lastName: 'Employee', hireDate: '2002-03-01', sepDate: '2024-03-07', employmentStatus: 'separated',
    });
    assert.ok(roster.slice(1).every((r) => r.employmentStatus === 'active' && r.sepDate === null && !Object.hasOwn(r, 'recordStatus')));
    const admin = (await read(all, 'All Employees', 'super')).rows;
    assert.equal(admin.length, 5);
    assert.deepEqual(admin[0], {
      empNo: 'E0003', firstName: 'Deleted', lastName: 'Employee', hireDate: '2003-02-01', sepDate: null,
      employmentStatus: 'active', recordStatus: 'inactive',
    });
    for (const record of [...visible, ...roster, ...admin]) {
      for (const key of ['birthDate', 'salary', 'stamp', 'email', 'address', 'gender']) assert.equal(Object.hasOwn(record, key), false);
    }
  });

  await t.test('history requires the HR grant and employee link and retains historical lookup names', async () => {
    const report = await read(history + 'E0001', 'Employee Job History', 'alex');
    assert.deepEqual(report.employee, { empNo: 'E0001', firstName: 'Alex', lastName: 'Rivera' });
    assert.deepEqual(report.rows.map((r) => [r.jobDescription, r.departmentName, r.salary]), [
      ['Analyst', 'Support', '75000.55'], ['Senior Analyst', 'Engineering', '90000.05'], ['Future Job', 'Engineering', '95000.10'],
    ]);
    assert.equal(report.rows[0].effDate, '2020-01-01');
    assert.ok(report.rows.every((r) => !Object.hasOwn(r, 'status') && !Object.hasOwn(r, 'stamp')));
    await request(history + 'E0002', 403, 'alex');
    await request(history + 'E9999', 403, 'alex');
    await request(history + 'E0001', 403, 'reportOnly');
    await request(history + 'E0001', 403, 'hrOnly');
    await request(history + 'E0001', 403, 'unlinked');
    await request(history + 'E0001?empNo=E0002', 400, 'alex');
    await request(history + 'TOOLONG', 400);
    await request(history + 'E9999', 404, 'super');
    assert.deepEqual((await read(history + 'E0004', 'Employee Job History', 'david')).rows, []);
    const admin = (await read(history + 'E0001', 'Employee Job History', 'super')).rows;
    assert.equal(admin.length, 4);
    assert.equal(admin[1].status, 'inactive');
    assert.equal(admin[1].jobDescription, 'Retired Title');
    assert.equal(admin[1].departmentName, 'Former Department');
    assert.equal(Object.hasOwn(admin[1], 'stamp'), false);
    const separated = (await read(history + 'E0002', 'Employee Job History')).rows;
    assert.equal(separated[0].jobDescription, 'Retired Title');
    assert.equal(separated[0].status, 'active');
    await read(history + 'E0003', 'Employee Job History');
    await fixture.query("UPDATE app_user SET empno=NULL WHERE user_id=$1", [actors.alex.user_id]);
    await request(history + 'E0001', 403, 'alex');
    await fixture.query("UPDATE app_user SET empno='E0001' WHERE user_id=$1", [actors.alex.user_id]);
    // Same authenticated session, after only the HR history grant is removed.
    await fixture.query("UPDATE user_permission SET is_deleted=true WHERE user_id=$1 AND right_code='jobhistory.view'", [actors.alex.user_id]);
    await request(history + 'E0001', 403, 'alex');
    await fixture.query("UPDATE user_permission SET is_deleted=false WHERE user_id=$1 AND right_code='jobhistory.view'", [actors.alex.user_id]);
  });

  await t.test('each report enforces exact grants, live revocation, blocked accounts and module access', async () => {
    const permitted = ['product', 'active', 'all', 'alex'];
    for (const path of routes) {
      await request(path, 401, 'anonymous');
      await request(path, 200, 'lisa');
      await request(path, 200, 'super');
    }
    for (const [index, who] of permitted.entries()) {
      for (const [routeIndex, path] of routes.entries()) await request(path, routeIndex === index ? 200 : 403, who);
      await fixture.query('UPDATE user_permission SET is_deleted=true WHERE user_id=$1 AND right_code=$2', [actors[who].user_id, rights[index]]);
      await request(routes[index], 403, who);
    }
    await fixture.query('UPDATE app_user SET blocked=true WHERE user_id=$1', [actors.david.user_id]);
    await request(product, 403, 'david');
    // A blocked session is destroyed on the first request.
    for (const path of routes.slice(1)) await request(path, 401, 'david');
  });
});
