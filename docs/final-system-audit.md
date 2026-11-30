# HOPE ERP final Sprint 1–3 audit

## Executive summary

The final local application checkout is `6630810f477e3230912fb0e827578459088975a2`. It includes `origin/main` at `6bdf6e4`, the reviewed Customer and Product integrations, all eight HR developer tasks, the separate HR database contract, and four focused audit branches. The Issue #122 verification files remain on their dedicated branch.

**Local application verification is 22/36 rights.** Customer is 3/3, Product and Price History 6/6, and HR 13/13. Sales and Reports have no mounted implementations found in the reviewed refs. Enabling the remaining catalogue rights cannot substitute for the missing business workflows. The [36-right and role verification matrix](issue-122-integrated-verification.md) records each route and result.

## Accomplishments and integration status

| Work | Implementation and evidence | Integration and deployment |
|---|---|---|
| Sprint 1 app, DB pool, session, auth and recovery | Reviewed Express mounting, JSON bounds, origin checks, session regeneration and invalidation, role/account guards, bcrypt, setup and reset token logic, and link expiry. Live auth and local SMTP tests passed. | Landed Sprint 1 code is on main. Shared SMTP, host, cookie and proxy settings require target validation. |
| Sprint 1 User Management, blocking, rights and audit | Live tests verified role hierarchy, peer Admin restrictions, blocked sessions, rollback, conditional last-Superadmin protection, and 36 rights across five modules. Setup passed using the approved DBA-05 roster in disposable PostgreSQL. | Present in combined checkout. Deployment configuration remains unverified. |
| Sprint 2 Customer | Directory/Create/Edit and recovered Delete/Restore with migration 120000. Live Customer lifecycle and distinct rights passed, including Sales dependency block and audit rollback. | #154 and #155 both target main. #154 is a runtime prerequisite of #155. #93 merged into a feature branch. |
| Sprint 2 Product/Price | Recovered #95–#98 and verified validation and current/as-of price logic, lifecycle rights and effective-date behavior locally. | The original PRs merged into the Product feature branch. The recovery app and DBA branches are local. |
| Sprint 3 HR | All eight tasks are implemented and verified locally. The final 13-right test exercised granted and revoked API and UI access, compensation privacy, failed writes, audit, inactive rows and Restore. | Eight PRs remain open, with #156–#161 drafts. Database guard #150 is merged. Separate HR contract `b048c49` is local. |
| Issue #122 | Existing seed is unchanged. Live fixtures verified bcrypt, conflicts, persistence, concurrency, approved onboarding, and role gating. The verification runner and report are current locally. | Remote #153 still points to `ecbd766`. Share the verification-only follow-up in #153 after approval. |

GitHub was checked during this audit. Local `main` is behind `origin/main`; the audit used `origin/main`. GitHub showed the open PRs mergeable against their listed bases. Mergeability does not certify runtime dependencies or deployment.

| Task | Issue | PR | Local | Remote PR head | Implementation/test status | Base or integration | Deployment |
|---|---|---:|---|---|---|---|---|
| Department | #108 | #111 | `4068f14` | `4068f14` | Complete, pass | Open → main | Pending |
| Job | #109 | #113 | `8b3cf41` | `8b3cf41` | Complete, pass | Open → Department | Pending |
| HR guard | #139 | #150 | `4f96d56` | `4f96d56` | Complete, 9/9 integrity checks | Merged to main at `c1432f7` | Shared migration state unverified |
| Test accounts and acceptance | #122 | #153 | `e51468b` plus this audit commit | `ecbd766` | Seed complete, 22/36 verified | Draft → main | Verification only |
| Customer database contract | #122 dependency | #154 | `833ad07` | `833ad07` | Local fresh and upgrade tests pass | Open → main | Pending |
| Customer application | #122 dependency | #155 | `6f3a7c2` | `6f3a7c2` | Local lifecycle passes | Open → main | Pending #154 contract |
| Employee directory | #124 | #156 | `f6af48a` | `f6af48a` | Complete, pass | Draft → Job | Pending |
| Employee Create/Edit | #125 | #157 | `9585fe6` | `9585fe6` | Complete, pass | Draft → #156 | Pending |
| Employee Delete/Restore | #126 | #158 | `eb8c052` | `eb8c052` | Complete, pass | Draft → #157 | Pending |
| Job History CRUD | #127 | #159 | `21b6261` | `21b6261` | Complete, pass | Draft → #158 | Pending |
| Employee Profile/Timeline | #128 | #160 | `39f649c` | `39f649c` | Complete, pass | Draft → #159 | Pending |
| HR rights and privacy | #129 | #161 | `b4518c8` | `b4518c8` | Complete, pass | Draft → #160 | Pending |
| Product application recovery | #122 dependency | #95–#98 originals | `9c79e81` | recovery branch local | Complete, pass | Publish separately after review | Pending DBA |
| Product database contract | #122 dependency | planned | `f7c3b07` | local | Complete, fresh/upgrade pass | Publish separately after review | Pending |
| Employee/History database contract | #122 dependency | planned | `b048c49` | local | Complete, fresh/upgrade pass | Publish separately after review | Pending |
| README attribution | Docs | #162 | `516668c` | `516668c` | Open, one-line change | Independent → main | No runtime effect |

