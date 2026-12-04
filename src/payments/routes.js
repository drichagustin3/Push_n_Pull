const { Router } = require('express');
const { AuthError } = require('../auth/service');
const { isoDate } = require('../employees/validation');
const { createAuthorization } = require('../rbac/middleware');
const { requireSalesWrite, transactionNumber } = require('../sales/validation');
const { recordPayment } = require('./service');

const invalid = (message) => new AuthError(400, 'validation_error', message);

function validatePayment(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !['ORNo', 'transNo', 'payDate', 'amount'].includes(key))) {
    throw invalid('Provide only ORNo, transNo, payDate, and amount.');
  }
  const receipt = body.ORNo;
  if (typeof receipt !== 'string' || /[\x00-\x1f\x7f]/.test(receipt) ||
      !receipt.trim() || [...receipt.trim()].length > 8) {
    throw invalid('Official receipt number must contain 1 to 8 characters without control characters.');
  }
  const amount = typeof body.amount === 'number' ? String(body.amount) : body.amount;
  if (typeof amount !== 'string' || !/^[0-9]{1,8}(?:\.[0-9]{1,2})?$/.test(amount) || !/[1-9]/.test(amount)) {
    throw invalid('Amount must be positive with up to eight whole digits and two decimal places.');
  }
  return {
    ORNo: receipt.trim(), transNo: transactionNumber(body.transNo),
    payDate: isoDate(body.payDate, 'Payment date'), amount,
  };
}

function paymentsRouter(pool, config, sessions) {
  const router = Router();
  const access = createAuthorization(pool, config);
  router.post('/', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  }, sessions, access.requireRole('admin', 'superadmin'), requireSalesWrite(config), async (req, res) => {
    res.status(201).json(await recordPayment(pool, req.auth, validatePayment(req.body)));
  });
  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof AuthError) return res.status(error.status).json({ error: error.code, message: error.message });
    return res.status(503).json({ error: 'payments_unavailable', message: 'Payments are temporarily unavailable. Try again later.' });
  });
  return router;
}

module.exports = { paymentsRouter };
