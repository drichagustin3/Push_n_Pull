# S4-TST-05 Full regression across Sprints 1–4

## 1. Task identification

[Issue #256](https://github.com/drichagustin3/Push_n_Pull/issues/256) · Assigned tester `@rickysanglay` · Branch `test/S4-TST-05-full-regression` · 2026-12-11 UTC. The issue had no comments. No existing matching task PR or branch was found during repository review.

## 2. Executive summary

**FAIL on the tested baseline.** The configured full run returned 192 passes, 4 failures and 30 skips. The four failures were in the Workspace DOM harness. The independent cross-module run reproduced a Sales creation failure on the tracked schema, which blocked the downstream payment and report workflow. The draft records these results for review.

## 3. Scope and acceptance criteria

Issue #256 requires module-by-module regression for Auth and User Management, Customers and Products, HR, Sales and Payments, and the seven Reports. Its two acceptance criteria are zero regressions across Sprints 1–4 and clean, recorded execution. The [Student Guide](https://drive.google.com/file/d/1Se1YxqJ9RT1frhGuJz4zw34GlEwX8J6j/view) provides the historical pricing and status rules (§§2.3, 2.5, 3.4), HR access expectations (§§3.5, 3.8), and Sales and Reports contracts (§§3.6–3.7).

## 4. Repository commit and environment

- Tested `origin/main` at `a1a8bda010e0abc3011a809d1207c699486b4443` from a separate checkout. The task branch starts at that SHA.
- Ubuntu 24.04.5 LTS, Node.js 24.22.2, PostgreSQL 17.12 on `127.0.0.1:56553`. A private Unix socket served suites that require it. The Chromium attempt used headless Chromium 158 through Playwright.
- Recent merges #288, #287 and #285 changed the README or Sprint documentation. #284 fixed Workspace startup, #283 and #281 integrated the audit viewer, #280 and #279 contained audit and payment evidence, #276 synchronized Reports rights, and #275 added Sales cases. [PR #286](https://github.com/drichagustin3/Push_n_Pull/pull/286) remained open at `149c2cf`. Its report suite, UI-04/UI-05 fixes and Workspace DOM shim were outside the tested main tree. No S4-TST-04 integration artifact was found in the fetched tree or PR history reviewed.

## 5. Test environment and setup

Ran `npm ci` in a separate checkout. Created a fresh PostgreSQL 17.12 cluster and a schema-only template from the tracked `supabase/schemas/public` business functions, tables and active views. Loaded DBA-03, DBA-04, the catalogue portion of DBA-05, DBA-06, S2 migrations 007/008, HR 010–013, Customer/Product/HR state and stamp migrations, the December 10 Customer fix, and Sales/Payments/Reports/audit migrations 014–017. Migration 018 is a data seed. The isolated tests used synthetic data and retained the production-shaped guards. PR #179 was excluded.

Each integration suite received a separate disposable clone or a reset clone under its expected database name. Tests performing fixture DDL used the isolated fixture owner. Several existing suites pass their fixture role to Express. Those runs verify application authorization. The Reports reader, Audit viewer and Sales runtime tests also exercised separate non-superuser roles with relation-level grants and local RLS bypass. Hosted grants and RLS remain outside this evidence. Password reset used the suite's local SMTP sink. The E2E run registered a local synthetic `qa.tester@hope.com`. The HR test used its documented account seeder and synthetic credentials. Shared account provisioning and hosted SMTP were unverified.

## 6. Sprint 1 results

Auth integration, User Management (12), and four configured login smoke cases passed. The password-reset suite passed all 11 tests, including restricted token persistence, expiry/reuse and SMTP failure handling. Superadmin passed nine tests, including actual registration/approval and the last-superadmin safeguard. Rights passed six tests with an isolated role-creation fault-injection case skipped. Workspace HTTP passed seven tests after seeding its employee reference. The full Workspace DOM harness still failed four tests.

## 7. Sprint 2 results

Customer state passed 11 tests. The migrated action-rights suite passed 15 checks across Customer, Product and Price History actions. The E2E staff account created Customer, Product and Price History rows over HTTP. Dedicated legacy listing and write fixtures reached schema-specific assertions recorded below. A rollback-only Product probe checked the restrictive guard, soft deletion and restoration, foreign keys, retained inactive history, stamps and audit events.

## 8. Sprint 3 results

Employee integration passed 12 tests. The HTTP HR matrix passed 17 tests, covering all 13 HR rights independently, salary and private-field filtering, employee-link restrictions, and authorization changes during pending work. The browser-enabled attempt stopped at login with HTTP 403 and is a distinct failure. The standalone Department and Job suites require DBA-02 seed rows in addition to their cluster names. HR matrix coverage for those actions comes from its independently seeded fixture.

## 9. Sprint 4 results

The four master/HR Reports passed six integration tests. The legacy analytics input-validation case passed, then fixture setup failed while retiring a Product with seven active dependents. Sales Lifecycle and Balances encountered the same dependency guard with four and five dependents respectively. Sales Details and Payments require the Option B function in their test preflights. Sales creation failed in the integrated workflow under the tracked stamp contract. Audit viewer passed eight tests using a restricted reader. Full seven-report reconciliation, browser PDF and stale-output evidence is available on [PR #286](https://github.com/drichagustin3/Push_n_Pull/blob/149c2cf7e32ff387c3583831b2c0e697ab966539/docs/testing/results/TST-03.md) and remains branch-only evidence.

## 10. Cross-module E2E results

Ran twice through Express and PostgreSQL. Registered a User (201), denied pending login (403), approved and assigned only the selected action rights (200 each), then logged in (200). The User created a Customer, Product and two effective-dated Price History rows (201 each). A synthetic active Employee provided the Seller FK. Posting a Sale for the earlier price date returned 503, with zero Sale rows and zero Sale audit rows after rollback. Line entry, historical Sales total, partial and full payment, zero balance, three report totals, revocation in that workflow, and final audit reconciliation were blocked. Live revocation and audit integrity were independently checked by passing suites.

Dependency chain: registration → approval and rights → active Customer/Employee, Product and Price History → Sales header and detail → Payments/Balance → sales-date report aggregates. Audit validation is part of the Sales write transaction. Its rejection prevented the remaining actions from taking place.

## 11. Role and permission matrix

| Role / scope | Observed evidence |
| --- | --- |
| Anonymous, pending, blocked, inactive, restricted | Auth and Superadmin suites exercised session and account gates. Pending E2E login returned 403. |
| Superadmin / Admin | Superadmin tests covered approval and protected role transitions. HR HTTP covered privileged fields and restore. Payments authorization remains incomplete on main. |
| Standard User with grants | Rights, action-rights and HR suites checked grants and revocation. E2E-01 used only the necessary action codes. Four master/HR report authorization cases were exercised in the Reports suite. |
| 36-right catalogue | HR suite checked 36 active codes and five groups; all 13 HR codes were compared against expected codes and exercised individually. Rights integration checked the canonical catalogue. The seven-by-seven report grant matrix is branch-only evidence on #286. |

## 12. Database integrity results

The Product probe verified P0001 on deletion with active child rows, foreign-key rejection for missing Product references, hard-delete protection, retained historical quantities/prices across an eligible soft delete and restore, and ADD/DELETE/RESTORE audit records. Separate Sales evidence confirmed atomic rollback. No retirement contract required by Issue #256 allows retirement with active dependents. The Guide requires history retention and eligible soft deletion/restoration. Option B extends eligibility and Sales Detail safeguards and is a deferred business decision.

## 13. Security and privacy results

The executed tests cover authorized and unauthorized HTTP access, blocked and restricted sessions, grant revocation, audit row restrictions, token hashes and expiry, and HR salary visibility. The HR matrix tested real HTTP responses in addition to role-driven interfaces. A separate browser login failure limited browser privacy evidence. Controlled fixtures exercised normal application security boundaries. Hosted identity, SMTP, browser cross-module navigation, and deployment configuration remain unverified.

## 14. Test commands and execution logs

```bash
npm ci
npm test -- --test-reporter=tap
node --test --test-reporter=tap test/workspace-form.test.js
# On a fresh disposable clone of the schema above:
PGHOST=127.0.0.1 PGPORT=56553 PGUSER=tst03_fixture \
  PGDATABASE=hopedb_reports_test REPORTS_INTEGRATION=1 \
  REPORTS_INTEGRATION_RUNTIME=tst03_runtime \
  node --test --test-reporter=tap test/reports-postgres.test.js
```

For the full run, a local Express server on port 56554 used a seeded synthetic admin. The command supplied its URL and generated credentials through the suite's `SMOKE_URL`, `SMOKE_EMAIL` and `SMOKE_PASSWORD` variables. The table below records each integration flag and database. Commands use the same `node --test --test-reporter=tap test/<suite>-postgres.test.js` pattern. Supply the local fixture password through `PGPASSWORD`. For E2E reproduction, seed a synthetic superadmin, register and approve a User, grant `customer.add`, `product.add`, `price.add`, `sale.add`, `saledetail.add`, `saledetail.view` and the three analytics rights. Create Customer `C0025`, Product `P0025` with prices 13.75 effective 2025-01-01 and 20.00 effective 2026-01-01, and an active Employee `E0025`. POST `{"custNo":"C0025","empNo":"E0025","salesDate":"2025-01-02"}` to `/api/sales` with the User session. Observed response was `503 sales_audit_unavailable`.

## 15. Test case results and requirement traceability

| ID | Sprint | Module and scenario | Relevant requirement and implementation | Expected | Actual / status | Existing evidence and missing coverage |
| --- | --- | --- | --- | --- | --- | --- |
| S1-01 | 1 | Auth, registration, approval, sessions and password reset | Issue Auth · `src/auth`, `src/registration`, `src/password-reset`, `src/users` | Only eligible accounts can authenticate; resets invalidate credentials and sessions | PASS in live Auth, Reset and Superadmin runs | Auth/reset/superadmin TAP; hosted SMTP not run |
| S1-02 | 1 | User Management, RBAC and Workspace | Issue Auth · `src/users`, `src/rbac`, `src/workspace`, `public/workspace.js` | Protect roles, enforce grants, update menu correctly | FAIL overall; RBAC and Workspace HTTP passed; four DOM failures | Users/Rights/Workspace suites; PR #286 DOM shim |
| S2-01 | 2 | Customer listing, search, mutations and relationships | Issue CRUD · `src/customers` and Customer state/stamp migrations | Preserve historical links and stamps | BLOCKED for full legacy suite; Customer state and action matrix passed | Customer state, listing, write and E2E evidence; original runner needed for legacy pre-migration fixtures |
| S2-02 | 2 | Product and Price History | Issue Products and Guide §§2.3, 2.5, 3.4 · `src/products`, migration 013 | Eligible delete/restore, historical links, correct effective dates | BLOCKED for full legacy suite; action matrix, E2E writes and SQL probe executed | Listing/write/price fixtures differ from common schema; original runner needed for full legacy chronology checks |
| S3-01 | 3 | Employee, Department, Job, Job History and salary | Issue HR · `src/employees`, `src/departments`, `src/jobs` | Correct CRUD and privacy for all rights | PASS for main HTTP Employee/HR matrix; browser and standalone fixture runs incomplete | Employee and HR Privacy TAP; browser 403 and standalone seed dependencies |
| S4-01 | 4 | Sales header/detail, Payments and Balances | Issue Sales · `src/sales`, `src/payments`, migrations 014–015 | Persist audited Sale, bill historically, reconcile partial/full balances | FAIL at Sales header; later E2E steps BLOCKED | E2E reproduced twice; several legacy suites require Option B |
| S4-02 | 4 | Seven Reports and audit | Issue Reports, Guide §3.7 · `src/reports`, `src/audit-log`, `public/reports.js` | Source rows, rights, exact revenue, current printable result | BLOCKED for full main-scope verification; four reports and audit passed | Reports and Audit TAP; legacy analytics failed at setup; #286 full matrix is unmerged |
| E2E-01 | 1–4 | Public signup through report revocation | Issue cross-module verification | Complete workflow and reconcile audit | FAIL · 503 at POST Sale, zero rows committed | See §§10 and 16 for reproduction and root cause |

### Execution matrix

Counts below come from Node's TAP summaries, including failing parent tests where applicable. Each row uses the latest applicable run. Failed fixture attempts remain visible.

| Suite | Database | Opt-in and overrides | Exit | Pass | Fail | Skip |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Full configured npm run | `hopedb_smoke_test` | Smoke variables | 1 | 192 | 4 | 30 |
| auth | `hopedb_auth_test` | `AUTH_INTEGRATION=1`; `AUTH_VERIFY_DBA04=1` | 0 | 1 | 0 | 0 |
| password-reset | `hopedb_auth_test` | `RESET_INTEGRATION=1` | 0 | 11 | 0 | 0 |
| superadmin | `hopedb_auth_test` | `SUPERADMIN_INTEGRATION=1` | 0 | 9 | 0 | 0 |
| users | `hopedb_auth_test` | `USERS_INTEGRATION=1` | 0 | 12 | 0 | 0 |
| rights | `hopedb_auth_test` | `RIGHTS_INTEGRATION=1` | 0 | 6 | 0 | 1 |
| workspace | `hopedb_auth_test` | `WORKSPACE_INTEGRATION=1` | 0 | 7 | 0 | 0 |
| customers | `hopedb_customer_test` | `CUSTOMERS_INTEGRATION=1`; `Unix socket` | 1 | 6 | 2 | 0 |
| customer-write | `hopedb_customer_test` | `CUSTOMER_WRITES_INTEGRATION=1`; `Unix socket` | 1 | 1 | 2 | 0 |
| customer-state | `hopedb_customer_test` | `CUSTOMER_STATES_INTEGRATION=1`; `CUSTOMER_STATES_MIGRATED=1` | 0 | 11 | 0 | 0 |
| products | `hopedb_product_test` | `PRODUCTS_INTEGRATION=1`; `Unix socket` | 1 | 9 | 2 | 0 |
| product-write | `hopedb_product_test` | `PRODUCT_WRITE_INTEGRATION=1`; `Unix socket` | 1 | 0 | 2 | 0 |
| price-history | `hopedb_product_test` | `PRICE_HISTORY_INTEGRATION=1`; `Unix socket` | 1 | 0 | 1 | 0 |
| action-rights | `hopedb_product_test` | `ACTION_RIGHTS_INTEGRATION=1`; `ACTION_RIGHTS_MIGRATED=1` | 0 | 15 | 0 | 0 |
| departments | `hope_department_test` | `DEPARTMENT_INTEGRATION=1` | 1 | 0 | 1 | 0 |
| jobs | `hope_job_test` | `JOB_INTEGRATION=1` | 1 | 0 | 1 | 0 |
| employees | `hopedb_hr_staff_test` | `EMPLOYEE_INTEGRATION=1` | 0 | 12 | 0 | 0 |
| hr-rbac-privacy | `hopedb_hr_privacy_test` | `HR_PRIVACY_INTEGRATION=1` | 0 | 17 | 0 | 0 |
| sales | `hopedb_sales_header_test` | `SALES_INTEGRATION=1`; `SALES_INTEGRATION_RUNTIME=tst03_runtime` | 1 | 4 | 1 | 0 |
| sales-details | `hopedb_sales_details_test` | `SALES_DETAILS_INTEGRATION=1` | 1 | 0 | 1 | 0 |
| sales-lifecycle | `hopedb_sales_lifecycle_test` | `SALES_LIFECYCLE_INTEGRATION=1`; `SALES_LIFECYCLE_RUNTIME=tst03_runtime` | 1 | 0 | 1 | 0 |
| payments | `hopedb_payments_test` | `PAYMENTS_INTEGRATION=1`; `PAYMENTS_INTEGRATION_RUNTIME=tst03_runtime` | 1 | 0 | 1 | 0 |
| balances | `hopedb_balances_test` | `BALANCES_INTEGRATION=1`; `BALANCES_RUNTIME=tst03_runtime` | 1 | 0 | 1 | 0 |
| reports | `hopedb_reports_test` | `REPORTS_INTEGRATION=1`; `REPORTS_INTEGRATION_RUNTIME=tst03_runtime` | 0 | 6 | 0 | 0 |
| sales-analytics | `hopedb_sales_analytics_test` | `SALES_ANALYTICS_INTEGRATION=1`; `SALES_ANALYTICS_RUNTIME=tst03_runtime` | 1 | 1 | 1 | 0 |
| audit-log | `hopedb_audit_viewer_test` | `AUDIT_LOG_INTEGRATION=1` | 0 | 8 | 0 | 0 |
| HR browser attempt | `hopedb_hr_privacy_test` | `HR_PRIVACY_INTEGRATION=1`, `HR_PRIVACY_PLAYWRIGHT` | 1 | 0 | 1 | 0 |

## 16. Bugs found and root causes

| ID | Severity and owner | Reproduction and diagnosis |
| --- | --- | --- |
| TST05-BUG-001 | High · Sales / DBA | On both fresh E2E runs, POST `/api/sales` returned 503 after valid authenticated writes to upstream modules. The tracked `sales_biu_stamp` calls `trg_set_stamp`, which emits `ADD` on INSERT. `src/sales/service.js` and `src/sales/header-contract.js` require a `CREATED` stamp and a matching `ADD` audit entry. A rollback-only insert returned the `ADD` stamp, and the failed API write left zero Sales and Sales audit rows. The branch needs an approved Sales stamp/schema alignment, including stamp width and dependent views. |
| TST05-HARNESS-001 | Test blocker · Workspace | Configured `npm test` failed four Workspace form checks with `Cannot read properties of undefined (reading 'getAttribute')`. The VM document does not supply the browser's `documentElement` API required by `public/workspace.js`. PR #286 already contains the shim. Workspace HTTP passed independently. |
| TST05-FIXTURE-001 | Fixture dependency · Sales / Payments / Reports | Sales Details and Payments failed their Option B function preflight. Sales Lifecycle, Balances and Analytics failed the fixture retirement update with P0001. The tracked guard is consistent with the Guide's explicit requirements. The failing assertions remain in place. |
| TST05-FIXTURE-002 | Fixture dependency · Customer / Product / HR | Legacy read assertions expected manually supplied `fixture hidden` stamps but active production-style stamp triggers generated actor stamps. Legacy write tests expected 503 before applying fixture migrations and then attempted column changes with views present. The Price History fixture attempted to create an existing Product trigger. Standalone HR tests require seed relationships such as Department `IT` and Job `PR1`. These outcomes do not establish CRUD regressions. |
| TST05-ENV-001 | Browser coverage blocker · HR | The Chromium adapter run returned HTTP 403 at browser login. The HTTP-only retry passed all 17 tests. Browser-specific cause remains unresolved. |

## 17. Fixes applied

No production or test code change. The Sales failure requires agreement on the database contract. The Workspace test fix is already under review in #286. Changes to the local fixture configuration preserved all repository assertions.

## 18. Revalidation results

Reproduced the Sales failure independently with two fresh E2E fixtures and a direct rollback-only stamp probe. Reran Auth, User Management, Customer state, Employee, audit viewer, HR HTTP and Workspace HTTP after correcting local prerequisites. The full run's four Workspace failures persist on the tested main baseline. No scripted smoke call or live regression used a shared service.

## 19. Skipped, blocked, or unexecuted tests

The configured full run skipped 30 conditional cases. Integration mains were invoked individually as listed, except Product State's legacy harness, whose pre-migration setup conflicts with the common fixture. Its required transition behavior was checked using the direct rollback-only Product probe. Rights fault injection requires its separate elevated disposable fixture. Payment concurrency and the complete audited workflow remain blocked. Report pagination, native print destination, full browser workflow and hosted behavior remain unverified on main. No repository CI workflow was found under `.github/workflows`.

## 20. Remaining risks and team dependencies

Sales/DBA owns the tracked Sales stamp alignment and should confirm the deployed contract before release. Reports/Workspace review of #286 controls whether its enhanced suite and DOM shim enter main. Existing Payments/Sales fixtures need an agreed fixture strategy that can execute required common-schema cases independently of optional Product retirement. Standalone HR and legacy Customer/Product verification need their original seed/upgrade runners. The synthetic Sales regression provides no evidence about hosted behavior.

## 21. Acceptance criteria verification

| Issue #256 acceptance criterion | Status | Evidence |
| --- | --- | --- |
| Zero Regressions Across Sprints 1–4 | FAIL | The Sales write contract failed on the tracked schema. Full cross-module and seven-report evidence remains incomplete on main. |
| Clean Suite Execution | FAIL | Configured npm execution exited 1 with four Workspace harness failures. Several opt-in suites have unmet schema or fixture prerequisites. |
| Documentation deliverable | PASS | This file records exact baseline, test outcomes and remaining work. |

## 22. Final verdict and merge recommendation

**FAIL. Keep the regression PR in draft.** Review the Sales stamp contract and pending Workspace fix, then rerun the failed and blocked cases on the resulting main baseline. Issue #256 remains open.

### Product creation follow-up

The [Add Product investigation](results/PRODUCT-CREATE-REGRESSION.md) found a read-only hosted schema mismatch and reproduced 503 on that schema shape. A dependency-aware rehearsal of the existing Product migration restored 201 and verified the stamp and audit. This is a separate rollout from the Sales stamp blocker. Authenticated production verification and Issue #256 acceptance remain pending.
