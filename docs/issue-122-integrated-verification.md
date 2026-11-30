# Issue #122 integrated acceptance evidence

## Inputs and scope

- Baseline `origin/main` at `6bdf6e49515ce44e8f8dc99aca68336491dec24e`.
- PR #153 seed and verification at `ecbd766`. Customer #154 at `833ad07` and #155 at `6f3a7c2`.
- Product application integration `fix/S2-product-module-integration` at `9c79e81`, recovered from #95–#98. Product DBA branch `fix/S2-DBA-product-state-price-contract` at `f7c3b07`.
- Department #111 at `4068f14` and Job #113 at `8b3cf41`. Job includes the Department tip. Each merges cleanly onto main. Combining HR with Product requires retaining both HR router imports alongside Product's error-handler import in `src/create-app.js`.
- Original detached integration commit `76fe79802fca944b8ec1cff4b6613c2da227c4ca` is preserved. The Sprint 3 combined test-only commit is `cb781df82fdf0c55bce8b20ac0ca9e4658196e9d`. See the [Sprint 3 handoff](s3-hr-scope-and-publication.md) for refs and fixture prerequisites.
- Windows, Node 26, PostgreSQL 18 on loopback, Edge via Playwright. All database writes were disposable. HR runners retain their branch snapshot fixtures. No acceptance claim is made for a deployed database.

## Commands and database prerequisites

Use a fresh disposable PostgreSQL instance with no prior verification databases. Set `PGHOST=127.0.0.1`, `PGPORT` and `PGUSER` for that instance. Supply `PGPASSWORD` privately if required. Install dependencies in the integration checkout.

```powershell
$repo = (Get-Location).Path
$integration = Join-Path $env:TEMP 'hope122-review'
git worktree add --detach $integration cb781df82fdf0c55bce8b20ac0ca9e4658196e9d
npm.cmd --prefix $integration ci
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "$repo\scripts\verify-issue-122.ps1" -IntegrationRoot $integration -PostgresBin 'C:\Program Files\PostgreSQL\18\bin' -Disposable -IncludeHr -HrDatabase hopedb_hr_review_test
Push-Location $integration
npm.cmd test -- --test-reporter=tap
Pop-Location
```

The combined SHAs are local. Recreate the original tree from main by merging the three named Customer/verification PR heads, the Product branch heads and the Job head. In the route-import conflict, retain the Product router and body-error handler and both HR imports. Recreate the Sprint 3 tree by merging the final HR application and DBA tips into the original combined tree. Provision a fresh database before using `-HrDatabase`. The existing `-IncludeHr` switch runs Department and Job.

The runner completed with exit 0: migrated Customer 11/11, migrated nine-action matrix 15/15, seed 9/9, Department and Job both passing, Employee and Job History 8/8, and four Sales SQL probe checks. The runner applies DBA-02 to a source database, exports its schema without sample rows, then applies DBA-03, DBA-04, DBA-06, the S3-DBA-04 child guard, and the actual Customer and Product migrations to each fresh fixture database. DBA-05's approved roster is provisioned independently for the four-account verification. The separate Product upgrade test also replayed S2-DBA-01, S2-DBA-02 and S2-DBA-03 with their snapshot column prerequisites, then checked the current-price view and as-of RPC. Historical 009 is a verification script and is outside this migration sequence.

## Verification results