## Findings and corrections

| ID | Severity | Reproduction and expected result | Actual and root cause | Ownership and resolution | Status |
|---|---|---|---|---|---|
| W-01 | P2 | Enable Workspace PostgreSQL test and request anonymous `/`. Public landing must be served with sign-in. Authenticated `/account` must be protected and reachable. | `test/workspace-postgres.test.js:86` asserted `Location: /account`; actual header was null. #88 introduced the public route and #101 integrated sign-in. | Workspace test contract. `837256e` checks HTTP 200, HTML content type and real sign-in controls while retaining authenticated /account and permission assertions. | Fixed and passed locally |
| DB-01 | P1 | On a disposable schema apply the checked-in Job and Department grants. Check effective browser privileges and RLS. | `supabase/schemas/public/tables/job.sql:34` and `department.sql:34` grant direct rights to both browser roles. Both relations had RLS false in the reproduced schema. | HR DBA. `9ec83ca` removes direct privileges from the lookup tables and dependent public views, verifies inherited grants, and preserves trusted access. | Fixed locally. Shared state unverified |
| DB-02 | P1 | Run a Job edit with the snapshot trigger and a valid 64-character actor email. Expect one committed write and a full audit actor. | PostgreSQL rejected the stamp with `value too long for type character varying(60)`. Job and Department share the snapshot stamp trigger. Direct type widening fails when active views depend on the column. | HR DBA. `c056c10` widens both stamp columns, preserves supported view definitions, ownership and grants, and fails safely if custom dependencies need review. | Fixed locally. Both writes, both view stamps, trusted grants and two audit entries verified |
| DB-03 | P1 | Apply the checked-in Customer, Product and Price History ACLs to a disposable schema and check browser access. | Browser roles had direct table rights while RLS was false. See the respective `supabase/schemas/public/tables/*.sql` grant statements. | Customer/Product DBA. `faab876` restricts tables and dependent public views while preserving trusted access. | Fixed locally. Shared state unverified |
| DB-04 | P1 release gate | Inspect Sales and Sales Detail using the same ACL probe. | Snapshot grants plus no RLS reproduced direct browser read and update privileges. Runtime exposure is unknown. | Sprint 4 Sales DBA owner requires assignment. Design Sales grants/RLS with the actual transaction paths. | Open. Sales scopes were preserved |
| P-01 | P1 | Run `test/products-form.test.js` on clean main and the recovered Product checkout. Missing capabilities must fail closed. | Main 4/5, recovered 5/5. Main renders no disabled state for the legacy action assertion. | Covered by reviewed recovery `9c79e81`. Preserve Product body-error handling when routers are combined. | Recovered locally, integration pending |
| C-01 | P1 | Earlier equivalent clean-baseline and #153 tests returned Customer `503 customer_stamp_unavailable`. | Snapshot audit actions use ADD/EDIT, while the older API tried CREATED/EDITED as audit actions. Row labels and log actions have separate contracts. | Resolved in reviewed #154/#155. The final migrated lifecycle and target-contract suites passed. | Recovered locally, integration pending |
| BR-01 | P2 decision | Compare salary rules in #127/#128 and the actual `salary_ck`. | Database and #127 allow zero. #128 says positive. The upgrade fixture preserved an existing zero salary. | Product requirements and HR DBA maintainers must decide how to treat zero for new and existing rows. | Existing rule retained |
| BR-02 | P1 decision | Check a sale with two units at an as-of price of 12.34. Add a later price, then edit the original historical price in a rolled-back test. | The later price does not change the total of 24.68. Changing the eligible historical price to 15 changes the derived total to 30. The Guide derives totals at query time, and the schema has no immutable transaction price snapshot. | Sales/Reports owners must agree whether finalized totals are immutable and design the required rule before implementation. | Observed behavior documented, requirement undecided |
| R-01 | P3 documentation | Compare #153 remote description with final local evidence. | Remote description still lists earlier module blockers. | Verification branch adds current deployed-versus-local status, regression commands and 36-right matrix. | Locally corrected, PR description update pending approval |

