const { Router } = require('express');
const { AuthError } = require('../auth/service');
const { createAuthorization } = require('../rbac/middleware');
const { auditFilters } = require('./validation');
const { readAuditLog } = require('./service');

function auditLogRouter(pool, config, sessions) {
  const router = Router();
  const access = createAuthorization(pool, config);
  router.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    next();
  }, sessions);
  router.get('/', access.requireRole('superadmin'), async (req, res) => {
    const origin = req.get('origin');
    const fetchSite = req.get('sec-fetch-site');
    if ((origin && origin !== config.origin) || (fetchSite && !['same-origin', 'none'].includes(fetchSite))) {
      throw new AuthError(403, 'invalid_origin', 'Request origin is not allowed.');
    }
    res.json(await readAuditLog(pool, auditFilters(req.query)));
  });
  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof AuthError) return res.status(error.status).json({ error: error.code, message: error.message });
    return res.status(503).json({ error: 'audit_log_unavailable', message: 'Audit history is temporarily unavailable.' });
  });
  return router;
}

module.exports = { auditLogRouter };
