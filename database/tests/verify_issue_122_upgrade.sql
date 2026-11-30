\set ON_ERROR_STOP on
-- Run from the combined repo against a schema-only DBA-02 import.
DO $target$
BEGIN
  IF current_database() <> 'hopedb_issue122_upgrade_test'
     OR inet_server_addr() IS DISTINCT FROM inet '127.0.0.1' THEN
    RAISE EXCEPTION 'Use the dedicated disposable loopback upgrade database';
  END IF;
END;
$target$;

\i supabase/migrations/20261116070000_dba03_rbac_schema.sql
\i supabase/migrations/20261117070000_dba04_password_reset_token.sql
\i supabase/migrations/20261119070000_dba06_audit_trail.sql

-- The base schema omits fields carried by the checked-in pre-contract snapshots.
ALTER TABLE customer ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS stamp varchar(60);
ALTER TABLE product ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS stamp varchar(60);
ALTER TABLE pricehist ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS stamp varchar(60);
ALTER TABLE job ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS stamp varchar(60);
ALTER TABLE department ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS stamp varchar(60);
ALTER TABLE employee ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS stamp varchar(60);
ALTER TABLE jobhistory ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS stamp varchar(60);

\i supabase/migrations/customer_006_product_views_indexes_S2dba01.sql
\i supabase/migrations/007_product_effective_price_logic_S2dba02.sql
\i supabase/migrations/008_validation_constraints_s2dba03.sql
\i supabase/migrations/010_hr_views_and_indexes_s3dba01.sql
\i supabase/migrations/011_jobhistory_unique_effdate_s3dba02.sql
\i supabase/migrations/012_app_user_empno_and_hr_checks_s3dba03.sql
\i supabase/migrations/013_hr_referential_and_restore_guards_s3dba04.sql

CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $fixture_roles$
BEGIN
  IF to_regrole('hope_issue122_upgrade_reader') IS NULL THEN CREATE ROLE hope_issue122_upgrade_reader NOLOGIN; END IF;
  IF to_regrole('anon') IS NULL THEN CREATE ROLE anon NOLOGIN; END IF;
  IF to_regrole('authenticated') IS NULL THEN CREATE ROLE authenticated NOLOGIN; END IF;
END;
$fixture_roles$;

INSERT INTO customer(custno,custname,payterm,stamp) VALUES ('QA-C1','Upgrade customer','Net 30','ADD fixture');
INSERT INTO product(prodcode,description,unit,stamp) VALUES ('QA-P01','Upgrade product','pcs','ADD fixture');
INSERT INTO pricehist(prodcode,effdate,unitprice,stamp) VALUES
  ('QA-P01',DATE '2024-02-01',12.34,'ADD fixture'),('QA-P01',DATE '2099-02-01',99.00,'ADD fixture');
INSERT INTO job(jobcode,jobdesc) VALUES ('QA-J','Upgrade job');
INSERT INTO department(deptcode,deptname) VALUES ('QA1','Upgrade dept');
INSERT INTO employee(empno,firstname,lastname,gender,birthdate,hiredate,sepdate,stamp)
  VALUES ('QA-E1','Upgrade','Fixture','F','1990-01-01','2020-01-01','2025-07-01','EDIT fixture');
INSERT INTO jobhistory(empno,jobcode,effdate,deptcode,salary,stamp)
  VALUES ('QA-E1','QA-J','2021-01-01','QA1',0,'ADD fixture'),('QA-E1','QA-J','2023-01-01','QA1',123.45,'EDIT fixture');
INSERT INTO sales(transno,salesdate,custno,empno) VALUES ('QA-SALE1','2025-01-01','QA-C1','QA-E1');
INSERT INTO salesdetail(transno,prodcode,quantity) VALUES ('QA-SALE1','QA-P01',2);
INSERT INTO app_user(first_name,last_name,email,password_hash,role,status,blocked,empno)
  VALUES ('Upgrade','Fixture','upgrade@example.test',crypt(gen_random_uuid()::text,gen_salt('bf',12)),
    'user','active',true,'QA-E1');
INSERT INTO user_permission(user_id,right_code)
  SELECT user_id,'customer.add' FROM app_user WHERE email='upgrade@example.test';
INSERT INTO audit_log(table_name,record_key,action,action_by,new_values)
  VALUES ('customer','QA-C1','ADD','fixture',jsonb_build_object('custno','QA-C1'));

GRANT SELECT ON customer_active, v_product_current_price, v_active_employees, v_active_jobhistory, v_active_jobs, v_active_departments TO hope_issue122_upgrade_reader;
GRANT SELECT ON department,job,v_active_jobs TO anon;
GRANT UPDATE ON department,job,pricehist TO authenticated;
GRANT SELECT ON customer,product,v_product_current_price TO anon;
GRANT SELECT (salary) ON jobhistory TO authenticated;

