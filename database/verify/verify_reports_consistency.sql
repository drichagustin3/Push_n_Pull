-- ============================================================================
-- Task: [S4-DBA-03] Reports & Mathematical Consistency Verification Script
-- File: database/verify/verify_reports_consistency.sql
-- ============================================================================

-- 1. Confirm views & indexes exist
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN (
      'v_report_product_master',
      'v_report_active_employees',
      'v_report_all_employees',
      'v_report_employee_job_history'
  )
ORDER BY table_name;

SELECT indexname
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
      'idx_sales_date_cust_active',
      'idx_salesdetail_trans_prod_active',
      'idx_product_active_desc',
      'idx_employee_sepdate_active',
      'idx_jobhistory_emp_effdate_active'
  )
ORDER BY indexname;

-- 2. Transactional verification of all 7 reports + cross-report totals alignment
BEGIN;

INSERT INTO public.customer (custno, custname, is_deleted, stamp)
VALUES
    ('CR001', 'Alpha Corp', false, 'ADD s4dba03'),
    ('CR002', 'Beta LLC',   false, 'ADD s4dba03')
ON CONFLICT (custno) DO NOTHING;

INSERT INTO public.product (prodcode, description, unit, is_deleted, stamp)
VALUES
    ('PRPT1', 'Report Widget A', 'pcs', false, 'ADD s4dba03'),
    ('PRPT2', 'Report Widget B', 'pcs', false, 'ADD s4dba03')
ON CONFLICT (prodcode) DO NOTHING;

-- Include a future price (2099-01-01) to confirm Product Master omits future prices
INSERT INTO public.pricehist (effdate, prodcode, unitprice, is_deleted, stamp)
VALUES
    (DATE '2026-01-01', 'PRPT1', 100.00, false, 'ADD s4dba03'),
    (DATE '2099-01-01', 'PRPT1', 999.00, false, 'ADD s4dba03'),
    (DATE '2026-01-01', 'PRPT2', 250.00, false, 'ADD s4dba03')
ON CONFLICT DO NOTHING;

INSERT INTO public.department (deptcode, deptname, is_deleted, stamp)
VALUES ('D01', 'Engineering', false, 'ADD s4dba03')
ON CONFLICT (deptcode) DO NOTHING;

INSERT INTO public.job (jobcode, jobdesc, is_deleted, stamp)
VALUES
    ('J001', 'Junior Dev', false, 'ADD s4dba03'),
    ('J002', 'Senior Dev', false, 'ADD s4dba03')
ON CONFLICT (jobcode) DO NOTHING;

INSERT INTO public.employee (empno, lastname, firstname, hiredate, sepdate, is_deleted, stamp)
VALUES
    ('ER001', 'Active',    'Emp', DATE '2024-01-10', NULL,             false, 'ADD s4dba03'),
    ('ER002', 'Separated', 'Emp', DATE '2023-03-01', DATE '2025-12-31', false, 'ADD s4dba03')
ON CONFLICT (empno) DO NOTHING;

INSERT INTO public.jobhistory (empno, jobcode, effdate, salary, deptcode, is_deleted, stamp)
VALUES
    ('ER001', 'J001', DATE '2024-01-10', 30000.00, 'D01', false, 'ADD s4dba03'),
    ('ER001', 'J002', DATE '2025-01-10', 45000.00, 'D01', false, 'ADD s4dba03')
ON CONFLICT DO NOTHING;

-- Two sales in Q2 2026:
-- TRPT1: 2 * PRPT1 (100) + 1 * PRPT2 (250) = 450.00 (CR001)
-- TRPT2: 3 * PRPT2 (250)                 = 750.00 (CR002)
-- Period total = 1200.00
INSERT INTO public.sales (transno, salesdate, custno, empno, is_deleted, stamp)
VALUES
    ('TRPT1', DATE '2026-04-10', 'CR001', 'ER001', false, 'ADD s4dba03'),
    ('TRPT2', DATE '2026-04-15', 'CR002', 'ER001', false, 'ADD s4dba03');