The new grant migrations only modify ACLs on implemented entities and dependent public views. The upgrade test checks trusted grants, ownership and view options and fails if expected access is lost. Password hashes, setup tokens and other technical fields are handled separately by Sprint 1 guards and audit redaction. The release still needs proof of the actual exposed schemas, SQL roles, RLS, extra views/RPCs and trusted connection credentials on the approved target. No production exposure finding is asserted.

## Database and security verification

- The runner bootstraps a schema-only DBA-02 source, then applies the ordered SQL prerequisites. The upgrade harness recreates pre-contract snapshot column widths and applies S2 006–008, HR 010–013 and the six reviewed/proposed contracts in order. The original 009 file is a verification script. A raw filename-sort replay of the mixed legacy tree is not a supported clean install.
- A representative upgrade preserved existing account state and bcrypt hash, grants, audit snapshots, customer and product data, historical prices, Job History, zero salaries, sales headers/lines, view owners and options, and existing foreign keys. The as-of total was 24.68. The test verifies the trusted view grants and browser role denials. No real data is used.
- Customer and Product protect active Sales/detail references in their implemented lifecycle tests. Sales SQL probes cover missing references and rollback of failed lines. End-to-end inactive Sales reference rejection and report reconciliation require Sales and Reports routes.
- Reviewed session flags, origin guards, setup/reset issuance and reuse, parameterized queries, response projections, browser caching, rate-limit middleware, and body/error handling. Final HR and Customer/Product tests exercised exact rights after revocation. The npm registry audit reported zero advisories for the resolved production dependencies at the time of review. Review deployed secret/config handling independently.
- PostgreSQL test inspection found an elevated `handle_new_user()` snapshot trigger for Supabase Auth. No application data read path was found through that trigger. Validate its actual installation, ownership and grants when checking approved environment configuration. Browser-role checks on the local examined tables and views do not establish the hosted project's exposed schema configuration.

## Browser and performance evidence

Microsoft Edge exercised the public landing/sign-in, approved account setup, dashboard, User Management, 36-right dialog, Customer, Product, Price History, Department, Job, Employee, Profile and Timeline. At 1280px and 390px, the tested workspace screens had no document-wide horizontal overflow, script exceptions or same-origin 5xx responses. The Price History dialog closed using Escape. The migration-backed HR suite checked all 13 rights and privacy states. An additional Edge pass checked all nine Customer/Product controls with the matching right granted and revoked. Synthetic screenshots are in `%TEMP%\hope-final-audit-edge`.

Measured on disposable PostgreSQL 18 with 3,000 synthetic customers, 3,000 employees, 3,000 products and 12,000 prices. Representative substring queries ran in 1.05 ms (Customer) and 1.60 ms (Employee). Unfiltered current-price projection took 26.53 ms and produced 518,034 bytes before HTTP overhead. These measurements are local query-plan results. Propose bounded pagination after defining status counts, sorting and search behavior. The current half-megabyte payload at this size is a measurable reason to schedule the work. No query rewrite was needed to complete local acceptance.

## Commands and outcomes

