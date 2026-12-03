const { AuthError, unauthenticated } = require('../auth/service');
const { forbidden, loadAccess } = require('../rbac/service');
const { historicalPrice, activeTotal } = require('../sales/pricing');

const privileged = (access) => ['admin', 'superadmin'].includes(access.user.role);
const missingSale = () => new AuthError(404, 'sale_not_found', 'Sale not found.');
const auditUnavailable = () => new AuthError(503, 'payment_audit_unavailable', 'Recording payments requires the Payment audit and stamp contract.');

const balances = `
  WITH balances AS (
    SELECT s.transno,
      (SELECT ${activeTotal()}::numeric
        FROM public.salesdetail d
        ${historicalPrice('s.salesdate')}
        WHERE d.transno = s.transno AND NOT d.is_deleted AND NOT s.is_deleted) AS billed,
      (SELECT CASE WHEN count(*) FILTER (WHERE p.amount IS NULL) > 0 THEN NULL
              ELSE round(coalesce(sum(p.amount), 0), 2) END
        FROM public.payment p WHERE p.transno = s.transno AND NOT p.is_deleted) AS paid
    FROM public.sales s WHERE s.transno = $1 AND ($2 OR NOT s.is_deleted)
  )
`;

async function paymentHistory(pool, access, transNo) {
  if (!access.modules.has('sales')) throw forbidden();
  const admin = privileged(access);
  const { rows: [result] } = await pool.query(`
    ${balances}
    SELECT b.transno AS "transNo", b.billed::text AS "transactionTotal", b.paid::text AS "totalPaid",
      (b.billed - b.paid)::text AS "remainingBalance",
      coalesce((
        SELECT jsonb_agg(to_jsonb(receipt) - 'date_order' ORDER BY receipt.date_order DESC NULLS LAST, receipt."ORNo")
        FROM (
          SELECT p.orno AS "ORNo", p.paydate AS date_order, to_char(p.paydate, 'YYYY-MM-DD') AS "payDate",
                 p.amount::text AS amount
                 ${admin ? ", CASE WHEN p.is_deleted THEN 'inactive' ELSE 'active' END AS status, p.stamp" : ''}
          FROM public.payment p WHERE p.transno = b.transno AND ($2 OR NOT p.is_deleted)
        ) receipt
      ), '[]') AS payments
    FROM balances b
  `, [transNo, admin]);
  if (!result) throw missingSale();
  return result;
}

async function recordPayment(pool, auth, { ORNo, transNo, payDate, amount }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query('SET LOCAL search_path = pg_catalog, public');
    const actor = await client.query('SELECT 1 FROM public.app_user WHERE user_id = $1 FOR SHARE', [auth.user.user_id]);
    if (!actor.rowCount) throw unauthenticated();
    const access = await loadAccess(client, auth);
    if (!privileged(access) || !access.modules.has('sales')) throw forbidden();

    // Match Sales Detail's per-sale row lock. The next statement sees the prior writer's commit.
    await client.query('LOCK TABLE public.payment IN ROW EXCLUSIVE MODE');
    const { rows: [sale] } = await client.query(
      'SELECT is_deleted FROM public.sales WHERE transno = $1 FOR NO KEY UPDATE', [transNo]);
    if (!sale) throw missingSale();
    if (sale.is_deleted) throw new AuthError(409, 'sale_inactive', 'An inactive sale cannot receive payments.');
    await client.query("SELECT set_config('app.username', $1, true)", [access.user.email]);

    const { rows: [result] } = await client.query(`
      ${balances}, receipt AS (
        INSERT INTO public.payment (orno, transno, paydate, amount, is_deleted)
        SELECT $3, b.transno, $4, $5::numeric, false FROM balances b
        WHERE $5::numeric <= b.billed - b.paid
        ON CONFLICT (orno) DO NOTHING
        RETURNING orno, paydate, amount, is_deleted, stamp
      )
      SELECT r.orno AS "ORNo", to_char(r.paydate, 'YYYY-MM-DD') AS "payDate",
        r.amount::text AS amount, r.is_deleted, r.stamp,
        b.billed::text AS "transactionTotal", (b.paid + r.amount)::text AS "totalPaid",
        (b.billed - b.paid - r.amount)::text AS "remainingBalance",
        (b.billed - b.paid IS NULL) AS unresolved, ($5::numeric > b.billed - b.paid) AS overpayment,
        EXISTS (SELECT 1 FROM public.payment p WHERE p.orno = $3) AS duplicate
      FROM balances b LEFT JOIN receipt r ON true
    `, [transNo, false, ORNo, payDate, amount]);
    if (!result.ORNo) {
      if (result.duplicate || (!result.unresolved && !result.overpayment)) {
        throw new AuthError(409, 'duplicate_receipt', 'That official receipt number is already recorded.');
      }
      if (result.unresolved) throw new AuthError(409, 'balance_unavailable', 'The balance requires complete historical pricing and payment amounts.');
      throw new AuthError(422, 'overpayment', 'Amount exceeds the remaining balance.');
    }

    const prefix = 'CREATED ' + access.user.email + ' ';
    if (result.is_deleted || !result.stamp?.startsWith(prefix) ||
        !/^\d{4}-\d{2}-\d{2} (0[1-9]|1[0-2]):[0-5]\d (AM|PM)$/.test(result.stamp.slice(prefix.length))) throw auditUnavailable();
    const audit = await client.query(`
      SELECT 1 FROM public.audit_log WHERE table_name = 'payment' AND record_key = $1
        AND action = 'ADD' AND action_by = $2 AND new_values->>'stamp' = $3
        AND action_at >= transaction_timestamp()
    `, [ORNo, access.user.email, result.stamp]);
    if (audit.rowCount !== 1) throw auditUnavailable();

    await client.query('COMMIT');
    return {
      payment: { ORNo, transNo, payDate: result.payDate, amount: result.amount, status: 'active', stamp: result.stamp },
      transactionTotal: result.transactionTotal, totalPaid: result.totalPaid, remainingBalance: result.remainingBalance,
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { paymentHistory, recordPayment };
