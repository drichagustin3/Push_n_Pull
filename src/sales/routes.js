const { Router } = require('express');
const { AuthError } = require('../auth/service');
const { createAuthorization } = require('../rbac/middleware');
const { validateSale, validateListQuery } = require('./validation');
const { listSales, createSale, customerLookup, employeeLookup } = require('./service');

function salesRouter(pool, config, sessions) {
  const router = Router();
  const access = createAuthorization(pool, config);
  const salesAccess = access.requireModuleAccess('sales');
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  }, sessions);
  router.get('/', salesAccess, async (req, res) => {
    res.json(await listSales(pool, req.access, validateListQuery(req.query)));
  });
  router.get('/lookups/customers', salesAccess, async (req, res) => {
    res.json(await customerLookup(pool));
  });
  router.get('/lookups/employees', salesAccess, async (req, res) => {
    res.json(await employeeLookup(pool));
  });
  router.post('/', access.requireRight('sale.add'), async (req, res) => {
    if (req.get('origin') !== config.origin) {
      throw new AuthError(403, 'invalid_origin', 'Request origin is not allowed.');
    }
    if (config.secure && !req.secure) {
      throw new AuthError(400, 'https_required', 'A secure HTTPS connection is required.');
    }
    if (!req.is('application/json')) {
      throw new AuthError(415, 'unsupported_media_type', 'Content-Type must be application/json.');
    }
    res.status(201).json(await createSale(pool, req.auth, validateSale(req.body)));
  });
  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof AuthError) return res.status(error.status).json({ error: error.code, message: error.message });
    return res.status(503).json({ error: 'sales_unavailable', message: 'Sales are temporarily unavailable. Try again later.' });
  });
  return router;
}

function salesBodyError(error, req, res, next) {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'validation_error', message: 'Invalid JSON body.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'validation_error', message: 'Request body is too large.' });
  }
  next(error);
}

module.exports = { salesRouter, salesBodyError };
