BEGIN;

DROP VIEW IF EXISTS public.v_active_customer;
DROP VIEW IF EXISTS public.customer_active;

ALTER TABLE public.customer
  ALTER COLUMN custname TYPE text,
  ALTER COLUMN address TYPE text,
  ALTER COLUMN stamp TYPE text;

CREATE VIEW public.customer_active AS
SELECT custno,
  custname,
  address,
  payterm,
  is_deleted,
  stamp
FROM public.customer
WHERE (NOT is_deleted);

CREATE VIEW public.v_active_customer AS
SELECT custno,
  custname,
  address,
  payterm,
  is_deleted,
  stamp
FROM public.customer
WHERE (is_deleted = false);

CREATE OR REPLACE FUNCTION public.trg_set_customer_stamp()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.stamp := public.audit_stamp('CREATED');
    ELSIF (to_jsonb(OLD) - 'stamp') = (to_jsonb(NEW) - 'stamp') THEN
        NEW.stamp := OLD.stamp;
    ELSIF NOT OLD.is_deleted AND NEW.is_deleted THEN
        NEW.stamp := public.audit_stamp('DELETED');
    ELSIF OLD.is_deleted AND NOT NEW.is_deleted THEN
        NEW.stamp := public.audit_stamp('RESTORED');
    ELSE
        NEW.stamp := public.audit_stamp('EDITED');
    END IF;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_set_stamp ON public.customer;
DROP TRIGGER IF EXISTS trg_set_customer_stamp ON public.customer;

CREATE TRIGGER trg_set_customer_stamp
BEFORE INSERT OR UPDATE ON public.customer
FOR EACH ROW
EXECUTE FUNCTION public.trg_set_customer_stamp();

COMMIT;