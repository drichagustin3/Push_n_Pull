-- ============================================================================
-- Task: [S4-DBA-03] Report queries, indexes & views (UP Migration)
-- ============================================================================

BEGIN;

-- Supporting partial indexes for report filtering & joins
CREATE INDEX IF NOT EXISTS idx_sales_date_cust_active
ON public.sales USING btree (salesdate, custno, transno)
WHERE (is_deleted = false);

CREATE INDEX IF NOT EXISTS idx_salesdetail_trans_prod_active
ON public.salesdetail USING btree (transno, prodcode)
INCLUDE (quantity)
WHERE (is_deleted = false);

CREATE INDEX IF NOT EXISTS idx_product_active_desc
ON public.product USING btree (prodcode, description)
WHERE (is_deleted = false);

CREATE INDEX IF NOT EXISTS idx_employee_sepdate_active
ON public.employee USING btree (sepdate, empno)
WHERE (is_deleted = false);

CREATE INDEX IF NOT EXISTS idx_jobhistory_emp_effdate_active
ON public.jobhistory USING btree (empno, effdate DESC)
INCLUDE (jobcode, deptcode, salary)
WHERE (is_deleted = false);

-- 1. Product Master List: active products with latest effective unit price (effdate <= CURRENT_DATE)
CREATE OR REPLACE VIEW public.v_report_product_master AS
SELECT
    p.prodcode,
    p.description,
    p.unit,
    ph.unitprice AS current_unit_price,
    ph.effdate AS price_effdate,
    p.stamp
FROM public.product p
LEFT JOIN LATERAL (
    SELECT
        h.unitprice,
        h.effdate
    FROM public.pricehist h
    WHERE h.prodcode = p.prodcode
      AND h.is_deleted = false
      AND h.effdate <= CURRENT_DATE
    ORDER BY h.effdate DESC
    LIMIT 1
) ph ON true
WHERE p.is_deleted = false
ORDER BY p.prodcode;

-- 2. Active Employees: non-deleted employees where sepdate IS NULL
CREATE OR REPLACE VIEW public.v_report_active_employees AS
SELECT
    e.empno,
    e.lastname,
    e.firstname,
    e.gender,
    e.birthdate,
    e.hiredate,
    e.sepdate,
    'Active'::varchar(10) AS employment_status,
    e.stamp
FROM public.employee e
WHERE e.is_deleted = false
  AND e.sepdate IS NULL
ORDER BY e.empno;

-- 3. All Employees: non-deleted employees including separated (sepdate IS NOT NULL)
CREATE OR REPLACE VIEW public.v_report_all_employees AS
SELECT
    e.empno,
    e.lastname,
    e.firstname,
    e.gender,
    e.birthdate,
    e.hiredate,
    e.sepdate,
    CASE
        WHEN e.sepdate IS NULL THEN 'Active'
        ELSE 'Separated'
    END::varchar(10) AS employment_status,
    e.stamp
FROM public.employee e
WHERE e.is_deleted = false
ORDER BY e.empno;

-- 4. Employee Job History: historical job, department, and salary progression ordered by effdate
CREATE OR REPLACE VIEW public.v_report_employee_job_history AS
SELECT
    jh.empno,
    e.lastname,
    e.firstname,
    jh.effdate,
    jh.jobcode,
    j.jobdesc,
    jh.deptcode,
    d.deptname,
    jh.salary::numeric(14, 2) AS salary,
    jh.stamp
FROM public.jobhistory jh
JOIN public.employee e
  ON e.empno = jh.empno
 AND e.is_deleted = false
LEFT JOIN public.job j
  ON j.jobcode = jh.jobcode
 AND j.is_deleted = false
LEFT JOIN public.department d
  ON d.deptcode = jh.deptcode
 AND d.is_deleted = false
WHERE jh.is_deleted = false
ORDER BY jh.empno, jh.effdate ASC, jh.jobcode;

COMMIT;