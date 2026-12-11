# Product database contract rollout

The [forward migration](../../supabase/migrations/20261211073038_product_database_contract_hosted.sql) targets the hosted mismatch recorded in [draft PR #289](https://github.com/drichagustin3/Push_n_Pull/pull/289). PRs [#172](https://github.com/drichagustin3/Push_n_Pull/pull/172), [#174](https://github.com/drichagustin3/Push_n_Pull/pull/174), and [#175](https://github.com/drichagustin3/Push_n_Pull/pull/175) supplied the original database contract, browser-role grant restrictions, and application integration. The approved Product unit check is restored alongside the description and stamp contract. The original migration, audit writer, Product dependency guard, Price History, RLS, and application authorization are preserved.

## Preflight and verification SQL

Run in the intended database and save the output before and after. Verify the actual Vercel revision, target database, runtime identity, and applied migration ledger with the deployment owner. A migration runner that would replay the old 130000 file first requires a separate, explicitly approved ledger recovery plan. Do not rewrite history or force the ledger.

```sql
SELECT current_database(), current_setting('server_version');
SELECT table_name,column_name,data_type,character_maximum_length
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('product','pricehist')
  AND column_name IN ('prodcode','description','unit','stamp','is_deleted','effdate','unitprice');
SELECT tgrelid::regclass AS relation,tgname,tgenabled,pg_get_triggerdef(oid)
FROM pg_trigger WHERE tgrelid IN ('public.product'::regclass,'public.pricehist'::regclass)
  AND NOT tgisinternal ORDER BY relation,tgname;
SELECT conname,pg_get_constraintdef(oid)
FROM pg_constraint WHERE conrelid='public.product'::regclass;
SELECT tablename,policyname,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname='public' AND tablename IN ('product','pricehist','audit_log');

WITH RECURSIVE dependencies(oid,depth,path) AS (
  SELECT 'public.product'::regclass::oid,0,ARRAY['public.product'::regclass::oid]
  UNION ALL
  SELECT v.oid,d.depth+1,d.path||v.oid
  FROM dependencies d JOIN pg_depend p ON p.refobjid=d.oid AND p.refclassid='pg_class'::regclass
  JOIN pg_rewrite r ON p.classid='pg_rewrite'::regclass AND r.oid=p.objid
  JOIN pg_class v ON v.oid=r.ev_class WHERE NOT v.oid=ANY(d.path)
)
SELECT c.oid::regclass AS relation,max(depth) AS depth,pg_get_userbyid(c.relowner) AS owner,
  c.reloptions,c.relacl,obj_description(c.oid,'pg_class') AS comment,pg_get_viewdef(c.oid) AS definition
FROM dependencies JOIN pg_class c USING (oid) WHERE depth>0 GROUP BY c.oid ORDER BY depth,relation;
```

The legacy fingerprint is Product description varchar(30), unit varchar(5) with the seven-value legacy check, a text stamp, and the enabled Product stamp trigger bound to trg_set_stamp(). Expect one approved audit writer and the enabled migration 013 child guard. After migration, expect description varchar(100), the approved unit check, and product_set_stamp(). The graph includes product_active, v_active_product, v_product_current_price, v_report_product_master and v_saleline, with v_sales_summary and v_sales_balance downstream. The hosted inventory showed owner-issued relation grants and no column ACLs. Unknown views, delegated or column grants, and custom rules or triggers stop the recovery. Compare the definitions, ownership, effective ACLs, options, comments, and dependent objects with preflight. Compare Product, Price History, Sales, and audit data against a protected snapshot under the approved procedure.

## Runtime role

Check using a session authenticated as the verified runtime identity. For the observed legacy audit writer, include the audit sequence where used.

```sql
SELECT current_user,has_schema_privilege(current_user,'public','USAGE') AS schema_usage,
  has_table_privilege(current_user,'public.product','SELECT') AS product_read,
  has_table_privilege(current_user,'public.product','INSERT') AS product_add,
  has_table_privilege(current_user,'public.audit_log','INSERT') AS audit_write,
  has_sequence_privilege(current_user,pg_get_serial_sequence('public.audit_log','audit_id'),'USAGE') AS audit_sequence;
```

Also check account, role, module, catalogue and permission reads and row locks, session storage access, the Price History permissions and relevant view access. Assess effective RLS with the actual runtime, independent of browser roles or the DBA management connection.

## Approval, backup and recovery

1. Capture a restorable backup or point-in-time recovery position and export the schema, ledger, and view metadata. Rehearse against a fresh hosted-schema clone with representative data and the verified runtime role. Schedule a maintenance window for the exclusive Product lock and view recreation.
2. Obtain documented DBA and deployment-owner approval before any shared execution. Use a runner that preserves the transaction boundary. On lock timeout, mismatch, or DDL error, roll back, compare the catalog with preflight, and resolve the cause before retrying. Use a reviewed forward correction or the approved snapshot recovery plan after commit. Shrinking the column can discard valid post-cutover values.
3. After approval for a production write, submit a named synthetic Product through the normal authenticated UI. Verify HTTP 201, one active row after refresh, the CREATED stamp, exactly one ADD audit event, and authorization denial for a separate approved test actor. Check current and historical prices and Reports. Record sanitized request evidence and clean up through the approved Product lifecycle. If a check fails, stop and escalate with the request ID and sanitized runtime errors.

## Disposable rehearsal

2026-12-11 UTC, PostgreSQL 17.12 and main baseline 2679f590b0a68e98bd97bb821f5b0003a8895dfd. The exact SQL passed twice on the already migrated clean-install Product schema and twice on a hosted-shaped fixture. A new dependent view caused rejection and rollback. On the hosted-shaped fixture, existing Product, Price History and audit rows, Product RLS and policy, seven view definitions, owners, ACLs including a grant option, options and comments matched the pre-upgrade snapshot.

Before upgrade, the same application and browser returned 503 product_schema_unavailable. After upgrade, Admin, Superadmin and a User with product.add received 201. The test checked the CREATED stamp and exactly one ADD audit row, verified anonymous and edit-only denials, and proved zero persisted rows when audit INSERT was unavailable. Chromium verified list refresh, persistence and Price History. Historical Top Products returned 27.50 for two units at the effective 13.75 tier. Local runtime access used explicit grants and a local RLS-bypass role. Hosted runtime access and authenticated production creation remain pending.
