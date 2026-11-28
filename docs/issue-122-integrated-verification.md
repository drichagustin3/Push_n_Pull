# Issue #122 integrated acceptance evidence

## Inputs and scope

- Baseline `origin/main` at `6bdf6e49515ce44e8f8dc99aca68336491dec24e`.
- PR #153 seed and verification at `ecbd766`. Customer #154 at `833ad07` and #155 at `6f3a7c2`.
- Product application integration `fix/S2-product-module-integration` at `9c79e81`, recovered from #95â€“#98. Product DBA branch `fix/S2-DBA-product-state-price-contract` at `f7c3b07`.
- Department #111 at `4068f14` and Job #113 at `8b3cf41`. Job includes the Department tip. Each merges cleanly onto main. Combining HR with Product requires retaining both HR router imports alongside Product's error-handler import in `src/create-app.js`.
- Combined test-only commit `76fe79802fca944b8ec1cff4b6613c2da227c4ca` in a detached local worktree. No feature sources are included in PR #153.
- Windows, Node 26, PostgreSQL 18 on loopback, Edge via Playwright. All database writes were disposable. HR runners retain their branch snapshot fixtures. No acceptance claim is made for a deployed database.

## Commands and database prerequisites

Use a fresh disposable PostgreSQL instance with no prior verification databases. Set `PGHOST=127.0.0.1`, `PGPORT` and `PGUSER` for that instance. Supply `PGPASSWORD` privately if required. Install dependencies in the integration checkout.

```powershell
$repo = (Get-Location).Path
$integration = Join-Path $env:TEMP 'hope122-review'
git worktree add --detach $integration 76fe79802fca944b8ec1cff4b6613c2da227c4ca
npm.cmd --prefix $integration ci
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "$repo\scripts\verify-issue-122.ps1" -IntegrationRoot $integration -PostgresBin 'C:\Program Files\PostgreSQL\18\bin' -Disposable -IncludeHr
Push-Location $integration
npm.cmd test -- --test-reporter=tap
Pop-Location
```

The combined SHA is local. To reconstruct it from refs, start from main's SHA above, merge the three named Customer/verification PR heads, then the two Product branch heads, then the Job head. Resolve the single route-import conflict by keeping `productsRouter, productBodyError` plus both HR imports. Review each merge in the disposable worktree.

The runner completed with exit 0: migrated Customer 11/11, migrated nine-action matrix 15/15, seed 9/9, both HR suites and four Sales SQL notices. The runner applies DBA-02 to a source database, exports its schema without sample rows, then applies DBA-03, DBA-04, DBA-06, the S3-DBA-04 child guard, and the actual Customer and Product migrations to each fresh fixture database. DBA-05's approved roster is provisioned independently for the four-account verification. The separate Product upgrade test also replayed S2-DBA-01, S2-DBA-02 and S2-DBA-03 with their snapshot column prerequisites, then checked the current-price view and as-of RPC. Historical 009 is a verification script and is outside this migration sequence.

## Verification results

| Area | Expected | Observed | Result |
|---|---|---|---|
| Customer lifecycle on #153/#154/#155 | CRUD and audit agree after migration | 11/11 HTTP/PostgreSQL. CREATED, EDITED, DELETED, RESTORED and corresponding ADD, EDIT, DELETE, RESTORE events. Sales guard and rollback passed. Prior Edge Customer evidence from #155 covers role-specific lists, Cancel, and the full Delete/Restore lifecycle. | PASS locally |
| Customer, Product and price rights with actual migrations | Exact grant and revoked denial for nine actions | 15/15 HTTP/PostgreSQL. Asserted 201/200 granted and 403 revoked, cross-action denial, blocked actors, and privileged Restore. | PASS locally |
| Product and Price History browser and SQL | Product Add/Edit/Delete/Restore. Price Add/Edit/Delete. Future prices stay out of current price. | Edge passed. Price-add-only User saw no price Edit/Delete and was denied after revocation. PostgreSQL recorded Product ADD/EDIT/DELETE/RESTORE and price ADD/ADD/EDIT/DELETE/DELETE. | PASS locally |
| Product upgrade | Existing price and stamp survive and remain visible via both lookup paths | Imported legacy Product and price remained at 12.34 in the view and as-of RPC. | PASS locally |
| Department and Job | Run existing permission, audit, and lifecycle suites | Both PostgreSQL runners passed. Alex exercised all six writes and got 403 immediately after each revocation. Edge verified Admin inactive rows, STATUS/STAMP, and Restore availability. The User API omitted inactive rows and metadata. | PASS locally for tested routes and role views |
| Fixture personas | Seeded Admins and User and an approved DBA-05 Superadmin authenticate in the combined app | Lisa, David, Alex, and one approved roster identity signed in, implemented module access was checked, and Alex was blocked and unblocked through HTTP. The three privileged personas each received the 36-right/five-module navigation catalog. | PASS locally |
| Employee and Job History | Seven HR rights enforced by actual routes | #124â€“#129 remain open. Employee and Job History database work exists. Matching application routes were absent from the inspected branch heads. | BLOCKED |
| Sales | Seven rights, rejected missing/inactive references, atomic API writes, correct historical totals | Existing SQL probe establishes missing FK rejection and rollback at database scope. Workspace KPI evidence covers historical pricing. No matching Sales application routes or reviewed implementation refs found. | API BLOCKED |
| Reports | Seven rights, filters, reconciliation against Sales | No matching report routes or implementation refs found. | BLOCKED |
| Regression | No new failures | Combined default run reported 178 pass, 0 fail, 19 opt-in/platform skips. The baseline Product form assertion passes with the recovered renderer's fail-closed fallback and mounted action scripts. The opt-in Workspace root-landing assertion remains a recorded baseline failure. | Default PASS locally |

