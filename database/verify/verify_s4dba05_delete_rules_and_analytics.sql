-- ============================================================================
-- Task: [S4-DBA-05] Delete Rules & Cross-Report Aggregate Consistency Check
-- File: database/verify/verify_s4dba05_delete_rules_and_analytics.sql
-- ============================================================================

-- 1. Verify expected NO ACTION foreign-key delete rules
SELECT
    tc.table_name,
    kcu.column_name,
    ccu.table_name AS foreign_table_name,
    ccu.column_name AS foreign_column_name,
    rc.delete_rule
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
  ON tc.constraint_name = kcu.constraint_name
  AND tc.constraint_schema = kcu.constraint_schema
JOIN information_schema.constraint_column_usage AS ccu
  ON ccu.constraint_name = tc.constraint_name
  AND ccu.constraint_schema = tc.constraint_schema
JOIN information_schema.referential_constraints AS rc
  ON tc.constraint_name = rc.constraint_name
  AND tc.constraint_schema = rc.constraint_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND tc.table_schema = 'public'
  AND (
    tc.table_name IN ('sales', 'salesdetail', 'payment')
    OR ccu.table_name IN ('sales', 'salesdetail', 'payment')
  )
ORDER BY tc.table_name, kcu.column_name;

DO $$
DECLARE
    v_fk_count integer;
    v_sample_transno varchar;
    v_fk_blocked boolean := false;
    v_from_date date := DATE '2026-01-01';
    v_to_date   date := DATE '2026-12-31';
    v_sales_sum numeric;
    v_cust_sum  numeric;
    v_prod_sum  numeric;
BEGIN
    SELECT COUNT(*)
    INTO v_fk_count
    FROM information_schema.table_constraints AS tc
    JOIN information_schema.referential_constraints AS rc
      ON tc.constraint_name = rc.constraint_name
      AND tc.constraint_schema = rc.constraint_schema
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND tc.table_schema = 'public'
      AND tc.table_name IN ('sales', 'salesdetail', 'payment')
      AND rc.delete_rule = 'NO ACTION';

    IF v_fk_count < 5 THEN
        RAISE EXCEPTION 'Expected at least 5 NO ACTION FKs across sales/salesdetail/payment, found %', v_fk_count;
    END IF;

    -- 2. Verify NO ACTION blocks hard-deleting a sale that has salesdetail or payment rows
    SELECT s.transno
    INTO v_sample_transno
    FROM public.sales s
    WHERE EXISTS (SELECT 1 FROM public.salesdetail sd WHERE sd.transno = s.transno)
       OR EXISTS (SELECT 1 FROM public.payment p WHERE p.transno = s.transno)
    LIMIT 1;

    IF v_sample_transno IS NOT NULL THEN
        BEGIN
            DELETE FROM public.sales WHERE transno = v_sample_transno;
            RAISE EXCEPTION 'Expected DELETE on sales(%) with child records to fail under NO ACTION', v_sample_transno;
        EXCEPTION WHEN foreign_key_violation THEN
            v_fk_blocked := true;
        END;

        IF NOT v_fk_blocked THEN
            RAISE EXCEPTION 'Foreign key delete check did not trigger as expected';
        END IF;
    END IF;

    -- 3. Verify mathematical parity across active sales, top customers, and top products
    SELECT COALESCE(SUM(sd.quantity * COALESCE(pcp.currentprice, 0)), 0)
    INTO v_sales_sum
    FROM public.sales_active s
    JOIN public.salesdetail_active sd ON sd.transno = s.transno
    JOIN public.product_active pa ON pa.prodcode = sd.prodcode
    LEFT JOIN public.v_product_current_price pcp ON pcp.prodcode = sd.prodcode
    WHERE s.salesdate >= v_from_date AND s.salesdate <= v_to_date;

    SELECT COALESCE(SUM(t.total_sales), 0)
    INTO v_cust_sum
    FROM (
        SELECT c.custno, COALESCE(SUM(sd.quantity * COALESCE(pcp.currentprice, 0)), 0) AS total_sales
        FROM public.sales_active s
        JOIN public.salesdetail_active sd ON sd.transno = s.transno
        JOIN public.customer_active c ON c.custno = s.custno
        JOIN public.product_active pa ON pa.prodcode = sd.prodcode
        LEFT JOIN public.v_product_current_price pcp ON pcp.prodcode = sd.prodcode
        WHERE s.salesdate >= v_from_date AND s.salesdate <= v_to_date
        GROUP BY c.custno
    ) t;

    SELECT COALESCE(SUM(t.total_revenue), 0)
    INTO v_prod_sum
    FROM (
        SELECT pa.prodcode, COALESCE(SUM(sd.quantity * COALESCE(pcp.currentprice, 0)), 0) AS total_revenue
        FROM public.sales_active s
        JOIN public.salesdetail_active sd ON sd.transno = s.transno
        JOIN public.product_active pa ON pa.prodcode = sd.prodcode
        LEFT JOIN public.v_product_current_price pcp ON pcp.prodcode = sd.prodcode
        WHERE s.salesdate >= v_from_date AND s.salesdate <= v_to_date
        GROUP BY pa.prodcode
    ) t;

    RAISE NOTICE 'FK NO ACTION verified (blocked=%), Sales sum=%, Customer sum=%, Product sum=%',
        v_fk_blocked, v_sales_sum, v_cust_sum, v_prod_sum;

    IF v_sales_sum <> v_cust_sum OR v_sales_sum <> v_prod_sum THEN
        RAISE EXCEPTION 'Aggregate mismatch: sales=%, customers=%, products=%',
            v_sales_sum, v_cust_sum, v_prod_sum;
    END IF;
END $$;