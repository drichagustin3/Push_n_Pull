-- Keep Customer, Product and Price History access behind the trusted application.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

DO $commercial_grants$
DECLARE
  relation record;
  browser_role text;
  grantee text;
BEGIN
  FOR relation IN
    WITH RECURSIVE commercial(oid) AS (
      SELECT unnest(ARRAY['public.customer'::regclass::oid, 'public.product'::regclass::oid, 'public.pricehist'::regclass::oid])
      UNION
      SELECT rule.ev_class
      FROM commercial
      JOIN pg_depend dep ON dep.refclassid='pg_class'::regclass AND dep.refobjid=commercial.oid
      JOIN pg_rewrite rule ON dep.classid='pg_rewrite'::regclass AND dep.objid=rule.oid
      JOIN pg_class view_class ON view_class.oid=rule.ev_class AND view_class.relkind IN ('v','m')
    )
    SELECT c.oid, c.oid::regclass AS name,
      (SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum)
       FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS columns
    FROM commercial JOIN pg_class c USING(oid)
    WHERE c.relnamespace='public'::regnamespace
  LOOP
    FOREACH browser_role IN ARRAY ARRAY['public', 'anon', 'authenticated'] LOOP
      IF browser_role <> 'public' AND to_regrole(browser_role) IS NULL THEN CONTINUE; END IF;
      grantee := CASE WHEN browser_role='public' THEN 'PUBLIC' ELSE quote_ident(browser_role) END;
      EXECUTE format('REVOKE ALL PRIVILEGES ON %s FROM %s', relation.name, grantee);
      EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON %s FROM %s', relation.columns, relation.name, grantee);
      IF browser_role <> 'public' AND (
        has_table_privilege(browser_role, relation.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(browser_role, relation.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
      ) THEN
        RAISE EXCEPTION 'Resolve inherited grants on % for % before applying the Customer and Product grant contract', relation.name, browser_role;
      END IF;
    END LOOP;
  END LOOP;
END;
$commercial_grants$;

COMMIT;
