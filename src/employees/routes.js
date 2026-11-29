const { Router } = require('express');
const { AuthError } = require('../auth/service');
const { createAuthorization } = require('../rbac/middleware');
const { listEmployees, readEmployeeProfile, moduleCode, adminRoles } = require('./service');
const { employeeNumber, validateEmployee, requireHrWriteRequest, invalid, hasControls } = require('./validation');
const { writeEmployee, changeEmployeeState } = require('./mutations');
const { validateHistory, historyKey, writeHistory } = require('./history-mutations');
const { readHistory } = require('./history-service');
const { withHrAccess } = require('./transactions');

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
    const filter = employeeFilter(req.query);
    res.json(await withHrAccess(pool, req.auth, {}, (client, access) => listEmployees(client, access, filter)));
  });
  router.get(endpoint + '/:empNo', authorization.requireModuleAccess(moduleCode), async (req, res) => {
    const empNo = employeeNumber(req.params.empNo);
    res.json(await withHrAccess(pool, req.auth, {}, (client, access) => readEmployeeProfile(client, access, empNo)));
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
  const history = endpoint + '/:empNo/history';
  const entry = history + '/:jobCode/:effDate';
  router.get(history, authorization.requireRight('jobhistory.view'), async (req, res) => {
    const empNo = employeeNumber(req.params.empNo);
    res.json(await withHrAccess(pool, req.auth, { right: 'jobhistory.view' }, (client, access) => readHistory(client, access, empNo)));
  });
  for (const [method, path, operation] of [['post', history, 'add'], ['put', entry, 'edit'],
    ['delete', entry, 'delete'], ['post', entry + '/restore', 'restore']]) {
    const guard = operation === 'restore' ? authorization.requireRole(...adminRoles) : authorization.requireRight('jobhistory.' + operation);
    router[method](path, guard, async (req, res) => {
      const profile = operation === 'add' || operation === 'edit';
      requireHrWriteRequest(req, config, profile);
      if (!profile && req.body !== undefined && (!req.body || typeof req.body !== 'object'
          || Array.isArray(req.body) || Object.keys(req.body).length)) throw invalid('Job History state changes do not accept profile fields.');
      const data = profile ? validateHistory(req.body, operation === 'add') : undefined;
      const key = operation === 'add' ? data : historyKey(req.params);
      const result = await writeHistory(pool, req.auth, employeeNumber(req.params.empNo), key, data, operation);
      res.status(operation === 'add' ? 201 : 200).json({ entry: result });
    });
  }
  router.use(endpoint, (error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof AuthError) return res.status(error.status).json({ error: error.code, message: error.message });
    if (error instanceof URIError) return res.status(400).json({ error: 'validation_error', message: 'Invalid employee or Job History identifier.' });
    res.status(503).json({ error: 'employees_unavailable', message: 'Employees are temporarily unavailable.' });
  });
  return router;
}

module.exports = { employeesRouter };
