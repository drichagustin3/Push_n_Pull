const { AuthError, unauthenticated } = require('../auth/service');
const { forbidden, loadAccess } = require('../rbac/service');

const canSeeMetadata = (access) => ['admin', 'superadmin'].includes(access.user.role);
const employeeName = "concat_ws(' ', e.firstname, e.lastname)";

function saleRecord(row, metadata) {
  const { is_deleted, stamp, ...sale } = row;
  return metadata ? { ...sale, status: is_deleted ? 'inactive' : 'active', stamp } : sale;
}

async function listSales(pool, access, filter) {
  const metadata = canSeeMetadata(access);
  const status = metadata ? filter.status : 'active';
  const pattern = '%' + filter.search.replace(/[\\%_]/g, '\\$&') + '%';
  const { rows } = await pool.query(`
    WITH matched AS (
      SELECT s.transno, s.salesdate, s.custno, s.empno, s.is_deleted${metadata ? ', s.stamp' : ''},
             c.custname, ${employeeName} AS employee_name
      FROM public.sales s
      LEFT JOIN public.customer c ON c.custno = s.custno
      LEFT JOIN public.employee e ON e.empno = s.empno
      WHERE ($1 = 'all' OR s.is_deleted = ($1 = 'inactive'))
        AND (s.transno ILIKE $2 OR c.custname ILIKE $2 OR ${employeeName} ILIKE $2)
      ORDER BY s.salesdate DESC NULLS LAST, s.transno DESC
      LIMIT $3 OFFSET $4
    )
    SELECT m.transno AS "transNo", to_char(m.salesdate, 'YYYY-MM-DD') AS "salesDate",
           m.custno AS "custNo", m.empno AS "empNo", m.custname AS "customerName",
           m.employee_name AS "employeeName"${metadata ? ', m.is_deleted, m.stamp' : ''},
           totals.amount AS total
    FROM matched m
    CROSS JOIN LATERAL (
      SELECT CASE
        WHEN count(*) FILTER (WHERE d.quantity IS NULL OR price.unitprice IS NULL) > 0 THEN NULL
        ELSE round(coalesce(sum(d.quantity * price.unitprice), 0), 2)::text
      END AS amount
      FROM public.salesdetail d
      LEFT JOIN LATERAL (
        SELECT h.unitprice
        FROM public.pricehist h
        WHERE h.prodcode = d.prodcode AND NOT h.is_deleted AND h.effdate <= m.salesdate
        ORDER BY h.effdate DESC LIMIT 1
      ) price ON true
      WHERE d.transno = m.transno AND NOT d.is_deleted AND NOT m.is_deleted
    ) totals
    ORDER BY m.salesdate DESC NULLS LAST, m.transno DESC
  `, [status, pattern, filter.limit + 1, filter.offset]);
  return {
    sales: rows.slice(0, filter.limit).map((row) => saleRecord(row, metadata)),
    filter: { search: filter.search, status },
    pagination: { limit: filter.limit, offset: filter.offset, hasMore: rows.length > filter.limit },
  };
}

async function customerLookup(pool) {
  const { rows } = await pool.query(`
    SELECT custno AS "custNo", custname AS "customerName"
    FROM public.customer WHERE NOT is_deleted ORDER BY custname, custno
  `);
  return { customers: rows };
}

async function employeeLookup(pool) {
  const { rows } = await pool.query(`
    SELECT e.empno AS "empNo", ${employeeName} AS "employeeName"
    FROM public.employee e WHERE NOT e.is_deleted ORDER BY "employeeName", e.empno
  `);
  return { employees: rows };
}

async function createSale(pool, auth, { salesDate, custNo, empNo }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query('SET LOCAL search_path = pg_catalog, public');

    // User Management takes this account lock before changing rights or status.
    const actorLock = await client.query('SELECT 1 FROM public.app_user WHERE user_id = $1 FOR SHARE', [auth.user.user_id]);
    if (!actorLock.rowCount) throw unauthenticated();
    const access = await loadAccess(client, auth);
    if (!access.modules.has('sales') || !access.rights.has('sale.add')) throw forbidden();

    // Serialize allocation with other Sales writers and take the Sales lock
    // before the customer row, matching the Customer deactivation lock order.
    await client.query('LOCK TABLE public.sales IN SHARE ROW EXCLUSIVE MODE');
    const customer = (await client.query(`
      SELECT custname AS "customerName" FROM public.customer
      WHERE custno = $1 AND NOT is_deleted FOR SHARE
    `, [custNo])).rows[0];
    if (!customer) throw new AuthError(422, 'active_customer_required', 'Select an active customer.');
    const employee = (await client.query(`
      SELECT ${employeeName} AS "employeeName" FROM public.employee e
      WHERE e.empno = $1 AND NOT e.is_deleted FOR SHARE
    `, [empNo])).rows[0];
    if (!employee) throw new AuthError(422, 'active_employee_required', 'Select an active employee.');

    const { rows: [number] } = await client.query(`
      SELECT coalesce(max(substring(upper(transno) FROM '^T-([0-9]+)$')::int), 0) + 1 AS next
      FROM public.sales
    `);
    // transno is varchar(8), allowing up to six suffix digits.
    if (number.next > 999999) throw new AuthError(409, 'sale_number_exhausted', 'No transaction numbers are available.');
    const transNo = 'T-' + String(number.next).padStart(3, '0');
    await client.query("SELECT set_config('app.username', $1, true)", [access.user.email]);
    const { rows: [sale] } = await client.query(`
      INSERT INTO public.sales (transno, salesdate, custno, empno, is_deleted)
      VALUES ($1, $2, $3, $4, false)
      RETURNING transno AS "transNo", to_char(salesdate, 'YYYY-MM-DD') AS "salesDate", custno AS "custNo",
                empno AS "empNo", is_deleted, stamp
    `, [transNo, salesDate, custNo, empNo]);

    const prefix = 'CREATED ' + access.user.email + ' ';
    if (!sale || sale.is_deleted || !sale.stamp?.startsWith(prefix) ||
        !/^\d{4}-\d{2}-\d{2} (0[1-9]|1[0-2]):[0-5]\d (AM|PM)$/.test(sale.stamp.slice(prefix.length))) {
      throw new AuthError(503, 'sales_audit_unavailable', 'Sale creation requires the Sales audit and stamp contract.');
    }
    const audit = await client.query(`
      SELECT 1 FROM public.audit_log
      WHERE table_name = 'sales' AND record_key = $1 AND action = 'ADD' AND action_by = $2
        AND new_values->>'stamp' = $3 AND action_at >= transaction_timestamp()
    `, [transNo, access.user.email, sale.stamp]);
    if (audit.rowCount !== 1) {
      throw new AuthError(503, 'sales_audit_unavailable', 'Sale creation requires the Sales audit and stamp contract.');
    }

    await client.query('COMMIT');
    return { sale: saleRecord({ ...sale, ...customer, ...employee, total: '0.00' }, canSeeMetadata(access)) };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { listSales, createSale, customerLookup, employeeLookup };
