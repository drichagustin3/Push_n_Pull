# Sprint 3 HR scope, verification, and publication

## Scope and ownership

The Student Guide §3.5, [roadmap](ROADMAP.md), the shipped HR rights catalogue, and [the existing Department PR](https://github.com/drichagustin3/Push_n_Pull/pull/111) and [Job PR](https://github.com/drichagustin3/Push_n_Pull/pull/113) support this mapping. At review, #111 and #113 were open and unmerged. #113 targets the Department branch and contains `4068f14`. Review #111 first. Issues #124 through #126 list `rickysanglay` as the GitHub assignee. The bodies of #127 through #129 name `rickysanglay`, while their GitHub assignee fields were empty. No comments resolved the title/body discrepancies.

| Issue and task | Scope from the repository and Guide | Branch | Base → head | Focused HTTP/PostgreSQL |
|---|---|---|---|---:|
| [#124](https://github.com/drichagustin3/Push_n_Pull/issues/124), S3-DEV-03 | Searchable Employee directory, role-filtered status and stamp, role-specific fields. Its Department CRUD body overlaps #111. | `feat/S3-DEV-03-employee-list` | `8b3cf41` → `f6af48a` | 3/3 |
| [#125](https://github.com/drichagustin3/Push_n_Pull/issues/125), S3-DEV-04 | Employee Add/Edit, profile/date validation, grants, transactional audit. Its list body describes #124's directory. | `feat/S3-DEV-04-employee-create-edit` | `f6af48a` → `3540315` | 4/4 |
| [#126](https://github.com/drichagustin3/Push_n_Pull/issues/126), S3-DEV-05 | Employee Delete/Restore, stamps, rollback, employment separation and historical reference preservation. Its Add/Edit body overlaps #125. | `feat/S3-DEV-05-employee-soft-delete-restore` | `3540315` → `7c721c6` | 5/5 |
| [#127](https://github.com/drichagustin3/Push_n_Pull/issues/127), S3-DEV-06 | Job History Add/Edit/Delete and privileged Restore. Employee state changes are provided by #126. | `feat/S3-DEV-06-job-history-crud` | `7c721c6` → `98f55c4` | 6/6 |
| [#128](https://github.com/drichagustin3/Push_n_Pull/issues/128), S3-DEV-07 | Chronological Job History API and timeline with permission-aware controls, reusing #127 writes. | `feat/S3-DEV-07-employee-job-timeline` | `98f55c4` → `7ee9737` | 7/7 |
| [#129](https://github.com/drichagustin3/Push_n_Pull/issues/129), S3-DEV-08 | Independent view/write enforcement, privacy across responses and browser page restore, revoked-session checks, consolidated HR rights evidence. | `feat/S3-DEV-08-job-history-salary-rbac` | `7ee9737` → `220f82c` | 8/8 |
| Separate HR DBA contract | Fill snapshot schema gaps for Employee and Job History state, audit, delete guards and privacy. | `fix/S3-DBA-employee-history-contract` | `6bdf6e4` → `b048c49` | Migration and grant probes passed, followed by 8/8 combined HTTP tests |

The shipped rights catalogue uses `emp.add`, `emp.edit` and `emp.delete`. Job History identity is `(empno, jobcode, effdate)`, with at most one active entry per employee and effective date under migration 011. [#139](https://github.com/drichagustin3/Push_n_Pull/issues/139) and [PR #150](https://github.com/drichagustin3/Push_n_Pull/pull/150) define the child guards: soft-deleting an Employee preserves history, hard deletion is blocked, and restore checks the current Job and Department. Separation remains a distinct profile attribute. [#140](https://github.com/drichagustin3/Push_n_Pull/issues/140) supplies HR demo data independently. The disposable fixture uses synthetic rows for dependable assertions.

Ask the maintainer to align the issue bodies with the scoped PRs and confirm whether zero salary should be disallowed. The implementation preserves the existing database nonnegative constraint and #127's validation wording. Employee restore uses the requested `RESTORED` stamp. History restore emits an audited `RESTORE` and renders the `EDITED` stamp specified in its sprint task.

## Proposed HR PRs

The table above records the tested ancestry of the original combined checkout. The independently reverified S3-DEV-04 tip is `9585fe6`, based on `f6af48a`. The S3-DEV-05 tip is `eb8c052`, based on `9585fe6`. The S3-DEV-06 tip is `21b6261`, based on `eb8c052`. S3-DEV-06 now includes the minimal authorized read and form workflow needed to exercise writes. S3-DEV-07 should extend that existing endpoint and page. See the [scoped Job History evidence](issue-122-integrated-verification.md#scoped-s3-dev-06-follow-up).

Use each preceding branch as the next PR's base. The first PR targets the Job branch. Retarget each PR as its base is integrated. The HR DBA PR targets main independently and is a runtime dependency of the Employee stack. Use `Refs #<issue>` to preserve issue state for acceptance review.

| PR title | Proposed description and files to review |
|---|---|
| [S3-DEV-03] Add a role-filtered Employee directory | Mount searchable Employee API and workspace. Enforce active-only User responses and privileged status, stamp and birth-date display. Change `src/employees/{routes,service,view}.js`, app/workspace routing, navigation links, `public/employees.{css,js}` and the live test. HTTP 3/3. Edge confirmed both role views. Refs #124. |
| [S3-DEV-04] Add audited Employee profile forms and writes | Validate required identity fields, duplicate Employee numbers, gender and dates. Enforce Add/Edit rights and verify committed stamps with the audit entry. Change Employee mutations, transactions, validation, routes, service and view plus form assets and live tests. HTTP 4/4 and Edge Add/Edit. Refs #125. |
| [S3-DEV-05] Soft delete and restore employees | Preserve the profile, separation date and existing History. Enforce Delete rights and privileged Restore with active-reference checks and rollback. Change Employee mutations, routes, service, browser controls and live tests. HTTP 5/5. Combined Edge confirmed Cancel, Delete and Restore. Refs #126. |
| [S3-DEV-06] Add audited Job History mutations | Implement independent write grants and privileged Restore. Validate active references, effective date, composite key and salary. Change `src/employees/history-mutations.js`, routes and live tests. HTTP 6/6. Refs #127. |
| [S3-DEV-07] Add the permission-gated Job History timeline | Provide chronological API and browser views which require `jobhistory.view`. Reuse the mutation API. Change Employee routes/services/views, workspace routing, `public/employee-history.js`, `public/employees.js` and live tests. HTTP 7/7. Refs #128. |
| [S3-DEV-08] Enforce Job History privacy after permission changes | Guard direct reads, alternate responses and restored browser pages. Prove write-only and revoked sessions cannot read protected data. Change History service, routes, browser script and live tests. HTTP 8/8. Refs #129. |
| Add the Employee and Job History database contract | Add `20261129140000_employee_history_contract.sql` to backfill compatible schema fields, attach scoped audit and guards, and revoke browser-role access to HR data, views, and audit snapshots. Verify inherited grant checks, dependent views and trusted role access before applying in staging. Refs #122 and #139. |

For the exact per-commit file list, run `git show --format=short --name-status <head>` with the seven heads above.

The default regression command is `npm.cmd test -- --test-reporter=tap`. The Job base reported 149 passed, 0 failed and 13 skipped. Each Employee or Job History branch reported 149 passed, 0 failed and 14 skipped when run independently with local dependencies available. The additional skip is the live suite, executed separately as shown above.

## Disposable HR verification

The live suite expects an empty Employee table, the five-module DBA-05 catalogue, and fresh synthetic fixtures that it creates itself. On the isolated loopback cluster, apply DBA-02 to a source database and import its schema-only dump into a new `hopedb_hr_review_test`. Apply `20261116070000_dba03_rbac_schema.sql`, `20261117070000_dba04_password_reset_token.sql`, and `20261119070000_dba06_audit_trail.sql`. Mirror the snapshot by adding `is_deleted boolean NOT NULL DEFAULT false` and `stamp varchar(60)` to `public.employee`, `public.jobhistory`, `public.job`, and `public.department` where absent. Apply the checked-in 010, 011, 012, and 013 HR migrations in that order, then apply `20261129140000_employee_history_contract.sql`. Load the canonical catalogue with [DBA-05](S1-DBA-05.md) using only isolated, expiring setup digests without usable proof values. Account passwords for the live test are generated privately at runtime. Clone the empty fixture for each branch and run:

```powershell
$env:PGHOST = '127.0.0.1'
$env:PGSSLMODE = 'disable'
$env:PGDATABASE = 'hopedb_hr_review_test'
$env:NODE_ENV = 'test'
$env:EMPLOYEE_INTEGRATION = '1'
node --test --test-reporter=tap test/employees-postgres.test.js
```

Use the disposable server's `PGUSER` and `PGPORT`. The [Issue #122 runner](issue-122-integrated-verification.md) uses the same suite with `-HrDatabase`. The extended runner exited 0 with Customer 11/11, Customer/Product matrix 15/15, seed 9/9, Department and Job both passing, Employee/History 8/8, and four Sales database probe checks. The default run reported 178 passed, 0 failed and 20 opt-in/platform skips. The migrated HR fixtures additionally confirmed browser-role view and salary-column revocation. The final migration also removed an explicit `anon` table grant and `authenticated` column grants on audit snapshots. The audit table can contain salary and birth date values. The trusted runtime still recorded Employee and Job History audit events.

Edge via Playwright covered Admin and User directory views, search/filtering, Add/Edit, Delete/Restore, the Job History timeline writes, and a view-only User. The browser fixture's Employee finished active with `RESTORED`; its restored history row retained salary `234.56`, and the User's view grant was revoked. Evidence is local under `%TEMP%\hope-s3-browser-evidence`. The combined HTTP suite separately asserted 403 and payload redaction.

## Product publication after review

GitHub marks Customer #93 and Product #95 through #98 merged into their original feature branches. Git ancestry confirmed all five heads are absent from main. Both Product branches have clean whitespace checks. The application branch restores Product/Price implementation and tests from #95 through #98, with shared permission synchronization. The DBA branch contains one new transactional migration. It can recreate dependent views and constraints while preserving Product and Price History rows. The reviewed diffs contained no credential material or changes to applied migrations.

```powershell
git push -u origin fix/S2-DBA-product-state-price-contract
git push -u origin fix/S2-product-module-integration
gh pr create --base main --head fix/S2-DBA-product-state-price-contract --title "Add the Product and Price History database contract" --body-file product-dba-pr.md
gh pr create --base main --head fix/S2-product-module-integration --title "Integrate Sprint 2 Product and Price History" --body-file product-app-pr.md
```

Use the corresponding proposed descriptions below as the two local body files.

| PR title | Proposed description |
|---|---|
| Add the Product and Price History database contract | New migration at `f7c3b07` supplies state, stamp, current-price view and as-of price lookup. Preserves legacy Product and price rows. Tested the existing-row upgrade and both lookup paths at 12.34. Check an approved schema clone with the Customer migration first, then check runtime permissions before applying. Refs #122. |
| Integrate Sprint 2 Product and Price History | Recover #95 through #98 at `9c79e81`. Verify Product lifecycle, date-driven prices, independent action rights, and deny immediately after permission revocation. Migrated Customer/Product HTTP suite 15/15, Edge lifecycle verified, and the previous Product form assertion passes. Runtime depends on the separate Product DBA migration. Refs #122. |

For the existing draft #153, publish only the Issue #122 verification branch after authorization with `git push origin feature/issue-122-seed-test-accounts-rbac-verification`. Use `Refs #122`. The detached combined checkouts are test evidence.

Suggested #153 verification update:

> The seed and RBAC implementation preserves existing credentials, permissions, and block state, rejects identity and role conflicts, and handles concurrent inserts. The opt-in PostgreSQL seed suite passes 9/9. An approved DBA-05 identity completed sign-in through the private onboarding flow. Combined local verification at `cb781df` confirms 22/36 granted and revoked rights, including all 13 HR rights. The default suite reports 178 passed, 0 failed, and 20 skipped. The independently enabled Employee and Job History suite passed 8/8. The Workspace root-landing failure was reproduced on the baseline. Sprint 4 Sales and Reports and reviewed staging integration remain open. See the verification matrix for exact commands and migration prerequisites. Refs #122.

## Sprint 4 and acceptance dependencies

The [roadmap](ROADMAP.md#module-to-sprint-delivery-roadmap) places Sales and Reports in Sprint 4. The repository has Sales tables, active views and a Workspace KPI query. A review of GitHub issues and PRs, remote branch names and mounted routes found no Sprint 4 implementation handoffs or named task owners. The roadmap lists role-level quotas. Maintainers need to confirm task owners and clarify the roadmap's payment rights against the shipped catalogue's seven `sale.*` and `saledetail.*` rights.

| Dependency | Required for Issue #122 |
|---|---|
| Sales 0/7 | Verify all seven catalogue rights granted and revoked. Exercise header/detail transactions, active Customer/Employee/Product reference checks, effective-date price resolution, deletion behavior, and atomic rollback. The existing SQL probe covers missing foreign keys and failed-line rollback only. |
| Reports 0/7 | Verify grants and revocation on the seven reports, parameter and date-boundary behavior, and reconcile report totals against the same Sales fixtures and historical prices. Preserve HR privacy in employee/job history reports. |
| Team integration | Review Customer #154 and #155, both Product changes, Department #111, Job #113, and the HR stack with its separate DBA migration. Repeat staging acceptance after review and approval. |
