const { Router } = require('express');
const { AuthError } = require('../auth/service');
const { createAuthorization } = require('../rbac/middleware');
const { validateSale, validateListQuery, transactionNumber, requireSalesWrite } = require('./validation');
const { listSales, createSale, customerLookup, employeeLookup } = require('./service');
const { readDetails, writeDetail } = require('./details');
const { ProductValidationError, validateProductCode } = require('../products/validation');
const { paymentHistory } = require('../payments/service');
const { transactionBalance } = require('./balances');
const { writeSaleLifecycle } = require('./lifecycle');

function validateDetail(body, action) {
  const keys = action === 'add' ? ['prodCode', 'quantity'] : ['quantity'];
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !keys.includes(key))) {
    throw new AuthError(400, 'validation_error', 'Provide only the supported sale detail fields.');
  }
  if (!Number.isInteger(body.quantity) || body.quantity < 1 || body.quantity > 99999999) {
    throw new AuthError(400, 'validation_error', 'Quantity must be an integer between 1 and 99999999.');
  }
  return body.quantity;
}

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
  const writeRequest = requireSalesWrite(config);
  router.post('/', access.requireRight('sale.add'), writeRequest, async (req, res) => {
    res.status(201).json(await createSale(pool, req.auth, validateSale(req.body)));
  });
  const details = '/:transNo/details';
  router.get(details, access.requireRight('saledetail.view'), async (req, res) => {
    const { status = 'active', ...extra } = req.query;
    if (Object.keys(extra).length || typeof status !== 'string' || !['active', 'inactive', 'all'].includes(status.toLowerCase())) {
      throw new AuthError(400, 'validation_error', 'Status must be active, inactive, or all.');
    }
    res.json(await readDetails(pool, req.access, transactionNumber(req.params.transNo), status.toLowerCase()));
  });
  const detailWrite = (action) => async (req, res) => {
    const transNo = transactionNumber(req.params.transNo);
    if (action === 'delete' && req.body !== undefined) {
      throw new AuthError(400, 'validation_error', 'Sale detail deletion does not accept a request body.');
    }
    const quantity = action === 'delete' ? undefined : validateDetail(req.body, action);
    const prodCode = validateProductCode(action === 'add' ? req.body.prodCode : req.params.prodCode);
    res.status(action === 'add' ? 201 : 200).json(await writeDetail(pool, req.auth, action, transNo, prodCode, quantity));
  };
  router.post(details, access.requireRight('saledetail.add'), writeRequest, detailWrite('add'));
  router.put(details + '/:prodCode', access.requireRight('saledetail.edit'), writeRequest, detailWrite('edit'));
  router.delete(details + '/:prodCode', access.requireRight('saledetail.delete'), writeRequest, detailWrite('delete'));
  router.get('/:transNo/payments', access.requireRight('saledetail.view'), async (req, res) => {
    if (Object.keys(req.query).length) throw new AuthError(400, 'validation_error', 'Payment history does not accept query filters.');
    res.json(await paymentHistory(pool, req.access, transactionNumber(req.params.transNo)));
  });
  router.get('/:transNo/balance', access.requireRight('saledetail.view'), async (req, res) => {
    if (Object.keys(req.query).length) throw new AuthError(400, 'validation_error', 'Transaction balance does not accept query filters.');
    res.json(await transactionBalance(pool, req.access, transactionNumber(req.params.transNo)));
  });
  router.put('/:transNo', access.requireRight('sale.edit'), writeRequest, async (req, res) => {
    res.json(await writeSaleLifecycle(pool, req.auth, 'edit', transactionNumber(req.params.transNo), validateSale(req.body, true)));
  });
  const lifecycleRequest = requireSalesWrite(config, { allowEmpty: true });
  const saleState = (action) => async (req, res) => {
    if (req.body !== undefined && (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).length)) {
      throw new AuthError(400, 'validation_error', 'Sale state changes do not accept editable fields.');
    }
    res.json(await writeSaleLifecycle(pool, req.auth, action, transactionNumber(req.params.transNo)));
  };
  router.delete('/:transNo', access.requireRight('sale.delete'), lifecycleRequest, saleState('delete'));
  router.post('/:transNo/restore', access.requireRole('admin', 'superadmin'), lifecycleRequest, saleState('restore'));
  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof AuthError || error instanceof ProductValidationError) {
      return res.status(error.status).json({ error: error.code || 'validation_error', message: error.message });
    }
    if (error instanceof URIError && error.status === 400) {
      return res.status(400).json({ error: 'validation_error', message: 'Malformed Sales path.' });
    }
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
