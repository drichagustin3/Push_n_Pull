-- ============================================================================
-- Task: [S4-DBA-02] Payment balance view (DOWN Migration)
-- File: database/migrations/015_payment_balance_view_s4dba02_down.sql
-- ============================================================================

BEGIN;

DROP VIEW IF EXISTS public.v_sales_balance;
DROP INDEX IF EXISTS public.idx_payment_transno_active;

ALTER TABLE public.payment
    DROP CONSTRAINT IF EXISTS payment_amount_positive_ck,
    DROP CONSTRAINT IF EXISTS payment_status_ck,
    DROP COLUMN IF EXISTS status;

COMMIT;