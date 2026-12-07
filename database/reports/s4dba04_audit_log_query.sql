-- ============================================================================
-- Task: [S4-DBA-04] Filtered Audit Log Query
-- File: database/reports/s4dba04_audit_log_query.sql
-- Parameters (for parameterized pg/backend calls):
--   $1 (timestamptz) : start_at   (nullable)
--   $2 (timestamptz) : end_at     (nullable)
--   $3 (varchar)     : table_name (nullable, e.g. 'user_permission', 'app_user', 'employee')
--   $4 (varchar)     : action     (nullable, e.g. 'ADD', 'EDIT', 'DELETE')
--   $5 (text)        : action_by  (nullable, e.g. 'admin@hope.com')
--   $6 (varchar)     : record_key (nullable, exact or pipe-delimited prefix e.g. '5|report.product_master')
--   $7 (int)         : limit      (nullable, defaults to 50)
--   $8 (int)         : offset     (nullable, defaults to 0)
-- ============================================================================

SELECT
    al.audit_id,
    al.action_at,
    al.action_by,
    al.table_name,
    al.action,
    al.record_key,
    al.old_values,
    al.new_values
FROM public.audit_log al
WHERE ($1::timestamptz IS NULL OR al.action_at >= $1)
  AND ($2::timestamptz IS NULL OR al.action_at <= $2)
  AND ($3::varchar     IS NULL OR al.table_name = $3)
  AND ($4::varchar     IS NULL OR al.action = $4)
  AND ($5::text        IS NULL OR al.action_by = $5)
  AND ($6::varchar     IS NULL OR al.record_key = $6 OR al.record_key LIKE ($6 || '%'))
ORDER BY al.action_at DESC, al.audit_id DESC
LIMIT COALESCE($7::int, 50)
OFFSET COALESCE($8::int, 0);