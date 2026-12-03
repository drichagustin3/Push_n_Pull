const { AuthError } = require('../auth/service');
const { invalid, isoDate } = require('../employees/validation');
const { historicalSalePrice } = require('../db/historical-sale-price');

function analyticsFilters({ fromDate, toDate, topN, ...extra }) {
  if (Object.keys(extra).length) throw invalid('Only fromDate, toDate, and topN are supported.');
  const from = isoDate(fromDate, 'From date');
  const to = isoDate(toDate, 'To date');
  if (from > to) throw invalid('From date must be on or before to date.');
  if (topN !== undefined && (typeof topN !== 'string' || !/^[1-9][0-9]{0,9}$/.test(topN) || Number(topN) > 2147483647)) {
    throw invalid('Top N must be a positive integer up to 2147483647.');
  }
  return { fromDate: from, toDate: to, topN: topN === undefined ? null : Number(topN) };
}

// Preserve sub-cent legacy revenue so summing any full ranking reconciles exactly.
const revenueText = (value) => `CASE WHEN ${value} = round(${value}, 2) THEN round(${value}, 2)::text
  ELSE trim_scale(${value})::text END`;

const rankings = {
  customers: {
    group: `SELECT custno, sum(revenue) AS revenue FROM priced_lines GROUP BY custno`,
    order: 'r.revenue DESC, r.custno ASC NULLS LAST',
    columns: `r.custno AS "custNo", c.custname AS "customerName", ${revenueText('r.revenue')} AS "totalSales"`,
    joins: 'LEFT JOIN public.customer c ON c.custno = r.custno',
  },
  products: {
    group: `SELECT prodcode, sum(quantity) AS quantity, sum(revenue) AS revenue FROM priced_lines GROUP BY prodcode`,
    order: 'r.revenue DESC, r.quantity DESC, r.prodcode ASC',
    columns: `r.prodcode AS "prodCode", p.description, r.quantity::text AS "quantitySold",
      ${revenueText('r.revenue')} AS "totalSales"`,
    joins: 'LEFT JOIN public.product p ON p.prodcode = r.prodcode',
  },
  sales: {
    group: `SELECT s.transno, s.salesdate, s.custno, s.empno, coalesce(t.revenue, 0) AS revenue
      FROM sales_in_period s
      LEFT JOIN (SELECT transno, sum(revenue) AS revenue FROM priced_lines GROUP BY transno) t
        ON t.transno = s.transno`,
    order: 'r.revenue DESC, r.transno ASC',
    columns: `r.transno AS "transNo", to_char(r.salesdate, 'YYYY-MM-DD') AS "salesDate",
      r.custno AS "custNo", c.custname AS "customerName", r.empno AS "empNo",
      CASE WHEN e.empno IS NOT NULL THEN concat_ws(' ', e.firstname, e.lastname) END AS "employeeName",
      ${revenueText('r.revenue')} AS "totalSales"`,
    joins: `LEFT JOIN public.customer c ON c.custno = r.custno
      LEFT JOIN public.employee e ON e.empno = r.empno`,
  },
};

async function salesAnalytics(pool, kind, filters) {
  const { group, order, columns, joins } = rankings[kind];
  const { rows: [report] } = await pool.query(`
    WITH sales_in_period AS (
      SELECT transno, salesdate, custno, empno FROM public.sales
      WHERE NOT is_deleted AND salesdate BETWEEN $1::date AND $2::date
    ), priced_lines AS (
      SELECT s.transno, s.custno, d.prodcode, d.quantity,
        CASE WHEN d.quantity >= 0 AND d.quantity <> 'NaN'::numeric
               AND p.unitprice > 0 AND p.unitprice <> 'NaN'::numeric
          THEN d.quantity * p.unitprice END AS revenue
      FROM sales_in_period s JOIN public.salesdetail d ON d.transno = s.transno AND NOT d.is_deleted
      ${historicalSalePrice}
    ), summary AS (
      SELECT coalesce(sum(revenue), 0) AS total, count(*) FILTER (WHERE revenue IS NULL) > 0 AS unresolved
      FROM priced_lines
    ), page AS (
      SELECT row_number() OVER (ORDER BY ${order})::int AS rank, ${columns}
      FROM (${group}) r
      ${joins}
      WHERE NOT (SELECT unresolved FROM summary)
      ORDER BY ${order}
      LIMIT $3::int
    )
    SELECT unresolved, ${revenueText('total')} AS "grandTotalSales",
      coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY rank) FROM page), '[]') AS rows
    FROM summary
  `, [filters.fromDate, filters.toDate, filters.topN]);
  if (report.unresolved) {
    throw new AuthError(409, 'sales_revenue_unavailable', 'The date range includes sale lines with missing or invalid pricing or quantity.');
  }
  return { filters, grandTotalSales: report.grandTotalSales, rows: report.rows };
}

module.exports = { analyticsFilters, salesAnalytics };
