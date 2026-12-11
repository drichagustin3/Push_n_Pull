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

## Restored-backup compatibility rehearsal

The DBA's PostgreSQL 17.12 restore of the actual hosted backup rejected commit fece482 with “Unexpected Product profile; review the actual database before retrying.” The legacy unit CHECK was validated, but PostgreSQL deparsed the casts differently after restore. Before dump, the array was cast once, as in `(ARRAY['pcs'::character varying, …])::text[]`. After restore, each element was cast, as in `ARRAY[('pcs'::character varying)::text, …]`. A synthetic PostgreSQL 17.12 custom-format dump and restore reproduced the exact supplied expression with all seven original values. The old migration failed against that expression.

The read-only hosted catalog and the synthetic restored catalog agreed on the remaining profile predicates. Description was varchar(30), unit was varchar(5), the stamp was text, and product_set_stamp() was absent. The enabled stamp trigger was type 23 with zero arguments, no WHEN qualifier and no UPDATE column restriction, bound to trg_set_stamp(). The audit trigger was enabled type 21, with one argument (prodcode), no qualifier and no column restriction. The enabled Product child guard was type 19 with zero arguments and no qualifier or column restriction. The hard-delete triggers remained enabled. The original hosted read still showed the array-wide cast. The successful follow-up against the actual backup is recorded below.

The revised guard accepts the two exact cast spellings for each known unit set, retaining validation of the constraint, the exact values and the approved profile. Checks with an extra unit, a missing unit, or different boolean logic were rejected. The original legacy fixture, the exact supplied restored expression, the synthetic dump/restore fixture, and the already-corrected database passed. Reapplication succeeded. A deliberately induced ALTER TABLE failure after dependent views had been dropped rolled back to the saved schema and data. The unexpected dependent view still stopped the upgrade.

On the synthetic restore, a Product write returned HTTP 201 with a CREATED stamp and one ADD audit event. The original-shape upgrade also passed browser listing and refresh, RBAC, approved and invalid units, Price History, historical Top Products at 27.50, and audit-write rollback. Snapshot comparisons on the upgraded baseline preserved Product and Price History data, audit rows, seven view definitions and metadata, ACLs and RLS. Focused Node regressions were 39 passed, 0 failed, and 1 opt-in live Reports skip.

For a repeat rehearsal, start from a fresh isolated restore of the verified archive, confirm the database name and endpoint, download the migration pinned to the PR commit, and run it with `psql -X -v ON_ERROR_STOP=1 --file product_correction.sql` against that restored database. Verify the documented fingerprints before and after. Repeat on the corrected copy to verify the no-op path. Capture sanitized failures and stop if the actual restore differs. The real backup stays under DBA control. Record rehearsal evidence and secure both rollout approvals before touching shared production.

## DBA rehearsal on the actual hosted backup

The DBA reported a successful COMMIT on an isolated PostgreSQL 17.12 restore of the actual Supabase backup. The revised download was pinned to 311cae83d654ff41d0098406112eb7138b7c9d8a. At review, that commit was the PR head and contained migration blob 0af82b1cf48855ad17b63f98d0dea860267b2711 (SHA-256 4b0ddf7787f2d890e7ed368785818f4aebad0dd4d9764e06b8d99fee30273b6f). The DBA's local file digest was not supplied. This follow-up changes only these notes and leaves the rehearsed SQL byte-for-byte identical.

The DBA confirmed description capacity of 100, binding to product_set_stamp(), five enabled Product triggers, all 12 approved values in the validated unit check, seven dependent views present, and RLS enabled on all 18 ERP tables. Creation of QA0290 with a description longer than 30 characters generated a CREATED stamp and increased the audit count from 253 to 254. Rolling back that test transaction removed QA0290 and returned the audit count to 253. The Product test was on the isolated restore. Authenticated production API behavior remains unverified.

| Relation | Post-migration count after test rollback |
| --- | ---: |
| Product | 57 |
| Price History | 81 |
| Customer | 83 |
| Employee | 34 |
| Sales | 124 |
| Audit Log | 253 |

These are post-migration observations. Complete preservation on the actual backup still requires a protected comparison with a fresh pre-migration restore. View presence and RLS enablement verify existence and flags. Compare the seven view definitions, options, owners, ACLs, comments, and dependencies, plus policies and effective runtime access, before rollout. The synthetic rehearsal already exercised data and view metadata preservation, rejected unexpected schemas, and verified rollback and authenticated HTTP. The remaining actual-target comparisons and production-role checks gate production rollout.

The repository defines no GitHub Actions workflows, migration hook in package scripts or Vercel configuration, or application-startup migration runner. The repository documents a manual shared migration procedure. A Git merge can trigger a Vercel application build or deployment. No repository-controlled production database migration was found. The deployment owner must confirm external hooks or integrations before merging if they might apply migration SQL automatically. Shared execution requires explicit DBA and deployment-owner approval.
