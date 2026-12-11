# Sales, Sales Detail, and Payment stamp contract recovery

Baseline `9d6da64ae34946a47c33ac46a788c605b7e60c89`. The [Student Guide audit](https://github.com/drichagustin3/Push_n_Pull/pull/291) reproduced six authorized write failures and a Payment failure. The [regression PR](https://github.com/drichagustin3/Push_n_Pull/pull/289) recorded the original Sales-header failure. The open PR inventory had no competing Sales stamp correction. This branch adds a separate migration and disposable integration test, independent of those PRs and the merged Product recovery.

## Root cause and correction

A read-only hosted catalogue inspection found matching legacy bindings on all three tables. A fresh isolated rerun reproduced the reported API errors after successfully authenticating and loading grants. Short fixture emails reproduced the label error even with available column capacity. The same runtime, grants, audit triggers, and API code succeeded after migration. Permission probes with missing grants still received HTTP 403.

| Contract | Legacy database | After migration |
| --- | --- | --- |
| `sales.stamp`, `salesdetail.stamp`, `payment.stamp` | `varchar(60)` | `text`, preserving old values and allowing full actor identifiers |
| Enabled `*_biu_stamp` | `public.trg_set_stamp()`, with ADD, EDIT, DELETE, RESTORE labels | `public.sales_family_set_stamp()`, with CREATED, EDITED, DELETED, RESTORED labels |
| Enabled `*_aiu_audit` | Separate audit event using ADD, EDIT, DELETE, RESTORE and existing record keys | Same writer, arguments and permissions |
| RLS, Product retirement and deletion guards | Existing policy | Preserved |

The previous stamp labels caused `sales_audit_unavailable`, `salesdetail_audit_unavailable`, and `payment_audit_unavailable`. The API already rolls back when a saved stamp or audit event mismatches. The [forward migration](../../supabase/migrations/20261211083101_sales_family_stamp_contract.sql) repairs the database contract with no API changes or data backfill. Profile checks validate all three stamp and audit triggers, audit actor type, and the existing lifecycle guards. A mixed profile, extra audit writer, unknown dependency or unsupported view metadata fails closed. The exact corrected three-table/function profile can be reapplied with no view recreation.

The exact hosted dependency closure for the stamp columns contains six views. The direct dependents are `sales_active`, `salesdetail_active`, `payment_active`, `v_saleline`, and `v_sales_summary` (which also depends on `v_saleline`). `v_sales_balance` depends on the summary. The migration discovers dependencies from the catalogue, verifies the allowlist, drops in reverse order using RESTRICT, and restores definitions, owners, owner-issued relation ACLs including grant options, options and comments. It rejects metadata it cannot restore, such as delegated or column grants and custom rules/triggers. Output stamp columns widen with their sources. Other columns, pricing and balance definitions are preserved.

## Production preflight and postflight

The DBA and deployment owner must approve the actual database, runner and runtime before executing any shared DDL. Rehearse the pinned file on a protected restore using the actual owner and runtime-equivalent role. Verify the ledger and use a runner that respects the transaction. Capture baseline row fingerprints instead of relying on counts alone.

Run these read-only checks before and after and save the metadata for comparison:

```sql
SELECT current_database(), current_setting('server_version');
SELECT c.relname, format_type(a.atttypid,a.atttypmod) AS stamp_type
FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='stamp' AND NOT a.attisdropped
WHERE c.oid IN ('public.sales'::regclass,'public.salesdetail'::regclass,'public.payment'::regclass);
SELECT tgrelid::regclass,tgname,tgenabled,pg_get_triggerdef(oid)
FROM pg_trigger
WHERE tgrelid IN ('public.sales'::regclass,'public.salesdetail'::regclass,'public.payment'::regclass)
  AND NOT tgisinternal ORDER BY tgrelid,tgname;
SELECT tablename,policyname,roles,cmd,qual,with_check FROM pg_policies
WHERE schemaname='public' AND tablename IN ('sales','salesdetail','payment','audit_log');

WITH RECURSIVE stamp_columns AS (
  SELECT attrelid,attnum FROM pg_attribute WHERE attname='stamp' AND NOT attisdropped
    AND attrelid IN ('public.sales'::regclass,'public.salesdetail'::regclass,'public.payment'::regclass)
), deps(oid,depth,path) AS (
  SELECT attrelid,0,ARRAY[attrelid] FROM stamp_columns
  UNION ALL
  SELECT r.ev_class,d.depth+1,d.path||r.ev_class FROM deps d
  JOIN pg_depend p ON p.refclassid='pg_class'::regclass AND p.refobjid=d.oid
    AND (d.depth>0 OR p.refobjsubid=(SELECT attnum FROM stamp_columns WHERE attrelid=d.oid))
  JOIN pg_rewrite r ON p.classid='pg_rewrite'::regclass AND r.oid=p.objid
  WHERE NOT r.ev_class=ANY(d.path)
)
SELECT c.oid::regclass AS relation,max(depth) AS depth,c.relkind,pg_get_userbyid(c.relowner) AS owner,
  c.reloptions,c.relacl,obj_description(c.oid,'pg_class') AS comment,pg_get_viewdef(c.oid) AS definition
FROM deps JOIN pg_class c USING(oid) WHERE depth>0 GROUP BY c.oid ORDER BY depth,relation;
```

Check with the actual runtime login, including inherited grants and RLS. It needs the relevant session and RBAC reads, Product/Customer/Employee lookup and row locks, Sales/Detail/Payment reads and writes, historical Price History reads, view access as used by the API, and the audit insert and matching audit read. Do not add grants solely to make the migration pass.

```sql
SELECT current_user, has_schema_privilege(current_user,'public','USAGE') AS schema_usage,
  has_table_privilege(current_user,'public.audit_log','INSERT') AS audit_insert,
  has_table_privilege(current_user,'public.audit_log','SELECT') AS audit_read,
  has_sequence_privilege(current_user,pg_get_serial_sequence('public.audit_log','audit_id'),'USAGE') AS audit_sequence;
```

After deployment approval, smoke authorized Sale create, edit, soft delete and Restore, Detail add/edit/delete, a Payment and the resulting balance on approved synthetic records. Verify denied users remain denied, an actor longer than the old width is handled, and each successful change writes one corresponding audit event. Check historical Revenue and preserved view metadata/ACLs. A test under the DBA management role does not verify runtime privileges.

## Rollback and recovery

- Save a restorable backup or PITR position, schema metadata and ledger. Schedule a maintenance window for the three ACCESS EXCLUSIVE locks and view rebuild. Protect shared writes until verification finishes. The migration uses a five-second lock timeout.
- If a lock, profile, dependency, privilege or DDL check fails, roll back the complete transaction. Capture the SQLSTATE and sanitized message, compare the restored catalogue, and review the difference before retrying. Do not force the ledger or replace restrictive drops with CASCADE.
- After commit, prefer a reviewed forward repair or the approved backup/PITR procedure. Reverting to varchar(60) can truncate new stamps. Preserve post-cutover data and reconcile audit history if recovery is required.
- An active Sale with active child rows remains protected by the existing Sales lifecycle guard. Its separate `sales_lifecycle_unavailable` result is outside these three stamp errors. The new integration test proves that such a rejection still rolls back. Option B Product retirement is outside this change.

## Disposable regression commands

Prepare an empty local PostgreSQL 17 fixture with the operational schema and the ordered DBA/RBAC, audit, Customer/Product/HR, Sales, Payments and Reports migrations. Use the tracked legacy Sales stamp shape and the restrictive Product policy. The test requires the six production-shaped views, canonical seeded rights, no fixture actors/products/sales, and the DBA session for lifecycle and rollback rehearsal. It will insert synthetic data and deliberately revoke and restore an audit grant on the **disposable** fixture.

Use database `hopedb_sales_stamp_recovery_test` and the non-superuser login `sales_stamp_test_runtime` on the same cluster. Configure its password for the test connection and the role's normal scoped relation grants. The verified fixture runtime had local BYPASSRLS, minimum UPDATE on reference-key columns for PostgreSQL row locks, and direct INSERT on audit_log so the permission failure could be injected. Never reuse these test privileges to configure a shared runtime.

```bash
PGHOST=127.0.0.1 PGDATABASE=hopedb_sales_stamp_recovery_test \
  SALES_STAMP_RECOVERY_INTEGRATION=1 \
  node --test --test-reporter=tap test/sales-stamp-recovery-postgres.test.js

npm test -- --test-reporter=tap
```

The existing common-schema Sales Detail and Payment suites explicitly require Option B. Lifecycle, Balances and legacy Sales Analytics also use retirement fixture paths requiring Option B. Retain their assertions and keep their precondition failures distinct from the new no-Option-B stamp regression.

### Verified results

PostgreSQL 17.12 and Node 24.22.2. The new integration suite ran with real HTTP and PostgreSQL. It reproduced all three legacy failures, verified authorized and denied writes after migration, checked the unchanged protected-delete response, and compared legacy business rows, audit rows, metadata, ACLs, RLS and Product triggers. A late DDL failure after views were dropped rolled back. A second execution on the corrected schema preserved the view OID. A separate corrected template also received the migration from its original schema for the regression runs.

The authorized flows verified Sale Add/Edit/Delete/Restore, Detail Add/Edit/Delete and Payment. A no-op edit generated no additional audit event. A long actor produced a stamp longer than 60 characters. Revenue was 27.50 from the 13.75 historical tier, while Product Master reported the later 20.00 price. The Payment flow showed paid 15.00 and a 12.50 balance. Two concurrent 10.00 receipts admitted only one. Denying audit INSERT rolled back writes in all three tables.

| Run | Pass | Fail | Skip |
| --- | ---: | ---: | ---: |
| New stamp recovery PostgreSQL suite | 9 | 0 | 0 |
| Focused Sales/Payments/Price History/Audit Node tests | 17 | 0 | 2 |
| Full configured Node suite with disposable login smoke | 205 | 0 | 32 |
| Commercial action rights including Price History | 15 | 0 | 0 |
| Core Reports PostgreSQL | 6 | 0 | 0 |
| Seven-report PostgreSQL and Chromium | 29 | 0 | 0 |
| Audit Log PostgreSQL | 8 | 0 | 0 |
| Legacy Sales Detail | 0 | 1 | 0 |
| Legacy Payments | 0 | 1 | 0 |
| Legacy Sales Lifecycle | 0 | 1 | 0 |
| Legacy Balances | 0 | 1 | 0 |
| Legacy Sales Analytics | 1 | 1 | 0 |

The last five rows are unchanged assertions against the common schema. Detail and Payment stopped at an Option B function assertion. Lifecycle, Balances and Analytics stopped when Product retirement was rejected with P0001 and four, five and seven active dependents respectively. The new fixture covers required Sales-family behavior without changing that policy.

**Merge readiness:** ready for DBA review. **Production readiness:** pending an actual hosted-backup rehearsal of this migration, a verified deployed runtime role, approved ledger and maintenance plan, and an authorized production smoke test. The catalogue was inspected read-only. The migration was applied only to disposable databases.
