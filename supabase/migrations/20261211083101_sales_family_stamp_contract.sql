-- Replace the legacy stamp contract on the three Sales-family tables.
-- Audit writers, existing stamps and Product lifecycle policy are preserved.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;
LOCK TABLE public.salesdetail, public.payment, public.sales IN ACCESS EXCLUSIVE MODE;

DO $upgrade$
DECLARE
  subject record;
  stamp_type text;
  stamp_writer oid;
  legacy_writer oid := 'public.trg_set_stamp()'::regprocedure;
  new_writer oid := to_regprocedure('public.sales_family_set_stamp()');
  corrected_count integer := 0;
  v record;
  g record;
  target text;
  migration_role name := current_user;
  stamp_body constant text := $stamp$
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
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.audit_user()')
    AND prorettype='text'::regtype)
    OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.audit_log'::regclass
      AND attname='action_by' AND NOT attisdropped AND atttypid='text'::regtype)
  THEN
    RAISE EXCEPTION 'Unexpected Sales audit actor contract';
  END IF;

  FOR subject IN SELECT * FROM (VALUES
    ('sales', '7472616e736e6f00', 1),
    ('salesdetail', '7472616e736e6f0070726f64636f646500', 2),
    ('payment', '6f726e6f00', 1)
  ) AS contract(name, audit_args, audit_nargs) LOOP
    SELECT format_type(atttypid, atttypmod) INTO stamp_type FROM pg_attribute
      WHERE attrelid=format('public.%I',subject.name)::regclass AND attname='stamp' AND NOT attisdropped;
    SELECT tgfoid INTO stamp_writer FROM pg_trigger
      WHERE tgrelid=format('public.%I',subject.name)::regclass AND tgname=subject.name||'_biu_stamp'
        AND NOT tgisinternal AND tgenabled='O' AND tgtype=23 AND tgnargs=0 AND tgqual IS NULL AND tgattr=''::int2vector;
    IF stamp_type='text' AND new_writer IS NOT NULL AND stamp_writer=new_writer THEN
      corrected_count := corrected_count + 1;
    ELSIF stamp_type IS DISTINCT FROM 'character varying(60)' OR stamp_writer IS DISTINCT FROM legacy_writer THEN
      RAISE EXCEPTION 'Unexpected Sales stamp profile on public.%', subject.name;
    END IF;

    IF (SELECT count(*) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
        WHERE t.tgrelid=format('public.%I',subject.name)::regclass AND NOT t.tgisinternal
          AND (t.tgname=subject.name||'_aiu_audit' OR p.proname IN ('trg_audit_log','log_audit_event'))) <> 1
      OR NOT EXISTS (SELECT 1 FROM pg_trigger
        WHERE tgrelid=format('public.%I',subject.name)::regclass AND tgname=subject.name||'_aiu_audit'
          AND NOT tgisinternal AND tgtype=21 AND tgenabled='O' AND tgqual IS NULL AND tgattr=''::int2vector
          AND tgfoid=to_regprocedure('public.trg_audit_log()') AND tgnargs=subject.audit_nargs
          AND encode(tgargs,'hex')=subject.audit_args)
    THEN
      RAISE EXCEPTION 'Unexpected Sales audit writer on public.%', subject.name;
    END IF;

    IF (SELECT count(*) FROM pg_trigger t
        JOIN (VALUES ('_bd_block',11,'public.trg_block_hard_delete()'::regprocedure),
                     ('_bt_block',34,'public.trg_block_hard_delete()'::regprocedure),
                     ('_bu_check',19,'public.trg_check_children()'::regprocedure)) AS guard(suffix,trigger_type,writer)
          ON t.tgname=subject.name||guard.suffix AND t.tgtype=guard.trigger_type AND t.tgfoid=guard.writer
        WHERE t.tgrelid=format('public.%I',subject.name)::regclass AND NOT t.tgisinternal
          AND t.tgenabled='O' AND t.tgnargs=0 AND t.tgqual IS NULL AND t.tgattr=''::int2vector) <> 3
    THEN
      RAISE EXCEPTION 'Unexpected Sales lifecycle guards on public.%', subject.name;
    END IF;
  END LOOP;

  IF corrected_count=3 AND EXISTS (SELECT 1 FROM pg_proc
    WHERE oid=new_writer AND prosrc=stamp_body AND NOT prosecdef AND NOT proisstrict
      AND prorettype='trigger'::regtype AND provolatile='v'
      AND prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql')
      AND proconfig=ARRAY['search_path=pg_catalog, public'])
  THEN
    RETURN;
  END IF;
  IF corrected_count<>0 OR new_writer IS NOT NULL THEN
    RAISE EXCEPTION 'Mixed or unexpected Sales stamp profile';
  END IF;

  CREATE TEMP TABLE sales_stamp_views ON COMMIT DROP AS
  WITH RECURSIVE dependencies(oid, depth, path) AS (
    SELECT attrelid, 0, ARRAY[attrelid]
    FROM pg_attribute
    WHERE attrelid IN ('public.sales'::regclass, 'public.salesdetail'::regclass, 'public.payment'::regclass)
      AND attname='stamp' AND NOT attisdropped
    UNION ALL
    SELECT child.oid, d.depth+1, d.path||child.oid
    FROM dependencies d
    JOIN pg_depend p ON p.refobjid=d.oid AND p.refclassid='pg_class'::regclass AND p.classid='pg_rewrite'::regclass
    JOIN pg_rewrite r ON r.oid=p.objid
    JOIN pg_class child ON child.oid=r.ev_class
    WHERE NOT child.oid=ANY(d.path)
      AND (d.depth>0 OR p.refobjsubid=(SELECT attnum FROM pg_attribute
        WHERE attrelid=d.oid AND attname='stamp' AND NOT attisdropped))
  ), ordered AS (SELECT oid,max(depth) AS depth FROM dependencies WHERE depth>0 GROUP BY oid)
  SELECT c.oid, o.depth, c.relname, c.relkind, n.nspname, c.relowner, pg_get_userbyid(c.relowner) AS owner_name,
    c.reloptions, pg_get_viewdef(c.oid) AS definition, obj_description(c.oid,'pg_class') AS comment,
    coalesce(c.relacl,acldefault('r',c.relowner)) AS acl
  FROM ordered o JOIN pg_class c USING(oid) JOIN pg_namespace n ON n.oid=c.relnamespace;

  IF (SELECT array_agg(relname::text ORDER BY relname::text COLLATE "C") FROM pg_temp.sales_stamp_views)
      IS DISTINCT FROM ARRAY['payment_active','sales_active','salesdetail_active','v_saleline','v_sales_balance','v_sales_summary']
    OR EXISTS (SELECT 1 FROM pg_temp.sales_stamp_views WHERE nspname<>'public' OR relkind<>'v')
  THEN
    RAISE EXCEPTION 'Unexpected Sales stamp view dependency inventory';
  END IF;

  FOR v IN SELECT * FROM pg_temp.sales_stamp_views ORDER BY depth DESC, relname LOOP
    IF EXISTS (SELECT 1 FROM aclexplode(v.acl) WHERE grantor<>v.relowner)
      OR EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=v.oid AND (attacl IS NOT NULL OR atthasdef))
      OR EXISTS (SELECT 1 FROM pg_description WHERE objoid=v.oid AND classoid='pg_class'::regclass AND objsubid<>0)
      OR EXISTS (SELECT 1 FROM pg_seclabel WHERE objoid=v.oid AND classoid='pg_class'::regclass)
      OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=v.oid)
      OR EXISTS (SELECT 1 FROM pg_rewrite WHERE ev_class=v.oid AND rulename<>'_RETURN')
      OR EXISTS (SELECT 1 FROM unnest(v.reloptions) opt WHERE opt !~ '^[a-z_]+=[a-z_]+$')
    THEN
      RAISE EXCEPTION 'Unexpected custom metadata for Sales stamp view public.%', v.relname;
    END IF;
    EXECUTE format('DROP VIEW public.%I RESTRICT', v.relname);
  END LOOP;

  ALTER TABLE public.sales ALTER COLUMN stamp TYPE text;
  ALTER TABLE public.salesdetail ALTER COLUMN stamp TYPE text;
  ALTER TABLE public.payment ALTER COLUMN stamp TYPE text;

  FOR v IN SELECT * FROM pg_temp.sales_stamp_views ORDER BY depth, relname LOOP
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

  EXECUTE format('CREATE FUNCTION public.sales_family_set_stamp() RETURNS trigger
    LANGUAGE plpgsql SET search_path = pg_catalog, public AS %L', stamp_body);
  FOR subject IN SELECT name FROM (VALUES ('sales'), ('salesdetail'), ('payment')) AS tables(name) LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I
      FOR EACH ROW EXECUTE FUNCTION public.sales_family_set_stamp()', subject.name||'_biu_stamp', subject.name);
  END LOOP;
END;
$upgrade$;
COMMIT;
