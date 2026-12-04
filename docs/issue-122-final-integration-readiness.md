# Issue #122 final integration evidence

GitHub records Issue #122 as closed and verification PR #153 as merged to main at e2473dc. The seed and catalogue verification shipped in #153. The issue's end-to-end acceptance remains partial. This follow-up records new local evidence and does not change the seed, test tooling, application, or migrations.

## Evidence status on 4 December 2026

The results below describe the historical Product and HR rehearsal at a13d874. The Product and HR integration PRs #172–#176 subsequently merged into main. Their repository status is separate from the hosted migration ledger and effective grants.

At main 9c6867b, Sales Header #190 and Sales Details #191 are integrated. Payments #192 was reverted by #200. Reports Part 1 #193 and the stacked Reports Part 2 #194 have scoped local evidence. The exact #193 candidate fbd3ed5 passed 179 default tests with 24 skips and 87 opt-in PostgreSQL regressions. The simulated Part 2 stack passed seven analytics tests. The 22/36 table below is the historical count from the earlier rehearsal. The later 36/36 evidence covers individual local API rights across the Sprint 4 rehearsal candidates and fixtures. It does not establish coverage on current main or hosted acceptance.

Hosted release remains pending. Verify client-role denial on the HR views, the migration ledger and the actual runtime role before deployment.

## Candidate checkout

The disposable integration started from origin/main b212885. The following review candidates all target main directly.

| Candidate | Branch | Tested head |
|---|---|---|
| Product database | fix/S2-DBA-product-state-price-contract | f7c3b07 |
| Product application | fix/S2-product-form-regression | ca51903 |
| HR database | fix/S3-DBA-hr-integration-contract | 5d625ec |
| HR application | fix/S3-hr-app-integration | 876a29a |

The application simulation was a13d874. It has the same tree as the prior combined checkout fecce9c. The original HR recovery ef75c3c includes the HR database changes. Use either that combined HR branch or the split HR application and database candidates. For independent review, use the split branches. The simulation left the existing Department, Job, and Employee routes intact and recovered DEV-06 through DEV-08. DEV-01 through DEV-05 already appear on main.

## Regression results

| Check | Local result |
|---|---|
| Full npm test | 179 passed, zero failed, 20 default skips |
| Original Product form assertion | Pass with the tracked test unchanged |
| Customer, Product, and Price History exact actions | 15/15 checks, covering all nine rights, including a run using a non-superuser trusted database role |
| Customer state | 11/11 |
| Employee and Job History | 12/12 |
| HR rights and privacy with Edge | 17/17, covering all 13 rights |
| HR referential integrity | Nine SQL checks and current assignment probe passed |
| Auth, reset, rights, users, and Workspace | 38/38 |
| Prior same-tree opt-in regression | All 19 database scenarios skipped by default passed separately, including the legacy suites through a disposable Windows loopback adapter. Native Unix-socket transport and the POSIX file-permission check remain unverified. |

Edge exercised the real Workspace Product route and Price History and the authenticated HR routes. The preceding same-tree lifecycle run covered 16 HR mutations and Product and Price History create/edit and state transitions. The checked-in HR prototype uses its own static workspace layout, role preview and fallback data. It is design evidence. The live workspace uses server-rendered module routes. Edge reproduced an incorrect Workspace access-loss banner on the authorized HR profile and an interaction regression on standalone products.html. The live Product page passed its own editor and Price History checks. Design reconciliation and the shared environment acceptance described below remain pending.

## Acceptance status

| Module | Exact rights verified locally |
|---|---:|
| Customer | 3/3 |
| Product and Price History | 6/6 |
| Human Resources | 13/13 |
| Sales | 0/7 |
| Reports | 0/7 |
| Total | 22/36 |

Sales still needs its header and detail action flows, missing and inactive reference validation through the application, and verified line total behavior. Reports still needs the seven permission-gated routes and reconciliation against the same transaction fixtures. SQL FK, rollback and historical-price probes do not establish those application outcomes.

## Database and rollout dependencies

Customer migration 20261129120000 and the Customer application are already on main. Apply the Product contract 20261129130000 and HR migrations 20261129140000, 20261129150000 and 20261129160000 in version order after the earlier schema and snapshot prerequisites. The schema-only fresh fixture and representative existing-data upgrade passed. The upgrade preserved rows, audit snapshots, account state, foreign keys, view metadata, trusted grants and historical price results. A raw filename-sorted replay on a blank PostgreSQL database fails at migration 007 because Product tables do not exist yet. Use the ordered bootstrap with the documented snapshot prerequisites.

The PostgreSQL fixture reproduced the commercial browser-role grants declared in the tracked snapshots. The separate 20261129170000 grant candidate at faab876 blocked the tested browser-role access while preserving trusted view and price RPC access. The target's effective grants, RLS, exposed schemas and all exposed views and RPCs require approved verification before deployment. Test the actual trusted server role, including catalogue row locks and audit writes. All review runs used disposable local PostgreSQL fixtures.

## References

- [Earlier Issue #122 verification](issue-122-integrated-verification.md)
- [Final system audit](final-system-audit.md)
- [Issue #122](https://github.com/drichagustin3/Push_n_Pull/issues/122)
- [Merged verification PR #153](https://github.com/drichagustin3/Push_n_Pull/pull/153)
