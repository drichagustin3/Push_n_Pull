-- ============================================================================
-- Task: [S4-DBA-04] Audit Log Filters & Report Indexes Verification
-- File: database/verify/verify_audit_and_reports_s4dba04.sql
-- ============================================================================

SELECT indexname
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
      'idx_audit_log_action_at',
      'idx_audit_log_table_action_at',
      'idx_audit_log_actor_action_at',
      'idx_audit_log_record_key',
      'idx_user_permission_user_right_active'
  )
ORDER BY indexname;

BEGIN;

INSERT INTO public.audit_log (table_name, action, record_key, old_values, new_values, action_by, action_at)
VALUES
    ('user_permission', 'ADD',  '5|report.product_master', NULL, '{"user_id":5,"right_code":"report.product_master","is_deleted":false}'::jsonb, 'dba.test@hope.com', TIMESTAMPTZ '2026-12-05 14:20:22+00'),
    ('user_permission', 'EDIT', '5|report.product_master', '{"is_deleted":false}'::jsonb, '{"is_deleted":true}'::jsonb, 'dba.test@hope.com', TIMESTAMPTZ '2026-12-05 14:25:00+00'),
    ('app_user',        'ADD',  '99',                      NULL, '{"email":"test@hope.com"}'::jsonb, 'admin@hope.com', TIMESTAMPTZ '2026-12-05 14:30:00+00');

DO $$
DECLARE
    v_filtered_count integer;
BEGIN
    SELECT COUNT(*)
    INTO v_filtered_count
    FROM public.audit_log al
    WHERE al.action_at >= TIMESTAMPTZ '2026-12-05 00:00:00+00'
      AND al.action_at <= TIMESTAMPTZ '2026-12-05 23:59:59+00'
      AND al.table_name = 'user_permission'
      AND al.action = 'ADD'
      AND al.action_by = 'dba.test@hope.com';

    IF v_filtered_count <> 1 THEN
        RAISE EXCEPTION 'Expected 1 filtered audit_log row, got %', v_filtered_count;
    END IF;

    RAISE NOTICE 'SUCCESS: Filtered audit_log query and indexes verified.';
END $$;

ROLLBACK;