-- Employee and Job History prerequisites. Apply after DBA-06 and S3-DBA-04.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

ALTER TABLE public.employee ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stamp text;
ALTER TABLE public.jobhistory ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stamp text;
-- Prerequisite for the active-reference and restore checks on a base-only schema.
ALTER TABLE public.job ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false;
ALTER TABLE public.department ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false;

DO $views$
DECLARE
  v record;
  g record;
  target text;
  widen_employee_stamp boolean;
  widen_history_stamp boolean;
BEGIN
  SELECT atttypid='varchar'::regtype AND atttypmod<288 INTO widen_employee_stamp
    FROM pg_attribute WHERE attrelid='public.employee'::regclass AND attname='stamp' AND NOT attisdropped;
  SELECT atttypid='varchar'::regtype AND atttypmod<288 INTO widen_history_stamp
    FROM pg_attribute WHERE attrelid='public.jobhistory'::regclass AND attname='stamp' AND NOT attisdropped;
  IF NOT (widen_employee_stamp OR widen_history_stamp) THEN RETURN; END IF;
  CREATE TEMP TABLE hr_contract_views ON COMMIT DROP AS
    SELECT c.oid, c.relname, c.relowner, pg_get_userbyid(c.relowner) AS owner_name,
           c.reloptions, pg_get_viewdef(c.oid) AS definition,
           coalesce(c.relacl, acldefault('r',c.relowner)) AS acl,
           obj_description(c.oid, 'pg_class') AS description
    FROM pg_class c
    WHERE c.relnamespace='public'::regnamespace AND c.relkind='v'
      AND c.relname IN (
        'employee_active',
        'jobhistory_active',
        'v_active_employees',
        'v_active_jobhistory',
        'v_employee_current_assignment',
        'v_report_active_employees',
        'v_report_all_employees',
        'v_report_employee_job_history'
      );

  FOR v IN SELECT * FROM hr_contract_views LOOP
    IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=v.oid AND attacl IS NOT NULL)
       OR EXISTS (SELECT 1 FROM aclexplode(v.acl) WHERE grantor<>v.relowner)
       OR EXISTS (SELECT 1 FROM pg_description WHERE objoid=v.oid AND objsubid>0 AND classoid='pg_class'::regclass)
       OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=v.oid)
       OR EXISTS (SELECT 1 FROM pg_rewrite WHERE ev_class=v.oid AND rulename<>'_RETURN') THEN
      RAISE EXCEPTION 'Review custom metadata on public.% before applying HR contract', v.relname;
    END IF;
    EXECUTE format('DROP VIEW public.%I RESTRICT', v.relname);
  END LOOP;
  IF widen_employee_stamp THEN ALTER TABLE public.employee ALTER COLUMN stamp TYPE text; END IF;
  IF widen_history_stamp THEN ALTER TABLE public.jobhistory ALTER COLUMN stamp TYPE text; END IF;

  FOR v IN SELECT * FROM hr_contract_views LOOP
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

CREATE OR REPLACE FUNCTION public.hr_profile_set_stamp() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $stamp$
DECLARE
  label text;
