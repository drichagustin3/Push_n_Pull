# S3-DEV-08 HR rights and salary privacy

Feature `feat/S3-DEV-08-job-history-salary-rbac` at `b4518c85051d11ed6c41107f33a2ac4598aaeca1` is stacked on PR #160 at `39f649c42c381889c930c5b58212a40e86bbfcf5`. The combined detached checkout is `3e1cdf48ad0ecb12b9315bdb267d06080063b99d`. It combines the current main baseline `6bdf6e4`, Issue #122 seeding, the reviewed Customer/Product integrations, the ordered HR stack, and the separate HR DBA migration. See [the integrated matrix](issue-122-integrated-verification.md).

## Previous implementation audit

| Requirement | Inherited enforcement and evidence | Final state |
|---|---|---|
| Department and Job routes | `src/departments/routes.js`, `src/jobs/routes.js` use the canonical scoped rights and privileged Restore. Each service locks and rechecks the account before writing. | Preserved and verified with all six rights and separate module suites. |
| Employee visibility and writes | `src/employees/service.js` filters inactive rows and omits protected fields for Users. `routes.js`, `mutations.js` and `transactions.js` protect Add/Edit/Delete/Restore, sanitize responses, and maintain audit integrity. | Preserved and verified. Reads now recheck rights under the account lock. |
| Salary and Job History | `src/employees/history-service.js` requires View, selects the requested employee only, and filters inactive entries for Users. `history-mutations.js` returns only the composite key and accepts writes with the matching right even without View. | Preserved and verified, including independent View, all write-only operations, and pending requests. |
| Server pages and browser state | `src/workspace/routes.js` applies module or View checks and no-store. `public/employee-history.js` clears state on hidden/navigation and revalidates. | Existing protections verified. Closed editors now discard previously entered or loaded sensitive values. |
| Data minimization and alternate exposure | Reviewed Employee directory/profile, Dept/Job detail and lookup data, mutations/errors, server HTML, navigation, dashboard, and audit workspace. The audit workspace is a placeholder with no raw audit reader. No HR export or generalized HR search route was found in the mounted application. | No protected data found in reviewed unauthorized payloads or storage in local testing. Shared database exposure is a separate deployment check. |
| Audit and relational constraints | `013_hr_referential_and_restore_guards_s3dba04.sql` and the separate HR contract own child checks and audit. | Verified with original DBA script, migrated Employee suite, and denial snapshots. The salary minimum remains an unresolved #127/#128 decision. |

## Security findings

| Finding | Location | Severity | Existing behavior | Correction or required action | Status |
|---|---|---|---|---|---|
| Read authorization could become stale after middleware | `src/employees/routes.js`, `src/employees/transactions.js` | Medium | Middleware obtained a rights snapshot, then Employee and History queries ran outside the account lock. | Recheck access under the same account lock used by mutations before querying. A scheduled permission revocation rejects a waiting read and write. | Corrected and tested locally |
| Closed editor could retain sensitive values in hidden fields | `public/employee-history.js`, `public/employees.js` | Medium | History cleared values on navigation. Dismissed editors and the directory had additional retention paths. | Clear editors on dismissal. Clear the directory when hidden and revalidate on return. | Corrected and tested locally |
| Privacy notice missing | `src/employees/view.js` | Low | The profile showed a generic access message. | Add the Job History and compensation permission notice. | Corrected and tested in Edge |
| Snapshot browser roles have broad database grants | `supabase/schemas/public/tables/{employee,jobhistory,audit_log,department,job}.sql` | High if exposed through the shared Data API | Snapshot grant statements include table-level read and write privileges. Express authorization applies only to application routes. | Separate migration `b048c49` revokes browser access to Employee, Job History, audit snapshots, and dependent views. A local before/after probe confirmed revocation. DBA must verify deployed endpoint exposure, RLS and role grants, including Department and Job. | Snapshot grants confirmed, shared exposure unverified and release-gated |

## Route and rights matrix

All API routes require authentication. Missing module or effective right returns 403. Missing authentication returns 401 in JSON. Workspace HTML uses the sign-in redirect for anonymous sessions. Restore status is independent of the 13 catalogue rights.

