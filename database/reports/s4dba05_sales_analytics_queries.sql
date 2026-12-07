-- ============================================================================
-- Task: [S4-DBA-05] Sales Analytics Queries (Top Customers, Top Products, Top Sales)
-- File: database/reports/s4dba05_sales_analytics_queries.sql
-- Parameters:
--   $1 (date) : from_date (nullable; inclusive lower bound on salesdate)
--   $2 (date) : to_date   (nullable; inclusive upper bound on salesdate)
--   $3 (int)  : top_n     (nullable; defaults to 10)
-- ============================================================================

-- 1. Top Customers (GET /api/reports/top-customers)
WITH line_totals AS (
    SELECT
        s.transno,
        s.salesdate,
        s.custno,
        sd.prodcode,
        sd.quantity,
        (sd.quantity * COALESCE(pcp.currentprice, 0)) AS line_amount
    FROM public.sales_active s
    JOIN public.salesdetail_active sd
      ON sd.transno = s.transno
    JOIN public.product_active pa
      ON pa.prodcode = sd.prodcode
    LEFT JOIN public.v_product_current_price pcp
      ON pcp.prodcode = sd.prodcode
    WHERE ($1::date IS NULL OR s.salesdate >= $1)
      AND ($2::date IS NULL OR s.salesdate <= $2)
)
SELECT
    c.custno,
    c.custname,
    COUNT(DISTINCT lt.transno) AS order_count,
    COALESCE(SUM(lt.quantity), 0) AS total_quantity,
    COALESCE(SUM(lt.line_amount), 0) AS total_sales
FROM line_totals lt
JOIN public.customer_active c
  ON c.custno = lt.custno
GROUP BY c.custno, c.custname
ORDER BY total_sales DESC, c.custno ASC
LIMIT COALESCE($3::int, 10);

-- 2. Top Products (GET /api/reports/top-products)
WITH line_totals AS (
    SELECT
        s.transno,
        s.salesdate,
        sd.prodcode,
        sd.quantity,
        (sd.quantity * COALESCE(pcp.currentprice, 0)) AS line_amount
    FROM public.sales_active s
    JOIN public.salesdetail_active sd
      ON sd.transno = s.transno
    JOIN public.product_active pa
      ON pa.prodcode = sd.prodcode
    LEFT JOIN public.v_product_current_price pcp
      ON pcp.prodcode = sd.prodcode
    WHERE ($1::date IS NULL OR s.salesdate >= $1)
      AND ($2::date IS NULL OR s.salesdate <= $2)
)
SELECT
    pa.prodcode,
    pa.description,
    pa.unit,
    COALESCE(SUM(lt.quantity), 0) AS quantity_sold,
    COALESCE(SUM(lt.line_amount), 0) AS total_revenue,
    COUNT(DISTINCT lt.transno) AS order_count
FROM line_totals lt
JOIN public.product_active pa
  ON pa.prodcode = lt.prodcode
GROUP BY pa.prodcode, pa.description, pa.unit
ORDER BY total_revenue DESC, quantity_sold DESC, pa.prodcode ASC
LIMIT COALESCE($3::int, 10);

-- 3. Top Sales (GET /api/reports/top-sales)
WITH sale_totals AS (
    SELECT
        s.transno,
        s.salesdate,
        s.custno,
        s.empno,
        COALESCE(SUM(sd.quantity), 0) AS total_units,
        COALESCE(SUM(sd.quantity * COALESCE(pcp.currentprice, 0)), 0) AS sale_total
    FROM public.sales_active s
    JOIN public.salesdetail_active sd
      ON sd.transno = s.transno
    JOIN public.product_active pa
      ON pa.prodcode = sd.prodcode
    LEFT JOIN public.v_product_current_price pcp
      ON pcp.prodcode = sd.prodcode
    WHERE ($1::date IS NULL OR s.salesdate >= $1)
      AND ($2::date IS NULL OR s.salesdate <= $2)
    GROUP BY s.transno, s.salesdate, s.custno, s.empno
)
SELECT
    st.transno,
    st.salesdate,
    st.custno,
    c.custname,
    st.empno,
    st.total_units,
    st.sale_total
FROM sale_totals st
LEFT JOIN public.customer_active c
  ON c.custno = st.custno
ORDER BY st.sale_total DESC, st.salesdate DESC, st.transno ASC
LIMIT COALESCE($3::int, 10);