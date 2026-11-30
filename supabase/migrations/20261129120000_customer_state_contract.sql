-- Customer-only contract for S2-DEV-02/03. Apply after DBA-06 and S3-DBA-04.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false;
ALTER TABLE public.customer ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stamp text;

-- Known customer views expose these columns directly. Rebuild them transactionally
-- only when widening is needed. RESTRICT protects unknown dependent objects.
DO $views$
DECLARE
  v record;
  g record;
  target text;
  widen_name boolean;
  widen_stamp boolean;
BEGIN
  SELECT atttypid = 'varchar'::regtype AND atttypmod < 104
    INTO widen_name FROM pg_attribute
    WHERE attrelid='public.customer'::regclass AND attname='custname' AND NOT attisdropped;
  SELECT atttypid = 'varchar'::regtype AND atttypmod < 288
    INTO widen_stamp FROM pg_attribute
    WHERE attrelid='public.customer'::regclass AND attname='stamp' AND NOT attisdropped;
  IF NOT (widen_name OR widen_stamp) THEN RETURN; END IF;

  CREATE TEMP TABLE customer_contract_views ON COMMIT DROP AS
    SELECT c.oid, c.relname, c.relowner, pg_get_userbyid(c.relowner) AS owner_name,
           c.reloptions, pg_get_viewdef(c.oid) AS definition,
           coalesce(c.relacl, acldefault('r',c.relowner)) AS acl,
           obj_description(c.oid, 'pg_class') AS description
    FROM pg_class c
    WHERE c.relnamespace='public'::regnamespace AND c.relkind='v'
      AND c.relname IN ('customer_active','v_active_customer');

  FOR v IN SELECT * FROM customer_contract_views LOOP
    IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=v.oid AND attacl IS NOT NULL)
       OR EXISTS (SELECT 1 FROM aclexplode(v.acl) WHERE grantor<>v.relowner)
       OR EXISTS (SELECT 1 FROM pg_description WHERE objoid=v.oid AND objsubid>0 AND classoid='pg_class'::regclass)
       OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=v.oid)
       OR EXISTS (SELECT 1 FROM pg_rewrite WHERE ev_class=v.oid AND rulename<>'_RETURN') THEN
      RAISE EXCEPTION 'Review custom metadata on public.% before applying Customer contract', v.relname;
    END IF;
    EXECUTE format('DROP VIEW public.%I RESTRICT', v.relname);
  END LOOP;
  IF widen_name THEN ALTER TABLE public.customer ALTER COLUMN custname TYPE text; END IF;
  IF widen_stamp THEN ALTER TABLE public.customer ALTER COLUMN stamp TYPE text; END IF;

  FOR v IN SELECT * FROM customer_contract_views LOOP
    EXECUTE format('CREATE VIEW public.%I %s AS %s', v.relname,
      CASE WHEN v.reloptions IS NULL THEN '' ELSE 'WITH ('||array_to_string(v.reloptions, ', ')||')' END,
      v.definition);
    EXECUTE format('ALTER VIEW public.%I OWNER TO %I', v.relname, v.owner_name);
    EXECUTE format('COMMENT ON VIEW public.%I IS %L', v.relname, v.description);
    FOR g IN SELECT DISTINCT grantee FROM pg_class c
      CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r',c.relowner)))
      WHERE c.relnamespace='public'::regnamespace AND c.relname=v.relname
    LOOP
      target := CASE WHEN g.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(g.grantee)) END;
      EXECUTE format('REVOKE ALL ON public.%I FROM %s',v.relname,target);
    END LOOP;
    FOR g IN SELECT * FROM aclexplode(v.acl) LOOP
      target := CASE WHEN g.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(g.grantee)) END;
      EXECUTE format('GRANT %s ON public.%I TO %s%s', g.privilege_type, v.relname,
        target, CASE WHEN g.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END);
    END LOOP;
  END LOOP;
END;
$views$;

-- Accept the API's compact codes and keep labels written by S2-DBA-03 valid.
-- No rewrite of existing values or changes to foreign keys.
ALTER TABLE public.customer DROP CONSTRAINT IF EXISTS pay_ck;
ALTER TABLE public.customer ADD CONSTRAINT pay_ck
  CHECK (payterm IN ('COD','15D','30D','45D','PRE','Net 15','Net 30','Net 45','Prepaid'));