BEGIN
  IF TG_OP='INSERT' THEN label := 'CREATED';
  ELSIF (to_jsonb(OLD)-'stamp') IS NOT DISTINCT FROM (to_jsonb(NEW)-'stamp') THEN
    NEW.stamp := OLD.stamp;
    RETURN NEW;
  ELSIF NEW.is_deleted AND NOT OLD.is_deleted THEN label := 'DELETED';
  ELSIF NOT NEW.is_deleted AND OLD.is_deleted AND TG_TABLE_NAME='employee' THEN label := 'RESTORED';
  ELSE label := 'EDITED';
  END IF;
  NEW.stamp := label || ' ' || public.audit_user() || ' ' ||
    to_char(clock_timestamp() AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD HH12:MI AM');
  RETURN NEW;
END;
$stamp$;

CREATE OR REPLACE FUNCTION public.hr_profile_block_hard_delete() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $guard$
BEGIN
  RAISE EXCEPTION 'HR profile or history must be soft deleted';
END;
$guard$;

DO $triggers$
DECLARE
  relation_name text;
  subject regclass;
  writer_name text;
  stamp_name text;
  writer_args text;
  writers integer;
  hard_guard regprocedure := coalesce(to_regprocedure('public.trg_block_hard_delete()'),
    'public.hr_profile_block_hard_delete()'::regprocedure);
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['employee','jobhistory'] LOOP
    subject := format('public.%I',relation_name)::regclass;
    writer_name := relation_name || '_aiu_audit';
    stamp_name := relation_name || '_biu_stamp';
    writer_args := CASE WHEN relation_name='employee' THEN '656d706e6f00'
      ELSE '656d706e6f006a6f62636f6465006566666461746500' END;
    IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=subject AND tgname=stamp_name
      AND tgfoid<>'public.hr_profile_set_stamp()'::regprocedure
      AND tgfoid IS DISTINCT FROM to_regprocedure('public.trg_set_stamp()')::oid) THEN
      RAISE EXCEPTION 'Unexpected % stamp trigger; review before replacing',relation_name;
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
      RAISE EXCEPTION 'Expected one enabled and compatible % audit writer',relation_name;
    END IF;
    EXECUTE format('CREATE OR REPLACE TRIGGER %I BEFORE INSERT OR UPDATE ON %s
      FOR EACH ROW EXECUTE FUNCTION public.hr_profile_set_stamp()',stamp_name,subject);
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=subject AND tgname=relation_name||'_bd_block') THEN
      EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %s FOR EACH ROW EXECUTE FUNCTION %s',
        relation_name||'_bd_block',subject,hard_guard);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=subject AND tgname=relation_name||'_bt_block') THEN
      EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION %s',
        relation_name||'_bt_block',subject,hard_guard);
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.employee'::regclass
    AND tgname='employee_bu_check') THEN
    CREATE TRIGGER employee_bu_check BEFORE UPDATE ON public.employee
      FOR EACH ROW EXECUTE FUNCTION public.trg_check_children();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.employee'::regclass
    AND tgname='employee_bu_check' AND tgfoid=to_regprocedure('public.trg_check_children()')
    AND tgenabled='O' AND tgtype=19 AND tgqual IS NULL AND tgnargs=0) THEN
    RAISE EXCEPTION 'Expected enabled Employee restore guard';
  END IF;
END;
$triggers$;

-- Protect private fields from alternate Supabase Data API access, including
-- views and audit row snapshots. The trusted server retains its existing grants.
DO $privacy$
DECLARE
  target record;
  audience text;
  role_name text;
BEGIN
  FOR target IN
    WITH RECURSIVE protected(oid) AS (
      SELECT unnest(ARRAY['public.employee'::regclass::oid,'public.jobhistory'::regclass::oid,
        'public.audit_log'::regclass::oid])
      UNION
      SELECT r.ev_class FROM protected p JOIN pg_depend dep ON dep.refobjid=p.oid
        JOIN pg_rewrite r ON dep.classid='pg_rewrite'::regclass AND dep.objid=r.oid
        JOIN pg_class v ON v.oid=r.ev_class AND v.relkind IN ('v','m')
      WHERE dep.refclassid='pg_class'::regclass
    )
    SELECT c.oid, c.oid::regclass AS relation_name,
      (SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum) FROM pg_attribute a
        WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS columns
    FROM protected p JOIN pg_class c ON c.oid=p.oid
  LOOP
    FOREACH role_name IN ARRAY ARRAY['public','anon','authenticated'] LOOP
      IF role_name<>'public' AND to_regrole(role_name) IS NULL THEN CONTINUE; END IF;
      audience := CASE WHEN role_name='public' THEN 'PUBLIC' ELSE quote_ident(role_name) END;
      EXECUTE format('REVOKE ALL PRIVILEGES ON %s FROM %s',target.relation_name,audience);
      EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON %s FROM %s',target.columns,target.relation_name,audience);
      IF role_name<>'public' AND (has_table_privilege(role_name,target.oid,'SELECT')
        OR has_any_column_privilege(role_name,target.oid,'SELECT')) THEN
        RAISE EXCEPTION 'Review inherited access to % for %',target.relation_name,role_name;
      END IF;
    END LOOP;
  END LOOP;
END;
$privacy$;
COMMIT;
