# Add Product regression investigation

**Disposition:** The hosted Product database contract is incomplete. A dependency-aware application of the existing Product migration restored creation on a disposable copy. The shared rollout and authenticated production retest are pending.

## Baseline and access

2026-12-11 UTC. Tested `origin/main` at `a1a8bda010e0abc3011a809d1207c699486b4443`, Ubuntu 24.04, Node.js 24.22.2, PostgreSQL 17.12 and headless Chromium 158. Used fresh test database clones on a disposable loopback cluster. The Express runtime used a non-superuser with explicit grants and local RLS bypass. Shared Supabase inspection used read-only catalog queries.

The Sprint 2 Product and Price History work (#76–#79, original PRs #94–#98) is present on main. [PR #172](https://github.com/drichagustin3/Push_n_Pull/pull/172) merged the Product database migration, [PR #174](https://github.com/drichagustin3/Push_n_Pull/pull/174) merged the commercial Data API grants migration, and [PR #175](https://github.com/drichagustin3/Push_n_Pull/pull/175) merged Product UI, route, permissions and Price History integration. Those merges do not establish which migrations ran against the hosted database. Recent main changes since the previous S4-TST-05 baseline are documentation. The Product retirement migration in [PR #179](https://github.com/drichagustin3/Push_n_Pull/pull/179) is absent from main and outside this rollout. [PR #289](https://github.com/drichagustin3/Push_n_Pull/pull/289) already holds the Issue #256 regression evidence.

The documented production domain served the login page and Product editor, list and Price History assets over HTTPS with HTTP 200. All three JavaScript responses matched the main files byte for byte. Anonymous GET `/api/products` returned 401. Vercel denied access to scoped metadata and logs (403), so the production backend SHA, runtime database role and connection target could not be matched directly. No authenticated production POST was sent. [Documented production site](https://push-n-pull-tau.vercel.app)

## Root cause and reproduction

| Suspected cause | Evidence | Reproduced | Confirmed | Required correction |
| --- | --- | --- | --- | --- |
| Frontend dialog, asset, or submit failure | The mounted browser rendered Add Product, showed the editor and sent valid same-origin JSON. The assets matched production. | No | No | None indicated |
| Invalid input, missing endpoint, or Product RBAC | Canonical `product.add` is active in Supabase. A valid admin session and valid legacy-compatible `pcs` payload reached the schema gate locally. | No | No | None indicated |
| Hosted Product schema mismatch | `public.product.description` is still `varchar(30)`. The API requires at least 100 characters of column capacity, even when the submitted description is shorter. | Yes | Yes, directly observed in the hosted catalog and reproduced locally | Complete the existing Product contract |
| Hosted stamp contract mismatch | Enabled `product_biu_stamp` points to `public.trg_set_stamp()`, which emits `ADD` on insert. The API requires a `CREATED` stamp. `public.product_set_stamp()` is absent. | Confirmed by catalog and code | Yes, a second incompatibility after the capacity gate | Install the Product-specific stamp trigger through the existing contract. Preserve the separate `ADD` audit event |
| Runtime privilege or Origin problem | Both authenticated sessions and database permissions worked in the representative local runtime. Actual Vercel settings and role are unavailable. | No on the verified local path | Unverified in production | Verify the exact runtime role and configured origin during rollout |
| Applying the existing migration directly to the current view graph | An unadapted replay stopped with PostgreSQL `0A000: cannot alter type of a column used by a view or rule`. | Yes, on disposable schema | Yes for the rehearsed shape | Preserve and rebuild dependent views atomically |

The first failing check is [verifyProductAudit](../../../src/products/mutations.js#L6), called before the INSERT in `writeProduct`. The hosted catalog shows a six-character Product key, unit width five, text stamps, RLS enabled on Product/Price History/audit tables, and one enabled Product audit trigger using `trg_audit_log`. The old unit check accepts `pcs` and other legacy values only. The reproducer chose `pcs` so the request conformed to both sets of units. The first failure is the capacity check, so the request writes neither a Product row nor an audit record.

From the authenticated workspace, open Add Product and save a new synthetic code. The browser's observed request was:

```http
POST http://127.0.0.1:56556/api/products
Content-Type: application/json

{"prodCode":"QA005","description":"Regression Test Product","unit":"pcs"}
```

The hosted-shaped disposable schema returned:

```json
{"error":"product_schema_unavailable","message":"Product changes are awaiting a database update. Contact the administrator."}
```

HTTP status was 503. A separate direct HTTP request with code `QA001` returned the same status and body. Catalog checks and SQL confirmed zero Product and audit rows for both failed attempts. The editor stayed open and showed its generic save failure. A previously migrated disposable schema and the rehearsed upgrade both returned 201 with an active Product, a `CREATED admin@example.test …` stamp and exactly one matching `ADD` audit event.

| Scenario | Before, hosted-shaped local fixture | After, rehearsed local upgrade |
| --- | --- | --- |
| Add Product dialog | Opens and validates required fields | Opens and validates required fields |
| Product submission | Same-origin JSON reaches Express | Same route and payload |
| API response | 503 `product_schema_unavailable` | 201 with active Product |
| Database insertion and audit | No Product or audit row | Product persisted with `CREATED` stamp and one `ADD` event |
| Product list | Dialog remains open with error | Success notification, dialog closes, matching row appears and survives browser refresh |

## Reviewed rollout plan

1. Confirm the active Vercel production commit, project/database target and effective PostgreSQL runtime role with the deployment owner. Inventory Product/Price History columns, triggers, row policies, dependency views, owners, grants (including column privileges and grant options), options, comments, and dependent objects. Verify the migration ledger with the DBA. The hosted shape does not implement the equivalent of the complete Product contract, irrespective of migration bookkeeping.
2. Rehearse against a fresh hosted schema clone. In one DBA-reviewed transaction, save the exact existing downstream view definitions and metadata. Drop those views with `RESTRICT` in reverse dependency order before running the body of [migration 20261129130000](../../../supabase/migrations/20261129130000_product_state_price_contract.sql). The observed graph includes direct views `v_saleline` and `v_report_product_master`, with `v_sales_summary` and then `v_sales_balance` downstream of `v_saleline`. The existing migration handles `product_active`, `v_active_product`, `v_product_current_price`, and `pricehist_active`. Execute the migration body under the outer transaction rather than allowing a nested script `COMMIT` to commit before view restoration.
3. Recreate the saved downstream views in dependency order and restore their metadata and ACLs. Verify definitions, privileges, Product capacity and unit rules, the Product-specific stamp trigger, exactly one audit writer and the original child guard. Roll back if any dependency, permission or definition differs. The disposable transaction passed with its view definitions, options and relation grants restored. Hosted metadata and existing-row validation remain release prerequisites. Do not mark a migration applied without DBA reconciliation of its exact target.
4. In isolated staging under the verified runtime role, recheck session and Product permissions, Product/Price History writes and row locks, audit inserts and sequence privileges, historical line totals, Reports and balance views, and missing/current/future prices. Keep public/browser grants separate from application runtime grants. No broader grants, audit bypass or Option B retirement change is part of the correction.
5. Obtain owner approval before any shared rollout. Afterward verify an authorized creation or an approved staging equivalent, the list refresh and audit event. If production already serves the matching backend, database alignment is sufficient. Redeployment depends on the verified backend revision and configuration.

## Regression results

`npm ci` exited 0. The following focused run exited 0 with **26 passed, 0 failed, 0 skipped**:

```bash
node --test --test-reporter=tap test/product-editor-form.test.js test/products-form.test.js \
  test/product-write.test.js test/product-state-form.test.js test/price-service.test.js \
  test/price-validation.test.js test/products.test.js
```

`npm test -- --test-reporter=tap` with a disposable smoke server exited 1 with **192 passed, 4 failed, 30 skipped**. All four failures were the same Workspace DOM harness errors recorded in [TST-05](../TST-05.md). The configured smoke checks passed. The alternate legacy Product fixture suites were not rerun with their original pre-migration runners. The fresh common-schema checks used real HTTP and PostgreSQL.

The local HTTP checks passed for Superadmin, Admin, and a standard User with `product.add`. An edit-only User received 403, anonymous creation received 401, and blocked and inactive accounts could not sign in. Duplicate code returned the application's existing 400 `product_conflict`. Invalid fields and malformed JSON returned 400, and an unapproved Origin returned 403. A disposable runtime without audit INSERT access returned 503 and left both tables unchanged. A Product without Price History listed a null price. A valid earlier tier yielded 13.75 and a future tier did not replace it. Product Master List was readable and a seeded historical sale of quantity two reconciled to 27.50 in Top Products. A live Sales-header creation remains subject to the separate Sales stamp finding in TST-05.

The browser Price History form saved 13.75 and refreshed the list. An edit-only User could open the list and had no visible Add Product button. The create, refresh and price checks completed with zero page script errors. The first Chromium harness attempt suppressed the normal Origin header. The recorded browser verification used normal Origin handling.

The Student Guide §3.4 derives current price from eligible effective-dated Price History and shows products without a current price. Product creation continued to accept master data alone. §2.5's historical price lookup and §2.3's status, stamp and retained links were preserved. [Student Guide](https://drive.google.com/file/d/1Se1YxqJ9RT1frhGuJz4zw34GlEwX8J6j/view)

The report and TST-05 cross-reference are the only repository changes. The migration plan was rehearsed locally. Shared Supabase, deployment settings and production records were left untouched.