| Area | Expected | Observed | Result |
|---|---|---|---|
| Customer lifecycle on #153/#154/#155 | CRUD and audit agree after migration | 11/11 HTTP/PostgreSQL. CREATED, EDITED, DELETED, RESTORED and corresponding ADD, EDIT, DELETE, RESTORE events. Sales guard and rollback passed. Prior Edge Customer evidence from #155 covers role-specific lists, Cancel, and the full Delete/Restore lifecycle. | PASS locally |
| Customer, Product and price rights with actual migrations | Exact grant and revoked denial for nine actions | 15/15 HTTP/PostgreSQL. Asserted 201/200 granted and 403 revoked, cross-action denial, blocked actors, and privileged Restore. | PASS locally |
| Product and Price History browser and SQL | Product Add/Edit/Delete/Restore. Price Add/Edit/Delete. Future prices stay out of current price. | Edge passed. Price-add-only User saw no price Edit/Delete and was denied after revocation. PostgreSQL recorded Product ADD/EDIT/DELETE/RESTORE and price ADD/ADD/EDIT/DELETE/DELETE. | PASS locally |
| Product upgrade | Existing price and stamp survive and remain visible via both lookup paths | Imported legacy Product and price remained at 12.34 in the view and as-of RPC. | PASS locally |
| Department and Job | Run existing permission, audit, and lifecycle suites | Both PostgreSQL runners passed. Alex exercised all six writes and got 403 immediately after each revocation. Edge verified Admin inactive rows, STATUS/STAMP, and Restore availability. The User API omitted inactive rows and metadata. | PASS locally for tested routes and role views |
| Fixture personas | Seeded Admins and User and an approved DBA-05 Superadmin authenticate in the combined app | Lisa, David, Alex, and one approved roster identity signed in, implemented module access was checked, and Alex was blocked and unblocked through HTTP. The three privileged personas each received the 36-right/five-module navigation catalog. | PASS locally |
| Employee and Job History | Seven additional HR rights enforced by actual routes | 8/8 opt-in HTTP/PostgreSQL tests. Edge exercised both role views, Add/Edit, Delete/Restore and the Job History timeline. PostgreSQL confirmed restored Employee and Job History rows. | PASS locally |
| Sales | Seven rights, rejected missing/inactive references, atomic API writes, correct historical totals | Existing SQL probe establishes missing FK rejection and rollback at database scope. Workspace KPI evidence covers historical pricing. No matching Sales application routes or reviewed implementation refs found. | API BLOCKED |
| Reports | Seven rights, filters, reconciliation against Sales | No matching report routes or implementation refs found. | BLOCKED |
| Regression | No new failures | Sprint 3 combined default run reported 178 pass, 0 fail, 20 opt-in/platform skips. The added skip is the separately passing Employee and Job History suite. The recovered Product renderer passes the original form assertion. The opt-in Workspace root-landing assertion remains a recorded baseline failure. | Default PASS locally |

## Individual rights matrix

PASS means an HTTP test verified a granted action and a denied request after revocation. Combined coverage is **22/36** (Customer 3/3, Product 6/6, Human Resources 13/13, Sales 0/7 and Reports 0/7). Browser scenarios cover representative role views and lifecycle flows.

