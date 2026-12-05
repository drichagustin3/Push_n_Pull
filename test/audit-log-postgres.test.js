const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

test('Superadmin audit viewer on disposable PostgreSQL', {
  skip: process.env.AUDIT_LOG_INTEGRATION !== '1' && 'Requires disposable local hopedb_audit_viewer_test and an audit_viewer_runtime reader role.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, 'hopedb_audit_viewer_test');
  const options = { query_timeout: 10000, connectionTimeoutMillis: 5000 };
  const fixture = new Pool(options);
  const pool = new Pool({ ...options, user: 'audit_viewer_runtime' });
  const config = readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: 'http://localhost:3000' }, 'test');
  const servers = [];
  t.after(async () => {
    for (const { server, app } of servers) {
      await new Promise((done) => { server.close(done); server.closeAllConnections(); });
      await app.locals.closeAuthStore();
    }
    await pool.end();
    await fixture.end();
  });
  const { rows: [identity] } = await fixture.query(`
    SELECT current_database() AS db, inet_server_addr() = inet '127.0.0.1' AS local,
      inet_server_port() AS port, current_setting('server_version_num')::int AS version,
      (SELECT count(*) FROM app_user) AS fixtures
  `);
  assert.deepEqual(identity, { db:'hopedb_audit_viewer_test', local:true, port:Number(process.env.PGPORT), version:170012, fixtures:'0' });
  const { rows: [grants] } = await pool.query(`
    SELECT current_user AS role,
      has_column_privilege(current_user,'public.audit_log','audit_id','SELECT') AS metadata,
      has_column_privilege(current_user,'public.audit_log','new_values','SELECT') AS snapshots,
      has_table_privilege(current_user,'public.audit_log','INSERT') AS writes,
      has_table_privilege('anon','public.audit_log','SELECT') AS browser_anon,
      has_table_privilege('authenticated','public.audit_log','SELECT') AS browser_authenticated
  `);
  assert.deepEqual(grants, { role:'audit_viewer_runtime', metadata:true, snapshots:false, writes:false, browser_anon:false, browser_authenticated:false });
  async function start(db) {
    const app = createApp({ pool:db, authConfig:config });
    const server = app.listen(0,'127.0.0.1');
    servers.push({ server, app });
    await once(server,'listening');
    return `http://127.0.0.1:${server.address().port}`;
  }
  const reader = await start(pool);
  const writer = await start(fixture);
  const path = '/api/admin/audit-log';
  const actors = {};
  const request = async (owner, route, expected, who = 'super', { method = 'GET', body, headers = {} } = {}) => {
    const res = await fetch(owner + route, {
      method,
      headers: { Accept: 'application/json', Origin: config.origin,
        ...(actors[who]?.cookie ? { Cookie: actors[who].cookie } : {}),
        ...(body === undefined ? {} : { 'Content-Type':'application/json' }), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await res.json();
    assert.equal(res.status, expected, `${method} ${route} (${who}) returned ${res.status}: ${JSON.stringify(data)}`);
    if (route.startsWith(path)) {
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(res.headers.has('access-control-allow-origin'), false);
      if (expected !== 200) assert.deepEqual(Object.keys(data).sort(), expected === 404 ? ['error'] : ['error','message']);
    }
    return { data, cookie: res.headers.getSetCookie()[0]?.split(';')[0] };
  };
  const audit = async (query = '', expected = 200, who = 'super', extra) =>
    (await request(reader, path + query, expected, who, extra)).data;
  const password = 'Aa1' + randomBytes(18).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  async function login(who) {
    const login = await request(writer, '/login', 200, who, { method:'POST', body:{ email:actors[who].email, password } });
    actors[who].cookie = login.cookie;
  }
  for (const [who, role] of [
    ['super','superadmin'],['admin','admin'],['user','user'],['demoted','superadmin'],['blocked','superadmin'],
    ['expired','superadmin'],['pending','superadmin'],['removed','superadmin'],['version','superadmin'],
  ]) {
    const email = who + '@example.test';
    const { rows: [actor] } = await fixture.query(`
      INSERT INTO app_user(first_name,last_name,email,password_hash,role,status)
      VALUES ('Audit','Fixture',$1,$2,$3,'active') RETURNING user_id
    `, [email, hash, role]);
    actors[who] = { ...actor, email };
    await login(who);
  }
  await fixture.query("INSERT INTO user_permission(user_id,right_code) VALUES ($1,'report.top_sales'),($1,'sale.add')",[actors.user.user_id]);
  await fixture.query(`
    SELECT setval(pg_get_serial_sequence('public.audit_log','audit_id'), 9007199254740993);
    INSERT INTO audit_log(table_name,action,record_key,action_by,action_at,old_values,new_values) VALUES
      ('sales','ADD','PRE-UTC','old-actor@example.test','2024-02-28 23:59:59.999999Z',NULL,NULL),
      ('sales','ADD','T-START','old-actor@example.test','2024-02-29 00:00:00Z',NULL,NULL),
      ('salesdetail','EDIT','T-START|P_01','old-actor@example.test','2024-02-29 12:00:00.123456Z',
        '{"password_hash":"legacy-fixture-secret"}','{"session_token":"legacy-fixture-secret","stamp":"legacy-hidden-stamp"}'),
      ('payment','DELETE','R%01','old-actor@example.test','2024-02-29 23:59:59.999999Z',NULL,NULL),
      ('sales','RESTORE','POST-UTC','old-actor@example.test','2024-03-01 00:00:00Z',NULL,NULL),
      ('customer','ADD','C\\PATH','customer@example.test','2024-02-29 12:00:00Z',NULL,NULL),
      ('product','ADD','P-01','product@example.test','2024-02-29 12:00:00Z',NULL,NULL),
      ('pricehist','EDIT','2024-01-01|P-01','product@example.test','2024-02-29 12:00:00Z',NULL,NULL),
      ('employee','ADD','E-01','hr@example.test','2024-02-29 12:00:00Z',NULL,NULL),
      ('job','EDIT','J01','hr@example.test','2024-02-29 12:00:00Z',NULL,NULL),
      ('department','DELETE','D01','hr@example.test','2024-02-29 12:00:00Z',NULL,NULL),
      ('jobhistory','RESTORE','E-01|J01|2024-01-01','hr@example.test','2024-02-29 12:00:00Z',NULL,NULL),
      ('app_user','ADD','8001','system_rehearsal','2024-02-29 12:00:00Z',NULL,NULL),
      ('user_permission','EDIT','8001|sale.add','system_rehearsal','2024-02-29 12:00:00Z',NULL,NULL),
      ('role','EDIT','user','system_rehearsal','2024-02-29 12:00:00Z',NULL,NULL),
      ('module','ADD','sales','system_rehearsal','2024-02-29 12:00:00Z',NULL,NULL),
      ('rights_catalogue','RESTORE','sale.add','system_rehearsal','2024-02-29 12:00:00Z',NULL,NULL),
      ('auth_session','ADD','legacy-session-key','system_rehearsal','2024-02-29 12:00:00Z',NULL,'{"session_data":"legacy-fixture-secret"}');
    INSERT INTO audit_log(table_name,action,record_key,action_by,action_at)
      SELECT 'sales','ADD','PAGE-' || n,'pager@example.test','2024-02-20 00:00:00.123456Z'
      FROM generate_series(1,107) n;
  `);
  const day = '?startDate=2024-02-29&endDate=2024-02-29';
  const keys = (report) => report.records.map((record) => record.recordKey);
  const digest = async () => (await fixture.query(`
    SELECT md5(string_agg(to_jsonb(a)::text, ',' ORDER BY audit_id)) AS digest FROM public.audit_log a
  `)).rows[0].digest;

  await t.test('only active current Superadmins can read, including direct requests and live session revocation', async () => {
    await audit('',401,'anonymous');
    await audit('',403,'admin',{ headers:{ 'X-Role':'superadmin' } });
    await audit('?role=superadmin',403,'user');
    await audit('',200);
    await audit('',403,'super',{ headers:{ Origin:'https://unrelated.example' } });
    await audit('',403,'super',{ headers:{ 'Sec-Fetch-Site':'same-site' } });
    await audit('',200,'super',{ headers:{ 'Sec-Fetch-Site':'same-origin' } });
    await fixture.query('UPDATE app_user SET blocked=true WHERE user_id=$1',[actors.blocked.user_id]);
    await audit('',403,'blocked');
    await fixture.query("UPDATE app_user SET status='pending' WHERE user_id=$1",[actors.pending.user_id]);
    await audit('',403,'pending');
    await fixture.query('UPDATE app_user SET is_deleted=true WHERE user_id=$1',[actors.removed.user_id]);
    await audit('',401,'removed');
    await fixture.query('UPDATE app_user SET session_version=session_version+1 WHERE user_id=$1',[actors.version.user_id]);
    await audit('',401,'version');
    await fixture.query(`
      UPDATE auth_session SET sess=jsonb_set(sess::jsonb,'{expiresAt}','1')::json
      WHERE sess->'user'->>'user_id'=$1
    `, [actors.expired.user_id]);
    await audit('',401,'expired');
    await request(writer,`/api/users/${actors.demoted.user_id}/role`,200,'super',{ method:'PUT',body:{ role:'admin' } });
    await audit('',401,'demoted');
    await login('demoted');
    await audit('',403,'demoted');
  });

  await t.test('action aliases, recorded actors and exact table/module filters combine without relabeling history', async () => {
    for (const [stored,label,key] of [
      ['ADD','CREATED','T-START'], ['EDIT','EDITED','T-START|P_01'],
      ['DELETE','DELETED','R%01'], ['RESTORE','RESTORED','POST-UTC'],
    ]) {
      for (const action of [stored,label.toLowerCase()]) {
        const { records } = await audit('?email=OLD-ACTOR%40example.test&action=' + action + '&startDate=2024-02-29');
        assert.equal(records.length,1);
        assert.equal(records[0].recordKey,key);
        assert.equal(records[0].action,label);
        assert.equal(records[0].storedAction,stored);
        assert.equal(records[0].actionBy,'old-actor@example.test');
      }
    }
    for (const [module, tables] of [
      ['sales',['payment','sales','salesdetail']],['customer',['customer']],['product',['pricehist','product']],
      ['human_resources',['department','employee','job','jobhistory']],
      ['users',['app_user','module','rights_catalogue','role','user_permission']],
    ]) {
      const { records } = await audit(day + '&module=' + module);
      assert.deepEqual([...new Set(records.map((r) => r.tableName))].sort(),tables);
    }
    assert.deepEqual(keys(await audit(day + '&module=sales&tableName=SALESDETAIL&action=edited&search=p_01')),['T-START|P_01']);
    assert.deepEqual(keys(await audit(day + '&module=sales&tableName=customer')),[]);
    assert.equal((await audit(day + '&actor=system_rehearsal&module=users')).pagination.total,5);
    await audit('?userId=1',400);
  });

  await t.test('UTC boundaries are inclusive by day with literal wildcard and keyword matching', async () => {
    const { records } = await audit(day + '&module=sales');
    assert.deepEqual(records.map(({ actionAt }) => actionAt), [
      '2024-02-29T23:59:59.999999Z','2024-02-29T12:00:00.123456Z','2024-02-29T00:00:00.000000Z',
    ]);
    assert.deepEqual(keys(await audit('?module=sales&startDate=2024-03-01')),['POST-UTC']);
    assert.deepEqual(keys(await audit('?module=sales&actor=old-actor%40example.test&endDate=2024-02-28')),['PRE-UTC']);
    for (const [search, expected, filter] of [['%', ['R%01'], 'sales'],['_', ['T-START|P_01'], 'sales'],['\\',['C\\PATH'], 'customer']]) {
      assert.deepEqual(keys(await audit(day + '&module=' + filter + '&search=' + encodeURIComponent(search))),expected);
    }
    assert.equal((await audit(day + '&search=old-actor')).pagination.total,3);
    assert.equal((await audit(day + '&search=PRICEHIST')).pagination.total,1);
    assert.deepEqual(keys(await audit(day + '&search=' + encodeURIComponent("x' OR 1=1 --"))),[]);
  });

  await t.test('pagination is bounded, stable on equal timestamps, and keeps bigint IDs exact', async () => {
    const defaults = await audit('?search=PAGE-');
    assert.deepEqual(defaults.pagination,{ page:1,pageSize:25,total:107,totalPages:5,hasMore:true });
    const visited = [];
    for (let page = 1; page <= 5; page++) visited.push(...(await audit('?search=PAGE-&page=' + page)).records);
    assert.equal(new Set(visited.map((row) => row.auditId)).size,107);
    assert.ok(visited.every((row,i) => BigInt(row.auditId) > BigInt(Number.MAX_SAFE_INTEGER) &&
      (i === 0 || BigInt(visited[i-1].auditId) > BigInt(row.auditId))));
    const maximum = await audit('?search=PAGE-&pageSize=100&page=2');
    assert.equal(maximum.records.length,7);
    assert.deepEqual(maximum.pagination,{ page:2,pageSize:100,total:107,totalPages:2,hasMore:false });
    assert.deepEqual(await audit('?search=PAGE-&page=6'),{ records:[],pagination:{page:6,pageSize:25,total:107,totalPages:5,hasMore:false} });
    assert.deepEqual(await audit('?search=no-matching-value'),{ records:[],pagination:{page:1,pageSize:25,total:0,totalPages:0,hasMore:false} });
  });

  await t.test('unsupported, repeated, malformed and over-limit filters return 400', async () => {
    for (const query of [
      '?action=missing','?action=ADD&action=EDIT','?tableName=a%27','?module=reports','?module=constructor',
      '?startDate=2023-02-29','?endDate=2024-02-29T12:00:00Z','?startDate=2024-03-01&endDate=2024-02-29',
      '?email=invalid','?actor=a&email=foo%40example.test','?search=','?search=%00','?search='+'x'.repeat(101),
      '?page=0','?page=-1','?page=1.5','?page=1000001','?pageSize=0','?pageSize=101',
      '?sort=action_at','?actor[]=x','?includeSnapshots=true',
    ]) assert.equal((await audit(query,400)).error,'validation_error');
  });

  await t.test('metadata reads leave history unchanged and exclude legacy payloads and credential keys', async () => {
    const before = await digest();
    const data = await audit(day);
    for (const record of data.records) {
      assert.deepEqual(Object.keys(record).sort(), ['action','actionAt','actionBy','auditId','recordKey','storedAction','tableName']);
    }
    assert.equal(data.records.find((record) => record.tableName === 'auth_session').recordKey,null);
    assert.doesNotMatch(JSON.stringify(data), /legacy-fixture-secret|legacy-session-key|legacy-hidden-stamp/);
    for (const term of ['legacy-fixture-secret','legacy-session-key','legacy-hidden-stamp']) {
      assert.deepEqual(keys(await audit('?search=' + term)),[]);
    }
    await audit('',404,'super',{ method:'POST' });
    await audit('',404,'super',{ method:'DELETE' });
    assert.deepEqual(await digest(),before);
    await fixture.query('REVOKE SELECT (audit_id) ON public.audit_log FROM audit_viewer_runtime');
    try {
      assert.deepEqual(await audit('',503),{ error:'audit_log_unavailable', message:'Audit history is temporarily unavailable.' });
    } finally {
      await fixture.query('GRANT SELECT (audit_id) ON public.audit_log TO audit_viewer_runtime');
    }
    assert.equal(await digest(),before);
  });

  await t.test('real account and rights audit events are readable through the authorized viewer', async () => {
    await request(writer,`/api/users/${actors.user.user_id}/rights`,200,'admin',{
      method:'PUT',body:{ rightCodes:['report.top_sales','sale.add','customer.edit'] },
    });
    assert.deepEqual(keys(await audit('?email=admin%40example.test&tableName=user_permission&action=CREATED')),
      [actors.user.user_id + '|customer.edit']);
    assert.ok(keys(await audit('?module=users&email=super%40example.test&tableName=app_user&action=EDITED')).includes(actors.demoted.user_id));
  });

  if (process.env.AUDIT_LOG_COMBINED === '1') {
    await t.test('combined Sprint 4 Sales lifecycle writes appear in the audit viewer', async () => {
      await fixture.query(`
        INSERT INTO customer(custno,custname,payterm) VALUES ('C0001','Fixture','COD');
        INSERT INTO employee(empno,firstname,lastname,gender,birthdate,hiredate)
          VALUES ('E0001','Fixture','Seller','F','1980-01-01','2001-01-01');
      `);
      const { data: { sale } } = await request(writer,'/api/sales',201,'super',{
        method:'POST',body:{ salesDate:'2024-02-29',custNo:'C0001',empNo:'E0001' },
      });
      await request(writer,'/api/sales/' + sale.transNo,200,'super',{ method:'DELETE' });
      await request(writer,'/api/sales/' + sale.transNo + '/restore',200,'super',{ method:'POST' });
      const result = await audit('?module=sales&actor=super%40example.test&search=' + sale.transNo);
      assert.deepEqual(result.records.map(({ action }) => action),['RESTORED','DELETED','CREATED']);
      assert.ok(result.records.every((record) => record.recordKey === sale.transNo));
    });
  }
});
