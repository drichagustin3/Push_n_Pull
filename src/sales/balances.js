const { AuthError } = require('../auth/service');
const { forbidden } = require('../rbac/service');
const { historicalPrice, activeTotal } = require('./pricing');

const privileged = (access) => ['admin', 'superadmin'].includes(access.user.role);
const missingSale = () => new AuthError(404, 'sale_not_found', 'Sale not found.');

// The caller supplies a fixed SQL selection of eligible headers. Aggregate each
// child table independently to avoid multiplying lines by payment receipts.
const balanceCtes = (eligibleHeaders) => `
  eligible_sales AS (${eligibleHeaders}),
  billed_by_sale AS (
    SELECT s.transno, ${activeTotal()}::numeric AS billed
    FROM eligible_sales s JOIN public.salesdetail d ON d.transno = s.transno AND NOT d.is_deleted
    ${historicalPrice('s.salesdate')}
    WHERE NOT s.is_deleted
    GROUP BY s.transno
  ), paid_by_sale AS (
    SELECT p.transno, CASE
      WHEN count(*) FILTER (WHERE p.amount IS NULL OR p.amount < 0 OR p.amount = 'NaN'::numeric) > 0 THEN NULL
      ELSE round(sum(p.amount), 2)
    END AS paid
    FROM eligible_sales s JOIN public.payment p ON p.transno = s.transno AND NOT p.is_deleted
    GROUP BY p.transno
  ), balances AS (
    SELECT s.transno, s.salesdate, s.is_deleted,
      CASE WHEN b.transno IS NULL THEN 0.00 ELSE b.billed END AS billed,
      CASE WHEN p.transno IS NULL THEN 0.00 ELSE p.paid END AS paid
    FROM eligible_sales s
    LEFT JOIN billed_by_sale b ON b.transno = s.transno
    LEFT JOIN paid_by_sale p ON p.transno = s.transno
  )
`;

const singleSaleBalances = `WITH ${balanceCtes(`
  SELECT transno, salesdate, is_deleted FROM public.sales
  WHERE transno = $1 AND ($2 OR NOT is_deleted)
`)}`;

const balanceFields = `b.billed::text AS "totalAmount", b.paid::text AS "paidAmount",
  (b.billed - b.paid)::text AS balance`;

async function transactionBalance(pool, access, transNo) {
  if (!access.modules.has('sales')) throw forbidden();
  const admin = privileged(access);
  const { rows: [result] } = await pool.query(`
    ${singleSaleBalances}
    SELECT b.transno AS "transNo", ${balanceFields}
      ${admin ? ", CASE WHEN b.is_deleted THEN 'inactive' ELSE 'active' END AS status" : ''}
    FROM balances b
  `, [transNo, admin]);
  if (!result) throw missingSale();
  return result;
}

async function customerBalance(pool, access, custNo) {
  const { rows: [result] } = await pool.query(`
    WITH target_customer AS (
      SELECT custno FROM public.customer WHERE custno = $1 AND ($2 OR NOT is_deleted)
    ), ${balanceCtes(`
      SELECT s.transno, s.salesdate, s.is_deleted
      FROM target_customer c JOIN public.sales s ON s.custno = c.custno
      WHERE NOT s.is_deleted
    `)}, totals AS (
      SELECT CASE WHEN count(*) FILTER (WHERE billed IS NULL) = 0 THEN coalesce(sum(billed), 0.00) END AS billed,
             CASE WHEN count(*) FILTER (WHERE paid IS NULL) = 0 THEN coalesce(sum(paid), 0.00) END AS paid
      FROM balances
    )
    SELECT c.custno AS "custNo", t.billed::text AS "totalBilled", t.paid::text AS "totalPaid",
      (t.billed - t.paid)::text AS "outstandingBalance", coalesce((
        SELECT jsonb_agg(to_jsonb(entry) - 'date_order' ORDER BY entry.date_order DESC NULLS LAST, entry."transNo")
        FROM (
          SELECT b.transno AS "transNo", b.salesdate AS date_order,
            to_char(b.salesdate, 'YYYY-MM-DD') AS "salesDate", ${balanceFields}
          FROM balances b
        ) entry
      ), '[]') AS transactions
    FROM target_customer c CROSS JOIN totals t
  `, [custNo, privileged(access)]);
  if (!result) throw new AuthError(404, 'customer_not_found', 'Customer not found.');
  return result;
}

module.exports = { privileged, missingSale, singleSaleBalances, transactionBalance, customerBalance };
