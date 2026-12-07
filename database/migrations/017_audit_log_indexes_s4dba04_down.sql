-- ============================================================================
-- Task: [S4-DBA-04] Audit log indexes & report permission lookup support (DOWN)
-- ============================================================================

BEGIN;

DROP INDEX IF EXISTS public.idx_user_permission_user_right_active;
DROP INDEX IF EXISTS public.idx_audit_log_record_key;
DROP INDEX IF EXISTS public.idx_audit_log_actor_action_at;
DROP INDEX IF EXISTS public.idx_audit_log_table_action_at;
DROP INDEX IF EXISTS public.idx_audit_log_action_at;

COMMIT;