-- Preserve complete actor labels in Department and Job audit stamps.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

DO $views$
DECLARE
  v record;
  g record;
  target text;
  widen_department_stamp boolean;
  widen_job_stamp boolean;
BEGIN
  SELECT atttypid='varchar'::regtype AND atttypmod<288 INTO widen_department_stamp
    FROM pg_attribute WHERE attrelid='public.department'::regclass AND attname='stamp' AND NOT attisdropped;
  SELECT atttypid='varchar'::regtype AND atttypmod<288 INTO widen_job_stamp
    FROM pg_attribute WHERE attrelid='public.job'::regclass AND attname='stamp' AND NOT attisdropped;
  IF NOT (widen_department_stamp OR widen_job_stamp) THEN RETURN; END IF;
  CREATE TEMP TABLE hr_lookup_stamp_views ON COMMIT DROP AS
    SELECT c.oid, c.relname, c.relowner, pg_get_userbyid(c.relowner) AS owner_name,
           c.reloptions, pg_get_viewdef(c.oid) AS definition,
           coalesce(c.relacl, acldefault('r',c.relowner)) AS acl,
           obj_description(c.oid, 'pg_class') AS description
    FROM pg_class c
    WHERE c.relnamespace='public'::regnamespace AND c.relkind='v'
      AND c.relname IN ('department_active','job_active','v_active_departments','v_active_jobs');

  FOR v IN SELECT * FROM hr_lookup_stamp_views LOOP
    IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=v.oid AND attacl IS NOT NULL)
       OR EXISTS (SELECT 1 FROM aclexplode(v.acl) WHERE grantor<>v.relowner)
       OR EXISTS (SELECT 1 FROM pg_description WHERE objoid=v.oid AND objsubid>0 AND classoid='pg_class'::regclass)
       OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=v.oid)
       OR EXISTS (SELECT 1 FROM pg_rewrite WHERE ev_class=v.oid AND rulename<>'_RETURN') THEN
      RAISE EXCEPTION 'Review custom metadata on public.% before applying HR contract', v.relname;
    END IF;
    EXECUTE format('DROP VIEW public.%I RESTRICT', v.relname);
  END LOOP;
  IF widen_department_stamp THEN ALTER TABLE public.department ALTER COLUMN stamp TYPE text; END IF;
  IF widen_job_stamp THEN ALTER TABLE public.job ALTER COLUMN stamp TYPE text; END IF;

  FOR v IN SELECT * FROM hr_lookup_stamp_views LOOP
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

COMMIT;
