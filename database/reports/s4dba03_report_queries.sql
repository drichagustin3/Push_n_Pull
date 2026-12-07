-- ============================================================================
-- Task: [S4-DBA-03] Seven Report Queries (§3.7)
-- File: database/reports/s4dba03_report_queries.sql
-- Parameters:
--   :start_date (date, inclusive)
--   :end_date   (date, inclusive)
--   :top_n      (integer, e.g. 5 or 10)
--   :empno      (varchar(5), e.g. 'E0001')
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Top Customers (date range, ordered DESC by total sales, limited by Top N)
-- ----------------------------------------------------------------------------
SELECT
    c.custno,
    c.custname,
    COUNT(DISTINCT sl.transno)::integer AS order_count,
    COALESCE(SUM(sl.quantity), 0)::numeric(14, 2) AS total_units,
    COALESCE(SUM(sl.line_total), 0.00)::numeric(14, 2) AS total_sales
FROM public.v_saleline sl
JOIN public.customer c
  ON c.custno = sl.custno
 AND c.is_deleted = false
WHERE sl.salesdate >= DATE '2026-01-01'  -- replace with :start_date
  AND sl.salesdate <= DATE '2026-12-31'  -- replace with :end_date
GROUP BY c.custno, c.custname
ORDER BY total_sales DESC, c.custno ASC
LIMIT 10;                                -- replace with :top_n

-- ----------------------------------------------------------------------------
-- 2. Product Master List (active products, latest price <= current date)
-- ----------------------------------------------------------------------------
SELECT
    prodcode,
    description,
    unit,
    current_unit_price,
    price_effdate,
    stamp
FROM public.v_report_product_master
ORDER BY prodcode ASC;

-- ----------------------------------------------------------------------------
-- 3. Top Products (quantity & sales amount over date range, Top N)
-- ----------------------------------------------------------------------------
SELECT
    sl.prodcode,
    sl.description,
    COALESCE(SUM(sl.quantity), 0)::numeric(14, 2) AS total_quantity_sold,
    COALESCE(SUM(sl.line_total), 0.00)::numeric(14, 2) AS total_sales_amount,
    COUNT(DISTINCT sl.transno)::integer AS order_count
FROM public.v_saleline sl
WHERE sl.salesdate >= DATE '2026-01-01'  -- replace with :start_date
  AND sl.salesdate <= DATE '2026-12-31'  -- replace with :end_date
GROUP BY sl.prodcode, sl.description
ORDER BY total_sales_amount DESC, total_quantity_sold DESC, sl.prodcode ASC
LIMIT 10;                                -- replace with :top_n

-- ----------------------------------------------------------------------------
-- 4. Active Employees (sepdate IS NULL)
-- ----------------------------------------------------------------------------
SELECT
    empno,
    lastname,
    firstname,
    gender,
    birthdate,
    hiredate,
    employment_status,
    stamp
FROM public.v_report_active_employees
ORDER BY empno ASC;

-- ----------------------------------------------------------------------------
-- 5. All Employees (includes active and separated where sepdate IS NOT NULL)
-- ----------------------------------------------------------------------------
SELECT
    empno,
    lastname,
    firstname,
    gender,
    birthdate,
    hiredate,
    sepdate,
    employment_status,
    stamp
FROM public.v_report_all_employees
ORDER BY empno ASC;

-- ----------------------------------------------------------------------------
-- 6. Employee Job History (job, department, salary ordered by effdate)
-- ----------------------------------------------------------------------------
SELECT
    empno,
    lastname,
    firstname,
    effdate,
    jobcode,
    jobdesc,
    deptcode,
    deptname,
    salary,
    stamp
FROM public.v_report_employee_job_history
WHERE empno = 'E0001'                    -- replace with :empno
ORDER BY effdate ASC, jobcode ASC;

-- ----------------------------------------------------------------------------
-- 7. Top Sales (largest individual sale transactions in date range, Top N)
-- ----------------------------------------------------------------------------
SELECT
    vs.transno,
    vs.salesdate,
    vs.custno,
    c.custname,
    vs.empno,
    vs.sales_total,
    vs.stamp
FROM public.v_sales_summary vs
LEFT JOIN public.customer c
  ON c.custno = vs.custno
WHERE vs.salesdate >= DATE '2026-01-01'  -- replace with :start_date
  AND vs.salesdate <= DATE '2026-12-31'  -- replace with :end_date
ORDER BY vs.sales_total DESC, vs.salesdate DESC, vs.transno ASC
LIMIT 10;                                -- replace with :top_n