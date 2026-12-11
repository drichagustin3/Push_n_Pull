const { Router } = require('express');
const { AuthError } = require('../auth/service');
const { createAuthorization } = require('../rbac/middleware');
const { MODULES, navigation } = require('../rbac/service');
const { readMetrics, MetricsDependencyError } = require('./metrics');
const { page } = require('./view');
const { customerPage } = require('../customers/view');
const { productPage } = require('../products/view');
const { departmentPage } = require('../departments/view');
const { jobPage } = require('../jobs/view');
const { employeePage, employeeProfilePage } = require('../employees/view');
const { salesPage } = require('../sales/view');
const { reportsPage } = require('../reports/view');
const { employeeNumber } = require('../employees/validation');
const { readEmployeeProfile } = require('../employees/service');

function workspaceRouter(pool, config, sessions) {
  const router = Router();
  const access = createAuthorization(pool, config);
  router.use(['/workspace', '/api/navigation', '/api/me/navigation', '/api/dashboard'], (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer' });
    next();
  }, sessions);
  router.get(['/api/navigation', '/api/me/navigation'], access.requireAccess, (req, res) => res.json(navigation(req.access)));
  router.get('/api/dashboard/metrics', access.requireAccess, async (req, res) => res.json(await readMetrics(pool, req.access)));
  router.get('/workspace', access.requireAccess, (req, res) => res.send(page('Main page', true)));
  const modulePages = { customer: customerPage, product: productPage, human_resources: departmentPage, sales: salesPage, reports: reportsPage };
  for (const [code, label] of Object.entries(MODULES)) {
    router.get('/workspace/' + code, access.requireModuleAccess(code),
      (req, res) => res.send(modulePages[code]?.() ?? page(label)));
  }
  router.get('/workspace/human_resources/jobs', access.requireModuleAccess('human_resources'), (req, res) => res.send(jobPage()));
  router.get('/workspace/human_resources/employees', access.requireModuleAccess('human_resources'), (req, res) => res.send(employeePage()));
  const profilePath = '/workspace/human_resources/employees/:empNo';
  const profilePage = async (req, res) => {
    const empNo = employeeNumber(req.params.empNo);
    await readEmployeeProfile(pool, req.access, empNo);
    res.send(employeeProfilePage(empNo));
  };
  router.get(profilePath, access.requireModuleAccess('human_resources'), profilePage);
  router.get(profilePath + '/history', access.requireRight('jobhistory.view'), profilePage);
  router.get('/workspace/settings', access.requireRole('superadmin'), (req, res) => res.send(page('System Settings')));
  router.get('/workspace/audit', access.requireRole('superadmin'), (req, res) => res.send(page('Audit Log')));
  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof AuthError || error instanceof MetricsDependencyError) {
      if (req.path.startsWith('/workspace') && req.accepts(['html', 'json']) === 'html') {
        if (error.code === 'unauthenticated') return res.redirect('/login?terminated=1');
        if (error.code === 'employee_not_found') return res.status(404).send(page('Employee not found'));
        return res.status(error.status).send(page('Access unavailable'));
      }
      return res.status(error.status).json({ error: error.code, message: error.message });
    }
    console.error('Workspace guard failure:', {
      path: req.path,
      name: error?.name,
      code: error?.code,
      message: error?.message,
    });
    res.status(503).json({ error: 'workspace_unavailable', message: 'Workspace access is temporarily unavailable. Try again later.' });
  });
  return router;
}
module.exports = { workspaceRouter };