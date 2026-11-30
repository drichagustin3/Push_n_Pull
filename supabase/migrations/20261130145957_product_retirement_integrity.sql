-- Product retirement preserves history. Enforce eligibility on new Sales uses.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

CREATE FUNCTION public.salesdetail_require_active_product()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $guard$
DECLARE
    product_inactive boolean;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.prodcode IS NOT DISTINCT FROM OLD.prodcode
           AND NEW.transno IS NOT DISTINCT FROM OLD.transno
           AND NOT (OLD.is_deleted AND NOT NEW.is_deleted)
        THEN
            RETURN NEW;
        END IF;
    END IF;

    -- Conflict with retirement's non-key Product update until commit.
    SELECT p.is_deleted INTO product_inactive
    FROM public.product AS p
    WHERE p.prodcode = NEW.prodcode
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '23503',
            MESSAGE = 'Sales detail requires an existing, accessible product.';
    END IF;
    IF product_inactive IS DISTINCT FROM false THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            CONSTRAINT = 'salesdetail_requires_active_product',
            MESSAGE = 'An inactive product cannot be assigned to a sale.';
    END IF;
    RETURN NEW;
END
$guard$;

REVOKE EXECUTE ON FUNCTION public.salesdetail_require_active_product() FROM PUBLIC;

DO $acl$
DECLARE
    browser_role text;
BEGIN
    FOREACH browser_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF to_regrole(browser_role) IS NOT NULL THEN
            EXECUTE format('REVOKE EXECUTE ON FUNCTION public.salesdetail_require_active_product() FROM %I',
                           browser_role);
        END IF;
    END LOOP;
END
$acl$;

CREATE TRIGGER salesdetail_require_active_product
BEFORE INSERT OR UPDATE ON public.salesdetail
FOR EACH ROW EXECUTE FUNCTION public.salesdetail_require_active_product();


CREATE OR REPLACE FUNCTION public.trg_check_children()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    v_n INT := 0;
    v_latest_jobcode VARCHAR;
    v_latest_deptcode VARCHAR;
    v_job_deleted BOOLEAN;
    v_dept_deleted BOOLEAN;
BEGIN
    -- 1. Restore integrity check (OLD.is_deleted = true -> NEW.is_deleted = false)
    IF OLD.is_deleted AND NOT NEW.is_deleted THEN
        IF TG_TABLE_NAME = 'employee' THEN
            SELECT jh.jobcode, jh.deptcode
              INTO v_latest_jobcode, v_latest_deptcode
              FROM public.jobhistory jh
             WHERE jh.empno = NEW.empno
               AND NOT jh.is_deleted
             ORDER BY jh.effdate DESC
             LIMIT 1;

            IF v_latest_jobcode IS NOT NULL THEN
                SELECT j.is_deleted
                  INTO v_job_deleted
                  FROM public.job j
                 WHERE j.jobcode = v_latest_jobcode;

                IF NOT FOUND OR v_job_deleted THEN
                    RAISE EXCEPTION 'Cannot restore employee %: referenced job % is missing or inactive.',
                        NEW.empno, v_latest_jobcode;
                END IF;
            END IF;

            IF v_latest_deptcode IS NOT NULL THEN
                SELECT d.is_deleted
                  INTO v_dept_deleted
                  FROM public.department d
                 WHERE d.deptcode = v_latest_deptcode;

                IF NOT FOUND OR v_dept_deleted THEN
                    RAISE EXCEPTION 'Cannot restore employee %: referenced department % is missing or inactive.',
                        NEW.empno, v_latest_deptcode;
                END IF;
            END IF;
        END IF;

        RETURN NEW;
    END IF;

    -- 2. Soft-delete child checks (NOT OLD.is_deleted -> NEW.is_deleted)
    IF NOT (NEW.is_deleted AND NOT OLD.is_deleted) THEN
        RETURN NEW;
    END IF;

    CASE TG_TABLE_NAME
        WHEN 'employee' THEN
            -- Soft-deleting an employee preserves historical jobhistory and sales rows intact.
            v_n := 0;
        WHEN 'department' THEN
            SELECT count(*) INTO v_n
              FROM public.jobhistory
             WHERE deptcode = OLD.deptcode
               AND NOT is_deleted;
        WHEN 'job' THEN
            SELECT count(*) INTO v_n
              FROM public.jobhistory
             WHERE jobcode = OLD.jobcode
               AND NOT is_deleted;
        WHEN 'customer' THEN
            SELECT count(*) INTO v_n
              FROM public.sales
             WHERE custno = OLD.custno
               AND NOT is_deleted;
        WHEN 'sales' THEN
            SELECT count(*) INTO v_n FROM (
                SELECT 1 FROM public.salesdetail WHERE transno = OLD.transno AND NOT is_deleted
                UNION ALL
                SELECT 1 FROM public.payment     WHERE transno = OLD.transno AND NOT is_deleted
            ) c;
        WHEN 'product' THEN
            -- Historical Sales Detail and Price History survive retirement.
            v_n := 0;
        ELSE
            NULL;
    END CASE;

    IF v_n > 0 THEN
        RAISE EXCEPTION 'Cannot delete % row: % active related record(s) still exist.', TG_TABLE_NAME, v_n;
    END IF;

    RETURN NEW;
END;
$function$;

COMMIT;