CREATE OR REPLACE FUNCTION public.customer_set_stamp() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $stamp$
DECLARE
  label text;
BEGIN
  IF TG_OP='INSERT' THEN label := 'CREATED';
  ELSIF (to_jsonb(OLD)-'stamp') IS NOT DISTINCT FROM (to_jsonb(NEW)-'stamp') THEN
    NEW.stamp := OLD.stamp;
    RETURN NEW;
  ELSIF NEW.is_deleted AND NOT OLD.is_deleted THEN label := 'DELETED';
  ELSIF OLD.is_deleted AND NOT NEW.is_deleted THEN label := 'RESTORED';
  ELSE label := 'EDITED';
  END IF;
  NEW.stamp := label || ' ' || public.audit_user() || ' ' ||
    to_char(clock_timestamp() AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD HH12:MI AM');
  RETURN NEW;
END;
$stamp$;

DO $triggers$
DECLARE
  writers integer;
  guard_function regprocedure;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.customer'::regclass
    AND tgname='customer_biu_stamp'
    AND tgfoid <> 'public.customer_set_stamp()'::regprocedure::oid
    AND tgfoid IS DISTINCT FROM to_regprocedure('public.trg_set_stamp()')::oid) THEN
    RAISE EXCEPTION 'Unexpected Customer stamp trigger; review before replacing';
  END IF;

  SELECT count(*) INTO writers FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
    WHERE t.tgrelid='public.customer'::regclass AND NOT t.tgisinternal
      AND (t.tgname='customer_aiu_audit' OR p.proname IN ('trg_audit_log','log_audit_event'));
  IF writers=0 THEN
    CREATE TRIGGER customer_aiu_audit AFTER INSERT OR UPDATE ON public.customer
      FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();
  ELSIF writers<>1 OR NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgrelid='public.customer'::regclass
      AND tgname='customer_aiu_audit' AND tgenabled='O' AND tgqual IS NULL AND tgtype IN (21,29)
      AND ((tgfoid=to_regprocedure('public.log_audit_event()') AND tgnargs=0)
        OR (tgfoid=to_regprocedure('public.trg_audit_log()') AND tgnargs=1 AND encode(tgargs,'hex')='637573746e6f00'))
  ) THEN
    RAISE EXCEPTION 'Expected exactly one compatible Customer audit writer';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.customer'::regclass
    AND tgname='customer_bu_check') THEN
    CREATE TRIGGER customer_bu_check BEFORE UPDATE ON public.customer
      FOR EACH ROW EXECUTE FUNCTION public.trg_check_children();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.customer'::regclass
    AND tgname='customer_bu_check' AND tgfoid=to_regprocedure('public.trg_check_children()')
    AND tgenabled='O' AND tgtype=19 AND tgqual IS NULL AND tgnargs=0) THEN
    RAISE EXCEPTION 'Expected enabled Customer child guard';
  END IF;
  -- Reuse the deployed hard-delete guard. Fresh baseline databases may lack it.
  guard_function := to_regprocedure('public.trg_block_hard_delete()');
  IF guard_function IS NULL THEN
    EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.customer_block_hard_delete() RETURNS trigger
      LANGUAGE plpgsql SET search_path = pg_catalog AS $guard$
      BEGIN
        RAISE EXCEPTION 'Customer rows must be soft deleted';
      END;
      $guard$$ddl$;
    guard_function := 'public.customer_block_hard_delete()'::regprocedure;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.customer'::regclass
    AND tgname='customer_bd_block') THEN
    EXECUTE format('CREATE TRIGGER customer_bd_block BEFORE DELETE ON public.customer FOR EACH ROW EXECUTE FUNCTION %s',guard_function);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.customer'::regclass
    AND tgname='customer_bt_block') THEN
    EXECUTE format('CREATE TRIGGER customer_bt_block BEFORE TRUNCATE ON public.customer FOR EACH STATEMENT EXECUTE FUNCTION %s',guard_function);
  END IF;
END;
$triggers$;

CREATE OR REPLACE TRIGGER customer_biu_stamp BEFORE INSERT OR UPDATE ON public.customer
  FOR EACH ROW EXECUTE FUNCTION public.customer_set_stamp();

COMMIT;
