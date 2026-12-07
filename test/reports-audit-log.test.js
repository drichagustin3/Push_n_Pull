const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadGlobalModule(relPath, extraGlobals = {}) {
  const code = fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');
  const sandbox = {
    window: {},
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({}),
      addEventListener: () => {},
    },
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    URLSearchParams,
    console,
    ...extraGlobals,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(code, sandbox, { filename: relPath });
  return sandbox.window;
}

const fromVm = (val) => JSON.parse(JSON.stringify(val));

describe('[S4-UIX-03] Reports & Audit Log modules', () => {
  it('filters report tabs strictly by granted report rights', () => {
    const { HopeReports } = loadGlobalModule('public/reports.js');
    const permitted = HopeReports.getPermittedReports([
      'report.product_master',
      'report.top_sales',
      'customer.view',
    ]);
    assert.deepEqual(
      fromVm(permitted.map((r) => r.id)),
      ['product-master', 'top-sales']
    );
  });

  it('builds valid query URLs for analytics reports and employee path for job history', () => {
    const { HopeReports } = loadGlobalModule('public/reports.js');
    const defs = HopeReports.REPORT_DEFINITIONS || HopeReports.getPermittedReports([
      'report.top_customers',
      'report.product_master',
      'report.top_products',
      'report.active_emp',
      'report.all_emp',
      'report.emp_job_history',
      'report.top_sales',
    ]);
    const topCustomers = defs.find((r) => r.id === 'top-customers' || r.endpoint?.includes('top-customers'));
    const jobHistory = defs.find((r) => r.id === 'employee-job-history' || r.endpoint?.includes('employee-job-history'));

    assert.equal(
      HopeReports.buildReportRequestUrl(topCustomers, {
        fromDate: '2026-01-01',
        toDate: '2026-01-31',
        topN: '5',
      }),
      '/api/reports/top-customers?fromDate=2026-01-01&toDate=2026-01-31&topN=5'
    );

    assert.equal(
      HopeReports.buildReportRequestUrl(jobHistory, { empNo: 'E-104' }),
      '/api/reports/employee-job-history/E-104'
    );
  });

  it('restricts audit log visibility to superadmin and computes JSON diffs', () => {
    const { HopeAuditLog } = loadGlobalModule('public/audit-log.js');
    assert.equal(HopeAuditLog.isSuperadmin('superadmin'), true);
    assert.equal(HopeAuditLog.isSuperadmin('admin'), false);
    assert.equal(HopeAuditLog.isSuperadmin('user'), false);

    assert.equal(HopeAuditLog.normalizeAction('ADD'), 'CREATED');
    assert.equal(HopeAuditLog.normalizeAction('EDIT'), 'EDITED');
    assert.equal(HopeAuditLog.normalizeAction('DELETE'), 'DELETED');
    assert.equal(HopeAuditLog.normalizeAction('RESTORE'), 'RESTORED');

    const diffs = HopeAuditLog.computeJsonDiff(
      { status: 'pending', role: 'user' },
      { status: 'active', role: 'user' }
    );
    assert.deepEqual(fromVm(diffs), [{ field: 'status', before: 'pending', after: 'active' }]);
  });
});
