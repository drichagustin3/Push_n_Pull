-- ============================================================================
-- Task: [S4-DBA-03] Report queries, indexes & views (DOWN Migration)
-- ============================================================================

BEGIN;

DROP VIEW IF EXISTS public.v_report_employee_job_history;
DROP VIEW IF EXISTS public.v_report_all_employees;
DROP VIEW IF EXISTS public.v_report_active_employees;
DROP VIEW IF EXISTS public.v_report_product_master;

DROP INDEX IF EXISTS public.idx_jobhistory_emp_effdate_active;
DROP INDEX IF EXISTS public.idx_employee_sepdate_active;
DROP INDEX IF EXISTS public.idx_product_active_desc;
DROP INDEX IF EXISTS public.idx_salesdetail_trans_prod_active;
DROP INDEX IF EXISTS public.idx_sales_date_cust_active;

COMMIT;