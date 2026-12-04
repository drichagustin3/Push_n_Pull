const { AuthError, unauthenticated } = require('../auth/service');
const { forbidden, loadAccess } = require('../rbac/service');
const { historicalPrice, activeTotal } = require('./pricing');

const metadata = (access) => ['admin', 'superadmin'].includes(access.user.role);
const missingSale = () => new AuthError(404, 'sale_not_found', 'Sale not found.');
const auditUnavailable = () => new AuthError(503, 'salesdetail_audit_unavailable', 'Sale detail changes require the Sales Detail audit and stamp contract.');

async function readDetails(db, access, transNo, status, changedCode = null) {
  const admin = metadata(access);
  const { rows: [result] } = await db.query(`
    WITH header AS (
      SELECT transno, salesdate, is_deleted FROM public.sales
      WHERE transno = $1 AND ($2 OR NOT is_deleted)
    ), lines AS (
      SELECT d.prodcode, d.quantity, d.is_deleted, price.unitprice, p.description${admin ? ', d.stamp' : ''}
      FROM header s JOIN public.salesdetail d USING (transno)
      JOIN public.product p ON p.prodcode = d.prodcode
      ${historicalPrice('s.salesdate')}
    ), displayed AS (
      SELECT h.transno AS "transNo", d.prodcode AS "prodCode", d.description,
        d.quantity::text AS quantity, d.unitprice::text AS "unitPrice",
        round(d.quantity * d.unitprice, 2)::text AS "lineTotal"
        ${admin ? ", CASE WHEN d.is_deleted THEN 'inactive' ELSE 'active' END AS status, d.stamp" : ''},
        d.is_deleted
      FROM lines d CROSS JOIN header h
      WHERE ($4::text IS NOT NULL AND d.prodcode = $4)
         OR ($4 IS NULL AND ($3 = 'all' OR d.is_deleted = ($3 = 'inactive')))
    )
    SELECT h.transno AS "transNo", (
      SELECT ${activeTotal('d.unitprice')} FROM lines d
      WHERE NOT d.is_deleted AND NOT h.is_deleted
    ) AS total, coalesce((
      SELECT jsonb_agg(to_jsonb(d) - 'is_deleted' ORDER BY d."prodCode") FROM displayed d
    ), '[]') AS details FROM header h
  `, [transNo, admin, admin ? status : 'active', changedCode]);
  if (!result) throw missingSale();
  return result;
}

async function writeDetail(pool, auth, action, transNo, prodCode, quantity) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query('SET LOCAL search_path = pg_catalog, public');
    const actor = await client.query('SELECT 1 FROM public.app_user WHERE user_id = $1 FOR SHARE', [auth.user.user_id]);
    if (!actor.rowCount) throw unauthenticated();
    const access = await loadAccess(client, auth);
    if (!access.modules.has('sales') || !access.rights.has('saledetail.' + action)) throw forbidden();

    // Keep Product retirement's table-before-product ordering and serialize writes per header.
    await client.query('LOCK TABLE public.salesdetail IN ROW EXCLUSIVE MODE');
    const { rows: [sale] } = await client.query(
      'SELECT is_deleted FROM public.sales WHERE transno = $1 FOR NO KEY UPDATE', [transNo]);
    if (!sale || (sale.is_deleted && !metadata(access))) throw missingSale();
    if (sale.is_deleted) throw new AuthError(409, 'sale_inactive', 'An inactive sale cannot be modified.');

    let unchanged = false;
    if (action === 'add') {
      const product = await client.query('SELECT 1 FROM public.product WHERE prodcode = $1 AND NOT is_deleted FOR SHARE', [prodCode]);
      if (!product.rowCount) throw new AuthError(422, 'active_product_required', 'Select an active product.');
    } else {
      const { rows: [line] } = await client.query(
        'SELECT quantity, is_deleted FROM public.salesdetail WHERE transno = $1 AND prodcode = $2 FOR UPDATE', [transNo, prodCode]);
      if (!line || (line.is_deleted && !metadata(access))) throw new AuthError(404, 'sale_detail_not_found', 'Active sale detail not found.');
      if (line.is_deleted) throw new AuthError(409, 'sale_detail_inactive', 'Sale detail is already inactive.');
      unchanged = action === 'edit' && Number(line.quantity) === quantity;
    }

    if (action !== 'delete') {
      const { rows: [price] } = await client.query(`
        SELECT price.unitprice FROM public.sales s CROSS JOIN (SELECT $2::text AS prodcode) d
        ${historicalPrice('s.salesdate')} WHERE s.transno = $1
      `, [transNo, prodCode]);
      if (price.unitprice === null) throw new AuthError(422, 'historical_price_required', 'The product has no eligible price on the sale date.');
    }

    if (!unchanged) {
      await client.query("SELECT set_config('app.username', $1, true)", [access.user.email]);
      const sql = {
        add: 'INSERT INTO public.salesdetail (transno, prodcode, quantity, is_deleted) VALUES ($1, $2, $3, false)',
        edit: 'UPDATE public.salesdetail SET quantity = $3 WHERE transno = $1 AND prodcode = $2 AND NOT is_deleted',
        delete: 'UPDATE public.salesdetail SET is_deleted = true WHERE transno = $1 AND prodcode = $2 AND NOT is_deleted',
      }[action];
      const params = action === 'delete' ? [transNo, prodCode] : [transNo, prodCode, quantity];
      const { rows: [saved] } = await client.query(sql + ' RETURNING stamp', params);
      const prefix = { add: 'CREATED', edit: 'EDITED', delete: 'DELETED' }[action] + ' ' + access.user.email + ' ';
      if (!saved?.stamp?.startsWith(prefix) ||
          !/^\d{4}-\d{2}-\d{2} (0[1-9]|1[0-2]):[0-5]\d (AM|PM)$/.test(saved.stamp.slice(prefix.length))) throw auditUnavailable();
      const audit = await client.query(`
        SELECT 1 FROM public.audit_log
        WHERE table_name = 'salesdetail' AND new_values->>'transno' = $1 AND new_values->>'prodcode' = $2
          AND action = $3 AND action_by = $4 AND new_values->>'stamp' = $5
          AND action_at >= transaction_timestamp()
      `, [transNo, prodCode, action.toUpperCase(), access.user.email, saved.stamp]);
      if (audit.rowCount !== 1) throw auditUnavailable();
    }
    const { total, details: [detail] } = await readDetails(client, access, transNo, 'active', prodCode);
    if (action !== 'delete' && detail.unitPrice === null) {
      throw new AuthError(422, 'historical_price_required', 'The product has no eligible price on the sale date.');
    }
    await client.query('COMMIT');
    return action === 'delete' ? { transNo, prodCode, total } : { transNo, detail, total };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505' && error.constraint === 'salesdetail_pkey') {
      throw new AuthError(409, 'duplicate_sale_detail', 'That product already has a line on this sale.');
    }
    if (error.code === '23514' && error.constraint === 'salesdetail_requires_active_product') {
      throw new AuthError(422, 'active_product_required', 'Select an active product.');
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { readDetails, writeDetail };