| Read or privileged route | Guard |
|---|---|
| `GET /api/hr/departments`, `GET /api/hr/departments/:deptCode`, `GET /workspace/human_resources` | HR module, active-only for User. |
| `GET /api/hr/jobs`, `GET /api/hr/jobs/:jobCode`, `GET /workspace/human_resources/jobs` | HR module, active-only for User. |
| `GET /api/hr/employees`, `GET /api/hr/employees/:empNo`, `GET /workspace/human_resources/employees[/:empNo]` | HR module and role-specific field projection. Standard Users get 404 for inactive profiles. |
| `GET /workspace/human_resources/employees/:empNo/history`, History GET lookup options | View guard on the legacy workspace URL. The general profile shows no protected history until authorized. History GET includes active lookup options only with Add or Edit. |
| `POST /api/hr/departments/:deptCode/restore`, `POST /api/hr/jobs/:jobCode/restore` | Admin or Superadmin, checked inside the transaction. |
| `POST /api/hr/employees/:empNo/restore`, `POST /api/hr/employees/:empNo/history/:jobCode/:effDate/restore` | Admin or Superadmin and the applicable effective Delete right, checked inside the transaction. |
| `/api/navigation`, `/api/dashboard/metrics`, `/workspace/audit` | Authenticated role-filtered navigation and module KPIs. Audit is a Superadmin shell. None outputs HR compensation. |

| Right Code | UI Control | API Route | Granted API | Revoked API | UI Gating | Data Integrity | Status |
|---|---|---|---:|---:|---|---|---|
| `dept.add` | Add department | `POST /api/hr/departments` | 201 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `dept.edit` | Edit department | `PUT /api/hr/departments/:deptCode` | 200 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `dept.delete` | Delete department | `DELETE /api/hr/departments/:deptCode` | 200 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `job.add` | Add job | `POST /api/hr/jobs` | 201 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `job.edit` | Edit job | `PUT /api/hr/jobs/:jobCode` | 200 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `job.delete` | Delete job | `DELETE /api/hr/jobs/:jobCode` | 200 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `emp.add` | Add employee | `POST /api/hr/employees` | 201 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `emp.edit` | Edit employee | `PUT /api/hr/employees/:empNo` | 200 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `emp.delete` | Delete employee | `DELETE /api/hr/employees/:empNo` | 200 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `jobhistory.view` | Job Timeline records | `GET /api/hr/employees/:empNo/history` | 200 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `jobhistory.add` | Add history entry | `POST /api/hr/employees/:empNo/history` | 201 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `jobhistory.edit` | Edit history entry | `PUT /api/hr/employees/:empNo/history/:jobCode/:effDate` | 200 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |
| `jobhistory.delete` | Delete history entry | `DELETE /api/hr/employees/:empNo/history/:jobCode/:effDate` | 200 | 403 | Shown with grant, removed after revocation | Data and audit unchanged on denial | PASS local |

The test checks that each code belongs to Human Resources and that the catalogue has 36 rights across five modules. Alex has an unrelated HR grant while each action is denied. History mutation controls are checked using the View-authorized workspace. The corresponding writes are also executed with View removed and return the composite key only. The test checks denied operations against snapshots of Department, Job, Employee, Job History and their audit records.

## Roles, browser state and database evidence

| Role or state | Verified |
|---|---|
| Lisa Park and David Kim | Seeded with Issue #122's existing seeder, authenticated, and verified in Edge across Department, Job, Employee and History. Privileged birth date, status, audit stamp, active/inactive history and salary were visible. The Admin restore path was exercised. |
| Approved DBA-05 Superadmin | Activated one approved pending roster identity through the setup-proof and set-password endpoints in the disposable database. Authenticated using the new in-memory password. Verified the privileged Edge view and History Restore. |
| Alex with View only | Can read active history and salary. Privileged metadata is absent. All mutation controls are unavailable. |
| Alex with no View or no HR | Job History GET returns 403 with no protected contents. General profile with HR shows only its allowed fields. No HR denies general profile access as well. |
| Alex with mutation rights but no View | All three authorized History mutations succeed with key-only responses. Direct history read remains 403. |
| Alex with all rights, revoked or blocked | All 13 catalogue rights are visible in navigation when granted. Four privileged Restore endpoints deny the User. Revocation removes controls and blocks rights at the next request. Blocking denied protected operations. |
| Edge clearing | Reload, Back, cross-profile navigation, logout, dismissal of the salary editor, and revocation were checked. Private values were absent from the remaining DOM and browser storage in these scenarios. |
| Database | One existing audit writer per HR record. Employee separation and logical deletion stay independent. Failed/revoked requests leave state and audit unchanged. On a disposable clone, explicit audit-view, audit-column and salary-column reads changed from allowed to denied after the separate DBA migration. |

