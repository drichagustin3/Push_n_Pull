-- ============================================================================
-- Task: [S4-DBA-01] Verification Script for v_saleline & v_sales_summary
-- File: database/verify/verify_sales_pricing.sql
-- ============================================================================

-- 1. Confirm views exist and no derived total column exists on public.sales
SELECT table_name, table_type
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('v_saleline', 'v_sales_summary')
ORDER BY table_name;

SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'sales'
ORDER BY ordinal_position;

-- 2. Inspect current live records in v_saleline and v_sales_summary
SELECT *
FROM public.v_saleline
ORDER BY transno, prodcode;

SELECT *
FROM public.v_sales_summary
ORDER BY salesdate DESC, transno;

-- 3. Transactional historical price-resolution verification (auto-rolled back)
BEGIN;

INSERT INTO public.product (prodcode, description, unit, is_deleted, stamp)
VALUES ('PTST01', 'Test Price Item', 'pcs', false, 'ADD verify_s4dba01')
ON CONFLICT (prodcode) DO NOTHING;

-- Insert historical prices:
--   2026-01-01 -> 100.00 (active)
--   2026-02-01 -> 150.00 (active price hike)
--   2026-01-15 -> 999.00 (soft-deleted / inactive, must be ignored)
INSERT INTO public.pricehist (effdate, prodcode, unitprice, is_deleted, stamp)
VALUES
    (DATE '2026-01-01', 'PTST01', 100.00, false, 'ADD verify_s4dba01'),
    (DATE '2026-01-15', 'PTST01', 999.00, true,  'DELETE verify_s4dba01'),
    (DATE '2026-02-01', 'PTST01', 150.00, false, 'ADD verify_s4dba01')
ON CONFLICT DO NOTHING;

-- Sale 1 dated 2026-01-20 (must resolve 100.00, NOT 999.00 and NOT future 150.00)
INSERT INTO public.sales (transno, salesdate, custno, empno, is_deleted, stamp)
VALUES ('TTST01', DATE '2026-01-20', NULL, NULL, false, 'ADD verify_s4dba01');

INSERT INTO public.salesdetail (transno, prodcode, quantity, is_deleted, stamp)
VALUES ('TTST01', 'PTST01', 3, false, 'ADD verify_s4dba01');

-- Sale 2 dated 2026-02-10 (must resolve 150.00)
INSERT INTO public.sales (transno, salesdate, custno, empno, is_deleted, stamp)
VALUES ('TTST02', DATE '2026-02-10', NULL, NULL, false, 'ADD verify_s4dba01');

INSERT INTO public.salesdetail (transno, prodcode, quantity, is_deleted, stamp)
VALUES ('TTST02', 'PTST01', 2, false, 'ADD verify_s4dba01');

-- Assert expected outputs:
-- TTST01: unit_price = 100.00, line_total = 300.00, sales_total = 300.00
-- TTST02: unit_price = 150.00, line_total = 300.00, sales_total = 300.00
DO $$
DECLARE
    v_t1_price numeric;
    v_t1_total numeric;
    v_t2_price numeric;
    v_t2_total numeric;
BEGIN
    SELECT unit_price INTO v_t1_price
    FROM public.v_saleline
    WHERE transno = 'TTST01' AND prodcode = 'PTST01';

    SELECT sales_total INTO v_t1_total
    FROM public.v_sales_summary
    WHERE transno = 'TTST01';

    SELECT unit_price INTO v_t2_price
    FROM public.v_saleline
    WHERE transno = 'TTST02' AND prodcode = 'PTST01';

    SELECT sales_total INTO v_t2_total
    FROM public.v_sales_summary
    WHERE transno = 'TTST02';

    IF v_t1_price IS DISTINCT FROM 100.00 OR v_t1_total IS DISTINCT FROM 300.00 THEN
        RAISE EXCEPTION 'TTST01 failed: expected price 100.00 & total 300.00, got price % & total %', v_t1_price, v_t1_total;
    END IF;

    IF v_t2_price IS DISTINCT FROM 150.00 OR v_t2_total IS DISTINCT FROM 300.00 THEN
        RAISE EXCEPTION 'TTST02 failed: expected price 150.00 & total 300.00, got price % & total %', v_t2_price, v_t2_total;
    END IF;

    RAISE NOTICE 'SUCCESS: Historical price lookup, line totals, and live sales summaries verified.';
END $$;

ROLLBACK;