INSERT INTO public.salesdetail (transno, prodcode, quantity, is_deleted, stamp)
VALUES
    ('TRPT1', 'PRPT1', 2, false, 'ADD s4dba03'),
    ('TRPT1', 'PRPT2', 1, false, 'ADD s4dba03'),
    ('TRPT2', 'PRPT2', 3, false, 'ADD s4dba03');

DO $$
DECLARE
    v_summary_total numeric;
    v_top_cust_total numeric;
    v_top_prod_total numeric;
    v_top_sales_total numeric;
    v_pm_price numeric;
    v_active_cnt integer;
    v_all_cnt integer;
    v_jh_cnt integer;
BEGIN
    SELECT COALESCE(SUM(sales_total), 0.00)
    INTO v_summary_total
    FROM public.v_sales_summary
    WHERE salesdate BETWEEN DATE '2026-04-01' AND DATE '2026-04-30';

    SELECT COALESCE(SUM(total_sales), 0.00)
    INTO v_top_cust_total
    FROM (
        SELECT SUM(sl.line_total) AS total_sales
        FROM public.v_saleline sl
        JOIN public.customer c ON c.custno = sl.custno AND c.is_deleted = false
        WHERE sl.salesdate BETWEEN DATE '2026-04-01' AND DATE '2026-04-30'
        GROUP BY c.custno, c.custname
        ORDER BY total_sales DESC
        LIMIT 10
    ) tc;

    SELECT COALESCE(SUM(total_sales_amount), 0.00)
    INTO v_top_prod_total
    FROM (
        SELECT SUM(sl.line_total) AS total_sales_amount
        FROM public.v_saleline sl
        WHERE sl.salesdate BETWEEN DATE '2026-04-01' AND DATE '2026-04-30'
        GROUP BY sl.prodcode, sl.description
        ORDER BY total_sales_amount DESC
        LIMIT 10
    ) tp;

    SELECT COALESCE(SUM(sales_total), 0.00)
    INTO v_top_sales_total
    FROM (
        SELECT sales_total
        FROM public.v_sales_summary
        WHERE salesdate BETWEEN DATE '2026-04-01' AND DATE '2026-04-30'
        ORDER BY sales_total DESC
        LIMIT 10
    ) ts;

    SELECT current_unit_price INTO v_pm_price
    FROM public.v_report_product_master
    WHERE prodcode = 'PRPT1';

    SELECT COUNT(*) INTO v_active_cnt
    FROM public.v_report_active_employees
    WHERE empno IN ('ER001', 'ER002');

    SELECT COUNT(*) INTO v_all_cnt
    FROM public.v_report_all_employees
    WHERE empno IN ('ER001', 'ER002');

    SELECT COUNT(*) INTO v_jh_cnt
    FROM public.v_report_employee_job_history
    WHERE empno = 'ER001';

    IF v_summary_total <> 1200.00
       OR v_top_cust_total <> v_summary_total
       OR v_top_prod_total <> v_summary_total
       OR v_top_sales_total <> v_summary_total THEN
        RAISE EXCEPTION 'Totals mismatch: summary=%, cust=%, prod=%, sales=%',
            v_summary_total, v_top_cust_total, v_top_prod_total, v_top_sales_total;
    END IF;

    IF v_pm_price IS DISTINCT FROM 100.00 THEN
        RAISE EXCEPTION 'Product master price mismatch (future price leaked): %', v_pm_price;
    END IF;

    IF v_active_cnt <> 1 OR v_all_cnt <> 2 OR v_jh_cnt <> 2 THEN
        RAISE EXCEPTION 'Employee/history count mismatch: active=%, all=%, jh=%',
            v_active_cnt, v_all_cnt, v_jh_cnt;
    END IF;

    RAISE NOTICE 'SUCCESS: All 7 reports and cross-report mathematical totals (%.2f) verified.', v_summary_total;
END $$;

ROLLBACK;