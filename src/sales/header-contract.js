const { AuthError } = require('../auth/service');

const employeeName = "concat_ws(' ', e.firstname, e.lastname)";
const references = {
  customer: `SELECT custname AS "customerName" FROM public.customer WHERE custno = $1 AND NOT is_deleted FOR SHARE`,
  employee: `SELECT ${employeeName} AS "employeeName" FROM public.employee e WHERE e.empno = $1 AND NOT e.is_deleted FOR SHARE`,
};

async function lockSaleReference(client, kind, number) {
  const { rows: [reference] } = await client.query(references[kind], [number]);
  if (!reference) throw new AuthError(422, 'active_' + kind + '_required', 'Select an active ' + kind + '.');
  return reference;
}

async function verifySaleAudit(client, transNo, stamp, actor, label, action) {
  const unavailable = () => new AuthError(503, 'sales_audit_unavailable', 'Sale changes require the Sales audit and stamp contract.');
  const prefix = label + ' ' + actor + ' ';
  if (!stamp?.startsWith(prefix) || !/^\d{4}-\d{2}-\d{2} (0[1-9]|1[0-2]):[0-5]\d (AM|PM)$/.test(stamp.slice(prefix.length))) {
    throw unavailable();
  }
  const audit = await client.query(`
    SELECT 1 FROM public.audit_log
    WHERE table_name = 'sales' AND record_key = $1 AND action = $2 AND action_by = $3
      AND new_values->>'stamp' = $4 AND action_at >= transaction_timestamp()
  `, [transNo, action, actor, stamp]);
  if (audit.rowCount !== 1) throw unavailable();
}

module.exports = { employeeName, lockSaleReference, verifySaleAudit };
