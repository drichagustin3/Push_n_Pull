const { Router } = require('express');
const { AuthError } = require('../auth/service');
const { createAuthorization } = require('../rbac/middleware');
const { listEmployees, moduleCode, adminRoles } = require('./service');
const { employeeNumber, validateEmployee, requireHrWriteRequest, invalid, hasControls } = require('./validation');
const { writeEmployee, changeEmployeeState } = require('./mutations');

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
  for (const [method, suffix, restore] of [['delete', '', false], ['post', '/restore', true]]) {
    const guard = restore ? authorization.requireRole(...adminRoles) : authorization.requireRight('emp.delete');
    router[method](endpoint + '/:empNo' + suffix, guard, async (req, res) => {
      requireHrWriteRequest(req, config, false);
      if (req.body !== undefined && (!req.body || typeof req.body !== 'object'
          || Array.isArray(req.body) || Object.keys(req.body).length)) {
        throw invalid('Employee state changes do not accept profile fields.');
      }
      res.json(await changeEmployeeState(pool, req.auth, employeeNumber(req.params.empNo), restore));
    });
  }
  router.use(endpoint, (error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof AuthError) return res.status(error.status).json({ error: error.code, message: error.message });
    if (error instanceof URIError) return res.status(400).json({ error: 'validation_error', message: 'Invalid employee number.' });
    res.status(503).json({ error: 'employees_unavailable', message: 'Employees are temporarily unavailable.' });
  });
  return router;
}

module.exports = { employeesRouter };
