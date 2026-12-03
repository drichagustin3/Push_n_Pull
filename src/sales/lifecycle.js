const { AuthError, unauthenticated } = require('../auth/service');
const { forbidden, loadAccess } = require('../rbac/service');
const { privileged, missingSale, singleSaleBalances } = require('./balances');
const { employeeName, lockSaleReference, verifySaleAudit } = require('./header-contract');
const { saleRecord } = require('./service');

const actions = {
  edit: { right: 'sale.edit', stamp: 'EDITED', audit: 'EDIT' },
  delete: { right: 'sale.delete', stamp: 'DELETED', audit: 'DELETE' },
  restore: { stamp: 'RESTORED', audit: 'RESTORE' },
};

async function readChangedSale(client, transNo) {
  const { rows: [sale] } = await client.query(`
    ${singleSaleBalances}
    SELECT b.transno AS "transNo", to_char(b.salesdate, 'YYYY-MM-DD') AS "salesDate",
      s.custno AS "custNo", s.empno AS "empNo", c.custname AS "customerName",
      ${employeeName} AS "employeeName", b.billed::text AS total, b.paid IS NULL AS unresolved_receipts,
      b.is_deleted, s.stamp
    FROM balances b JOIN public.sales s USING (transno)
    LEFT JOIN public.customer c ON c.custno = s.custno
    LEFT JOIN public.employee e ON e.empno = s.empno
  `, [transNo, true]);
  return sale;
}

async function writeSaleLifecycle(pool, auth, action, transNo, fields = {}) {
  const contract = actions[action];
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query('SET LOCAL search_path = pg_catalog, public');
    const actor = await client.query('SELECT 1 FROM public.app_user WHERE user_id = $1 FOR SHARE', [auth.user.user_id]);
    if (!actor.rowCount) throw unauthenticated();
    const access = await loadAccess(client, auth);
    const admin = privileged(access);
    if (!access.modules.has('sales') || !(contract.right ? access.rights.has(contract.right) : admin)) throw forbidden();

    // Take the normal UPDATE table lock first, matching Customer deactivation's
    // table-before-customer order. The row lock serializes with Payments and Details.
    await client.query('LOCK TABLE public.sales IN ROW EXCLUSIVE MODE');
    const { rows: [current] } = await client.query(`
      SELECT to_char(salesdate, 'YYYY-MM-DD') AS "salesDate", custno AS "custNo",
        empno AS "empNo", is_deleted FROM public.sales WHERE transno = $1 FOR NO KEY UPDATE
    `, [transNo]);
    if (!current || (current.is_deleted && !admin)) throw missingSale();
    if (current.is_deleted !== (action === 'restore')) {
      throw new AuthError(409, 'sale_state_conflict', current.is_deleted ? 'Sale is already inactive.' : 'Sale is already active.');
    }

    const next = { ...current, ...fields };
    const dateChanged = next.salesDate !== current.salesDate;
    const customerChanged = next.custNo !== current.custNo;
    const employeeChanged = next.empNo !== current.empNo;
    if (action === 'restore' || customerChanged) await lockSaleReference(client, 'customer', next.custNo);
    if (action === 'restore' || employeeChanged) await lockSaleReference(client, 'employee', next.empNo);
    if (action === 'restore' && !next.salesDate) throw new AuthError(409, 'sale_date_required', 'Restoration requires a sale date.');
    if (customerChanged || dateChanged) {
      const { rows: [history] } = await client.query(`
        SELECT EXISTS (SELECT 1 FROM public.payment WHERE transno = $1) AS receipts,
          EXISTS (SELECT 1 FROM public.salesdetail WHERE transno = $1) AS lines
      `, [transNo]);
      if (customerChanged && (history.lines || history.receipts)) {
        throw new AuthError(409, 'sale_customer_locked', 'The customer can only change on a sale without details or receipts.');
      }
      if (dateChanged && history.receipts) {
        throw new AuthError(409, 'sale_date_locked', 'The date can only change on a sale without receipts.');
      }
    }

    if (action !== 'edit' || dateChanged || customerChanged || employeeChanged) {
      await client.query("SELECT set_config('app.username', $1, true)", [access.user.email]);
      const { rows: [saved] } = action === 'edit'
        ? await client.query(`
          UPDATE public.sales SET salesdate = $2, custno = $3, empno = $4
          WHERE transno = $1 RETURNING stamp
        `, [transNo, next.salesDate, next.custNo, next.empNo])
        : await client.query('UPDATE public.sales SET is_deleted = $2 WHERE transno = $1 RETURNING stamp', [transNo, action === 'delete']);
      await verifySaleAudit(client, transNo, saved?.stamp, access.user.email, contract.stamp, contract.audit);
    }

    const changed = await readChangedSale(client, transNo);
    if (!changed || changed.is_deleted !== (action === 'delete')) {
      throw new AuthError(503, 'sales_lifecycle_unavailable', 'The sale state could not be verified.');
    }
    const { unresolved_receipts, ...sale } = changed;
    if ((action === 'restore' || dateChanged) && (sale.total === null || unresolved_receipts)) {
      throw new AuthError(409, 'sale_balance_unavailable', 'The sale requires complete historical pricing and payment amounts.');
    }
    await client.query('COMMIT');
    return { sale: action === 'delete' && !admin ? { transNo } : saleRecord(sale, admin) };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (action === 'delete' && error.code === 'P0001' && /^Cannot delete sales row: \d+ active related record\(s\) still exist\.$/.test(error.message)) {
      throw new AuthError(503, 'sales_lifecycle_unavailable', 'Deleting a sale with active details or payments requires the Sales lifecycle database contract.');
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { writeSaleLifecycle };