On a disposable loopback PostgreSQL cluster, use the [HR fixture procedure](s3-dev-08-hr-security-verification.md#automated-runs-and-reproduction). Apply the two lookup migrations to both HR fixtures and retain the trusted role's required grants. The privacy fixture also needs the checked-in Department and Job active views and their audit/stamp trigger definitions. Run from the verification worktree:

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\verify-issue-122.ps1 -IntegrationRoot <combined> -PostgresBin 'C:\Program Files\PostgreSQL\18\bin' -Disposable -IncludeUpgrade -IncludeHr -HrDatabase hopedb_hr_employee_test -HrPrivacyDatabase hopedb_hr_privacy_test -EdgePlaywright <playwright-core-path> -EdgeEvidenceDirectory <local-evidence>
```

| Command/stage | Passed | Failed | Skipped | Exit |
|---|---:|---:|---:|---:|
| `npm.cmd test -- --test-reporter=tap`, final combined with Git for Windows OpenSSL | 179 | 0 | 20 | 0 |
| Combined runner Customer lifecycle | 11 | 0 | 0 | 0 |
| Combined runner Customer/Product action matrix | 15 | 0 | 0 | 0 |
| Combined runner seed PostgreSQL | 9 | 0 | 0 | 0 |
| Combined runner Department and Job | 2 | 0 | 0 | 0 |
| Combined runner Employee/History/Profile | 12 | 0 | 0 | 0 |
| Combined runner HR privacy and Edge | 17 | 0 | 0 | 0 |
| Combined runner `-IncludeUpgrade` | Preserved all asserted objects/data | 0 | 0 | 0 |
| Combined runner Sales SQL | 4 documented checks | 0 | 0 | 0 |
| Live Auth, Password Reset, Rights, User Management and Workspace | 38 | 0 | 0 | 0 |
| Standalone Superadmin, dedicated roster-free fixture | 9 | 0 | 0 | 0 |
| `node --test --test-reporter=tap database/tests/dba05-target.test.cjs` with OpenSSL | 4 | 0 | 1 POSIX | 0 |
| Product form on clean main | 4 | 1 | 0 | 1 |
| Product form combined | 5 | 0 | 0 | 0 |

The live auth command uses `node --test --test-concurrency=1 --test-reporter=tap test/auth-postgres.test.js test/password-reset-postgres.test.js test/rights-postgres.test.js test/users-postgres.test.js test/workspace-postgres.test.js` with `AUTH_INTEGRATION`, `AUTH_VERIFY_DBA04`, `RESET_INTEGRATION`, `RIGHTS_INTEGRATION`, `USERS_INTEGRATION` and `WORKSPACE_INTEGRATION` set to 1. Use a migrated `hopedb_auth_test` with synthetic Employee `00001`. An exploratory run included the last-Superadmin suite in this database and hit its intentional guard because the three approved roster rows existed. The dedicated suite passed separately with `SUPERADMIN_INTEGRATION=1` and an isolated migrated database without pre-existing Superadmins. The test uses only local SMTP and proves reset delivery to that fixture server.

The [earlier HR report](s3-dev-08-hr-security-verification.md#automated-runs-and-reproduction) accounts for the original 21 default skips. In this run, the OpenSSL target check ran. Reset, last-Superadmin and Workspace opt-in checks were run separately and pass with their fixtures. The POSIX file-mode check and Unix-socket variants for Customer list/writes and Product list/writes/state/price remain platform-specific reruns. The migrated Windows suites exercised Customer lifecycle and the nine exact rights. The separate live PostgreSQL TLS transport fixture still requires a compatible disposable setup. This is distinct from the passing TLS target/unit check.

## Changes and proposed PRs

| Branch | Commit | Scope/file |
|---|---|---|
| `test/workspace-public-landing-contract` | `837256e` | `test/workspace-postgres.test.js` |
| `fix/hr-lookup-data-api-grants` | `9ec83ca` | `supabase/migrations/20261129150000_hr_lookup_data_api_grants.sql` |
| `fix/hr-lookup-stamp-capacity` | `c056c10` | `supabase/migrations/20261129160000_hr_lookup_stamp_capacity.sql` |
| `fix/customer-product-data-api-grants` | `faab876` | `supabase/migrations/20261129170000_customer_product_data_api_grants.sql` |
| Issue #122 verification | this audit commit | Audit report, integrated matrix, `scripts/verify-issue-122.ps1` and `database/tests/verify_issue_122_upgrade.sql` |

Four local fixes are separate PR candidates. The verification update belongs in existing PR #153. None of these changes requires rewriting an applied migration. The test coverage and reproducible upgrade option are implemented enhancements with low product runtime risk. Bounded pagination is a P2 performance improvement with moderate implementation effort and regression risk around counts and sorting. Larger optional work includes loading-state consistency and moving the existing audit shell to a real role-scoped audit display. Neither is required to preserve Sprint 1–3 rights and each needs a separate scope.

## Release order and outstanding work

1. Before any shared operation, obtain maintainer approval, identify the actual database target and runtime role, inventory dependent views/grants/RLS, take a verified backup or confirm point-in-time recovery, and rehearse on a disposable schema clone. DBA-02, DBA-03, DBA-04 and DBA-06 plus confirmed snapshot-derived prerequisites must exist. Apply 006–008 and 010–013 according to the target's migration ledger, and use approved DBA-05 onboarding only. Treat 009 as verification. Recheck any Snapshot-only DDL before calling a target compatible.
2. Review Customer #154 then #155. Review Product DBA `f7c3b07` and application `9c79e81` separately. Review HR migration `b048c49` and the three audit DBA fixes. In the integration clone the ordered additive migrations are Customer 120000, Product 130000, HR 140000, HR lookup grants 150000, HR stamp capacity 160000, and Customer/Product grants 170000. Preserve runtime role grants required for queries, account row locks, and audit writes. Check actual browser-role RLS/grants and Sales exposure before opening shared traffic.
3. Review and integrate #111 → #113 → #156 → #157 → #158 → #159 → #160 → #161. Each child targets its parent until the parent reaches main. With squash merges, reconcile the child ancestry and compare the child-only diff before retargeting. Preserve Product body handling and all HR routers in `src/create-app.js`. Confirm resulting code reaches main through ancestry or verified equivalent diffs. Re-run regression and staging acceptance on the merge result. #162 is independently reviewable.
4. For Vercel, approve and apply database prerequisites first. Configure the trusted database connection and TLS, `APP_ORIGIN`, `APP_URL`, `SESSION_SECRET`, the reviewed proxy configuration, and the SMTP and sender settings. Deploy a preview and smoke-test sign-in, onboarding, reset delivery to an approved test mailbox, role visibility, grant/revoke, module lifecycle, and audit. Promote only after those checks. Keep the prior compatible application deployment available for rollback. For schema incidents, stop promotion, inspect transaction state, and use reviewed forward recovery or restore rehearsal procedures. Avoid replaying snapshots or reversing grants as an ad hoc rollback.
5. Assign Sprint 4 tasks through the project owner. Sales needs the seven header/detail rights, active Customer/Employee/Product validation, atomic writes, effective-date price handling, line totals and rollback. Reports needs the seven named reports, per-report grants, filters, HR privacy and reconciliation from the same Sales fixtures. Decide immutable-versus-derived historical sale amounts and Sales Data API access. Repository issue, PR and branch search found roadmap and DB artifacts, with no application implementation or named Sprint 4 owner. Keep Issue #122 open.

## Verdicts

| Area | Verdict |
|---|---|
| Sprint 1–3 implementation | Core application implementations recovered and verified on the local integrated stack. Several changes remain local or unmerged. |
| Code quality | Local regression clean. Targeted fixes use existing architecture. Windows database bootstrapping remains explicit and ordered. |
| Application security | Reviewed scoped HTTP/UI controls pass. Snapshot grant findings have local fixes for the implemented modules. Shared policy/configuration and Sales grants remain release gates. |
| Database integrity | Verified on local migrated and upgrade fixtures. Shared ledger, custom views, roles and data need target validation. |
| Human Resources | 13/13 rights verified locally. Shared acceptance pending integration and smoke tests. |
| Issue #122 assigned implementation | Seed and verification implementation complete locally. New evidence belongs in #153. |
| Issue #122 closure | Open. 14 Sales/Reports rights, inactive reference API verification and reconciliation remain outstanding. |
| Integration | Ready for staged review using the order above. Main does not yet contain the complete stack. |
| Shared deployment | Pending database and security approvals, actual target verification and reviewed staging deployment. |
| Sprint 4 | Ready for planning and assignment. Confirm Sales historical pricing and browser role policy before implementation. |
