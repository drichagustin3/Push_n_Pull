# HOPE ERP Student Guide compliance audit

**Verdict: partial compliance.** The audit reproduced an authorized Sales, Sales Detail, and Payment write failure on the tracked schema and found that the inspected hosted Product schema still lacks the merged Product contract. Rights saving, effective module access, role limits, and the authorized Job History paths worked in the tested local roles. A stale browser assertion was corrected and the complete HR browser suite passed. Shared services were read-only.

Baseline `9d6da64ae34946a47c33ac46a788c605b7e60c89` on 2026-12-11 UTC. Environment was Ubuntu, Node 24.22.2, disposable PostgreSQL 17.12 and Chromium. The guide review covered the complete text and rendered Figures 2–40, including the prototype notes and role testing instructions. The local database fixture used the tracked operational schema and ordered RBAC, audit, Customer, Product, HR, Sales, Payments and Reports contracts. Fresh synthetic databases were used for each suite. Some tests use a disposable fixture role for Express. The Reports and Product verifications also exercised an explicitly granted local runtime stand-in. This evidence cannot establish the real Vercel runtime's privileges.

[Student Guide](https://drive.google.com/file/d/1Se1YxqJ9RT1frhGuJz4zw34GlEwX8J6j/view) · [Issue #122](https://github.com/drichagustin3/Push_n_Pull/issues/122) · [PR #289](https://github.com/drichagustin3/Push_n_Pull/pull/289) · [PR #290](https://github.com/drichagustin3/Push_n_Pull/pull/290)

## Requirements traceability

| Requirement | Guide page / figure | Expected behavior | Current implementation | Test evidence | Status | Required fix |
| --- | --- | --- | --- | --- | --- | --- |
| Three roles | §1.2 p. 2, §3.2 p. 7, Figs. 6–8 | Superadmin has all supported modules and settings; Admin manages business modules and Users; User sees granted modules | `src/rbac/service.js`, `src/workspace/routes.js` | Workspace PostgreSQL, browser all-rights User denied administrative routes | PARTIAL | Settings route and role gate exist; Guide does not specify editable settings. Confirm functionality separately |
| Soft deletion and audit | §2.3 pp. 4–5, §4.3 pp. 17–18 | Inactive records retained, role-filtered, auditable and restorable | Status flags, triggers, per-module authorization and role-aware projections | Customer state, HR, Product and Audit tests; Sale/Detail writes fail closed | PARTIAL | Resolve Sales-family stamp contract |
| Accounts and grants | §2.4 p. 5, §3.8 pp. 15–17, Figs. 35–40 | Ordinary initial role, bcrypt, five groups and 36 grants, blocking and protected accounts | `app_user`, `role`, `module`, `rights_catalogue`, `user_permission`; `src/users`, `src/auth` | Auth, Superadmin, Users and Rights live suites; real dialog save/reopen; hosted catalogue count 36 | PASS locally | Confirm effective deployed runtime and seeded-account state separately |
| Authentication and registration | §3.1 p. 6, Figs. 2–5; §4.2 | Public registration as User, authenticated session, secure reset | Express registration/auth and local SMTP integration | Configured smoke, Auth and Reset suites, synthetic registration and approval | PASS locally | Hosted SMTP and Google sign-in prototype behavior were not verified |
| Main workspace | §3.2 p. 7, Figs. 6–8 | Server-derived navigation and metrics | `src/workspace` and `public/workspace.js` | Workspace integration and visible module groups in the browser Rights flow | PASS locally | None for verified paths |
| Customer | §3.3 p. 8, Figs. 9–10 | Search, CRUD, independent rights, soft delete and Restore | `src/customers` and browser module | 11 state checks and migrated commercial rights matrix | PASS locally | Legacy pre-migration runner and deployed behavior are outside this rerun |
| Product and Price History | §§2.5, 3.4 pp. 5, 8–9, Figs. 11–14 | Audited master creation without an initial price; eligible current and historical prices | `src/products`, merged migration #290 | Hosted-shaped 503, corrected local 201, browser save/reload, 13.75 eligible tier, future tier excluded | BLOCKED hosted | Apply merged #290 through approved DBA rollout and verify authorized hosted Product creation |
| HR workflows | §3.5 pp. 9–11, Figs. 15–22 | Employees, Jobs, Departments, dated jobs/salary and independent actions | `src/employees`, `src/jobs`, `src/departments` | Employee 12/12 and HR browser+HTTP 17/17 after assertion correction | PASS locally | No access policy code change indicated |
| Salary and private fields | §3.5 pp. 10–11, Figs. 16–17 and 20, §3.8 Fig. 38 | Only authorized history viewers see salary; normal lists avoid unauthorized personal fields | HR history server right; separate report right and report employee-link boundary | HR live HTTP/browser, role and blocked checks, report denial tests and database privilege inspection | PASS for exercised paths | Confirm real backend runtime and native Job History print/PDF privacy separately |
| Sales and Payments | §§2.5, 3.6 pp. 5, 11–13, Figs. 23–27; §4.2 p. 17 | Generate audited Sales, use eligible references and sale-date prices, derive totals and balance | `src/sales`, `src/payments`; tracked legacy stamp bindings | Sales read and grant transitions passed; six authorized writes and authorized payment returned 503 and rolled back | FAIL | Separate Sales-family stamp/width reconciliation and verification on restored target |
| Reports | §3.7 pp. 13–15, Figs. 28–34 | Seven server-gated reports, consistent totals, date/Top N and Print/PDF | `src/reports`, merged PR #286 | 29/29 live matrix, 49 grant combinations, eight reconciliations, three Chromium PDFs | PASS locally | Native print and hosted checks remain open |
| Role test expectations | §4.2–4.3 pp. 17–18 | Denials on the server, hidden unavailable actions, segregated status and metadata, agreement of totals | App route guards, database checks and client synchronization | HTTP, browser and SQL checks below | PARTIAL | Sales-family writes and deployment gaps remain |

Figure 17 displays salary to a User in Job History. Figure 20 shows birth-date columns in a prototype User list. The Guide's privacy warning and shipped contract justify the more restrictive ordinary employee payload. Figures 10, 13 and 14 display actions that sample rights Fig. 37 leaves unticked. The Guide itself flags this discrepancy and requires server authorization. The implementation derives module visibility from any active grant in that group. Figures 37–40 show group checkboxes and All/None controls. The actual group switch selects or clears that group's actions, and global All/None selects or clears all actions. Whether an independent action-free module grant is required is a **REQUIREMENT AMBIGUITY** because the proposed schema only defines per-right associations and the Guide does not define which reads a zero-action module would allow.

## Role and reported problem results

| Role or reported scenario | Expected and observed | Classification |
| --- | --- | --- |
| Superadmin, Admin and eligible ordinary User creating Product | Migrated local HTTP returned 201 for all three and recorded a CREATED stamp and one ADD event. The authorized Chromium flow opened the editor, sent JSON, refreshed, and retained the row after reload. | ALREADY FIXED on main by #290 |
| Product create on legacy database | Hosted catalog still reported description varchar(30) and no product_set_stamp(). The reproduced browser POST on that schema returned 503 product_schema_unavailable. No row or audit event was committed. | PENDING DEPLOYMENT |
| Ordinary User with Product access and edit-only grant | Add hidden in browser; a direct Add request returned 403 with no Product audit. User with no rights had no modules and unauthorized endpoints returned denial. | EXPECTED BEHAVIOR |
| Grant/save/reopen and revocation | Browser Manager expanded five module groups, toggled each independently, used All to save 36 and verified it on reopen. None removed all grants from the existing Staff session and a fresh login. Exact Product edit grant persisted separately. | ALREADY FIXED locally |
| Admin, peers and promotion | Existing live suites verified management of ordinary Users, hidden Superadmin accounts, protected peer actions, Superadmin role assignment, revoked old sessions, promoted account eligibility and the last-Superadmin safeguard. | EXPECTED BEHAVIOR locally |
| Superadmin Settings | Navigation and role gate are present. Settings uses the shared page shell. Fig. 6 shows access and the Guide does not specify supported settings operations. | REQUIREMENT AMBIGUITY |
| Ordinary User, all 36 grants | Browser-backed API returned all five business modules with role still User. User Management and Settings both denied with 403. | EXPECTED BEHAVIOR |
| Blocked, pending and inactive actors | Auth, Users, Superadmin and HR suites exercised denied sessions, login restrictions and protected actions. | EXPECTED BEHAVIOR |
| User Edit/Delete with a grant | Commercial and HR exact-action cases succeeded. Sales header, detail and payment writes reproduced a different 503 after successful authorization. | CONFIRMED BUG for Sales family |
| User Job History without its read right | HR module and mutation rights alone do not expose salary. Direct HTTP denied, browser removed protected rows and cleared the open editor on revalidation. | EXPECTED BEHAVIOR |
| User Job History with its read right | HTTP 200 for active history and salary with the right, no inactive history or Status/Stamp. Revoke removed access in the same session. Current job/assignment derives from eligible history. | EXPECTED BEHAVIOR |
| Job History report for a different or unlinked employee | Ordinary Users need the report grant, HR history grant, and matching employee link. Report-only, HR-only, wrong link and unlinked cases denied. Authorized linked User and privileged roles succeeded. The Guide leaves the link rule unspecified. | EXPECTED BEHAVIOR under the existing privacy contract |
| HR browser suite waiting for obsolete privacy copy | The browser-enabled baseline reported 14 passes and 3 failures, including a failing parent. The current application shows the RA 10173 permission notice introduced by 435ab89. The test now waits for that notice in the actual feedback element, plus the separate privacy notice. Salary absence, cleared input, API denial and snapshot assertions remain. Rerun passed 17/17. | CONFIRMED BUG in test harness, fixed here |

Promotion is intentionally Superadmin-only under the shipped policy. §1.2/§3.1 describe promotion by an existing administrator broadly. §3.8 limits Admin management to ordinary Users. Those passages do not clearly authorize a peer Admin to grant Admin authority. Preserve the stricter policy pending clarification.

## All 36 individual rights

Each entry maps to a canonical catalogue grant. The live browser verified five groups, 36 selected checkboxes, PUT save and persistence, None, and session revalidation. The right-specific evidence below covers the HTTP guard and action. A browser click on every individual action or re-login for each isolated grant remains unverified. Commercial and HR cases exercised grant and revoke independently. HR mutation rights do not imply read rights. Reports require the listed report grant and preserve the existing HR privacy checks.

| Group | Canonical right | Local grant and operation result |
| --- | --- | --- |
| Customers | `customer.add` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| Customers | `customer.edit` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| Customers | `customer.delete` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| Products | `product.add` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| Products | `product.edit` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| Products | `product.delete` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| Products | `price.add` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| Products | `price.edit` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| Products | `price.delete` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `job.add` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `job.edit` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `job.delete` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `dept.add` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `dept.edit` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `dept.delete` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `emp.add` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `emp.edit` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `emp.delete` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `jobhistory.view` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `jobhistory.add` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `jobhistory.edit` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| HR | `jobhistory.delete` | PASS · exact-action HTTP suite, permitted operation and grant isolation |
| Sales | `sale.add` | FAIL on authorized write · 403 → 503 → 403; no business/audit change |
| Sales | `sale.edit` | FAIL on authorized write · 403 → 503 → 403; no business/audit change |
| Sales | `sale.delete` | FAIL on authorized write · 403 → 503 → 403; no business/audit change |
| Sales | `saledetail.view` | PASS · 403 → 200 → 403 |
| Sales | `saledetail.add` | FAIL on authorized write · 403 → 503 → 403; no business/audit change |
| Sales | `saledetail.edit` | FAIL on authorized write · 403 → 503 → 403; no business/audit change |
| Sales | `saledetail.delete` | FAIL on authorized write · 403 → 503 → 403; no business/audit change |
| Reports | `report.top_customers` | PASS · exact grant 200, other grants/revoked 403 |
| Reports | `report.product_master` | PASS · exact grant 200, other grants/revoked 403 |
| Reports | `report.top_products` | PASS · exact grant 200, other grants/revoked 403 |
| Reports | `report.active_emp` | PASS · exact grant 200, other grants/revoked 403 |
| Reports | `report.all_emp` | PASS · exact grant 200, other grants/revoked 403 |
| Reports | `report.emp_job_history` | PASS · exact grant 200, other grants/revoked 403; HR right and matching link required for User |
| Reports | `report.top_sales` | PASS · exact grant 200, other grants/revoked 403 |

## Root causes, deployed evidence and proposed follow-ups

1. **Product rollout (PENDING DEPLOYMENT).** The read-only hosted catalog showed the legacy description and stamp. #290 is merged into the tested main, and the supplied DBA evidence reports a successful actual-backup upgrade and matching table-data fingerprints. The isolated upgraded/reapplied fixture returned 201 and rolled back failed audit writes. The actual production backend commit, configured database identity, permissions and authenticated creation remain unverified. Complete the existing rollout, including the actual view metadata and runtime checks. No duplicate migration or retirement change is proposed.
2. **Sales, Sales Detail and Payment stamp contract (CONFIRMED BUG).** On synthetic current-main data, seven Standard User scenarios ran with no grant, one exact grant and then revocation. For each of six mutation rights, the result was 403 → 503 → 403. Sale Detail View returned 403 → 200 → 403. Admin payment returned 503 with an eligible seeded transaction and positive amount. Responses were `sales_audit_unavailable`, `salesdetail_audit_unavailable`, and `payment_audit_unavailable`. Sales, detail and audit snapshots were unchanged. The hosted catalog shows all three enabled stamp bindings still use the generic `trg_set_stamp` and varchar(60). The APIs require CREATED/EDITED/DELETED/RESTORED as applicable, plus the separate audit entry. The generic trigger produces ADD/EDIT/DELETE/RESTORE labels. This extends the Sales header finding already in #289. Proposed issue and separate DBA PR: align only the Sales-family stamp labels and capacity, inventory view dependencies, and rehearse with actual runtime grants and the real schema. Then rerun six Sales writes, Payments and balance concurrency. This audit supplies reproduction and preserves existing fail-closed writes pending that contract change.
3. **Option B fixture dependencies (EXPECTED BEHAVIOR for current policy).** Sales Details and Payments legacy tests expect the optional PR #179 function. Lifecycle, Balances and legacy analytics attempt Product retirement while active dependent rows remain. The restrictive guard rejected them. These preconditions are separate from the authorized stamp failures above. Proposed separate fixture work: add common-schema Sales/Payment coverage independent of Option B, preserving the existing assertions. [PR #179](https://github.com/drichagustin3/Push_n_Pull/pull/179)
4. **HR protection (ALREADY FIXED in application, test assertion corrected here).** Main guards birth dates and salary in alternate HTTP responses and routes. A read-only recursive hosted catalogue check covered 11 Employee, Job History and Audit relations/views. Neither `anon` nor `authenticated` had table or column SELECT on any of them. This is evidence for those database roles and relations. Native Job History PDF/print and the actual deployed runtime's effective access remain **NOT VERIFIED**. Confirm in an authorized deployment check using synthetic accounts.
5. **Issue #122 integration status.** Closed with merged seeder and evidence #153. The historical 22/36 and later combined rehearsal 36/36 are useful context, with a different baseline. Current main independently exercised all 36 grant transitions, while six Sales operations still failed after authorization. Final S4-TST-05 evidence remains in open #289. No duplicate account seed or grant catalogue is needed.

## Execution record

`npm test -- --test-reporter=tap` ran against a disposable smoke server, and each opt-in suite used the existing repo flags and expected database name. Representative commands on fresh copies are listed below. The role used for fixture DDL was local, with role checks still exercised through actual Express sessions. The controlled browser test used the repository Playwright hook and Chromium without disabling web security.

```bash
npm test -- --test-reporter=tap
HR_PRIVACY_INTEGRATION=1 HR_PRIVACY_PLAYWRIGHT=/absolute/path/to/playwright \
  node --test --test-reporter=tap test/hr-rbac-privacy-postgres.test.js
ACTION_RIGHTS_INTEGRATION=1 ACTION_RIGHTS_MIGRATED=1 \
  node --test --test-reporter=tap test/action-rights-postgres.test.js
TST03_INTEGRATION=1 TST03_PLAYWRIGHT=/absolute/path/to/playwright \
  node --test --test-reporter=tap test/reports.test.js
```

For the browser rights/Sales probe, seed a synthetic Admin and ordinary User in a fresh fixture, open the User's Rights dialog from User Management, verify the five group counts, save All, reopen, save None, and verify existing and fresh sessions. Seed an eligible active Customer, Employee, two Products with effective prices, a Sale with one detail, and an empty Sale for delete. Send each Sales route as the same User with no grant, only its exact grant and then after revocation. Compare Sale/Detail/audit snapshots after each attempt. As Admin, attempt a valid partial Payment against the priced Sale and verify the response and snapshot. This separates scope checks from business and database failures.

| Run | Pass | Fail | Skip |
| --- | ---: | ---: | ---: |
| smoke-full | 205 | 0 | 31 |
| auth | 1 | 0 | 0 |
| password-reset | 11 | 0 | 0 |
| superadmin | 9 | 0 | 0 |
| users | 12 | 0 | 0 |
| rights | 6 | 0 | 1 |
| workspace | 7 | 0 | 0 |
| customer-state | 11 | 0 | 0 |
| action-rights | 15 | 0 | 0 |
| employees | 12 | 0 | 0 |
| hr-rbac-privacy | 17 | 0 | 0 |
| audit-log | 8 | 0 | 0 |
| reports | 6 | 0 | 0 |
| guide-reports | 29 | 0 | 0 |
| sales | 4 | 1 | 0 |
| sales-details | 0 | 1 | 0 |
| sales-lifecycle | 0 | 1 | 0 |
| payments | 0 | 1 | 0 |
| balances | 0 | 1 | 0 |
| sales-analytics | 1 | 1 | 0 |

The six failing opt-in suites retain their original assertions. The Sales header upgrade part expects to alter a stamp column whose current dependent view graph blocks the legacy fixture's DDL. The dedicated seven-right browser/HTTP probe separately reproduces the actual stamp failure on the unmodified tracked schema. The commercial fixtures did not include a standalone browser click for every mutation. Historical PR reports give supplemental evidence, and current hosted behavior remains unverified beyond the read-only metadata.

This PR changes only the audit report and HR browser assertions. Product rollout, the Sales-family DBA correction, real production runtime preflight, and remaining verified-browser gaps belong to their own reviews. Production is not ready for a comprehensive compliance sign-off.
