-- Forward recovery for the observed legacy Product profile. Apply after the
-- existing Product contract on fresh databases. Never change the ledger.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;
LOCK TABLE public.product IN ACCESS EXCLUSIVE MODE;

DO $upgrade$
DECLARE
  description_type text;
  current_stamp oid;
  legacy_stamp oid := 'public.trg_set_stamp()'::regprocedure;
  approved_stamp oid := to_regprocedure('public.product_set_stamp()');
  -- PostgreSQL can deparse the same unit check with an array cast or per-element casts.
  legacy_units text := 'CHECK (((unit)::text = ANY ((ARRAY[''pcs''::character varying, ''can''::character varying, ''pair''::character varying, ''meter''::character varying, ''box''::character varying, ''kg''::character varying, ''set''::character varying])::text[])))';
  legacy_units_restored text := 'CHECK (((unit)::text = ANY (ARRAY[(''pcs''::character varying)::text, (''can''::character varying)::text, (''pair''::character varying)::text, (''meter''::character varying)::text, (''box''::character varying)::text, (''kg''::character varying)::text, (''set''::character varying)::text])))';
  approved_units text := 'CHECK (((unit)::text = ANY ((ARRAY[''pc''::character varying, ''ea''::character varying, ''mtr''::character varying, ''pkg''::character varying, ''ltr''::character varying, ''pcs''::character varying, ''can''::character varying, ''pair''::character varying, ''meter''::character varying, ''box''::character varying, ''kg''::character varying, ''set''::character varying])::text[])))';
  approved_units_restored text := 'CHECK (((unit)::text = ANY (ARRAY[(''pc''::character varying)::text, (''ea''::character varying)::text, (''mtr''::character varying)::text, (''pkg''::character varying)::text, (''ltr''::character varying)::text, (''pcs''::character varying)::text, (''can''::character varying)::text, (''pair''::character varying)::text, (''meter''::character varying)::text, (''box''::character varying)::text, (''kg''::character varying)::text, (''set''::character varying)::text])))';
  units text;
  v record;
  g record;
  target text;
  migration_role name := current_user;
