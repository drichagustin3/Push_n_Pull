'use strict';

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { isAbsolute, join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { readAuthConfig } = require('../src/auth/config');
const { createApp } = require('../src/create-app');

const reports = [
  ['product-master', 'product_master', 'Product Master List'],
  ['active-employees', 'active_emp', 'Active Employees'],
  ['all-employees', 'all_emp', 'All Employees'],
  ['employee-job-history', 'emp_job_history', 'Employee Job History'],
  ['top-customers', 'top_customers', 'Top Customers'],
  ['top-products', 'top_products', 'Top Products'],
  ['top-sales', 'top_sales', 'Top Sales'],
].map(([id, right, title]) => ({ id, right: 'report.' + right, title }));

const [product, active, all, history, ...analytics] = reports;
const api = '/api/reports/';
const guideRange = ['2026-10-01', '2026-10-08'];
const filter = ([fromDate, toDate], topN) => ({
  fromDate, toDate, ...(topN === undefined ? {} : { topN }),
});
function reportPath(report, query = analytics.includes(report) ? filter(guideRange) : {}) {
  const params = new URLSearchParams(query);
  return api + report.id + (report === history ? '/E0001' : '') + (params.size ? '?' + params : '');
}

const html = readFileSync(join(__dirname, '../public/reports.html'), 'utf8');
const css = readFileSync(join(__dirname, '../public/reports.css'), 'utf8');
const js = readFileSync(join(__dirname, '../public/reports.js'), 'utf8');

// Only the DOM operations used by mount. Browser checks below exercise real markup and CSS.
class Element extends EventTarget {
  children = [];
  dataset = {};
  style = {};
  value = '';
  attributes = new Map();
  #text = '';

  constructor(tag = 'div') {
    super();
    this.tag = tag;
  }

  set textContent(value) {
    this.#text = value;
    this.replaceChildren();
  }

  get textContent() {
    return this.#text + this.children.map((child) => child.textContent).join('');
  }

  append(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(key, value) { this.attributes.set(key, value); }
  querySelectorAll(selector) {
    const match = selector === '[role="tab"]' ? (el) => el.role === 'tab' : (el) => el.tag === selector;
    return this.children.flatMap((child) => [
      ...(match(child) ? [child] : []), ...child.querySelectorAll(selector),
    ]);
  }
  click() { this.dispatchEvent(new Event('click')); }
}

function mountReports(t, rightCodes, fetchImpl) {
  const elements = new Map([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, new Element()]));
  const get = (id) => {
    assert.ok(elements.has(id), id);
    return elements.get(id);
  };
  const document = Object.assign(new EventTarget(), {
    readyState: 'loading',
    createElement: (tag) => new Element(tag),
  });
  const readSheet = () => Object.fromEntries([
    'reportActiveTitle', 'reportMetaInfo', 'reportSummaryMetric', 'reportTableHead', 'reportTableBody', 'reportsStatus',
  ].map((id) => [id, get(id).textContent]));
  const window = Object.assign(new EventTarget(), { print: t.mock.fn(readSheet) });
  runInNewContext(js, { window, document, URLSearchParams, fetch: fetchImpl }, { filename: 'public/reports.js' });
  const mounted = window.HopeReports.mount({ querySelector: (selector) => get(selector.slice(1)) }, {
    rightCodes, fetchImpl,
  });
  const tabs = () => get('reportTabs').querySelectorAll('[role="tab"]');
  return { ...mounted, get, tabs, readSheet, print: window.print, window, document };
}

const uiReport = (title, rows, total) => ({
  reportTitle: title, generatedAt: '2026-12-11T02:00:00.000Z', generatedBy: 'Test Reader',
  recordCount: rows.length, rows, grandTotalSales: total,
});
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

function assertUnprintable(ui) {
  const calls = ui.print.mock.callCount();
  for (const id of ['reportPrintBtn', 'reportPdfBtn']) {
    assert.equal(ui.get(id).disabled, true, id);
    ui.get(id).click();
  }
  assert.equal(ui.print.mock.callCount(), calls);
  assert.equal(ui.get('reportSheet').dataset.printable, 'false');
}

test('UI-01 Print Report and Save as PDF pass the rendered sheet to the default browser print handler', async (t) => {
  const [customers, products] = analytics;
  const ui = mountReports(t, [customers.right, products.right], async (url) => {
    if (url.startsWith(api + customers.id + '?')) {
      return reply(uiReport(customers.title, [{ customerName: 'Fixture Customer', totalSales: '41.50' }], '41.50'));
    }
    assert.ok(url.startsWith(api + products.id + '?'), url);
    return reply(uiReport(products.title, [{ description: 'Fixture Product', totalSales: '19.75' }], '41.50'));
  });
  await ui.runActiveReport();
  ui.get('reportPrintBtn').click();
  const print = ui.print.mock.calls[0].result;
  assert.equal(print.reportActiveTitle, customers.title);
  assert.match(print.reportMetaInfo, /^By Test Reader \| Generated .+ \| 1 record\(s\)$/);
  assert.equal(print.reportTableHead, 'Customer NameTotal Sales');
  assert.equal(print.reportTableBody, 'Fixture Customer41.50');
  assert.equal(print.reportSummaryMetric, 'Grand Total Sales: 41.50');
  ui.tabs().find((tab) => tab.dataset.reportId === products.id).click();
  await ui.runActiveReport();
  ui.get('reportPdfBtn').click();
  assert.equal(ui.print.mock.callCount(), 2);
  const pdf = ui.print.mock.calls[1].result;
  assert.equal(pdf.reportActiveTitle, products.title);
  assert.equal(pdf.reportTableBody, 'Fixture Product19.75');
  assert.equal(pdf.reportSummaryMetric, 'Grand Total Sales: 41.50');
  assert.match(pdf.reportsStatus, /print dialog destination "Save as PDF"/);
});

test('UI-02 mounted tabs reflect each canonical right and an empty report clears previous data', async (t) => {
  const [customers] = analytics;
  let saleRows = [{ customerName: 'Previous Customer' }];
  const ui = mountReports(t, [customers.right], async () =>
    reply(uiReport(customers.title, saleRows, saleRows.length ? '10.00' : '0.00')));
  await ui.runActiveReport();
  assert.match(ui.readSheet().reportTableBody, /Previous Customer/);
  saleRows = [];
  await ui.runActiveReport();
  ui.get('reportPrintBtn').click();
  const printed = ui.print.mock.calls[0].result;
  assert.equal(printed.reportTableBody, 'No records match the current report filters.');
  assert.match(printed.reportMetaInfo, /0 record\(s\)$/);
  assert.equal(printed.reportSummaryMetric, 'Grand Total Sales: 0.00');

  for (const { id, right } of reports) {
    ui.refreshPermissions([right]);
    assert.deepEqual(ui.tabs().map((tab) => tab.dataset.reportId), [id]);
    assert.equal(ui.tabs()[0].attributes.get('aria-selected'), 'true');
  }
  ui.refreshPermissions(['customer.add']);
  assert.deepEqual(ui.tabs(), []);
});

test('UI-03 print stylesheet hides report controls and retains the sheet', () => {
  for (const id of ['reportTabs', 'reportFilterForm']) {
    assert.match(html, new RegExp('id="' + id + '"[^>]+class="[^"]*\\bno-print\\b'));
  }
  assert.match(html, /<header[^>]+class="[^"]*\bno-print\b/);
  const printRules = css.slice(css.indexOf('@media print'));
  assert.match(printRules, /\.no-print,[^{]+#workspaceStatus,[^{]+\.erp-report-sheet\[data-printable="false"\]\s*\{\s*display:\s*none\s*!important/);
  assert.match(printRules, /\.erp-table-wrap\s*\{\s*overflow:\s*visible\s*!important/);
  assert.doesNotMatch(printRules, /\.erp-report-sheet\s*\{[^}]*display:\s*none/);
});

test('UI-04 a failed refresh invalidates printable output and a retry restores it', async (t) => {
  const [customers] = analytics;
  let fail = false;
  const ui = mountReports(t, [customers.right], async () => fail
    ? reply({ message: 'Private database error' }, 503)
    : reply(uiReport(customers.title, [{ customerName: 'Old Customer' }], '44.00')));
  await ui.runActiveReport();
  fail = true;
  await ui.runActiveReport();
  assertUnprintable(ui);
  const sheet = ui.readSheet();
  assert.equal(sheet.reportTableBody, 'Reports are temporarily unavailable. Try again.');
  assert.deepEqual([sheet.reportSummaryMetric, sheet.reportMetaInfo, sheet.reportTableHead], ['', '', '']);
  assert.doesNotMatch(sheet.reportsStatus, /private/i);
  fail = false;
  await ui.runActiveReport();
  ui.get('reportPrintBtn').click();
  assert.equal(ui.print.mock.calls[0].result.reportSummaryMetric, 'Grand Total Sales: 44.00');
});

test('UI-05 selecting a filtered tab clears previous output and requires a successful run before printing', async (t) => {
  const [customers, products] = analytics;
  const ui = mountReports(t, [customers.right, products.right], async () =>
    reply(uiReport(customers.title, [{ customerName: 'Old Customer' }], '44.00')));
  await ui.runActiveReport();
  ui.tabs().find((tab) => tab.dataset.reportId === products.id).click();
  assertUnprintable(ui);
  const sheet = ui.readSheet();
  assert.equal(sheet.reportActiveTitle, products.title);
  assert.doesNotMatch(sheet.reportTableBody, /Old Customer/);
  assert.deepEqual([sheet.reportSummaryMetric, sheet.reportMetaInfo, sheet.reportTableHead], ['', '', '']);
  assert.match(sheet.reportsStatus, /Set filters and click Run Report/);
});

test('UI-06 invalid criteria, authorization, network and malformed responses stay unprintable', async (t) => {
  const [customers] = analytics;
  const result = uiReport(customers.title, [{ customerName: 'Old Customer' }], '44.00');
  let next = () => reply(result);
  const ui = mountReports(t, [customers.right], () => next());
  assertUnprintable(ui);
  for (const [failure, feedback] of [
    [() => { throw new TypeError('private transport'); }, /Unable to load/],
    [() => reply({ message: 'private response' }, 400), /Check the report filters/],
    [() => reply({}, 401), /Sign in again/],
    [() => reply({}, 403), /permission/],
    [() => reply({}, 409), /pricing or quantity/],
    [() => reply({ error: 'private details' }, 500), /temporarily unavailable/],
    [() => ({ ok: true, json: async () => { throw new SyntaxError('private data'); } }), /Unable to load/],
    [() => reply({ ...result, recordCount: 0 }), /invalid data/],
    [() => reply(null), /invalid data/],
  ]) {
    next = () => reply(result);
    await ui.runActiveReport();
    assert.equal(ui.get('reportPrintBtn').disabled, false);
    next = failure;
    await ui.runActiveReport();
    assertUnprintable(ui);
    assert.match(ui.readSheet().reportsStatus, feedback);
    assert.doesNotMatch(ui.readSheet().reportsStatus, /private/);
    assert.equal(ui.readSheet().reportMetaInfo, '');
  }
  ui.get('reportFromDate').value = '';
  await ui.runActiveReport();
  assertUnprintable(ui);
  assert.match(ui.readSheet().reportsStatus, /Both From Date and To Date are required/);
});

test('UI-07 changing or resetting filters invalidates a successful report and any pending response', async (t) => {
  const [customers] = analytics;
  const result = uiReport(customers.title, [{ customerName: 'Old Customer' }], '44.00');
  let deferred;
  const ui = mountReports(t, [customers.right], () => deferred?.promise ?? reply(result));
  await ui.runActiveReport();
  const topN = ui.get('reportTopN');
  topN.value = '1';
  topN.dispatchEvent(new Event('input'));
  assertUnprintable(ui);
  assert.doesNotMatch(ui.readSheet().reportTableBody, /Old Customer/);
  await ui.runActiveReport();
  ui.get('reportResetBtn').click();
  assert.equal(topN.value, '');
  assertUnprintable(ui);

  await ui.runActiveReport();
  // The browser print event also checks a filter set without an input event.
  topN.value = '2';
  ui.window.dispatchEvent(new Event('beforeprint'));
  assertUnprintable(ui);
  deferred = Promise.withResolvers();
  const pending = ui.runActiveReport();
  assertUnprintable(ui);
  assert.match(ui.readSheet().reportsStatus, /Loading Top Customers/);
  topN.value = '3';
  topN.dispatchEvent(new Event('change'));
  deferred.resolve(reply(result));
  await pending;
  assertUnprintable(ui);
  assert.doesNotMatch(ui.readSheet().reportTableBody, /Old Customer/);
});

test('UI-08 delayed report success or failure cannot replace a newer successful report', async (t) => {
  const [customers, products] = analytics;
  const old = uiReport(customers.title, [{ customerName: 'Old Customer' }], '44.00');
  const latest = uiReport(products.title, [{ description: 'Current Product' }], '21.00');
  const delayed = Promise.withResolvers();
  const ui = mountReports(t, [customers.right, products.right], (url) =>
    url.includes(customers.id) ? delayed.promise : reply(latest));
  const original = ui.runActiveReport();
  ui.tabs().find((tab) => tab.dataset.reportId === products.id).click();
  await ui.runActiveReport();
  delayed.resolve(reply(old));
  await original;
  assert.equal(ui.readSheet().reportActiveTitle, products.title);
  assert.match(ui.readSheet().reportTableBody, /Current Product/);

  const oldRefresh = Promise.withResolvers();
  let newer = false;
  const refreshed = mountReports(t, [products.right], () => newer ? reply(latest) : oldRefresh.promise);
  const failed = refreshed.runActiveReport();
  newer = true;
  await refreshed.runActiveReport();
  oldRefresh.reject(new Error('delayed failure'));
  await failed;
  refreshed.get('reportPdfBtn').click();
  assert.equal(refreshed.print.mock.calls[0].result.reportSummaryMetric, 'Grand Total Sales: 21.00');
});

test('UI-09 employee selection and live permission refresh invalidate output and pending requests', async (t) => {
  const [customers] = analytics;
  const historyResult = uiReport(history.title, [{ salary: '42.00' }]);
  const delayed = Promise.withResolvers();
  const ui = mountReports(t, [customers.right, history.right, 'jobhistory.view'], (url) => {
    if (url === '/api/employees') return reply([]);
    if (url.includes(customers.id)) return delayed.promise;
    return reply(historyResult);
  });
  const pending = ui.runActiveReport();
  ui.tabs().find((tab) => tab.dataset.reportId === history.id).click();
  const employee = ui.get('reportEmployeeSelect');
  assert.equal(ui.get('analyticsFilterGroup').hidden, true);
  assert.equal(ui.get('employeeFilterGroup').hidden, false);
  employee.value = 'E0001';
  employee.dispatchEvent(new Event('change'));
  await ui.runActiveReport();
  delayed.resolve(reply(uiReport(customers.title, [{ customerName: 'Old Customer' }], '44.00')));
  await pending;
  assert.equal(ui.readSheet().reportActiveTitle, history.title);
  assert.match(ui.readSheet().reportTableBody, /42\.00/);
  employee.value = 'E0002';
  employee.dispatchEvent(new Event('change'));
  assertUnprintable(ui);
  await ui.runActiveReport();
  ui.document.dispatchEvent(new Event('permissions:refresh'));
  assertUnprintable(ui);
  await ui.runActiveReport();
  assertUnprintable(ui);
  ui.document.dispatchEvent(new CustomEvent('hope:permissions-updated', { detail: { rights: [] } }));
  assert.deepEqual(ui.tabs(), []);
  assert.equal(ui.readSheet().reportActiveTitle, 'No Report Selected');
  assert.doesNotMatch(ui.readSheet().reportTableBody, /42\.00/);
  assertUnprintable(ui);
});

const database = 'hopedb_tst03_test';

async function verifyFixtureDatabase(fixture, runtime, port) {
  const identity = `
    SELECT current_database() AS db, current_user AS username,
      inet_server_addr()::text AS host, inet_server_port() AS port,
      current_setting('server_version') AS version,
      (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS superuser
  `;
  for (const [pool, username] of [[fixture, 'tst03_fixture'], [runtime, 'tst03_runtime']]) {
    const { rows: [actual] } = await pool.query(identity);
    assert.deepEqual({ ...actual, version: undefined }, {
      db: database, username, host: '127.0.0.1/32', port, version: undefined, superuser: false,
    });
  }
  const { rows: [schema] } = await fixture.query(`
    SELECT pg_get_userbyid(datdba) = current_user AS owner,
      (SELECT count(*) FROM pg_views WHERE schemaname = 'public'
         AND viewname IN ('v_product_current_price', 'v_employee_current_assignment'))::int AS views,
      (SELECT count(*) FROM pg_trigger
         WHERE tgenabled = 'O' AND NOT tgisinternal
           AND (tgrelid, tgname) IN (('public.app_user'::regclass, 'rbac_10_version'),
             ('public.employee'::regclass, 'employee_biu_stamp'),
             ('public.jobhistory'::regclass, 'jobhistory_biu_stamp'),
             ('public.product'::regclass, 'product_biu_stamp'),
             ('public.pricehist'::regclass, 'pricehist_biu_stamp'),
             ('public.sales'::regclass, 'sales_biu_stamp'),
             ('public.salesdetail'::regclass, 'salesdetail_biu_stamp')))::int AS triggers,
      (SELECT count(*) FROM public.app_user) + (SELECT count(*) FROM public.user_permission)
        + (SELECT count(*) FROM public.auth_session) + (SELECT count(*) FROM public.employee)
        + (SELECT count(*) FROM public.product) + (SELECT count(*) FROM public.customer)
        + (SELECT count(*) FROM public.sales) + (SELECT count(*) FROM public.job)
        + (SELECT count(*) FROM public.department) AS fixtures
    FROM pg_database WHERE datname = current_database()
  `);
  assert.deepEqual(schema, { owner: true, views: 2, triggers: 7, fixtures: '0' });
  const { rows } = await fixture.query(`
    SELECT right_code FROM public.rights_catalogue
     WHERE NOT is_deleted AND (right_code LIKE 'report.%' OR right_code = 'jobhistory.view')
  `);
  assert.deepEqual(rows.map((r) => r.right_code).sort(), [...reports.map((r) => r.right), 'jobhistory.view'].sort());
}

async function seedReports(pool) {
  await pool.query(`
    BEGIN;
    INSERT INTO product (prodcode, description, unit, is_deleted) VALUES
      ('P00004','Wire','mtr',false), ('P00002','Bracket','pc',false),
      ('P00001','Widget','pc',false), ('P00003','Lubricant','ltr',false),
      ('P00005','Unpriced','box',false), ('P00006','Retired','pc',true);
    INSERT INTO pricehist (prodcode, effdate, unitprice, is_deleted) VALUES
      ('P00001','2026-09-01',13.75,false), ('P00001','2026-09-30',99,true),
      ('P00001','2026-10-09',20,false), ('P00001',greatest(CURRENT_DATE + 1, DATE '2026-12-31'),999,false),
      ('P00002','2026-10-01',48.50,false), ('P00003','2026-10-01',14,false),
      ('P00004','2026-10-01',4.70,false), ('P00004','2023-12-01',0.01,false);
    INSERT INTO customer (custno, custname, payterm, is_deleted) VALUES
      ('C0001','Acme','COD',false), ('C0002','Globe','COD',true), ('C0003','Initech','COD',false);
    INSERT INTO employee (empno, firstname, lastname, gender, birthdate, hiredate, sepdate, is_deleted) VALUES
      ('E0003','Deleted','Cole','F','1981-01-01','2001-01-01',NULL,true),
      ('E0004','Unassigned','Zulu','M','1982-01-01','2002-01-01',NULL,false),
      ('E0002','Former','Baker','M','1983-01-01','2003-01-01','2020-01-01',false),
      ('E0001','Alex','Able','F','1984-01-01','2004-01-01',NULL,false);
    INSERT INTO job (jobcode, jobdesc) VALUES ('J001','Analyst'), ('J002','Lead'), ('J003','Archived');
    INSERT INTO department (deptcode, deptname) VALUES ('D01','Support'), ('D02','Engineering');
    INSERT INTO jobhistory (empno, jobcode, deptcode, effdate, salary, is_deleted) VALUES
      ('E0001','J002','D02','2021-03-01',99000.25,false),
      ('E0001','J003','D01','2020-06-01',85000.50,true),
      ('E0001','J001','D01','2020-01-01',75000.10,false),
      ('E0002','J003','D01','2019-01-01',88000,false);
    INSERT INTO sales (transno, salesdate, custno, empno, is_deleted) VALUES
      ('T-001','2026-10-01','C0001','E0001',false), ('T-002','2026-10-05','C0002','E0001',false),
      ('T-003','2026-10-08','C0003','E0001',false), ('T-004','2026-10-08','C0001','E0001',false),
      ('T-005','2026-10-03','C0001','E0001',true), ('T-006','2026-09-30','C0001','E0001',false),
      ('T-007','2026-10-09','C0001','E0001',false), ('T-008','2023-12-31','C0002','E0001',false),
      ('T-009','2024-01-01','C0001','E0001',false), ('T-010','2024-02-29','C0003','E0001',false),
      ('T-011','2024-03-01','C0001','E0001',false), ('T-012','2026-10-10','C0001','E0001',false);
    INSERT INTO salesdetail (transno, prodcode, quantity, is_deleted) VALUES
      ('T-001','P00001',10,false), ('T-001','P00002',2,false), ('T-002','P00003',10,false),
      ('T-003','P00001',20,false), ('T-003','P00004',50,false), ('T-003','P00002',99,true),
      ('T-004','P00002',88,true), ('T-005','P00001',99,false), ('T-006','P00001',2,false),
      ('T-007','P00001',1,false), ('T-008','P00004',0.50,false), ('T-009','P00004',0.50,false),
      ('T-010','P00004',1.25,false), ('T-011','P00004',0.75,false), ('T-012','P00005',1,false);
    COMMIT;
  `);
}

// Compare decimal strings as exact NUMERIC(10,2) × NUMERIC(10,2) units.
// Reject additional precision rather than silently rounding it away.
function revenueUnits(value) {
  assert.match(value, /^\d+(?:\.\d{1,4})?$/);
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, '0'));
}
const sumRevenue = (rows) => rows.reduce((sum, row) => sum + revenueUnits(row.totalSales), 0n);

async function activeSalesRevenue(pool, range) {
  // Find the eligible price by its latest effective date from the source table.
  // No report SQL, pricing helper, views, grouping, ranking, or LIMIT are reused.
  const { rows: [result] } = await pool.query(`
    SELECT coalesce(sum(d.quantity * h.unitprice), 0)::text AS total,
      count(*) FILTER (WHERE h.unitprice IS NULL)::int AS unpriced
    FROM public.salesdetail d
    JOIN public.sales s USING (transno)
    LEFT JOIN public.pricehist h ON h.prodcode = d.prodcode AND NOT h.is_deleted
      AND h.effdate = (SELECT max(p.effdate) FROM public.pricehist p
        WHERE p.prodcode = d.prodcode AND p.effdate <= s.salesdate AND NOT p.is_deleted)
    WHERE s.salesdate >= $1::date AND s.salesdate <= $2::date AND NOT s.is_deleted AND NOT d.is_deleted
  `, range);
  assert.equal(result.unpriced, 0);
  return result.total;
}

test('Reports against a fresh loopback PostgreSQL fixture', {
  skip: process.env.TST03_INTEGRATION !== '1' && 'Requires a fresh local hopedb_tst03_test database.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, database);
  assert.equal(process.env.PGUSER, 'tst03_fixture');
  assert.match(process.env.PGPORT ?? '', /^\d{1,5}$/);
  const port = Number(process.env.PGPORT);
  assert.ok(port > 0 && port <= 65535);
  const options = { host: '127.0.0.1', port, database, ssl: false, query_timeout: 10000, connectionTimeoutMillis: 5000 };
  const fixture = new Pool({ ...options, user: 'tst03_fixture' });
  const runtime = new Pool({ ...options, user: 'tst03_runtime', password: process.env.TST03_RUNTIME_PASSWORD });
  let lock;
  let app;
  let server;
  t.after(async () => {
    if (server) await new Promise((done) => { server.close(done); server.closeAllConnections(); });
    await app?.locals.closeAuthStore();
    lock?.release(true);
    await Promise.all([runtime.end(), fixture.end()]);
  });
  lock = await fixture.connect();
  assert.equal((await lock.query('SELECT pg_try_advisory_lock(254) AS acquired')).rows[0].acquired, true);
  await verifyFixtureDatabase(fixture, runtime, port);
  await seedReports(fixture);

  const config = readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: 'http://localhost:3000' }, 'test');
  app = createApp({ pool: runtime, authConfig: config });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = async (path, status, actor, body) => {
    const res = await fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: { Accept: 'application/json', Origin: config.origin,
        ...(actor?.cookie ? { Cookie: actor.cookie } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    assert.equal(res.status, status, path + ' (' + (actor?.name ?? 'anonymous') + '): ' + JSON.stringify(data));
    if (path.startsWith(api)) {
      assert.equal(res.headers.get('cache-control'), 'no-store');
    }
    return { data, cookie: res.headers.getSetCookie()[0]?.split(';')[0] };
  };

  const password = 'Aa1' + randomBytes(18).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  const actors = new Map();
  for (const [key, role, rights, link, restricted] of [
    ['Admin', 'admin', []], ['Superadmin', 'superadmin', []],
    ['Restricted', 'admin', [], null, true], ['HistoryOnly', 'user', [history.right], 'E0001'],
    ['HROnly', 'user', ['jobhistory.view'], 'E0001'], ['Unlinked', 'user', [history.right, 'jobhistory.view']],
    ...reports.flatMap((report) => [
      [report.id, 'user', report === history ? [report.right, 'jobhistory.view'] : [report.right],
        report === history ? 'E0001' : null],
      ['blocked-' + report.id, 'admin', []],
    ]),
  ]) {
    const email = key.toLowerCase() + '@example.test';
    const { rows: [{ user_id }] } = await fixture.query(`
      INSERT INTO public.app_user(first_name,last_name,email,password_hash,role,status,empno,must_change_password)
      VALUES ($1,'Tester',$2,$3,$4,'active',$5,$6) RETURNING user_id
    `, [key, email, hash, role, link ?? null, restricted ?? false]);
    for (const right of rights) {
      await fixture.query('INSERT INTO public.user_permission(user_id,right_code) VALUES ($1,$2)', [user_id, right]);
    }
    const { cookie } = await request('/login', 200, undefined, { email, password });
    assert.match(cookie ?? '', /^session_id=/);
    actors.set(key, { id: user_id, name: key + ' Tester', cookie });
  }

  const admin = actors.get('Admin');
  const superadmin = actors.get('Superadmin');
  const read = async (report, actor = admin, query) => {
    const before = Date.now();
    const { data } = await request(reportPath(report, query), 200, actor);
    const extra = report === history ? ['employee'] : analytics.includes(report) ? ['filters', 'grandTotalSales'] : [];
    assert.deepEqual(Object.keys(data).sort(), ['generatedAt', 'generatedBy', 'recordCount', 'reportTitle', 'rows', ...extra].sort());
    assert.equal(data.reportTitle, report.title);
    assert.equal(data.generatedBy, actor.name);
    assert.equal(new Date(data.generatedAt).toISOString(), data.generatedAt);
    assert.ok(Date.parse(data.generatedAt) >= before && Date.parse(data.generatedAt) <= Date.now());
    assert.ok(Array.isArray(data.rows));
    assert.equal(data.recordCount, data.rows.length);
    return data;
  };

  async function reject(path, status, actor, code) {
    const { data } = await request(path, status, actor);
    const keys = code === 'password_setup_required' ? ['error', 'message', 'redirect'] : ['error', 'message'];
    assert.deepEqual(Object.keys(data).sort(), keys);
    assert.equal(data.error, code);
    assert.equal(typeof data.message, 'string');
  }

  await t.test('DB-01 Product Master List matches active products and eligible current prices', async () => {
    const { rows: [clock] } = await fixture.query('SELECT CURRENT_DATE::text AS today');
    // The fixture dates are intentionally historical. Fail explicitly if the test clock is earlier.
    assert.ok(clock.today > '2026-10-09', 'Fixture requires a database date after 2026-10-09.');
    assert.deepEqual((await read(product, actors.get(product.id))).rows, [
      { prodCode: 'P00001', description: 'Widget', unit: 'pc', unitPrice: '20.00' },
      { prodCode: 'P00002', description: 'Bracket', unit: 'pc', unitPrice: '48.50' },
      { prodCode: 'P00003', description: 'Lubricant', unit: 'ltr', unitPrice: '14.00' },
      { prodCode: 'P00004', description: 'Wire', unit: 'mtr', unitPrice: '4.70' },
      { prodCode: 'P00005', description: 'Unpriced', unit: 'box', unitPrice: null },
    ]);
  });

  const alex = { empNo: 'E0001', firstName: 'Alex', lastName: 'Able', hireDate: '2004-01-01' };
  const unassigned = { empNo: 'E0004', firstName: 'Unassigned', lastName: 'Zulu', hireDate: '2002-01-01' };

  await t.test('DB-02 Active Employees matches current assignments and omits private and separated records', async () => {
    assert.deepEqual((await read(active, actors.get(active.id))).rows, [
      { ...alex, jobDescription: 'Lead', departmentName: 'Engineering' },
      { ...unassigned, jobDescription: null, departmentName: null },
    ]);
  });

  await t.test('DB-03 All Employees shows ordered employment status and restricts deleted records and metadata', async () => {
    const former = { empNo: 'E0002', firstName: 'Former', lastName: 'Baker', hireDate: '2003-01-01',
      sepDate: '2020-01-01', employmentStatus: 'separated' };
    const employed = (employee) => ({ ...employee, sepDate: null, employmentStatus: 'active' });
    assert.deepEqual((await read(all, actors.get(all.id))).rows, [employed(alex), former, employed(unassigned)]);
    for (const actor of [admin, superadmin]) {
      assert.deepEqual((await read(all, actor)).rows, [
        { ...employed(alex), recordStatus: 'active' },
        { ...former, recordStatus: 'active' },
        { ...employed({ empNo: 'E0003', firstName: 'Deleted', lastName: 'Cole', hireDate: '2001-01-01' }),
          recordStatus: 'inactive' },
        { ...employed(unassigned), recordStatus: 'active' },
      ]);
    }
  });

  await t.test('DB-04 Employee Job History matches job and salary transitions and enforces linked HR access', async () => {
    const linked = actors.get(history.id);
    const expected = [
      { jobCode: 'J001', deptCode: 'D01', effDate: '2020-01-01', salary: '75000.10',
        jobDescription: 'Analyst', departmentName: 'Support' },
      { jobCode: 'J002', deptCode: 'D02', effDate: '2021-03-01', salary: '99000.25',
        jobDescription: 'Lead', departmentName: 'Engineering' },
    ];
    const subject = { empNo: alex.empNo, firstName: alex.firstName, lastName: alex.lastName };
    const visible = await read(history, linked);
    assert.deepEqual(visible.employee, subject);
    assert.deepEqual(visible.rows, expected);
    assert.deepEqual((await read(history)).rows, [
      { ...expected[0], status: 'active' },
      { jobCode: 'J003', deptCode: 'D01', effDate: '2020-06-01', salary: '85000.50',
        jobDescription: 'Archived', departmentName: 'Support', status: 'inactive' },
      { ...expected[1], status: 'active' },
    ]);
    for (const key of ['HistoryOnly', 'HROnly', 'Unlinked']) {
      await reject(reportPath(history), 403, actors.get(key), 'forbidden');
    }
    const root = api + history.id;
    await reject(root + '/E0002', 403, linked, 'forbidden');
    await reject(root + '/E9999', 404, admin, 'employee_not_found');
    await reject(root + '/TOOLONG', 400, admin, 'validation_error');
    assert.deepEqual((await request(root + '?empNo=E0001', 404, admin)).data, { error: 'Route not found.' });
    await fixture.query("UPDATE user_permission SET is_deleted = true WHERE user_id = $1 AND right_code = 'jobhistory.view'", [linked.id]);
    try {
      await reject(reportPath(history), 403, linked, 'forbidden');
    } finally {
      await fixture.query("UPDATE user_permission SET is_deleted = false WHERE user_id = $1 AND right_code = 'jobhistory.view'", [linked.id]);
    }
    await read(history, linked);
  });

  const [customers, products, sales] = analytics;
  const ranked = (rows) => rows.map((row, index) => ({ rank: index + 1, ...row }));
  const expectedRankings = [
    ranked([
      { custNo: 'C0003', customerName: 'Initech', totalSales: '510.00' },
      { custNo: 'C0001', customerName: 'Acme', totalSales: '234.50' },
      { custNo: 'C0002', customerName: 'Globe', totalSales: '140.00' },
    ]),
    ranked([
      { prodCode: 'P00001', description: 'Widget', quantitySold: '30.00', totalSales: '412.50' },
      { prodCode: 'P00004', description: 'Wire', quantitySold: '50.00', totalSales: '235.00' },
      { prodCode: 'P00003', description: 'Lubricant', quantitySold: '10.00', totalSales: '140.00' },
      { prodCode: 'P00002', description: 'Bracket', quantitySold: '2.00', totalSales: '97.00' },
    ]),
    ranked([
      ['T-003', '2026-10-08', 'C0003', 'Initech', '510.00'],
      ['T-001', '2026-10-01', 'C0001', 'Acme', '234.50'],
      ['T-002', '2026-10-05', 'C0002', 'Globe', '140.00'],
      ['T-004', '2026-10-08', 'C0001', 'Acme', '0.00'],
    ].map(([transNo, salesDate, custNo, customerName, totalSales]) =>
      ({ transNo, salesDate, custNo, customerName, totalSales, empNo: 'E0001', employeeName: 'Alex Able' }))),
  ];
  for (const [index, report] of analytics.entries()) {
    await t.test('DB-0' + (index + 5) + ' ' + report.title + ' matches the source fixture and exact response shape', async () => {
      const expected = expectedRankings[index];
      const actor = actors.get(report.id);
      const result = await read(report, actor);
      assert.deepEqual(result.rows, expected);
      assert.deepEqual(result.filters, { ...filter(guideRange), topN: null });
      assert.equal(result.grandTotalSales, '884.50');
      for (const topN of [1, expected.length, expected.length + 1, 2147483647]) {
        const limited = await read(report, actor, filter(guideRange, topN));
        assert.deepEqual(limited.filters, filter(guideRange, topN));
        assert.deepEqual(limited.rows, expected.slice(0, topN));
        assert.equal(limited.grandTotalSales, result.grandTotalSales);
        if (topN === 1) assert.ok(sumRevenue(limited.rows) < revenueUnits(limited.grandTotalSales));
      }
    });
  }

  const day = (date) => [date, date];
  const periods = [
    ['Guide Try It', guideRange, '884.50'],
    ['first endpoint', day('2026-10-01'), '234.50'],
    ['last endpoint', day('2026-10-08'), '510.00'],
    ['price change', ['2026-09-30', '2026-10-09'], '932.00'],
    ['year transition', ['2023-12-31', '2024-01-01'], '0.0100'],
    ['leap day', day('2024-02-29'), '0.0125'],
    ['leap day to next month', ['2024-02-29', '2024-03-01'], '0.0200'],
    ['empty', day('2025-01-01'), '0'],
  ];
  for (const [label, range, control] of periods) {
    await t.test('FIN A = B = C = D for ' + label, async (caseTest) => {
      const source = await activeSalesRevenue(fixture, range);
      const expected = revenueUnits(source);
      assert.equal(expected, revenueUnits(control));
      const totals = [];
      for (const report of analytics) {
        const { rows, grandTotalSales, filters } = await read(report, admin, filter(range));
        assert.deepEqual(filters, { ...filter(range), topN: null });
        assert.equal(sumRevenue(rows), expected, report.title + ' complete row sum');
        assert.equal(revenueUnits(grandTotalSales), expected, report.title + ' grand total');
        assert.deepEqual(rows.map(({ rank }) => rank), rows.map((_, index) => index + 1));
        if (label === 'empty') assert.deepEqual(rows, []);
        totals.push(grandTotalSales);
      }
      caseTest.diagnostic(range.join(' to ') + ' source/customers/products/sales = ' + [source, ...totals].join(' / '));
    });
  }

  await t.test('FIN tied customers and transactions use stable IDs and preserve fractional rows', async () => {
    const range = ['2023-12-31', '2024-01-01'];
    for (const [report, key, expected] of [
      [customers, 'custNo', ['C0001', 'C0002']], [sales, 'transNo', ['T-008', 'T-009']],
    ]) {
      const full = await read(report, admin, filter(range));
      assert.deepEqual(full.rows.map((r) => [r[key], r.totalSales]), expected.map((id) => [id, '0.005']));
      const limited = await read(report, admin, filter(range, 1));
      assert.deepEqual(limited.rows, full.rows.slice(0, 1));
      assert.equal(limited.grandTotalSales, '0.01');
    }
    assert.deepEqual((await read(products, admin, filter(range))).rows, [
      { rank: 1, prodCode: 'P00004', description: 'Wire', quantitySold: '1.00', totalSales: '0.01' },
    ]);
  });

  await t.test('NEG report queries reject invalid, missing, duplicated and unsupported filters', async () => {
    for (const report of [product, active, all, history]) {
      for (const query of [filter(guideRange), { topN: 1 }, { extra: 'value' }]) {
        await reject(reportPath(report, query), 400, admin, 'validation_error');
      }
    }
    const base = filter(guideRange);
    for (const report of analytics) {
      for (const query of [
        {}, { fromDate: base.fromDate }, { toDate: base.toDate },
        { ...base, fromDate: '10/01/2026' }, { ...base, toDate: '2026-02-29' },
        { ...base, fromDate: '2026-10-09' }, { ...base, unknown: 1 },
        ...['0', '-1', '1.5', 'abc', '', '1e2', '2147483648', '9007199254740992'].map((topN) => ({ ...base, topN })),
      ]) await reject(reportPath(report, query), 400, admin, 'validation_error');
      for (const tail of ['&fromDate=2026-10-02', '&toDate=2026-10-07', '&topN=1&topN=2', '&topN%5B%5D=1']) {
        await reject(reportPath(report) + tail, 400, admin, 'validation_error');
      }
      await reject(reportPath(report, filter(day('2026-10-10'))), 409, admin, 'sales_revenue_unavailable');
    }
  });

  await t.test('RBAC each exact report grant succeeds across a seven-by-seven matrix with live revocation', async () => {
    for (const report of reports) {
      const path = reportPath(report);
      await reject(path, 401, undefined, 'unauthenticated');
      await reject(path, 403, actors.get('HROnly'), 'forbidden');
      await reject(path, 403, actors.get('Restricted'), 'password_setup_required');
      await read(report, admin);
      await read(report, superadmin);
      for (const alternative of reports) {
        const actor = actors.get(alternative.id);
        if (alternative === report) await read(report, actor);
        else await reject(path, 403, actor, 'forbidden');
      }
      const blocked = actors.get('blocked-' + report.id);
      await fixture.query('UPDATE app_user SET blocked = true WHERE user_id = $1', [blocked.id]);
      await reject(path, 403, blocked, 'account_blocked');
      await reject(path, 401, blocked, 'unauthenticated');

      const grantee = actors.get(report.id);
      const changeGrant = (deleted) => fixture.query(
        'UPDATE user_permission SET is_deleted = $1 WHERE user_id = $2 AND right_code = $3',
        [deleted, grantee.id, report.right],
      );
      await changeGrant(true);
      try {
        await reject(path, 403, grantee, 'forbidden');
      } finally {
        await changeGrant(false);
      }
      await read(report, grantee);
    }
  });

  await t.test('BROWSER Edge print media and PDF output from the authenticated Reports workspace', {
    skip: !process.env.TST03_PLAYWRIGHT && 'Set TST03_PLAYWRIGHT to the absolute Playwright module path.',
    timeout: 45000,
  }, async (browserTest) => {
    assert.ok(isAbsolute(process.env.TST03_PLAYWRIGHT));
    const { chromium } = require(process.env.TST03_PLAYWRIGHT);
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    const evidence = process.env.TST03_PDF_DIR || await mkdtemp(join(tmpdir(), 'hope-tst03-pdf-'));
    browserTest.after(async () => {
      await browser.close();
      if (!process.env.TST03_PDF_DIR) await rm(evidence, { recursive: true, force: true });
    });
    const context = await browser.newContext();
    const cookie = actors.get(customers.id).cookie;
    await context.addCookies([{ name: 'session_id', value: cookie.slice('session_id='.length), url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => {
      window.printCalls = 0;
      window.print = () => { window.printCalls++; };
      const originalFetch = window.fetch.bind(window);
      window.fetch = async (url, options) => {
        if (!window.holdCustomers || !String(url).startsWith('/api/reports/top-customers?')) {
          return originalFetch(url, options);
        }
        window.holdCustomers = false;
        const gate = Promise.withResolvers();
        window.releaseCustomerResponse = gate.resolve;
        const response = await originalFetch(url, options);
        await gate.promise;
        window.delayedCustomerStatus = response.status;
        return response;
      };
    });
    assert.equal((await page.goto(origin + '/workspace/reports')).status(), 200);
    const printButton = page.getByRole('button', { name: 'Print Report' });
    const pdfButton = page.getByRole('button', { name: 'Save as PDF' });
    const runButton = page.getByRole('button', { name: 'Run Report' });
    async function assertDisabled() {
      assert.equal(await printButton.isDisabled(), true);
      assert.equal(await pdfButton.isDisabled(), true);
    }
    async function setDates([from, to]) {
      await page.locator('#reportFromDate').fill(from);
      await page.locator('#reportToDate').fill(to);
    }
    async function run(report, status = 200) {
      const response = page.waitForResponse((res) => res.url().startsWith(origin + api + report.id + '?'));
      await runButton.click();
      assert.equal((await response).status(), status);
    }
    async function exportPdf(name) {
      await page.emulateMedia({ media: 'print' });
      try {
        const pdf = await page.pdf({ path: join(evidence, name), format: 'A4', preferCSSPageSize: true });
        assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
        browserTest.diagnostic('Edge Chromium ' + browser.version() + ' generated ' + name + ' (' + pdf.length + ' bytes).');
      } finally {
        await page.emulateMedia({ media: 'screen' });
      }
    }

    await page.getByRole('tab', { name: customers.title }).waitFor();
    assert.deepEqual(await page.getByRole('tab').allTextContents(), [customers.title]);
    assert.equal(await page.locator('#analyticsFilterGroup').isVisible(), true);
    assert.equal(await page.locator('#employeeFilterGroup').isVisible(), false);
    await assertDisabled();
    await setDates(guideRange);
    await page.locator('#reportTopN').fill('1');
    await run(customers);
    await page.getByText('Initech', { exact: true }).waitFor();
    await printButton.click();
    await pdfButton.click();
    assert.equal(await page.evaluate(() => window.printCalls), 2);
    assert.match(await page.locator('#reportsStatus').textContent(), /"Save as PDF"/);

    await page.emulateMedia({ media: 'print' });
    for (const selector of ['#reportFilterForm', '#reportTabs', '#reportPrintBtn', '#reportPdfBtn', '.ws-sidebar', '.ws-header', '#workspaceStatus']) {
      const target = page.locator(selector);
      await target.waitFor({ state: 'attached' });
      assert.equal(await target.isVisible(), false, selector);
    }
    assert.equal(await page.locator('#reportActiveTitle').textContent(), 'Top Customers');
    assert.match(await page.locator('#reportMetaInfo').textContent(), /^By top-customers Tester \| Generated .+ \| 1 record\(s\)$/);
    assert.equal(await page.locator('#reportSummaryMetric').textContent(), 'Grand Total Sales: 884.50');
    const headings = await page.locator('#reportTableHead th').allTextContents();
    const cells = await page.locator('#reportTableBody td').allTextContents();
    assert.equal(cells.length, headings.length);
    assert.deepEqual(Object.fromEntries(headings.map((heading, index) => [heading, cells[index]])), {
      Rank: '1', 'Cust No': 'C0003', 'Total Sales': '510.00', 'Customer Name': 'Initech',
    });
    await exportPdf('tst03-top-customers.pdf');

    const customerUrl = /\/api\/reports\/top-customers\?/;
    await page.route(customerUrl, (route) => route.fulfill({ status: 503, json: { message: 'private database details' } }), { times: 1 });
    await run(customers, 503);
    await page.getByText('Reports are temporarily unavailable. Try again.', { exact: true }).first().waitFor();
    await assertDisabled();
    assert.equal(await page.locator('#reportMetaInfo').textContent(), '');
    assert.equal(await page.locator('#reportSummaryMetric').textContent(), '');
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#reportSheet').isVisible(), false);
    await page.emulateMedia({ media: 'screen' });
    await run(customers);
    await page.getByText('Initech', { exact: true }).waitFor();
    await page.locator('#reportTopN').fill('2');
    await assertDisabled();
    assert.equal(await page.getByText('Initech', { exact: true }).count(), 0);
    await page.locator('#reportTopN').fill('1');

    const actor = actors.get(customers.id);
    await fixture.query('INSERT INTO user_permission(user_id, right_code) VALUES ($1, $2), ($1, $3)',
      [actor.id, products.right, sales.right]);
    await page.evaluate(() => document.dispatchEvent(new Event('permissions:refresh')));
    const productsTab = page.getByRole('tab', { name: products.title });
    await productsTab.waitFor();
    await page.evaluate(() => { window.holdCustomers = true; });
    await runButton.click();
    await page.waitForFunction(() => typeof window.releaseCustomerResponse === 'function');
    try {
      await assertDisabled();
      await productsTab.click();
      await assertDisabled();
      assert.equal(await page.locator('#reportActiveTitle').textContent(), products.title);
      assert.equal(await page.getByText('Initech', { exact: true }).count(), 0);
      await run(products);
      await page.getByText('Widget', { exact: true }).waitFor();
    } finally {
      await page.evaluate(() => window.releaseCustomerResponse());
    }
    await page.waitForFunction(() => window.delayedCustomerStatus !== undefined);
    assert.equal(await page.evaluate(() => window.delayedCustomerStatus), 200);
    assert.equal(await page.locator('#reportActiveTitle').textContent(), products.title);
    assert.equal(await page.getByText('Initech', { exact: true }).count(), 0);
    assert.equal(await printButton.isEnabled(), true);
    await exportPdf('tst03-top-products.pdf');

    // Use real zero-line transactions outside all reconciliation and ranking periods.
    await fixture.query(`
      INSERT INTO sales (transno, salesdate, custno, empno)
      SELECT 'PDF' || lpad(i::text, 4, '0'), '2025-01-02', 'C0001', 'E0001'
      FROM generate_series(1, 120) AS s(i)
    `);
    await page.getByRole('tab', { name: sales.title }).click();
    await setDates(day('2025-01-02'));
    await page.locator('#reportTopN').clear();
    await run(sales);
    await page.getByText('PDF0120', { exact: true }).waitFor();
    assert.equal(await page.locator('#reportTableBody tr').count(), 120);
    await exportPdf('tst03-top-sales-long.pdf');

    await fixture.query('UPDATE user_permission SET is_deleted = true WHERE user_id = $1 AND right_code = $2',
      [actor.id, sales.right]);
    await page.evaluate(() => document.dispatchEvent(new Event('permissions:refresh')));
    await page.getByRole('tab', { name: sales.title }).waitFor({ state: 'detached' });
    await assertDisabled();
    assert.equal(await page.getByText('PDF0120', { exact: true }).count(), 0);

    // Reports CSS must not apply to the other authenticated workspace screens.
    await page.goto(origin + '/workspace');
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#workspaceStatus').isVisible(), true);
  });
});
