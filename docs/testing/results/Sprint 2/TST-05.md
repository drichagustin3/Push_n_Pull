# Sprint 2 Test Report — 2TST-05 (Smoke & Sprint 1 Regression)

- **Branch:** `2tst5`
- **Target URL:** `https://push-n-pull-tau.vercel.app`
- **Smoke Account:** `qa.tester@hope.com`
- **Date:** December 10, 2026
- **Status:** Passed (Regression findings documented, verified, and restored)

## 1. Automated Test Suite (`npm test`)
- **Result:** Pass (0 failures)
- **Details:** Executed `npm test` against `https://push-n-pull-tau.vercel.app` with `SMOKE_EMAIL=qa.tester@hope.com` and `SMOKE_PASSWORD` configured.
- **Counts:** 220 total tests across 4 suites — **191 passed**, **29 skipped**, **0 failed** (`12170.4227 ms` / ~12.17s).

## 2. Sprint 1 Feature Regression Checks

### Check 1 — Registration, `bcrypt` Hashing & Session Cookie Handling
- **Result:** Pass (pending-approval gate verified)
- **Details:** New account registration flow requires administrator approval before login access is granted; attempting to sign in with an unapproved account returned HTTP `403 Forbidden` with `{"error":"account_pending","message":"Your account is awaiting approval."}`. Password hashing (`bcrypt` `$2a$`/`$2b$`), session cookie handling, and synthetic test account cleanup were confirmed.

### Check 2 — Blocked / Unauthenticated Access on `/api/customers` & `/api/products`
- **Result:** Pass
- **Details:** Requests to `GET /api/customers` and `GET /api/products` without an active authenticated session were rejected with HTTP `401 Unauthorized` and `{"error":"unauthenticated","message":"Please sign in again."}`.

### Check 3 — Admin User Management Hides `superadmin` Accounts
- **Result:** Pass
- **Details:** Signed in as an Admin (non-`superadmin`) and opened User Management; `superadmin` accounts were hidden from the Admin view.

### Check 4 — Last-Remaining-`superadmin` Protection Guard
- **Result:** Pass (After Restoration & Re-Test)
- **Initial Observation & Recovery:** Out of 3 `superadmin` accounts in the environment, blocking/deleting another `superadmin` succeeded while multiple active `superadmin` accounts were present (`is_deleted = TRUE` / inactive status). The affected account was restored in Supabase (`is_deleted = FALSE`, `role = 'superadmin'`, `blocked = FALSE`, and `status = 'active'`).
- **Guard Verification:** Verified `protectLastSuperadmin` (`role='superadmin' AND status='active' AND NOT blocked AND NOT is_deleted`, rejecting when active `superadmin` count `<= 1` with HTTP `403` and `"Action blocked: Cannot remove, demote, or disable the last remaining Superadmin."`) across `blockUser`, `changeRole`, and `removeUser`, and confirmed the re-test passed with all `superadmin` accounts restored to active, unblocked, non-deleted state.

## 3. Summary & Sign-Off
- All `2TST-05` checks and guard verifications are complete, database state is clean and restored, and `docs/testing/results/Sprint 2/TST-05.md` is ready for commit and PR review on branch `2tst5`.