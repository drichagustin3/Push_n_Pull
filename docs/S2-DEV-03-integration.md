# Customer Delete and Restore integration

The application branch recovers PR #93 from 216bec3 onto current main.
The separate DBA branch supplies 20261129120000_customer_state_contract.sql.
Apply the DBA change to the approved database before deploying the application.

## Local verification

Use a fresh disposable PostgreSQL instance. Set PGHOST, PGPORT, PGUSER and
PGPASSWORD privately. The migrated test accepts a Unix socket or 127.0.0.1.
Install dependencies with npm.cmd ci. Use a schema-only dump after applying
DBA-02 to a separate source database so the intended fixture database starts
with no demo records.

```powershell
$pg = 'C:\Program Files\PostgreSQL\18\bin'
$env:PGDATABASE = 'hopedb_customer_test'
& "$pg\createdb.exe" customer_state_source
& "$pg\psql.exe" -X -v ON_ERROR_STOP=1 -d customer_state_source -f supabase/migrations/20261114121000_dba02_base_tables.sql
$schema = Join-Path $env:TEMP 'customer-state-schema.sql'
& "$pg\pg_dump.exe" --schema-only --no-owner --no-privileges -d customer_state_source -f $schema
& "$pg\createdb.exe" $env:PGDATABASE
& "$pg\psql.exe" -X -v ON_ERROR_STOP=1 -f $schema
foreach ($migration in @(
  '20261116070000_dba03_rbac_schema.sql',
  '20261117070000_dba04_password_reset_token.sql',
  '20261119070000_dba06_audit_trail.sql',
  '013_hr_referential_and_restore_guards_s3dba04.sql'
)) {
  & "$pg\psql.exe" -X -v ON_ERROR_STOP=1 -f "supabase/migrations/$migration"
  if ($LASTEXITCODE) { throw "Migration failed: $migration" }
}
# Set this to the reviewed DBA worktree or the merged migration path.
$customerMigration = '<DBA worktree>/supabase/migrations/20261129120000_customer_state_contract.sql'
& "$pg\psql.exe" -X -v ON_ERROR_STOP=1 -f $customerMigration
if ($LASTEXITCODE) { throw 'Customer contract migration failed' }
$env:CUSTOMER_STATES_INTEGRATION = '1'
$env:CUSTOMER_STATES_MIGRATED = '1'
node --test --test-reporter=tap test/customer-state-postgres.test.js
Remove-Item Env:CUSTOMER_STATES_INTEGRATION, Env:CUSTOMER_STATES_MIGRATED
npm.cmd test -- --test-reporter=tap
```

The migration path above uses the actual ordered Customer prerequisites. The
historical 009 script contains verification scenarios and is excluded from this
setup. The repository's broader migration chain contains modules with separate
snapshot prerequisites. For a mature schema, use an approved copy and confirm
views, grants, constraints and triggers before applying the new migration.

## Shared rollout

1. Review and merge the DBA PR first. Confirm the linked Supabase target, current
   migration ledger, DBA-06 audit functions and S3-DBA-04 child guard function.
   Take a backup and test on a disposable clone. The migration aborts for
   incompatible audit/child triggers, unexpected dependent views, or custom
   view grants that require manual review.
2. With shared deployment approval, apply only the reviewed migration using
   the authorized DBA connection and record the version through the team's
   migration process. Avoid running the historical verification scripts.

   ```powershell
   # Set approved libpq PG* connection variables privately first.
   psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261129120000_customer_state_contract.sql
   ```

3. Confirm the Vercel runtime role has Customer SELECT/INSERT/UPDATE, existing
   audit INSERT and sequence rights, the required auth/RBAC rights and visibility
   of all relevant Sales rows. Check Sales SELECT and the existing permission to
   take LOCK TABLE public.sales IN SHARE MODE using that same runtime role.
   Ensure RLS and grants support those operations. The migration does not grant
   application privileges or expose tables to browser roles.
4. Merge the application PR through branch protection, then allow Vercel to
   deploy that main commit. Continue using the existing database, session, origin
   and mail settings for that environment. Check APP_URL and APP_ORIGIN match
   the deployed origin. No new environment variable is required by the feature.
5. On an approved staging database, create a disposable customer as Admin,
   dismiss Delete once, then confirm Delete. Verify Inactive count, the retained
   row and DELETED stamp. Restore as Admin or Superadmin and verify the Active
   count and RESTORED stamp. Check ADD, DELETE and RESTORE audit events. Verify
   a regular User cannot restore and a customer with active Sales returns 409.
