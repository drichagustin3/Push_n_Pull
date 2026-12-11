# S4-TST-03 — Reports Testing Results


**Current result.** [Final Student Guide scope alignment](#14-final-student-guide-scope-alignment) records the latest common-schema rerun and merge-readiness assessment. Sections 8 through 13 retain earlier execution evidence.

## 1. Objective

Verify the seven reports in [Issue #254](https://github.com/drichagustin3/Push_n_Pull/issues/254) against disposable PostgreSQL data and reproduce the reconciliation in [Student Guide §3.7, Figures 28–34 and “Try It”](https://drive.google.com/file/d/1Se1YxqJ9RT1frhGuJz4zw34GlEwX8J6j/view). Compare the active-sales total independently with all three complete rankings and verify the workspace print controls.

Issue #254 had no comments or linked development entries. Related implementation and coverage were reviewed in [#184](https://github.com/drichagustin3/Push_n_Pull/issues/184), [#185](https://github.com/drichagustin3/Push_n_Pull/issues/185), [PR #193](https://github.com/drichagustin3/Push_n_Pull/pull/193), [PR #194](https://github.com/drichagustin3/Push_n_Pull/pull/194), [PR #233](https://github.com/drichagustin3/Push_n_Pull/pull/233), and the [workspace permissions fix](https://github.com/drichagustin3/Push_n_Pull/pull/276). No matching task branch or PR existed when the worktree was created. The existing integration suites cover the four master/HR reports and three analytics endpoints separately. The existing UI suite covers tab selection by rights and request URL construction. The new suite adds one seven-report matrix, an independent source total, calendar transitions, error-state checks and actual browser printing.

## 2. Environment

| Item | Value |
| --- | --- |
| Execution date | 2026-12-11, Asia/Manila |
| OS | Windows 11 Home Single Language, build 26200 |
| Node.js | v26.13.1 |
| PostgreSQL | 17.12 x86-64, local disposable cluster at `127.0.0.1:56543` |
| Browser | Microsoft Edge 158.0.4370.61, headless Chromium through Playwright |
| Task branch | `test/S4-TST-03-reports-verification` |
| Tested production code and fetched `origin/main` | `7fafe839c0c349b9ab8f813ce765fc1251c4abb0` before and after verification |
| Local `main` ref at start | `3157a9965756d8cd5d9c0a860968757ae7325de2` |

The task used a separate worktree. The new live suite checks loopback host and port, database name, ownership, non-superuser fixture and runtime identities, empty fixture tables, the two report views, seven enabled triggers and the canonical rights catalogue before inserting data. It holds an advisory lock against concurrent fixture runs. Three fresh databases used schema-only snapshots from the prior local Reports integration rehearsal, the real RBAC catalogue, and the applicable tracked HR, Sales, Payments, Reports, audit and customer migrations. The legacy analytics fixture used its original retirement-compatible schema on its final run. The runtime role had local `BYPASSRLS` with explicit relation grants to mirror server-side access. The cluster contained synthetic data only and was stopped after testing.

## 3. Scope

The suite calls the seven production HTTP routes through the Express app with PostgreSQL-backed sessions. It checks status, cache control, exact response and row shapes, title, generation time and actor, record count, ordering and data visibility. Fixtures use six products, eight price rows, four employees, three jobs, two departments, four job-history records, three customers, twelve sale headers, fifteen detail rows and twenty disposable actors. The fixture includes historical pricing changes, a future and deleted price, a missing price, retired master records, deleted sales and details, and an active sale with only deleted details. Financial checks use PostgreSQL `NUMERIC` and exact four-place integer comparisons.

## 4. Test Matrix

| ID | Report | Scenario and expected result | Observed | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| DB-01 | Product Master List | Ordered active codes, descriptions and units, current eligible price or null | Five rows. Widget at 20.00, unpriced item null, retired product excluded | PASS | `DB-01` |
| DB-02 | Active Employees | Active, non-separated employees and current assignments, with private fields omitted | Two rows. Lead/Engineering and an unassigned employee with null assignment | PASS | `DB-02` |
| DB-03 | All Employees | Ordered roster with employment status and role-scoped record status | Three rows for the grantee and four for both privileged roles, including the inactive record | PASS | `DB-03` |
| DB-04 | Employee Job History | Correct subject, chronological job/department/salary changes and linked access | Two active transitions for the linked grantee and three including the archived row for Admin. Wrong link or missing grant returned 403, missing subject returned 404 | PASS | `DB-04` |
| DB-05 | Top Customers | Revenue by customer, ranked by amount | Initech 510.00, Acme 234.50, Globe 140.00 | PASS | `DB-05`, FIN tie case |
| DB-06 | Top Products | Quantity and sale-date revenue ranked by amount | Widget 30 at 412.50 ranks ahead of Wire 50 at 235.00, followed by 140.00 and 97.00 | PASS | `DB-06`, legacy analytics tie case |
| DB-07 | Top Sales | Active transactions and amounts, zero-line totals included | T-003 510.00, T-001 234.50, T-002 140.00, T-004 0.00 | PASS | `DB-07`, FIN tie case |
| NEG | All seven | Reject unsupported parameters and invalid analytic ranges | 400 validation errors and 409 for missing historical pricing | PASS | `NEG`, `DB-04` |
| FIN | Analytics | Full ranking sums and grand totals equal independent source totals | Eight exact matches, including fractional cents | PASS | `FIN` cases |
| RBAC | All seven | Apply each grant, account state and session restriction independently | All 49 grantee/report combinations and live revocations matched | PASS | `RBAC` |
| UI-01–03 | Reports workspace | Trigger print, show PDF instructions, hide controls, and clear successful empty results | Handler, visible tabs, empty state and print style assertions passed | PASS | `UI-01`–`UI-03` |
| UI-04 | Reports workspace | Clear previous metadata and totals and disable printing after a failure | Original TODO reproduced stale data. Remediated test verifies all fields clear, print is blocked, and retry restores output | PASS | `UI-04`, `UI-06`, section 13 |
| UI-05 | Reports workspace | Clear previous rows on filtered tab selection | Original TODO reproduced stale rows. Remediated test verifies a clean pending sheet and disabled printing | PASS | `UI-05`, `UI-08`, section 13 |
| BROWSER | Top Customers | Render report data and hide interactive controls in real print media | Edge produced the expected content. The original findings and corrected pagination appear in §13 | PASS | Playwright and extracted PDF |
| Native dialog | Reports workspace | Physically open print preview and select Save as PDF | Playwright exercised browser print rendering and file generation through Chromium | NOT EXECUTED | Native preview and destination selection remain manual |

## 5. Filtering and Top N

- Each analytics report passed single-day, inclusive first/last day, multi-day, empty, leap-day, month transition and year transition cases. Missing either date or both, malformed and impossible dates, reversed dates, duplicate dates and extra keys returned 400.
- Each analytics report passed omitted Top N, 1, exact result count, one above the count and the 32-bit maximum `2147483647`. Zero, negative, decimal, text, empty, scientific notation, overflow, duplicated and bracketed Top N returned 400. All four other reports returned 400 for analytics or unknown query keys. Job History required an employee path identifier.
- At Top N = 1 for the Guide range, visible subtotals were 510.00, 412.50 and 510.00 for Top Customers, Top Products and Top Sales respectively. Their full `grandTotalSales` stayed 884.50. An active line without an eligible price returned 409 on each analytics endpoint.

## 6. Financial Reconciliation

A is a separate PostgreSQL sum over active source headers and details. A correlated maximum effective date selects each eligible source price independently of the production queries, price helper and views. B, C and D are exact sums of every full ranking row. Each reported grand total also matched A. The Guide product ordering agrees with the implementation's revenue-first rule. The Guide example lists three revenue-bearing sales. Our fixture includes a fourth active header with zero active lines and tests its 0.00 row separately.

| Date range, inclusive | A · source | B · customers | C · products | D · sales | Status |
| --- | ---: | ---: | ---: | ---: | --- |
| 2026-10-01 to 2026-10-08 | 884.5000 | 884.50 | 884.50 | 884.50 | PASS |
| 2026-10-01 | 234.5000 | 234.50 | 234.50 | 234.50 | PASS |
| 2026-10-08 | 510.0000 | 510.00 | 510.00 | 510.00 | PASS |
| 2026-09-30 to 2026-10-09 | 932.0000 | 932.00 | 932.00 | 932.00 | PASS |
| 2023-12-31 to 2024-01-01 | 0.0100 | 0.01 | 0.01 | 0.01 | PASS |
| 2024-02-29 | 0.0125 | 0.0125 | 0.0125 | 0.0125 | PASS |
| 2024-02-29 to 2024-03-01 | 0.0200 | 0.02 | 0.02 | 0.02 | PASS |
| 2025-01-01 | 0 | 0.00 | 0.00 | 0.00 | PASS |

For the Guide range the source calculation is `(10 × 13.75 + 2 × 48.50) + (10 × 14.00) + (20 × 13.75 + 50 × 4.70) + 0 = 884.50`. The year transition preserves two distinct 0.005 transactions and customers before aggregating to 0.01.

## 7. Authorization Results

| Canonical right | Admin / Superadmin | Exact grantee | Other rights / no report right | Revoked | Anonymous |
| --- | --- | --- | --- | --- | --- |
| `report.product_master` | 200 | 200 | 403 | 403 | 401 |
| `report.active_emp` | 200 | 200 | 403 | 403 | 401 |
| `report.all_emp` | 200 | 200 | 403 | 403 | 401 |
| `report.emp_job_history` | 200 | 200 with `jobhistory.view` and matching employee link | 403 | 403 | 401 |
| `report.top_customers` | 200 | 200 | 403 | 403 | 401 |
| `report.top_products` | 200 | 200 | 403 | 403 | 401 |
| `report.top_sales` | 200 | 200 | 403 | 403 | 401 |

For each endpoint a previously signed-in blocked actor returned 403, then 401 when reusing the invalidated session. Password-setup-only sessions returned 403. Permission revocation took effect on the current session and restoring the grant restored access. Job History also denied a report-only grant, an HR-only grant, an unlinked user and the linked user's request for a different employee.

## 8. Print and PDF Results

- **JavaScript handlers** — Both real buttons called the default `window.print()` path. Save as PDF set the browser-destination instructions. The VM tests captured the currently rendered sheet. Playwright repeated the clicks using a print spy in the authenticated workspace.
- **Print CSS** — Edge print media hid the report filters, tabs, action buttons and workspace sidebar/header. The report title, record count, generator, row, row amount (510.00) and full total (884.50) remained visible.
- **Actual browser-generated file** — Playwright `page.pdf()` wrote a 29,206-byte PDF. PyMuPDF extracted the report data and confirmed the controls and excluded customer row were absent. Both pages were rendered and inspected. The first page contained the report and workspace status. The second page was blank. Metadata separators rendered as garbled characters.
- **Native preview and dialog** — Opening browser chrome and selecting the native PDF destination were not executed. Browser PDF generation was verified separately.

## 9. Execution Evidence

All counts are Node's summary totals, including parent tests where applicable. The opt-in run executed 24 scenario tests plus the PostgreSQL parent. The two TODOs executed and failed as documented.

| Command / configuration | Passed | Failed | Skipped | TODO |
| --- | ---: | ---: | ---: | ---: |
| `npm.cmd test` (repository default) | 189 | 8 | 33 | 2 |
| `node --test test/reports.test.js` (default) | 3 | 0 | 1 | 2 |
| `node --test test/reports.test.js` (PostgreSQL + Edge) | 23 | 0 | 0 | 2 |
| `node --test test/reports-postgres.test.js` (PostgreSQL) | 6 | 0 | 0 | 0 |
| `node --test test/sales-analytics-postgres.test.js` (common Reports schema) | 1 | 1 | 0 | 0 |
| `node --test test/sales-analytics-postgres.test.js` (original analytics schema) | 7 | 0 | 0 | 0 |
| `node --test test/reports-audit-log.test.js` | 3 | 0 | 0 | 0 |
| `node --test test/smoke-login-main.test.js` (local server with disposable actor and smoke variables) | 4 | 0 | 0 | 0 |

The regression commands used `PGHOST=127.0.0.1`, `PGPORT=56543`, `PGUSER=tst03_fixture`, and the following per-process settings:

| Suite | Database | Opt-in |
| --- | --- | --- |
| S4-TST-03 | `hopedb_tst03_test` | `TST03_INTEGRATION=1`, `TST03_PLAYWRIGHT=<absolute playwright-core module path>`, optional `TST03_PDF_DIR=<existing evidence directory>` |
| Reports Part 1 | `hopedb_reports_test` | `REPORTS_INTEGRATION=1`, `REPORTS_INTEGRATION_RUNTIME=tst03_runtime` |
| Analytics | `hopedb_sales_analytics_test` | `SALES_ANALYTICS_INTEGRATION=1`, `SALES_ANALYTICS_RUNTIME=tst03_runtime` |

Recreate the schema-only test database and load the repository rights catalogue before a live rerun. The new suite requires a database clock after 2026-10-09 for the fixed current-price expectations. The database owner seeds fixture rows. The separate runtime needs SELECT on the report sources, both report views and the auth/RBAC source tables, UPDATE permission on an app-user column for the Job History account lock, and session-table DML. Supply `PGPASSWORD` and `TST03_RUNTIME_PASSWORD` when the local cluster uses password authentication. Keep the production triggers enabled. The tests retain fixture rows for evidence until the disposable database is discarded or recreated outside the suite. Playwright and PDF extraction tools were installed outside the repository.

Selected output:

```text
2026-10-01 to 2026-10-08 source/customers/products/sales = 884.5000 / 884.50 / 884.50 / 884.50
2024-02-29 to 2024-02-29 source/customers/products/sales = 0.0125 / 0.0125 / 0.0125 / 0.0125
Edge Chromium 158.0.4370.61 generated 29206 bytes.
tests 25 · pass 23 · fail 0 · skipped 0 · todo 2
```

## 10. Defects and Limitations

| Finding | Expected and observed | Affected area / follow-up |
| --- | --- | --- |
| Stale data after report error | A failed request should replace the report state. The table shows an error while the last total and generated metadata remain printable. | Reports UI, `public/reports.js`, `runActiveReport` catch path. File a corrective Reports UI issue for UI-04. |
| Stale rows after switching tabs | Selecting a filtered report should leave a pending/empty sheet until it runs. The tab handler replaces the title and keeps the old rows. | Reports UI, `public/reports.js`, `renderTabs` click handler. Include UI-05 in the same corrective issue. |
| PDF presentation | The one-row report should print as a clean single page. The PDF included workspace status, garbled separators and a blank second page. | Reports UI / workspace shell, `public/reports.js`, `public/reports.css`, `public/workspace.css` and `src/workspace/view.js`. Include print layout cleanup in the corrective issue. |
| Legacy analytics fixture and schema divergence | The unchanged analytics test retires P00001 after inserting active detail and price rows. The common Reports snapshot rejected it with `P0001: Cannot delete product row: 7 active related record(s) still exist.` The original analytics snapshot preserves those references during retirement and the suite passed there. | See the final scope disposition in §14. Compare `trg_check_children`, migration 013 and [PR #179](https://github.com/drichagustin3/Push_n_Pull/pull/179). |
| Existing full-suite failures | Four standalone smoke cases require a configured server and credentials and passed with a disposable local server. Four workspace-form cases fail in their DOM shim at `document.documentElement.getAttribute`; the same failures occurred before this change. | Workspace regression harness, `test/workspace-form.test.js` and `public/workspace.js`. |
| Remaining environment coverage | Native browser preview/destination selection and hosted behavior are unverified. Other opt-in PostgreSQL and platform-dependent suites skipped under the default command. | Native print preview remains a manual browser check. |

## 11. Acceptance Criteria Assessment

| Requirement | Assessment |
| --- | --- |
| All seven report outputs match database records | PASS — DB-01 through DB-07 |
| Date ranges and Top N enforce supported boundaries | PASS — DB-05 through DB-07, FIN and NEG |
| Customer and product totals agree with active sales for matching ranges | PASS — eight exact A = B = C = D checks |
| Exact per-report rights and HR privacy | PASS — seven-by-seven matrix and Job History privacy cases |
| Print and Save as PDF triggers | PASS — both handler paths, destination instructions and an Edge-generated PDF |
| Printed report remains accurate during errors and transitions | FAIL — UI-04 and UI-05, with PDF presentation defects also observed |
| Required test file and results | PASS — both files and executed evidence |

## 12. Conclusion

**PARTIALLY VERIFIED.** All seven report outputs matched the disposable PostgreSQL fixture. Date and Top N boundaries, exact revenue reconciliation, report-specific RBAC and Job History privacy passed. Both print triggers and headless Edge PDF generation were verified. Two stale-state failures, PDF presentation defects, the legacy analytics schema divergence and the four baseline workspace-form failures remain open. Native browser preview and destination selection remain unverified.

## 13. Remediation and Final Verification

**PASS for Issue #254.** The Reports print defects were fixed and both former TODO assertions now pass as ordinary tests. All seven database contracts, filtering, exact reconciliation and per-report authorization passed again. This assessment covers the issue's Reports scope. The legacy fixture expects the Option B retirement behavior. See §14 for its disposition. Native print-dialog interaction remains unverified.

Verified production and test commit `e693d022b3868b201039097e72b53456ef4069b3` on remote `main` baseline `7fafe839c0c349b9ab8f813ce765fc1251c4abb0`. Original draft head was `1bb9ed0ffe5cbf735d83c246c74d96e5925ada69`. The original draft findings and commands above are retained for comparison. Remediation used the same Windows 11, Node.js v26.13.1, loopback PostgreSQL 17.12 and Edge 158.0.4370.61 environment. The browser-only long-report case adds 120 synthetic sale headers on a date outside the financial test periods after all reconciliation assertions. Test credentials are generated at runtime.

| Acceptance area | Original draft | Root cause and resolution | After remediation |
| --- | --- | --- | --- |
| UI-04 · Failure after a successful run | The catch path replaced the table but left the prior total of 44.00 and the one-record metadata. The original assertion reproduced both stale fields. | `public/reports.js` centrally invalidates rows, headers, metadata, totals and print eligibility when a request starts or fails. Safe feedback covers invalid criteria, authorization, revenue, server, network and malformed-response failures. | PASS · UI-04 and UI-06, including a successful retry, with a real browser 503 and retry |
| UI-05 · Switching to a filtered tab | The click handler updated the title and some metadata while retaining the prior table. The original assertion reproduced the old customer row under Top Products. | Tab selection clears the whole result immediately. Filtered reports show pending instructions and unfiltered reports retain automatic loading. The Reports stylesheet respects the filter groups' hidden state. | PASS · UI-05 and authenticated browser tab switching |
| Request races and print eligibility | The code had no request generations and both buttons always invoked printing. | Each invalidation advances a generation. The success and error paths check the generation and current request URL before changing the sheet. Filter input, reset, employee selection and observed permission changes invalidate obsolete output. Print buttons start disabled in `public/reports.html`, handlers require a valid current result and `beforeprint` checks for changed filters. | PASS · UI-01 through UI-09 and an earlier real HTTP response released after Top Products rendered |
| PDF presentation | Two pages for one row, a workspace status line and garbled separators. | `public/reports.js` uses an ASCII separator. `public/reports.css` removes the workspace viewport minimum height from the print layout, excludes workspace status and controls, sets printable margins, and allows table pagination with repeated headings. | PASS · 1-page Top Customers, 1-page Top Products and 4-page Top Sales |
| Database, filtering and financial scope | Seven queries and eight reconciliations passed. | Preserved all original data and permission assertions. | PASS · DB-01–DB-07, NEG, FIN and RBAC |
| Native print preview and destination | Not executed. | Edge generated files using Playwright's browser PDF API. Both UI buttons invoked the browser print function with a spy. | NOT EXECUTED · selecting a destination in browser chrome remains manual |

The authenticated browser test verifies initial disabled controls, a successful run, failure and retry, filter edits, switching during a delayed request, explicit permission refresh and live revocation. Print media hides invalid reports and workspace status on Reports. The browser also checked that workspace status remains visible under print media on the authenticated workspace landing page.

PyMuPDF extracted and rendered the actual Edge PDFs. All three contained the current title, readable generated metadata, rows and grand totals and omitted the workspace status and controls. Top Products omitted the previous customer row. The Top Sales PDF contained all 120 transaction IDs exactly once, repeated its headings on each of four populated pages and kept all extracted words inside the page margins. Both one-row reports printed on a single page. Rendering one-row samples and representative interior and final pages confirmed the layout. Native dialog interactions are outside this browser automation.

### Final execution

Counts include parent tests where Node reports them. The pre-fix targeted reproduction on the same main baseline yielded 3 pass, 4 fail, 1 skip and 2 TODO across Reports and Workspace. Both TODO assertions executed and reproduced the stated defects.

| Command and configuration | Pass | Fail | Skip | TODO |
| --- | ---: | ---: | ---: | ---: |
| `npm.cmd test` with disposable server and smoke credentials | 203 | 0 | 33 | 0 |
| `node --test test/reports.test.js` (default) | 9 | 0 | 1 | 0 |
| `node --test test/reports.test.js` (PostgreSQL and Edge) | 29 | 0 | 0 | 0 |
| `node --test test/reports-postgres.test.js` (PostgreSQL) | 6 | 0 | 0 | 0 |
| `node --test test/sales-analytics-postgres.test.js` (common Reports schema) | 1 | 1 | 0 | 0 |
| `node --test test/sales-analytics-postgres.test.js` (original analytics schema) | 7 | 0 | 0 | 0 |
| `node --test test/reports-audit-log.test.js` | 3 | 0 | 0 | 0 |
| `node --test test/workspace-form.test.js` | 4 | 0 | 0 | 0 |
| `node --test test/smoke-login-main.test.js` (disposable local server) | 4 | 0 | 0 | 0 |

For the full run and the standalone smoke suite, the local Express app used its actual loopback origin and the harness supplied `SMOKE_URL`, `SMOKE_EMAIL` and `SMOKE_PASSWORD` to the test process. The workspace failures were harness errors introduced by missing browser DOM APIs in the VM. `test/workspace-form.test.js` supplies a document root with attribute reads and support for dispatching `CustomEvent`. All four original assertions stayed in place. The opt-in database commands used the flags and databases listed in §9. The 33 default skips are opt-in or platform prerequisites. The applicable Reports PostgreSQL suites were executed separately.

The exact Guide result is still A = B = C = D = **884.50**. The leap-day result is still **0.0125** at full precision. All eight periods reconciled. All seven rights passed the 49 grantee/report combinations, the live-revocation cases, the blocked and restricted-session cases, and the Job History link and HR privacy checks.

### Legacy Product retirement result from the earlier run

[PR #179](https://github.com/drichagustin3/Push_n_Pull/pull/179) merged into `fix/S2-DBA-product-state-price-contract` at `b6b40f24b134076e3c5a437de4d31cea72e34fb5`. That merge is outside the current main ancestry. The retirement migration `20261130145957_product_retirement_integrity.sql` is absent from main and the tracked migration 013 still counts active Sales Detail and Price History children for Product in `trg_check_children`. The common local schema again rejected the unchanged legacy fixture's retirement update with P0001 and seven dependent rows. On its original retirement-compatible snapshot, the legacy suite passed all seven cases. The common-schema Reports suite passed all seven endpoints and reconciliations with the guard active. Section 14 records the scope decision for the current common schema.

## 14. Final Student Guide scope alignment

**Issue #254 meets both explicit acceptance criteria.** All seven report outputs matched source records, and customer, product and transaction totals matched the independent active-sales sum exactly across every tested identical date range. The Product retirement discrepancy is a deferred design decision. PR #286 is ready for maintainer review and merge on the merits of Issue #254. [Issue #254](https://github.com/drichagustin3/Push_n_Pull/issues/254)

### Requirement traceability

| Source | Required behavior | Common-schema evidence |
| --- | --- | --- |
| Guide §2.2 and §2.3, pp. 3–5 | Preserve status and actor/time stamps, use soft deletion and restoration, retain historical records and foreign-key links | The Product probe verified hard-delete rejection, both Product foreign keys, soft deletion, restoration with retained dependent rows, and actor/time stamps. It also verified the existing full audit log's ADD, DELETE and RESTORE events. The Guide requires the latest-action stamp and presents the full audit log as an extension. |
| Guide §2.5, p. 5 and §3.4, pp. 8–9 | Price an old sale using the latest active price effective on its sale date. Derive the current Product price from eligible history and allow an absent current price. | DB-01 and DB-05–DB-07 passed with changed, deleted, future and missing prices. The reconciliation independently queries Price History. |
| Guide §3.6, pp. 11–13 | Derive sales totals from detail quantities and prices and maintain referential integrity for header and detail rows. | The three analytics reports use active headers and details. The fixtures verify excluded deleted rows and zero-line totals. The Product probe confirmed the detail and Price History foreign keys. |
| Issue #254 acceptance criterion **All 7 Reports Verified** and Guide §3.7, pp. 13–15 | Outputs for all seven reports match their source records. | DB-01–DB-07 passed for Product Master List, Active Employees, All Employees, Employee Job History, Top Customers, Top Products and Top Sales. |
| Issue #254 acceptance criterion **Mathematical Consistency Verified** and Guide §3.7 “Try It,” p. 15 | Assert exact agreement for Top Customers, Top Products and the active-sales sum over identical date ranges. | Eight exact equalities, also checked against Top Sales. The Guide case was **884.50** in all four sources. The leap-day case preserved **0.0125**. Section 6 lists each range. |
| Issue #254 detailed requirements and Guide §3.7 | Exercise date boundaries and Top N; enforce report-specific rights; verify Print and Save as PDF triggers. | Inclusive bounds, leap/month/year transitions, empty results, invalid inputs and Top N limits passed. Capped rows kept the full aggregate. All 49 grantee/report combinations and live revocations passed. UI-01–UI-09 and the authenticated browser test passed, including UI-04 failure/retry and UI-05 tab switching. |
| Issue #254 documentation requirement | Commit the suite and record execution results. | `test/reports.test.js` and this file are present in PR #286. |

[Student Guide](https://drive.google.com/file/d/1Se1YxqJ9RT1frhGuJz4zw34GlEwX8J6j/view)

### Legacy analytics discrepancy

The unchanged fixture in [test/sales-analytics-postgres.test.js](../../../test/sales-analytics-postgres.test.js) attempts to set `P00001.is_deleted=true` at line 137 after inserting five active Sales Detail rows and two active Price History rows for the product. An active detail attached to a deleted sales header still counts as a dependent row under the Product guard. With [migration 013](../../../supabase/migrations/013_hr_referential_and_restore_guards_s3dba04.sql), `product_bu_check` calls `trg_check_children` and PostgreSQL raises `P0001: Cannot delete product row: 7 active related record(s) still exist.` The Product API maps this dependency rejection to HTTP 409. The transaction is rejected before the retired-product reconciliation assertions at lines 143 onward run. The earlier input-validation subtest still passes.

The common-schema guard restricts when the Active → Inactive transition can succeed. It preserves the Product and its references when the transition is rejected. A rollback-only SQL probe also confirmed that an eligible Product can be soft-deleted and restored while historical inactive Sales Detail and Price History rows retain their keys and values. Guide §2.3 defines the semantics of deletion and restoration. §§2.5, 3.4 and 3.6 define historical pricing and relationships. §3.7 defines report output, access and reconciliation. None of these sections requires accepting Product retirement while dependent rows remain active.

[PR #179](https://github.com/drichagustin3/Push_n_Pull/pull/179) implements Option B, which permits Product retirement with active dependent rows and adds checks that reject new or reactivated Sales Details against a retired Product. The legacy test's required fixture state depends on that additional contract. The exact reconciliation and historical-pricing requirements also run independently in `test/reports.test.js` and passed under the restrictive guard. The legacy assertion stays enabled and unchanged. Its common-schema failure remains visible and is a deferred design decision outside S4-TST-03 acceptance. The historical alternate-schema result in §13 was recorded earlier. This rerun used the common schema throughout.

### Common-schema rerun, 2026-12-11 UTC

Tested PR head `45388cb6a9125478accf0c3d8e30905e8b0a643f` against base `7fafe839c0c349b9ab8f813ce765fc1251c4abb0` on Ubuntu 24.04, Node.js 24.22.2, PostgreSQL 17.12 and headless Chromium 158.0.8127.0. All live suites used separate empty loopback databases built from the same tracked operational schema snapshot and applicable RBAC, audit, Product, Customer, HR, Sales, Payments and Reports migrations, including the enabled migration 013 guard. Only the catalogue portion of DBA-05 was loaded. The synthetic fixture and runtime logins were non-superusers with local row-level security bypass and explicit relation grants. No shared database or hosted application was exercised.

| Run | Pass | Fail | Skip | TODO |
| --- | ---: | ---: | ---: | ---: |
| Full `node --test` with disposable authenticated smoke server | 205 | 0 | 31 | 0 |
| `test/reports.test.js` with PostgreSQL and Chromium | 29 | 0 | 0 | 0 |
| `test/reports-postgres.test.js` with PostgreSQL | 6 | 0 | 0 | 0 |
| Unchanged `test/sales-analytics-postgres.test.js` with PostgreSQL | 1 | 1 | 0 | 0 |

The full run included all four login smoke checks, three Reports and Audit Log tests, and four Workspace form tests. Its 31 skips were conditional suites, including the PostgreSQL runs executed separately above. The first sandboxed full-suite attempt encountered child-process and loopback restrictions. The reported full run used local execution with these capabilities available. The browser rerun used a temporary Playwright adapter to launch Linux Chromium through the test's browser hook. The tracked browser assertions remained intact.

Both buttons called `window.print()` in the authenticated workspace. Save as PDF showed the destination instructions. Text extracted from the generated PDFs confirmed the correct rows, headings, metadata and totals, with the workspace controls absent. Top Customers and Top Products each produced one page. Top Sales produced four populated pages with repeated table headings and all 120 transaction IDs exactly once. Native print preview and destination selection were unverified. The existing automated trigger and PDF content requirements passed.