Edge screenshots were generated from synthetic profiles and stored under `%TEMP%\hope-s3-dev08-edge`. Do not use shared data for screenshots.

## Automated runs and reproduction

Run the application from the detached combined checkout. Use local loopback PostgreSQL 18 with the fixtures described in the [Sprint 3 handoff](s3-hr-scope-and-publication.md#disposable-hr-verification). Prepare two fresh empty `hopedb_hr_*_test` databases from the actual ordered HR migration fixture. Install the checked-in `job_active` and `department_active` snapshot views and their audit/stamp triggers in the privacy fixture, as the existing Department/Job runners do. Keep the merged 013 guard. The HR contract should run with both `anon` and `authenticated` PostgreSQL roles present. Supply the approved pending DBA-05 roster and the catalogue before running tests. One proof and all four test passwords are generated in memory.

```powershell
npm.cmd test -- --test-reporter=tap
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File <verification-checkout>\scripts\verify-issue-122.ps1 -IntegrationRoot <combined-checkout> -PostgresBin 'C:\Program Files\PostgreSQL\18\bin' -Disposable -IncludeHr -HrDatabase hopedb_hr_employee_test -HrPrivacyDatabase hopedb_hr_privacy_test -EdgePlaywright <absolute-playwright-core-module-path> -EdgeEvidenceDirectory <local-evidence-directory>
```

| Command or runner stage | Passed | Failed | Skipped | Exit |
|---|---:|---:|---:|---:|
| Feature default regression | 149 | 0 | 15 | 0 |
| Combined default regression | 178 | 0 | 21 | 0 |
| Combined runner: Customer lifecycle | 11 | 0 | 0 | 0 |
| Combined runner: Customer/Product rights | 15 | 0 | 0 | 0 |
| Combined runner: PostgreSQL seed | 9 | 0 | 0 | 0 |
| Combined runner: Department and Job | 2 | 0 | 0 | 0 |
| Combined runner: Employee/History/Profile | 12 | 0 | 0 | 0 |
| Combined runner: HR rights and privacy with Edge | 17 | 0 | 0 | 0 |
| Opt-in Auth, User Management and Rights | 20 | 0 | 0 | 0 |
| Original DBA integrity SQL | 9 | 0 | 0 | 0 |
| Opt-in Workspace on parent combined `a3c1641` and final combined, each | 5 | 2 | 0 | 1 |

The Auth/User/Rights test command is `node --test --test-concurrency=1 --test-reporter=tap test/auth-postgres.test.js test/users-postgres.test.js test/rights-postgres.test.js` with `AUTH_INTEGRATION=1`, `USERS_INTEGRATION=1`, and `RIGHTS_INTEGRATION=1`. Its disposable fixture includes the required synthetic Employee `00001`. The DBA command is `psql -X -v ON_ERROR_STOP=1 -f database/verify/verify_hr_referential_integrity.sql`. The opt-in Workspace command is `node --test --test-reporter=tap test/workspace-postgres.test.js` with `WORKSPACE_INTEGRATION=1`. It reproduced one pre-existing assertion and its parent failure on both combined checkouts. Line 86 expects a `Location: /account` header from `/`, which serves the public landing page with no Location. Product's earlier form assertion passes in the combined regression with the recovered renderer.

Combined default skip disposition (all 21):

| Skipped tests | Reason and disposition |
|---|---|
| POSIX private artifact permissions | Windows platform. Still requires a POSIX environment to rerun. |
| TLS approved CA and hostname | OpenSSL requirement. Outside this HR rerun. |
| Nine-action Customer/Product matrix | Opt-in PostgreSQL. Ran in the combined runner. |
| Live auth session | Opt-in PostgreSQL. Ran in the 20-test Auth/User/Rights group. |
| Customer state transitions | Opt-in PostgreSQL. Ran in the combined runner. |
| Customer writes; Customer listing | Separate fixture runners. Their standalone legacy variants were not rerun here. Customer lifecycle and three rights reverified in the combined runner. |
| Department; Employee; HR privacy matrix; Job | Opt-in PostgreSQL, and optional Edge. All ran in the combined runner. |
| Live password reset | Opt-in PostgreSQL/SMTP. Outside the HR rerun. |
| Price History; Product state; Product writes; Product catalogue | Alternate Product fixtures. Their standalone variants were not rerun here. Six Product rights were reverified through the migrated combined matrix. |
| Rights API and audit atomicity; User Management | Opt-in PostgreSQL. Both ran in the 20-test Auth/User/Rights group. |
| Seed PostgreSQL | Ran in the combined runner. |
| Superadmin controls and last-account concurrency | Separate opt-in suite. Approved DBA-05 onboarding and Superadmin HR behavior ran in the matrix. The standalone last-account suite was not rerun. |
| Workspace HTTP/PostgreSQL | Ran separately on parent and final combined trees. The known root-landing assertion remains. |

## Sprint 3 integration and deployment

| Task | Issue | PR and verified base | Implementation/testing | Integration/deployment |
|---|---|---|---|---|
| S3-DEV-01 Department | #108 | #111 → `main` | Implemented, local pass | Open, GitHub mergeable against base, shared rollout pending |
| S3-DEV-02 Job | #109 | #113 → `feat/S3-DEV-01-department-crud` | Implemented, local pass | Open, mergeable against base, shared rollout pending |
| S3-DEV-03 Employee directory | #124 | #156 → `feat/S3-DEV-02-job-crud` | Implemented, local pass | Draft, mergeable against base, shared rollout pending |
| S3-DEV-04 Employee Create/Edit | #125 | #157 → `feat/S3-DEV-03-employee-list` | Implemented, local pass | Draft, mergeable against base, shared rollout pending |
| S3-DEV-05 Employee Delete/Restore | #126 | #158 → `feat/S3-DEV-04-employee-create-edit` | Implemented, local pass | Draft, mergeable against base, shared rollout pending |
| S3-DEV-06 Job History CRUD | #127 | #159 → `feat/S3-DEV-05-employee-soft-delete-restore` | Implemented, local pass | Draft, mergeable against base, shared rollout pending |
| S3-DEV-07 Employee Profile/Timeline | #128 | #160 → `feat/S3-DEV-06-job-history-crud` | Implemented, local pass | Draft, mergeable against base, shared rollout pending |
| S3-DEV-08 HR rights/privacy | #129 | Local `b4518c8` → `feat/S3-DEV-07-employee-job-timeline` | Implemented, local pass | Publication awaits authorization, shared rollout pending |

1. Confirm the reviewed target schema contains migration 013, merged to main in #150. Review and publish separate HR DBA commit `b048c49`. On an approved schema clone, check dependencies, view and table grants, RLS, runtime role access including the account row locks, and the trusted audit writer. Check Department and Job separately for direct Data API exposure before shared release. The snapshot uses VARCHAR(60) for their stamps. Confirm that the approved target accommodates its longest allowed actor identity before rollout.
2. Review #111 through #160 in the order above, then S3-DEV-08. Review each PR against its shown base. After each parent reaches main, retarget its child. If the team uses squash merges, reconcile ancestry and verify the child diff before retargeting. Confirm the final implementation reaches main. A merge into a stacked branch alone does not release to main.
3. When combining with Product, preserve the Product router and body error handling and both HR routers in `src/create-app.js`. The latest detached HR stack merged cleanly onto the previous combined integration tree.
4. Apply the reviewed database prerequisites on the approved staging target before deploying the HR app. Smoke-test HR API and UI with the four role personas, check PostgreSQL audit consistency, and check direct Data API grants with browser roles. Keep the combined evidence separate from PR #153's verification-only changes.
5. Keep Issue #122 open. The latest local count is 22/36 with all 13 HR rights, and deployed acceptance remains pending. Sales and Reports contribute 0/14. Maintain explicit ownership for remaining Sales and Reports application verification.