| Right code | Module | UI action | API route | Granted result | Revoked result | Status |
|---|---|---|---|---|---|---|
| `customer.add` | Customer | Add Customer | POST /api/customers | 201 | 403 after revocation | PASS |
| `customer.edit` | Customer | Edit | PUT /api/customers/:custNo | 200 | 403 after revocation | PASS |
| `customer.delete` | Customer | Delete | DELETE /api/customers/:custNo | 200 | 403 after revocation | PASS |
| `product.add` | Product | Add Product | POST /api/products | 201 | 403 after revocation | PASS |
| `product.edit` | Product | Edit | PUT /api/products/:prodCode | 200 | 403 after revocation | PASS |
| `product.delete` | Product | Delete | DELETE /api/products/:prodCode | 200 | 403 after revocation | PASS |
| `price.add` | Product | Add price | POST /api/products/:prodCode/prices | 201 | 403 after revocation | PASS |
| `price.edit` | Product | Edit price | PUT /api/products/:prodCode/prices/:effDate | 200 | 403 after revocation | PASS |
| `price.delete` | Product | Delete price | DELETE /api/products/:prodCode/prices/:effDate | 200 | 403 after revocation | PASS |
| `dept.add` | HR | Add Department | POST /api/hr/departments | 201 | 403 after revocation | API PASS; role views checked in Edge |
| `dept.edit` | HR | Edit Department | PUT /api/hr/departments/:deptCode | 200 | 403 after revocation | API PASS; role views checked in Edge |
| `dept.delete` | HR | Delete Department | DELETE /api/hr/departments/:deptCode | 200 | 403 after revocation | API PASS; role views checked in Edge |
| `job.add` | HR | Add Job | POST /api/hr/jobs | 201 | 403 after revocation | API PASS; role views checked in Edge |
| `job.edit` | HR | Edit Job | PUT /api/hr/jobs/:jobCode | 200 | 403 after revocation | API PASS; role views checked in Edge |
| `job.delete` | HR | Delete Job | DELETE /api/hr/jobs/:jobCode | 200 | 403 after revocation | API PASS; role views checked in Edge |
| `emp.add` | HR | Add Employee | POST /api/hr/employees | 201 | 403 after revocation | PASS |
| `emp.edit` | HR | Edit Employee | PUT /api/hr/employees/:empNo | 200 | 403 after revocation | PASS |
| `emp.delete` | HR | Delete Employee | DELETE /api/hr/employees/:empNo | 200 | 403 after revocation | PASS |
| `jobhistory.view` | HR | View Timeline | GET /api/hr/employees/:empNo/history | 200 | 403 after revocation | PASS |
| `jobhistory.add` | HR | Add History | POST /api/hr/employees/:empNo/history | 201 | 403 after revocation | PASS |
| `jobhistory.edit` | HR | Edit History | PUT /api/hr/employees/:empNo/history/:jobCode/:effDate | 200 | 403 after revocation | PASS |
| `jobhistory.delete` | HR | Delete History | DELETE /api/hr/employees/:empNo/history/:jobCode/:effDate | 200 | 403 after revocation | PASS |
| `sale.add` | Sales | Sale action | Unavailable | — | — | BLOCKED |
| `sale.edit` | Sales | Sale action | Unavailable | — | — | BLOCKED |
| `sale.delete` | Sales | Sale action | Unavailable | — | — | BLOCKED |
| `saledetail.view` | Sales | Sale detail action | Unavailable | — | — | BLOCKED |
| `saledetail.add` | Sales | Sale detail action | Unavailable | — | — | BLOCKED |
| `saledetail.edit` | Sales | Sale detail action | Unavailable | — | — | BLOCKED |
| `saledetail.delete` | Sales | Sale detail action | Unavailable | — | — | BLOCKED |
| `report.top_customers` | Reports | Top Customers | Unavailable | — | — | BLOCKED |
| `report.product_master` | Reports | Product Master List | Unavailable | — | — | BLOCKED |
| `report.top_products` | Reports | Top Products | Unavailable | — | — | BLOCKED |
| `report.active_emp` | Reports | Active Employees | Unavailable | — | — | BLOCKED |
| `report.all_emp` | Reports | All Employees | Unavailable | — | — | BLOCKED |
| `report.emp_job_history` | Reports | Employee Job History | Unavailable | — | — | BLOCKED |
| `report.top_sales` | Reports | Top Sales | Unavailable | — | — | BLOCKED |

## Scoped S3-DEV-04 follow-up

Employee Create/Edit at `9585fe699bf99f5418a1dd925984fe2d03b0fc37`, based on PR #156 at `f6af48a`, independently reverified `emp.add` and `emp.edit` using the separate HR DBA migration at `b048c49`. Granted POST and PUT returned 201 and 200. Both returned 403 immediately after revocation. These two rights bring the original 15-right tranche to 17/36. The earlier 22/36 reports the broader detached checkout identified above.

