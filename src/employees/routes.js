const { Router } = require('express');
const { AuthError } = require('../auth/service');
const { createAuthorization } = require('../rbac/middleware');
const { listEmployees, moduleCode } = require('./service');
const { employeeNumber, validateEmployee, requireHrWriteRequest, invalid, hasControls } = require('./validation');
const { writeEmployee } = require('./mutations');

const endpoint = '/api/hr/employees';

function employeeFilter(query) {
  if (Object.keys(query).some((key) => !['search', 'status'].includes(key))) {
    throw invalid('Only search and status query parameters are supported.');
  }
  const { search = '', status = 'active' } = query;
  if (typeof search !== 'string' || search.length > 100 || hasControls(search)) {
    throw invalid('Search must be text of at most 100 characters without control characters.');
  }
  if (typeof status !== 'string' || !['active', 'inactive', 'all'].includes(status.toLowerCase())) {
    throw invalid('Status must be Active, Inactive, or All.');
  }
  return { search: search.trim(), status: status.toLowerCase() };
}

function employeesRouter(pool, config, sessions) {
  const router = Router();
  const authorization = createAuthorization(pool, config);
  router.use(endpoint, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  }, sessions);
  router.get(endpoint, authorization.requireModuleAccess(moduleCode), async (req, res) => {
    res.json(await listEmployees(pool, req.access, employeeFilter(req.query)));
  });
  router.post(endpoint, authorization.requireRight('emp.add'), async (req, res) => {
    requireHrWriteRequest(req, config);
    res.status(201).json(await writeEmployee(pool, req.auth, validateEmployee(req.body, true)));
  });
  router.put(endpoint + '/:empNo', authorization.requireRight('emp.edit'), async (req, res) => {
    requireHrWriteRequest(req, config);
    res.json(await writeEmployee(pool, req.auth, validateEmployee(req.body, false), employeeNumber(req.params.empNo)));
  });
  router.use(endpoint, (error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof AuthError) return res.status(error.status).json({ error: error.code, message: error.message });
    if (error instanceof URIError) return res.status(400).json({ error: 'validation_error', message: 'Invalid employee number.' });
    res.status(503).json({ error: 'employees_unavailable', message: 'Employees are temporarily unavailable.' });
  });
  return router;
}

module.exports = { employeesRouter };
