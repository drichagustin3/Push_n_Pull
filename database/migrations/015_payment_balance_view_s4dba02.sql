-- ============================================================================
-- Task: [S4-DBA-02] Payment balance view (UP Migration)
-- File: database/migrations/015_payment_balance_view_s4dba02.sql
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.payment (
    orno varchar(12) PRIMARY KEY,
    transno varchar(6) NOT NULL REFERENCES public.sales(transno),
    paydate date NOT NULL DEFAULT CURRENT_DATE,
    amount numeric(14, 2) NOT NULL,
    status varchar(10) NOT NULL DEFAULT 'Active',
    stamp varchar(30) NOT NULL,
    CONSTRAINT payment_amount_positive_ck CHECK (amount > 0::numeric),
    CONSTRAINT payment_status_ck CHECK (status IN ('Active', 'Inactive'))
);

CREATE INDEX IF NOT EXISTS idx_payment_transno_active
ON public.payment USING btree (transno, paydate)
INCLUDE (amount)
WHERE (status = 'Active');

CREATE OR REPLACE VIEW public.v_sales_balance AS
SELECT
    vs.transno,
    vs.salesdate,
    vs.custno,
    vs.empno,
    vs.sales_total,
    COALESCE(pay_agg.amount_paid, 0.00)::numeric(14, 2) AS amount_paid,
    (vs.sales_total - COALESCE(pay_agg.amount_paid, 0.00))::numeric(14, 2) AS remaining_balance,
    COALESCE(pay_agg.active_payment_count, 0)::integer AS active_payment_count,
    vs.stamp
FROM public.v_sales_summary vs
LEFT JOIN (
    SELECT
        p.transno,
        SUM(p.amount)::numeric(14, 2) AS amount_paid,
        COUNT(*)::integer AS active_payment_count
    FROM public.payment p
    WHERE p.status = 'Active'
    GROUP BY p.transno
) pay_agg-- ============================================================================
-- Task: [S4-DBA-02] Payment balance view (UP Migration)
-- File: supabase/migrations/015_payment_balance_view_s4dba02.sql
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.payment (
    orno varchar(8) PRIMARY KEY,
    transno varchar(8) REFERENCES public.sales(transno),
    paydate date DEFAULT CURRENT_DATE,
    amount numeric(14, 2),
    status varchar(10) NOT NULL DEFAULT 'Active',
    is_deleted boolean NOT NULL DEFAULT false,
    stamp varchar(60)
);

ALTER TABLE public.payment
    ADD COLUMN IF NOT EXISTS status varchar(10) NOT NULL DEFAULT 'Active';

-- Sync status with existing is_deleted flag if present
UPDATE public.payment
SET status = CASE WHEN COALESCE(is_deleted, false) THEN 'Inactive' ELSE 'Active' END
WHERE status IS DISTINCT FROM CASE WHEN COALESCE(is_deleted, false) THEN 'Inactive' ELSE 'Active' END;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'payment_amount_positive_ck'
          AND conrelid = 'public.payment'::regclass
    ) THEN
        ALTER TABLE public.payment
            ADD CONSTRAINT payment_amount_positive_ck
            CHECK (amount IS NULL OR amount > 0::numeric);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'payment_status_ck'
          AND conrelid = 'public.payment'::regclass
    ) THEN
        ALTER TABLE public.payment
            ADD CONSTRAINT payment_status_ck
            CHECK (status IN ('Active', 'Inactive'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_payment_transno_active
ON public.payment USING btree (transno, paydate)
INCLUDE (amount)
WHERE (status = 'Active' AND COALESCE(is_deleted, false) = false);

CREATE OR REPLACE VIEW public.v_sales_balance AS
SELECT
    vs.transno,
    vs.salesdate,
    vs.custno,
    vs.empno,
    vs.sales_total,
    COALESCE(pay_agg.amount_paid, 0.00)::numeric(14, 2) AS amount_paid,
    (vs.sales_total - COALESCE(pay_agg.amount_paid, 0.00))::numeric(14, 2) AS remaining_balance,
    COALESCE(pay_agg.active_payment_count, 0)::integer AS active_payment_count,
    vs.stamp
FROM public.v_sales_summary vs
LEFT JOIN (
    SELECT
        p.transno,
        SUM(p.amount)::numeric(14, 2) AS amount_paid,
        COUNT(*)::integer AS active_payment_count
    FROM public.payment p
    WHERE p.status = 'Active'
      AND COALESCE(p.is_deleted, false) = false
    GROUP BY p.transno
) pay_agg
  ON pay_agg.transno = vs.transno;

COMMIT;
  ON pay_agg.transno = vs.transno;

COMMIT;