- Default regression: `npm.cmd test -- --test-reporter=tap` reported 149 passed, zero failed, and 14 skipped.
- Live Employee suite: set `EMPLOYEE_INTEGRATION=1` and run `node --test --test-reporter=tap test/employees-postgres.test.js` with a freshly cloned, empty `hopedb_hr_*_test` database prepared using the [disposable HR instructions](s3-hr-scope-and-publication.md#disposable-hr-verification). The actual HR migration was applied locally and 5/5 passed. Joint profile and audit rollback, concurrent duplicates, blocked accounts, and role-specific masking were checked.
- Edge verified Admin create and edit with both stamps, separation date validation, active status after separation, and Alex's controls and API denials after grant changes. Department and Job PostgreSQL runners also passed independently.

## Scoped S3-DEV-05 follow-up

Employee Delete/Restore at `eb8c0527dfffe6463108ca0bc6fe8f942181917c` is based on PR #157 at `9585fe6`. The granted `emp.delete` request returned 200 and returned 403 after revocation. Restore returned 200 for Admin and Superadmin and 403 for a standard User with `emp.delete`. This advances the scoped 17-right sequence to 18/36. The broader detached checkout above retains its original 22/36 result.

- Default regression: `npm.cmd test -- --test-reporter=tap` reported 149 passed, zero failed, and 14 skipped. Both Department and Job PostgreSQL runners passed.
- The live Employee suite passed 7/7 with `EMPLOYEE_INTEGRATION=1` on fresh local PostgreSQL after applying HR migrations 010 through 013 and the separate HR contract at `b048c49`. The original `database/verify/verify_hr_referential_integrity.sql` passed all nine checks on the disposable fixture.
- PostgreSQL verified that profile data and separation dates survive both transitions, linked Job History and Sales rows stay intact, inactive Job and Department references each prevent restore, concurrent attempts commit once, and a failed audit insert rolls back the state. Row stamps are `DELETED` and `RESTORED` under the reviewed migration. Audit actions are `DELETE` and `RESTORE`. Issue #127 specifies an `EDITED` row stamp on restore, which remains a contract question for DBA review.
- Edge verified Admin cancellation, Delete, shaded Inactive rows and counts, Restore, and separation preservation. Alex could Delete with a grant, was denied Restore, and received 403 on direct Delete after revocation.

## Scoped S3-DEV-06 follow-up

Job History at `21b6261f670a0b36f28020c58489c4bca1178afa`, based on PR #158 at `eb8c052`, independently verified the four canonical rights. Grants returned View 200, Add 201, Edit 200 and Delete 200. Revoking each right returned 403. The View checks also verified that unauthorized responses and workspace HTML omit salary, that a write-only User cannot read history, and that a User with View sees active rows without privileged metadata. Restore remains privileged and does not add a right. The scoped sequence reaches **22/36**, including **13/13 HR rights**.

- Default regression reported 149 passed, zero failed and 14 skipped. The opt-in Employee suite passed 11/11 on a fresh clone of the ordered HR migration fixture. The original DBA script passed all nine checks. Department and Job PostgreSQL suites both passed. Opt-in Auth, User Management and Rights passed 20/20 after loading the required synthetic Employee fixture.
- PostgreSQL verified keyed chronological history, the active effective-date constraint, active lookup row locking, duplicate-safe transactions, preserved references, and rollback when audit writing fails. Job History restores use the `EDITED` row stamp and the `RESTORE` audit action under migration `b048c49`.
- Edge verified Admin Add/Edit/Delete/Restore, promotion/transfer, active lookup selections and Cancel. Alex exercised all four rights with grants, received 403 after each revocation, and was denied Restore.

## Scoped S3-DEV-07 follow-up

Employee Profile and Job Timeline at `39f649c42c381889c930c5b58212a40e86bbfcf5` is based on PR #159 at `21b6261`. The latest disposable integration checkout is `a3c1641c922ccbb61a767847ea076f883e0e674f`, formed by merging the S3-DEV-07 tip and the separate HR DBA branch into the original `76fe798` integration tree. The previous integrated results remain recorded above.

- The latest checkout reconfirmed **22/36** rights (Customer 3/3, Product 6/6, HR 13/13, Sales 0/7 and Reports 0/7). The extended runner exited 0, with Customer 11/11, Customer/Product matrix 15/15, seed 9/9, Department and Job both passing, and Employee/Job History 12/12. A separate run checked all six Department and Job writes with a grant and immediately after revocation.
- Default regression reported 149 passed, zero failed and 14 skipped on the feature branch, and 178 passed, zero failed and 20 skipped on the combined checkout. The standalone Employee integration passed 12/12, Auth/User Management/Rights passed 20/20, and the merged DBA integrity script passed 9/9.
- Profile data requires HR access and follows directory visibility. Timeline and salary still require `jobhistory.view`. Edge verified Admin and Alex views, historical ordering and future assignments, inherited mutation refresh, empty and restricted profiles, and protected data removal after revoked View and logout with browser Back. The new profile contributes evidence for existing rights.

## Scoped S3-DEV-08 follow-up

The final detached integration checkout is `3e1cdf48ad0ecb12b9315bdb267d06080063b99d`, with S3-DEV-08 `b4518c8` stacked on PR #160 at `39f649c`. The local count remains **22/36** (Customer 3/3, Product 6/6, HR 13/13, Sales 0/7 and Reports 0/7).

- The extended runner exited 0 on the actual migrated fixture. Customer 11/11, Customer/Product matrix 15/15, seed 9/9, Department and Job passed, Employee/Profile 12/12, and the final HR rights matrix 17/17 with Edge. The matrix independently confirmed all 13 HR grants, 403 after revocation, controls, salary isolation, and unchanged HR data and audit records on denial.
- Default regression was 149 passed, 0 failed, 15 skipped on the feature branch and 178 passed, 0 failed, 21 skipped on the combined checkout. Standalone opt-in Auth/User/Rights passed 20/20, and the original DBA SQL passed 9/9. The Workspace root assertion at line 86 reproduced on both parent and final combined checkouts.
- The release requires review and integration of the stacked PRs, the separate HR migration, and direct Data API role and grant verification on the approved shared target. The [final HR security evidence](s3-dev-08-hr-security-verification.md) contains the route and role matrices, reproduction commands, skip disposition and rollout prerequisites.

## Final system audit follow-up

The final application and DBA integration checkout is `6630810f477e3230912fb0e827578459088975a2`. The final local count is **22/36**. Customer 3/3, Product 6/6 and HR 13/13 passed granted and revoked API tests. Edge checked the corresponding 22 controls across the final local suites. Sales and Reports remain 0/14 and require application implementations before Issue #122 can close.

- The final combined default run with Git for Windows OpenSSL reported 179 passed, zero failed and 20 skipped. Live Workspace passes after `837256e` updated the stale landing-route assertion. The existing authenticated `/account` and permission checks still run. The main Product form baseline failed its prior assertion and passes with reviewed recovery branch `9c79e81`.
- The new `-IncludeUpgrade` runner option adds an actual migration upgrade rehearsal with representative accounts, permissions, transactions, historical prices, HR records, audit rows, trusted view grants and foreign keys. It also checks the separate lookup and Customer/Product browser-role grant restrictions. This fixture uses the ordered migrations with pre-contract snapshot prerequisites.
- The latest verification supersedes the older Workspace blocker on the integration checkout. It remains reproducible on pre-fix branches. The remaining blockers include unmerged app and DBA changes, hosted grant/RLS verification including Sales, release approval, and Sales/Reports application acceptance.

| Issue #122 acceptance | Local evidence | Shared status |
|---|---|---|
| Lisa, David, Alex and approved Superadmin seeded or onboarded with bcrypt | PASS. Seed 9/9 and real sign-in via the HR matrix. | Requires target approval and smoke test |
| Alex Active and Blocked behavior, role hierarchy and peer Admin restrictions | PASS. Auth/User Management and HR privacy suites. | Requires target smoke test |
| Five-module catalogue and exact action gating | Catalogue PASS 36/36. Application PASS 22/36. | Staged integration and 14 unimplemented rights remain |
| Admin/Superadmin status and stamp, shaded inactive rows, restore and mutation audit | Verified locally on the available implementations. Employee restore label discrepancy remains documented. | App and DBA integration pending |
| Standard User active-only views and metadata restrictions | PASS on available HTTP and Edge screens. | App and DBA integration pending |
| Missing and inactive Sales references, rollback, line/report reconciliation | Missing FK and rollback probes pass at SQL level. Inactive-reference API, Sales workflow and reconciliation remain blocked by missing application routes. | Open |

See the [final findings, reproduction details, and staged rollout plan](final-system-audit.md).

## Rollout and remaining work

1. Review #154 and apply its migration on the approved target only after approval. Then review/merge #155 and smoke-test Customer in staging.
2. Review the Product DBA and application branches separately. Suggested titles: **Add the Product and Price History database contract** and **Integrate Sprint 2 Product and Price History**. Apply `20261129130000_product_state_price_contract.sql` after the Customer migration and the existing DBA prerequisites, then merge and deploy the Product application integration. Check on an approved schema clone first, including historical view dependencies, runtime SELECT/INSERT/UPDATE rights, audit writes, and Sales Detail/Price History table-lock permissions.
3. Review #111 before #113, the separate HR DBA migration, then the Employee and Job History stack (#124 through #129). Verify the snapshot-backed schema prerequisites and the trusted application role's access in staging before releasing the HR routes.
4. Locate or assign Sprint 4 Sales and Reports implementations. Test Sales first with transactional writes, active-reference checks and known effective dates, then reconcile reports with the same date filters and fixtures.
5. Keep Issue #122 open. No shared migration, merge, or unreviewed deployment was performed.
