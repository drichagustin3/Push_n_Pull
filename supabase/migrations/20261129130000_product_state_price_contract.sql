-- S2 Product and Price History contract. Run after DBA-06 and S3-DBA-04.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;
ALTER TABLE public.product ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stamp text;
ALTER TABLE public.pricehist ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stamp text;
ALTER TABLE public.salesdetail ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false;

DO $views$
DECLARE
  v record;
  g record;
  target text;
  widen_description boolean;
  widen_stamp boolean;
  widen_unit boolean;
  widen_price_stamp boolean;
BEGIN
  SELECT atttypid = 'varchar'::regtype AND atttypmod BETWEEN 0 AND 103
    INTO widen_description FROM pg_attribute
    WHERE attrelid='public.product'::regclass AND attname='description' AND NOT attisdropped;
  SELECT atttypid = 'varchar'::regtype AND atttypmod BETWEEN 0 AND 287
    INTO widen_stamp FROM pg_attribute
    WHERE attrelid='public.product'::regclass AND attname='stamp' AND NOT attisdropped;
  SELECT atttypid='varchar'::regtype AND atttypmod BETWEEN 0 AND 8 INTO widen_unit
    FROM pg_attribute WHERE attrelid='public.product'::regclass AND attname='unit' AND NOT attisdropped;
  SELECT atttypid='varchar'::regtype AND atttypmod BETWEEN 0 AND 287 INTO widen_price_stamp
    FROM pg_attribute WHERE attrelid='public.pricehist'::regclass AND attname='stamp' AND NOT attisdropped;
  IF NOT (widen_description OR widen_stamp OR widen_unit OR widen_price_stamp) THEN RETURN; END IF;

  CREATE TEMP TABLE product_contract_views ON COMMIT DROP AS
    SELECT c.oid, c.relname, c.relowner, pg_get_userbyid(c.relowner) AS owner_name,
           c.reloptions, pg_get_viewdef(c.oid) AS definition,
           coalesce(c.relacl, acldefault('r',c.relowner)) AS acl,
           obj_description(c.oid, 'pg_class') AS description
    FROM pg_class c
    WHERE c.relnamespace='public'::regnamespace AND c.relkind='v'
      AND c.relname IN ('product_active','v_active_product','v_product_current_price','pricehist_active');

  FOR v IN SELECT * FROM product_contract_views LOOP
    IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=v.oid AND attacl IS NOT NULL)
       OR EXISTS (SELECT 1 FROM aclexplode(v.acl) WHERE grantor<>v.relowner)
       OR EXISTS (SELECT 1 FROM pg_description WHERE objoid=v.oid AND objsubid>0 AND classoid='pg_class'::regclass)
       OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=v.oid)
       OR EXISTS (SELECT 1 FROM pg_rewrite WHERE ev_class=v.oid AND rulename<>'_RETURN') THEN
      RAISE EXCEPTION 'Review custom metadata on public.% before applying Product contract', v.relname;
    END IF;
    EXECUTE format('DROP VIEW public.%I RESTRICT', v.relname);
  END LOOP;
  IF widen_description THEN ALTER TABLE public.product ALTER COLUMN description TYPE varchar(100); END IF;
  IF widen_stamp THEN ALTER TABLE public.product ALTER COLUMN stamp TYPE varchar(284); END IF;
  IF widen_unit THEN ALTER TABLE public.product ALTER COLUMN unit TYPE varchar(5); END IF;
  IF widen_price_stamp THEN ALTER TABLE public.pricehist ALTER COLUMN stamp TYPE varchar(284); END IF;

  FOR v IN SELECT * FROM product_contract_views LOOP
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

-- Retain both historical base-table units and the later S2-DBA-03 units.
ALTER TABLE public.product DROP CONSTRAINT IF EXISTS unit_ck;
ALTER TABLE public.product ADD CONSTRAINT unit_ck
  CHECK (unit IN ('pc','ea','mtr','pkg','ltr','pcs','can','pair','meter','box','kg','set'));

CREATE OR REPLACE FUNCTION public.product_set_stamp() RETURNS trigger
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

CREATE OR REPLACE FUNCTION public.pricehist_set_stamp() RETURNS trigger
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
  relation text;
  subject regclass;
  writer_name text;
  stamp_name text;
  stamp_function regprocedure;
  writer_args text;
  writers integer;
BEGIN
  FOREACH relation IN ARRAY ARRAY['product','pricehist'] LOOP
    subject := format('public.%I',relation)::regclass;
    writer_name := relation || '_aiu_audit';
    stamp_name := relation || '_biu_stamp';
    stamp_function := format('public.%I()',relation || '_set_stamp')::regprocedure;
    writer_args := CASE WHEN relation='product' THEN '70726f64636f646500' ELSE '656666646174650070726f64636f646500' END;

    IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=subject AND tgname=stamp_name
      AND tgfoid<>stamp_function::oid AND tgfoid IS DISTINCT FROM to_regprocedure('public.trg_set_stamp()')::oid) THEN
      RAISE EXCEPTION 'Unexpected % stamp trigger; review before replacing', relation;
    END IF;

    SELECT count(*) INTO writers FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
      WHERE t.tgrelid=subject AND NOT t.tgisinternal
        AND (t.tgname=writer_name OR p.proname IN ('trg_audit_log','log_audit_event'));
    IF writers=0 THEN
      EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON %s
        FOR EACH ROW EXECUTE FUNCTION public.log_audit_event()',writer_name,subject);
    ELSIF writers<>1 OR NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE tgrelid=subject AND tgname=writer_name
        AND tgenabled='O' AND tgqual IS NULL AND tgtype IN (21,29)
        AND ((tgfoid=to_regprocedure('public.log_audit_event()') AND tgnargs=0)
          OR (tgfoid=to_regprocedure('public.trg_audit_log()') AND encode(tgargs,'hex')=writer_args))
    ) THEN
      RAISE EXCEPTION 'Expected exactly one compatible % audit writer',relation;
    END IF;

    EXECUTE format('CREATE OR REPLACE TRIGGER %I BEFORE INSERT OR UPDATE ON %s
      FOR EACH ROW EXECUTE FUNCTION %s',stamp_name,subject,stamp_function);
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.product'::regclass AND tgname='product_bu_check') THEN
    CREATE TRIGGER product_bu_check BEFORE UPDATE ON public.product
      FOR EACH ROW EXECUTE FUNCTION public.trg_check_children();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.product'::regclass
    AND tgname='product_bu_check' AND tgfoid=to_regprocedure('public.trg_check_children()')
    AND tgenabled='O' AND tgtype=19 AND tgqual IS NULL AND tgnargs=0) THEN
    RAISE EXCEPTION 'Expected enabled Product child guard';
  END IF;
END;
$triggers$;
COMMIT;