## Individual rights matrix

PASS below means the migrated HTTP suite verified granted and revoked requests. Customer and Product browser scenarios are separate evidence and do not imply every individual button was exercised under every grant. For Department and Job, the original HTTP suites cover wrong-right behavior, and a separate combined persona run verified grant and immediate revocation of all six writes. The remaining rights are catalogued, with no operation to test on the available refs.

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
| `emp.add` | HR | Employee action | Unavailable | â€” | â€” | BLOCKED |
| `emp.edit` | HR | Employee action | Unavailable | â€” | â€” | BLOCKED |
| `emp.delete` | HR | Employee action | Unavailable | â€” | â€” | BLOCKED |
| `jobhistory.view` | HR | Job History action | Unavailable | â€” | â€” | BLOCKED |
| `jobhistory.add` | HR | Job History action | Unavailable | â€” | â€” | BLOCKED |
| `jobhistory.edit` | HR | Job History action | Unavailable | â€” | â€” | BLOCKED |
| `jobhistory.delete` | HR | Job History action | Unavailable | â€” | â€” | BLOCKED |
| `sale.add` | Sales | Sale action | Unavailable | â€” | â€” | BLOCKED |
| `sale.edit` | Sales | Sale action | Unavailable | â€” | â€” | BLOCKED |
| `sale.delete` | Sales | Sale action | Unavailable | â€” | â€” | BLOCKED |
| `saledetail.view` | Sales | Sale detail action | Unavailable | â€” | â€” | BLOCKED |
| `saledetail.add` | Sales | Sale detail action | Unavailable | â€” | â€” | BLOCKED |
| `saledetail.edit` | Sales | Sale detail action | Unavailable | â€” | â€” | BLOCKED |
| `saledetail.delete` | Sales | Sale detail action | Unavailable | â€” | â€” | BLOCKED |
| `report.top_customers` | Reports | Top Customers | Unavailable | â€” | â€” | BLOCKED |
| `report.product_master` | Reports | Product Master List | Unavailable | â€” | â€” | BLOCKED |
| `report.top_products` | Reports | Top Products | Unavailable | â€” | â€” | BLOCKED |
| `report.active_emp` | Reports | Active Employees | Unavailable | â€” | â€” | BLOCKED |
| `report.all_emp` | Reports | All Employees | Unavailable | â€” | â€” | BLOCKED |
| `report.emp_job_history` | Reports | Employee Job History | Unavailable | â€” | â€” | BLOCKED |
| `report.top_sales` | Reports | Top Sales | Unavailable | â€” | â€” | BLOCKED |

## Rollout and remaining work

1. Review #154 and apply its migration on the approved target only after approval. Then review/merge #155 and smoke-test Customer in staging.
2. Review the Product DBA and application branches separately. Suggested titles: **Add the Product and Price History database contract** and **Integrate Sprint 2 Product and Price History**. Apply `20261129130000_product_state_price_contract.sql` after the Customer migration and the existing DBA prerequisites, then merge and deploy the Product application integration. Check on an approved schema clone first, including historical view dependencies, runtime SELECT/INSERT/UPDATE rights, audit writes, and Sales Detail/Price History table-lock permissions.
3. Review #111 before #113. Keep the Product body-error handling and both HR routers when the branches meet. Verify the HR snapshot-backed schema prerequisites in staging. Implement Employee #124â€“#126 with the current rights, then Job History #127â€“#129 with explicit history-view gating before exposing salary data.
4. Locate or assign Sprint 4 Sales and Reports implementations. Test Sales first with transactional writes, active-reference checks and known effective dates, then reconcile reports with the same date filters and fixtures.
5. Keep Issue #122 open. No shared migration, merge, or unreviewed deployment was performed.