BEGIN
  SELECT format_type(atttypid, atttypmod) INTO description_type
  FROM pg_attribute WHERE attrelid='public.product'::regclass AND attname='description' AND NOT attisdropped;

  SELECT tgfoid INTO current_stamp FROM pg_trigger
  WHERE tgrelid='public.product'::regclass AND tgname='product_biu_stamp'
    AND tgenabled='O' AND tgtype=23 AND tgnargs=0 AND tgqual IS NULL AND tgattr=''::int2vector;
  SELECT pg_get_constraintdef(oid) INTO units FROM pg_constraint
  WHERE conrelid='public.product'::regclass AND conname='unit_ck' AND convalidated;

  IF (SELECT count(*) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
      WHERE t.tgrelid='public.product'::regclass AND NOT t.tgisinternal
        AND (t.tgname='product_aiu_audit' OR p.proname IN ('trg_audit_log','log_audit_event'))) <> 1
    OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.product'::regclass
      AND tgname='product_aiu_audit' AND tgtype IN (21,29) AND tgenabled='O' AND tgqual IS NULL
      AND tgattr=''::int2vector
      AND ((tgfoid=to_regprocedure('public.trg_audit_log()') AND tgnargs=1 AND encode(tgargs,'hex')='70726f64636f646500')
        OR (tgfoid=to_regprocedure('public.log_audit_event()') AND tgnargs=0)))
    OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.product'::regclass
      AND tgname='product_bu_check' AND tgfoid=to_regprocedure('public.trg_check_children()')
      AND tgenabled='O' AND tgtype=19 AND tgnargs=0 AND tgqual IS NULL AND tgattr=''::int2vector)
  THEN
    RAISE EXCEPTION 'Unexpected Product audit or child guard contract';
  END IF;

  IF description_type='character varying(100)' AND current_stamp=approved_stamp AND units IN (approved_units, approved_units_restored) THEN
    RETURN;
  END IF;
  IF description_type IS DISTINCT FROM 'character varying(30)'
    OR current_stamp IS DISTINCT FROM legacy_stamp OR approved_stamp IS NOT NULL
    OR units IS NULL OR units NOT IN (legacy_units, legacy_units_restored)
    OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.product'::regclass
      AND attname='stamp' AND atttypid='text'::regtype AND NOT attisdropped)
    OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.product'::regclass
      AND attname='unit' AND format_type(atttypid,atttypmod)='character varying(5)' AND NOT attisdropped)
  THEN
    RAISE EXCEPTION 'Unexpected Product profile; review the actual database before retrying';
  END IF;

  CREATE TEMP TABLE product_recovery_views ON COMMIT DROP AS
  WITH RECURSIVE dependencies(oid, depth, path) AS (
    SELECT 'public.product'::regclass::oid, 0, ARRAY['public.product'::regclass::oid]
    UNION ALL
    SELECT child.oid, d.depth+1, d.path||child.oid
    FROM dependencies d
    JOIN pg_depend p ON p.refobjid=d.oid AND p.refclassid='pg_class'::regclass AND p.classid='pg_rewrite'::regclass
    JOIN pg_rewrite r ON r.oid=p.objid
    JOIN pg_class child ON child.oid=r.ev_class
    WHERE NOT child.oid=ANY(d.path)
  ), ordered AS (SELECT oid,max(depth) AS depth FROM dependencies WHERE depth>0 GROUP BY oid)
  SELECT c.oid, o.depth, c.relname, c.relkind, n.nspname, c.relowner, pg_get_userbyid(c.relowner) AS owner_name,
    c.reloptions, pg_get_viewdef(c.oid) AS definition, obj_description(c.oid,'pg_class') AS comment,
    coalesce(c.relacl,acldefault('r',c.relowner)) AS acl
  FROM ordered o JOIN pg_class c USING(oid) JOIN pg_namespace n ON n.oid=c.relnamespace;

  IF (SELECT array_agg(relname::text ORDER BY relname::text COLLATE "C") FROM pg_temp.product_recovery_views)
      IS DISTINCT FROM ARRAY['product_active','v_active_product','v_product_current_price','v_report_product_master',
        'v_saleline','v_sales_balance','v_sales_summary']
    OR EXISTS (SELECT 1 FROM pg_temp.product_recovery_views WHERE nspname<>'public' OR relkind<>'v')
  THEN
    RAISE EXCEPTION 'Unexpected Product view dependency inventory';
  END IF;

  FOR v IN SELECT * FROM pg_temp.product_recovery_views ORDER BY depth DESC, relname LOOP
    IF EXISTS (SELECT 1 FROM aclexplode(v.acl) WHERE grantor<>v.relowner)
      OR EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=v.oid AND (attacl IS NOT NULL OR atthasdef))
      OR EXISTS (SELECT 1 FROM pg_description WHERE objoid=v.oid AND classoid='pg_class'::regclass AND objsubid<>0)
      OR EXISTS (SELECT 1 FROM pg_seclabel WHERE objoid=v.oid AND classoid='pg_class'::regclass)
      OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=v.oid)
      OR EXISTS (SELECT 1 FROM pg_rewrite WHERE ev_class=v.oid AND rulename<>'_RETURN')
      OR EXISTS (SELECT 1 FROM unnest(v.reloptions) opt WHERE opt !~ '^[a-z_]+=[a-z_]+$')
    THEN
      RAISE EXCEPTION 'Unexpected custom metadata for Product view public.%', v.relname;
    END IF;
    EXECUTE format('DROP VIEW public.%I RESTRICT', v.relname);
  END LOOP;

  ALTER TABLE public.product ALTER COLUMN description TYPE varchar(100);
  ALTER TABLE public.product DROP CONSTRAINT unit_ck;
  ALTER TABLE public.product ADD CONSTRAINT unit_ck
    CHECK (unit IN ('pc','ea','mtr','pkg','ltr','pcs','can','pair','meter','box','kg','set'));

  FOR v IN SELECT * FROM pg_temp.product_recovery_views ORDER BY depth, relname LOOP
    EXECUTE format('CREATE VIEW public.%I%s AS %s',v.relname,
      CASE WHEN v.reloptions IS NULL THEN '' ELSE ' WITH ('||array_to_string(v.reloptions, ', ')||')' END,v.definition);
    FOR g IN SELECT DISTINCT a.grantee FROM pg_class c
      CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
      WHERE c.oid=format('public.%I',v.relname)::regclass
    LOOP
      target := CASE WHEN g.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(g.grantee)) END;
      EXECUTE format('REVOKE ALL ON public.%I FROM %s',v.relname,target);
    END LOOP;
    EXECUTE format('COMMENT ON VIEW public.%I IS %L',v.relname,v.comment);
    EXECUTE format('ALTER VIEW public.%I OWNER TO %I',v.relname,v.owner_name);
    EXECUTE format('SET LOCAL ROLE %I',v.owner_name);
    FOR g IN SELECT * FROM aclexplode(v.acl) LOOP
      target := CASE WHEN g.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(g.grantee)) END;
      EXECUTE format('GRANT %s ON public.%I TO %s%s',g.privilege_type,v.relname,target,
        CASE WHEN g.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END);
    END LOOP;
    EXECUTE format('SET LOCAL ROLE %I',migration_role);
  END LOOP;

  -- Match the approved Product stamp function in version 20261129130000.
  CREATE FUNCTION public.product_set_stamp() RETURNS trigger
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
  CREATE OR REPLACE TRIGGER product_biu_stamp BEFORE INSERT OR UPDATE ON public.product
    FOR EACH ROW EXECUTE FUNCTION public.product_set_stamp();
END;
$upgrade$;
COMMIT;
