-- ============================================================================
-- Task: [S4-DBA-01] Query: sales totals and line amounts (DOWN Migration)
-- File: supabase/migrations/014_sales_pricing_views_s4dba01_down.sql
-- ============================================================================

BEGIN;

DROP VIEW IF EXISTS public.v_sales_summary;
DROP VIEW IF EXISTS public.v_saleline;
DROP INDEX IF EXISTS public.idx_pricehist_prodcode_effdate_active_cov;

COMMIT;