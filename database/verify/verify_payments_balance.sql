-- ============================================================================
-- Task: [S4-DBA-02] Verification Script for public.payment & v_sales_balance
-- File: database/verify/verify_payments_balance.sql
-- ============================================================================

-- 1. Confirm payment table, constraints, and v_sales_balance view exist
SELECT table_name, table_type
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('payment', 'v_sales_balance')
ORDER BY table_name;

SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.payment'::regclass;

-- 2. Inspect live v_sales_balance and customer rollup
SELECT *
FROM public.v_sales_balance
ORDER BY salesdate DESC, transno;

SELECT
    custno,
    COUNT(*)::integer AS transaction_count,
    COALESCE(SUM(sales_total), 0.00)::numeric(14, 2) AS total_sales,
    COALESCE(SUM(amount_paid), 0.00)::numeric(14, 2) AS total_paid,
    COALESCE(SUM(remaining_balance), 0.00)::numeric(14, 2) AS total_remaining_balance
FROM public.v_sales_balance
GROUP BY custno
ORDER BY custno;

-- 3. Transactional verification for multi-payment, inactive payment, and check constraints
BEGIN;

INSERT INTO public.customer (custno, custname, is_deleted, stamp)
VALUES ('C0001', 'Balance Test Cust', false, 'ADD s4dba02')
ON CONFLICT (custno) DO NOTHING;

INSERT INTO public.product (prodcode, description, unit, is_deleted, stamp)
VALUES ('PTST2', 'Balance Test Item', 'pcs', false, 'ADD s4dba02')
ON CONFLICT (prodcode) DO NOTHING;

INSERT INTO public.pricehist (effdate, prodcode, unitprice, is_deleted, stamp)
VALUES (DATE '2026-01-01', 'PTST2', 500.00, false, 'ADD s4dba02')
ON CONFLICT DO NOTHING;

INSERT INTO public.sales (transno, salesdate, custno, empno, is_deleted, stamp)
VALUES ('TBAL1', DATE '2026-02-01', 'C0001', NULL, false, 'ADD s4dba02');

INSERT INTO public.salesdetail (transno, prodcode, quantity, is_deleted, stamp)
VALUES ('TBAL1', 'PTST2', 2, false, 'ADD s4dba02'); -- sales_total = 1000.00

-- Two active payments (250 + 350 = 600) and one inactive payment (400, ignored)
INSERT INTO public.payment (orno, transno, paydate, amount, status, is_deleted, stamp)
VALUES
    ('ORB01', 'TBAL1', DATE '2026-02-02', 250.00, 'Active',   false, 'ADD s4dba02'),
    ('ORB02', 'TBAL1', DATE '2026-02-05', 350.00, 'Active',   false, 'ADD s4dba02'),
    ('ORB03', 'TBAL1', DATE '2026-02-06', 400.00, 'Inactive', true,  'VOID s4dba02');

DO $$
DECLARE
    v_sales_total numeric;
    v_paid numeric;
    v_balance numeric;
    v_cnt integer;
BEGIN
    SELECT sales_total, amount_paid, remaining_balance, active_payment_count
    INTO v_sales_total, v_paid, v_balance, v_cnt
    FROM public.v_sales_balance
    WHERE transno = 'TBAL1';

    IF v_sales_total IS DISTINCT FROM 1000.00
       OR v_paid IS DISTINCT FROM 600.00
       OR v_balance IS DISTINCT FROM 400.00
       OR v_cnt IS DISTINCT FROM 2 THEN
        RAISE EXCEPTION 'TBAL1 failed: sales_total=%, paid=%, balance=%, cnt=%',
            v_sales_total, v_paid, v_balance, v_cnt;
    END IF;

    RAISE NOTICE 'SUCCESS: Payment schema, active payment aggregation, and v_sales_balance verified.';
END $$;

ROLLBACK;