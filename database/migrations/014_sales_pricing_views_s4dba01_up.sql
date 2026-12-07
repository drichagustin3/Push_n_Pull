-- ============================================================================
-- Task: [S4-DBA-01] Query: sales totals and line amounts (UP Migration)
-- File: database/migrations/014_sales_pricing_views_s4dba01.sql
-- ============================================================================

BEGIN;

-- Supporting partial index for as-of-salesdate active price lookup
CREATE INDEX IF NOT EXISTS idx_pricehist_prodcode_effdate_active_cov
ON public.pricehist USING btree (prodcode, effdate DESC)
INCLUDE (unitprice)
WHERE (is_deleted = false);

-- 1. Line-level view resolving historical unitprice as of s.salesdate
CREATE OR REPLACE VIEW public.v_saleline AS
SELECT
    s.transno,
    s.salesdate,
    s.custno,
    s.empno,
    sd.prodcode,
    p.description AS product_description,
    p.unit,
    sd.quantity,
    ph.effdate AS price_effdate,
    ph.unitprice AS unit_price,
    ROUND((sd.quantity * ph.unitprice)::numeric, 2) AS line_total,
    sd.stamp AS line_stamp
FROM public.sales s
JOIN public.salesdetail sd
  ON sd.transno = s.transno
 AND NOT sd.is_deleted
LEFT JOIN public.product p
  ON p.prodcode = sd.prodcode
LEFT JOIN LATERAL (
    SELECT
        ph_inner.effdate,
        ph_inner.unitprice
    FROM public.pricehist ph_inner
    WHERE ph_inner.prodcode = sd.prodcode
      AND ph_inner.effdate <= s.salesdate
      AND NOT ph_inner.is_deleted
    ORDER BY ph_inner.effdate DESC
    LIMIT 1
) ph ON true
WHERE NOT s.is_deleted;

-- 2. Transaction-level summary view computing live sales totals on query
CREATE OR REPLACE VIEW public.v_sales_summary AS
SELECT
    s.transno,
    s.salesdate,
    s.custno,
    s.empno,
    COUNT(sl.prodcode)::integer AS line_count,
    COALESCE(SUM(sl.quantity), 0)::numeric AS total_quantity,
    COALESCE(SUM(sl.line_total), 0.00)::numeric(14, 2) AS sales_total,
    s.stamp
FROM public.sales s
LEFT JOIN public.v_saleline sl
  ON sl.transno = s.transno
WHERE NOT s.is_deleted
GROUP BY
    s.transno,
    s.salesdate,
    s.custno,
    s.empno,
    s.stamp;

COMMIT;