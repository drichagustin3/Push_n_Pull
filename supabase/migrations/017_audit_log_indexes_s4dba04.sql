-- ============================================================================
-- Task: [S4-DBA-04] Audit log indexes & report permission lookup support (UP)
-- ============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_audit_log_action_at
ON public.audit_log USING btree (action_at DESC, audit_id DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_table_action_at
ON public.audit_log USING btree (table_name, action, action_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_actor_action_at
ON public.audit_log USING btree (action_by, action_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_record_key
ON public.audit_log USING btree (table_name, record_key, action_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_permission_user_right_active
ON public.user_permission USING btree (user_id, right_code)
WHERE (is_deleted = false);

COMMIT;