CREATE FUNCTION pg_temp.upgrade_rows() RETURNS TABLE(table_name text, data jsonb)
LANGUAGE sql AS $snapshot$
SELECT table_name, data FROM (
  SELECT 'customer' AS table_name,jsonb_agg(to_jsonb(t) ORDER BY custno) AS data FROM customer t
  UNION ALL SELECT 'product',jsonb_agg(to_jsonb(t) ORDER BY prodcode) FROM product t
  UNION ALL SELECT 'pricehist',jsonb_agg(to_jsonb(t) ORDER BY prodcode,effdate) FROM pricehist t
  UNION ALL SELECT 'employee',jsonb_agg(to_jsonb(t) ORDER BY empno) FROM employee t
  UNION ALL SELECT 'jobhistory',jsonb_agg(to_jsonb(t) ORDER BY empno,jobcode,effdate) FROM jobhistory t
  UNION ALL SELECT 'sales',jsonb_agg(to_jsonb(t)-'is_deleted' ORDER BY transno) FROM sales t
  UNION ALL SELECT 'salesdetail',jsonb_agg(to_jsonb(t)-'is_deleted' ORDER BY transno,prodcode) FROM salesdetail t
  UNION ALL SELECT 'app_user',jsonb_agg(to_jsonb(t) ORDER BY user_id) FROM app_user t
  UNION ALL SELECT 'user_permission',jsonb_agg(to_jsonb(t) ORDER BY user_id,right_code) FROM user_permission t
  UNION ALL SELECT 'audit_log',jsonb_agg(to_jsonb(t) ORDER BY audit_id) FROM audit_log t
) AS snapshots;
$snapshot$;
CREATE TEMP TABLE upgrade_before AS SELECT * FROM pg_temp.upgrade_rows();
CREATE TEMP TABLE upgrade_fk_before AS
  SELECT conrelid, conname, pg_get_constraintdef(oid) AS definition
  FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace;
CREATE TEMP TABLE upgrade_view_before AS
  SELECT relname,pg_get_userbyid(relowner) AS owner_name,reloptions,obj_description(oid) AS description
  FROM pg_class WHERE relnamespace='public'::regnamespace
    AND relname IN ('customer_active','v_product_current_price','v_active_employees','v_active_jobhistory','v_active_jobs','v_active_departments');

\i supabase/migrations/20261129120000_customer_state_contract.sql
\i supabase/migrations/20261129130000_product_state_price_contract.sql
\i supabase/migrations/20261129140000_employee_history_contract.sql
\i supabase/migrations/20261129150000_hr_lookup_data_api_grants.sql
\i supabase/migrations/20261129160000_hr_lookup_stamp_capacity.sql
\i supabase/migrations/20261129170000_customer_product_data_api_grants.sql

DO $verify$
DECLARE
  total numeric;
BEGIN
  IF EXISTS (SELECT * FROM upgrade_before EXCEPT SELECT * FROM pg_temp.upgrade_rows())
     OR EXISTS (SELECT * FROM pg_temp.upgrade_rows() EXCEPT SELECT * FROM upgrade_before) THEN
    RAISE EXCEPTION 'A representative existing row or audit snapshot changed';
  END IF;
  IF EXISTS (SELECT * FROM upgrade_fk_before EXCEPT
    SELECT conrelid, conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace) THEN
    RAISE EXCEPTION 'A pre-existing foreign key changed';
  END IF;
  IF EXISTS (SELECT * FROM upgrade_view_before EXCEPT
      SELECT relname,pg_get_userbyid(relowner),reloptions,obj_description(oid)
        FROM pg_class WHERE relnamespace='public'::regnamespace)
     OR EXISTS (SELECT 1 FROM upgrade_view_before
       WHERE NOT has_table_privilege('hope_issue122_upgrade_reader','public.'||relname,'SELECT')) THEN
    RAISE EXCEPTION 'A trusted grant or view attribute changed';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema='public'
      AND table_name IN ('department','job') AND column_name='stamp' AND data_type='text') <> 2 THEN
    RAISE EXCEPTION 'Lookup stamp capacity was not upgraded';
  END IF;
  IF has_table_privilege('anon','public.job','SELECT') OR has_table_privilege('anon','public.v_active_jobs','SELECT')
     OR has_table_privilege('authenticated','public.department','UPDATE') OR
     has_table_privilege('anon','public.customer','SELECT') OR has_table_privilege('anon','public.v_product_current_price','SELECT') OR
     has_table_privilege('authenticated','public.pricehist','UPDATE') OR
     has_column_privilege('authenticated','public.jobhistory','salary','SELECT') THEN
    RAISE EXCEPTION 'The browser role retained protected access';
  END IF;
  SELECT sum(line.quantity*priced.unitprice) INTO total
  FROM sales sale JOIN salesdetail line USING(transno)
  CROSS JOIN LATERAL (
    SELECT unitprice FROM pricehist
    WHERE prodcode=line.prodcode AND effdate<=sale.salesdate AND NOT is_deleted ORDER BY effdate DESC LIMIT 1
  ) AS priced
  WHERE sale.transno='QA-SALE1';
  IF total IS DISTINCT FROM 24.68 OR
     (SELECT currentprice FROM v_product_current_price WHERE prodcode='QA-P01') IS DISTINCT FROM 12.34 THEN
    RAISE EXCEPTION 'Historical or current price resolution changed';
  END IF;
  RAISE NOTICE 'PASS rows, credentials, grants, audit, views, foreign keys, browser denial and historical totals';
END;
$verify$;
