const { Router } = require('express');
const { AuthError } = require('../auth/service');
const { createAuthorization } = require('../rbac/middleware');
const { employeeNumber, invalid } = require('../employees/validation');
const { productMaster, activeEmployees, allEmployees, employeeJobHistory } = require('./service');
const { analyticsFilters, salesAnalytics } = require('./sales-analytics');

function reportsRouter(pool, config, sessions) {
  const router = Router();
  const access = createAuthorization(pool, config);
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  }, sessions);

  const historyRight = 'report.emp_job_history';
  const reports = [
    ['/product-master', 'report.product_master', 'Product Master List', () => productMaster(pool)],
    ['/active-employees', 'report.active_emp', 'Active Employees', () => activeEmployees(pool)],
    ['/all-employees', 'report.all_emp', 'All Employees', (req) => allEmployees(pool, req.access)],
    ['/employee-job-history/:empNo', historyRight, 'Employee Job History',
      (req) => employeeJobHistory(pool, req.auth, employeeNumber(req.params.empNo), historyRight)],
    ...[
      ['customers', 'Top Customers'], ['products', 'Top Products'], ['sales', 'Top Sales'],
    ].map(([kind, title]) => [
      '/top-' + kind, 'report.top_' + kind, title, (req) => salesAnalytics(pool, kind, analyticsFilters(req.query)), true,
    ]),
  ];
  for (const [path, right, reportTitle, read, acceptsFilters] of reports) {
    router.get(path, access.requireRight(right), async (req, res) => {
      if (!acceptsFilters && Object.keys(req.query).length) throw invalid('This report does not accept query parameters.');
      const { first_name, last_name } = req.access.user;
      const report = await read(req);
      res.json({
        reportTitle,
        generatedAt: new Date().toISOString(),
        generatedBy: [first_name, last_name].filter(Boolean).join(' '),
        recordCount: report.rows.length,
        ...report,
      });
    });
  }

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof AuthError) return res.status(error.status).json({ error: error.code, message: error.message });
    if (error instanceof URIError && error.status === 400) {
      return res.status(400).json({ error: 'validation_error', message: 'Invalid report path.' });
    }
    return res.status(503).json({ error: 'reports_unavailable', message: 'Reports are temporarily unavailable.' });
  });
  return router;
}

module.exports = { reportsRouter };
