const { actionLabels } = require('./validation');

// The current writer excludes these relations. Mask legacy identifiers in case
// an older writer recorded a technical credential as a primary key.
const safeRecordKey = `CASE WHEN lower(table_name) NOT IN ('auth_session','password_reset_token','audit_log')
  THEN record_key END`;

async function readAuditLog(pool, filter) {
  const parameters = [];
  const predicates = [];
  const bind = (value) => '$' + parameters.push(value);

  if (filter.actor) predicates.push(`lower(action_by) = lower(${bind(filter.actor)})`);
  if (filter.action) predicates.push(`action = ${bind(filter.action)}`);
  if (filter.table) predicates.push(`table_name = ${bind(filter.table)}`);
  if (filter.tables) predicates.push(`table_name = ANY(${bind(filter.tables)}::text[])`);
  if (filter.start) predicates.push(`action_at >= (${bind(filter.start)}::date::timestamp AT TIME ZONE 'UTC')`);
  if (filter.end) predicates.push(`action_at < ((${bind(filter.end)}::date + 1)::timestamp AT TIME ZONE 'UTC')`);
  if (filter.search) {
    const term = bind('%' + filter.search.replace(/[\\%_]/g, '\\$&') + '%');
    predicates.push(`(table_name ILIKE ${term} OR action_by ILIKE ${term} OR (${safeRecordKey}) ILIKE ${term})`);
  }
  const where = predicates.length ? 'WHERE ' + predicates.join(' AND ') : '';
  const limit = bind(filter.pageSize);
  const offset = bind(filter.offset);
  const { rows: [result] } = await pool.query(`
    WITH matched AS NOT MATERIALIZED (
      SELECT audit_id, table_name, action, ${safeRecordKey} AS record_key, action_by, action_at
      FROM public.audit_log
      ${where}
    ), page AS (
      SELECT audit_id, table_name, action, record_key, action_by, action_at
      FROM matched ORDER BY action_at DESC, audit_id DESC LIMIT ${limit} OFFSET ${offset}
    )
    SELECT (SELECT count(*) FROM matched) AS total, coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'auditId', audit_id::text, 'tableName', table_name, 'storedAction', action,
        'recordKey', record_key, 'actionBy', action_by,
        'actionAt', to_char(action_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
      ) ORDER BY action_at DESC, audit_id DESC) FROM page
    ), '[]') AS records
  `, parameters);

  const total = Number(result.total);
  return {
    records: result.records.map((record) => ({
      ...record,
      action: Object.hasOwn(actionLabels, record.storedAction) ? actionLabels[record.storedAction] : record.storedAction,
    })),
    pagination: {
      page: filter.page, pageSize: filter.pageSize, total,
      totalPages: Math.ceil(total / filter.pageSize),
      hasMore: filter.offset + filter.pageSize < total,
    },
  };
}

module.exports = { readAuditLog };
