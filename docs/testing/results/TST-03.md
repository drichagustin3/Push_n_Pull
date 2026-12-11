# S4-TST-03 — Reports Testing Results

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
| UI-04 | Reports workspace | Clear successful metadata and totals after a failed request | Previous 44.00 total and one-record metadata remained printable | FAIL | Executed `TODO` assertion |
| UI-05 | Reports workspace | Clear previous rows when selecting a filtered report before running it | Old customer row remained under the Top Products title | FAIL | Executed `TODO` assertion |
| BROWSER | Top Customers | Render report data and hide interactive controls in real print media | Edge produced a readable PDF with expected title, row and total. Layout and text defects are listed below | PASS | Playwright and extracted PDF |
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
| Legacy analytics fixture and schema divergence | The unchanged analytics test retires P00001 after inserting active detail and price rows. The common Reports snapshot rejected it with `P0001: Cannot delete product row: 7 active related record(s) still exist.` The original analytics snapshot preserves those references during retirement and the suite passed there. | Database / Products owner should align the retirement contract before standardizing the disposable integration schema. Compare `trg_check_children`, migration 013 and [PR #179](https://github.com/drichagustin3/Push_n_Pull/pull/179). |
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
