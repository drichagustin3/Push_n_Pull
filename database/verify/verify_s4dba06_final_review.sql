-- ============================================================================
-- Verification Script: verify_s4dba06_final_review.sql
-- Task: [S4-DBA-06] Final DB Review: Migrations, Backup/Restore, Integrity & Stats
-- ============================================================================

SELECT 'department' AS entity, COUNT(*) AS total_rows, (SELECT COUNT(*) FROM public.department_active) AS active_rows FROM public.department
UNION ALL SELECT 'job', COUNT(*), (SELECT COUNT(*) FROM public.job_active) FROM public.job
UNION ALL SELECT 'employee', COUNT(*), (SELECT COUNT(*) FROM public.employee_active) FROM public.employee
UNION ALL SELECT 'jobhistory', COUNT(*), (SELECT COUNT(*) FROM public.jobhistory_active) FROM public.jobhistory
UNION ALL SELECT 'customer', COUNT(*), (SELECT COUNT(*) FROM public.customer_active) FROM public.customer
UNION ALL SELECT 'product', COUNT(*), (SELECT COUNT(*) FROM public.product_active) FROM public.product
UNION ALL SELECT 'pricehist', COUNT(*), (SELECT COUNT(*) FROM public.pricehist_active) FROM public.pricehist
UNION ALL SELECT 'sales', COUNT(*), (SELECT COUNT(*) FROM public.sales_active) FROM public.sales
UNION ALL SELECT 'salesdetail', COUNT(*), (SELECT COUNT(*) FROM public.salesdetail_active) FROM public.salesdetail
UNION ALL SELECT 'payment', COUNT(*), (SELECT COUNT(*) FROM public.payment_active) FROM public.payment
ORDER BY entity;

SELECT
    rel.relname AS table_name,
    con.conname AS constraint_name,
    CASE con.contype WHEN 'f' THEN 'FOREIGN KEY' WHEN 'c' THEN 'CHECK' ELSE con.contype::text END AS constraint_type,
    con.convalidated AS is_validated,
    pg_get_constraintdef(con.oid) AS definition
FROM pg_constraint con
JOIN pg_class rel ON rel.oid = con.conrelid
JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
WHERE nsp.nspname = 'public'
  AND rel.relname IN (
    'department', 'job', 'employee', 'jobhistory',
    'customer', 'product', 'pricehist', 'sales',
    'salesdetail', 'payment', 'audit_log'
  )
  AND con.contype IN ('f', 'c')
ORDER BY rel.relname, con.contype, con.conname;

DO $$
DECLARE
    v_orphans BIGINT;
BEGIN
    SELECT
        (SELECT COUNT(*) FROM public.jobhistory jh LEFT JOIN public.employee e ON e.empno = jh.empno WHERE e.empno IS NULL) +
        (SELECT COUNT(*) FROM public.jobhistory jh LEFT JOIN public.job j ON j.jobcode = jh.jobcode WHERE j.jobcode IS NULL) +
        (SELECT COUNT(*) FROM public.jobhistory jh LEFT JOIN public.department d ON d.deptcode = jh.deptcode WHERE d.deptcode IS NULL) +
        (SELECT COUNT(*) FROM public.sales s LEFT JOIN public.customer c ON c.custno = s.custno WHERE s.custno IS NOT NULL AND c.custno IS NULL) +
        (SELECT COUNT(*) FROM public.sales s LEFT JOIN public.employee e ON e.empno = s.empno WHERE s.empno IS NOT NULL AND e.empno IS NULL) +
        (SELECT COUNT(*) FROM public.salesdetail sd LEFT JOIN public.sales s ON s.transno = sd.transno WHERE s.transno IS NULL) +
        (SELECT COUNT(*) FROM public.salesdetail sd LEFT JOIN public.product p ON p.prodcode = sd.prodcode WHERE p.prodcode IS NULL) +
        (SELECT COUNT(*) FROM public.payment pay LEFT JOIN public.sales s ON s.transno = pay.transno WHERE pay.transno IS NOT NULL AND s.transno IS NULL) +
        (SELECT COUNT(*) FROM public.pricehist ph LEFT JOIN public.product p ON p.prodcode = ph.prodcode WHERE p.prodcode IS NULL)
    INTO v_orphans;

    IF v_orphans > 0 THEN
        RAISE EXCEPTION 'Orphaned-row check failed: % orphaned rows found.', v_orphans;
    END IF;

    RAISE NOTICE 'PASS: 0 orphaned rows across all 9 foreign-key relationships.';
END $$;

DO $$
DECLARE
    v_child_blocked BOOLEAN := FALSE;
    v_hard_blocked  BOOLEAN := FALSE;
BEGIN
    BEGIN
        UPDATE public.sales SET is_deleted = TRUE WHERE transno = 'TR000001';
    EXCEPTION WHEN OTHERS THEN
        IF SQLERRM LIKE '%active related record(s) still exist%' THEN
            v_child_blocked := TRUE;
        ELSE
            RAISE;
        END IF;
    END;

    IF NOT v_child_blocked THEN
        RAISE EXCEPTION 'FAIL: trg_check_children did not block soft-deleting sales TR000001.';
    END IF;

    BEGIN
        DELETE FROM public.sales WHERE transno = 'TR000001';
    EXCEPTION WHEN OTHERS THEN
        IF SQLERRM LIKE '%Hard delete/truncate not allowed%' THEN
            v_hard_blocked := TRUE;
        ELSE
            RAISE;
        END IF;
    END;

    IF NOT v_hard_blocked THEN
        RAISE EXCEPTION 'FAIL: trg_block_hard_delete did not block hard DELETE on sales.';
    END IF;

    RAISE NOTICE 'PASS: Soft-delete child guard and hard-delete protection verified.';
END $$;

SELECT table_name
FROM information_schema.views
WHERE table_schema = 'public'
  AND table_name IN ('v_saleline', 'v_sales_summary', 'v_sales_balance', 'v_product_current_price')
ORDER BY table_name;

SELECT
    COUNT(*) AS summary_transactions,
    ROUND(COALESCE(SUM(total_amount), 0), 2) AS total_sales_amount
FROM public.v_sales_summary;

SELECT
    COUNT(*) AS balance_transactions,
    ROUND(COALESCE(SUM(total_amount), 0), 2) AS total_billed,
    ROUND(COALESCE(SUM(total_paid), 0), 2) AS total_collected,
    ROUND(COALESCE(SUM(balance), 0), 2) AS total_outstanding
FROM public.v_sales_balance;

ANALYZE public.department;
ANALYZE public.job;
ANALYZE public.employee;
ANALYZE public.jobhistory;
ANALYZE public.customer;
ANALYZE public.product;
ANALYZE public.pricehist;
ANALYZE public.sales;
ANALYZE public.salesdetail;
ANALYZE public.payment;
ANALYZE public.audit_log;