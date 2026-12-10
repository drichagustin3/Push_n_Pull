# Sprint 3 Regression Test Log — 3tst5 (Sprints 1–2 & Smoke Suite)

- **Branch:** `3tst5`
- **Date:** 2026-12-11
- **Database Target:** `hopedb_hr_3tst4c_test` (`127.0.0.1:5432`)
- **Batch Regression Totals:** 173 tests run — **154 passed**, **4 failed** (initial `smoke-login-main.test.js` run without `SMOKE_URL`), **15 skipped** (`10880.91 ms`)
- **Targeted Smoke Run (`test/smoke-login-main.test.js` with `SMOKE_URL` set):** 4 tests run — **1 passed** (env config), **3 failed** (`GET /` returned `404 Not Found`; `POST /api/v1/auth/login` returned `404 Not Found`; direct probe to `/api/health` also returned `404 Not Found`)

## 1. Sprint 1 Feature Regression (Auth, Sessions, Passwords, Users & Superadmin)
- **Status:** Passed (unit/form/guard suites); live PostgreSQL integration suites skipped without explicit opt-in flags (`AUTH_INTEGRATION`, `RESET_INTEGRATION`, `USERS_INTEGRATION`, `SUPERADMIN_INTEGRATION`, `RIGHTS_INTEGRATION`).
- **Verified Areas:** Authentication config/guards, login/logout/password-setup flows, account blocking/status/session revocation checks, Superadmin role/target protections, and action/permission checks.

## 2. Sprint 2 Feature Regression (Customers, Products, Price History & 9 Rights)
- **Status:** Passed (unit/form/service/validation suites); isolated disposable DB/runner suites skipped (`hopedb_customer_test`, `hopedb_product_test`, `run_price_history.py`, `run_product_writes.py`, `run_action_rights.py`).
- **Verified Areas:** Customer and Product forms/validation/state UI behavior, price validation/service logic, permission synchronization, and action security/audit logging.

## 3. Automated Smoke Testing (`test/smoke-login-main.test.js` & Core App/Server Checks)
- **Core App/Server/Config Checks:** Passed (`/health`, `/api/health`, 404/400/413 handling, config validation, `src/server.js`, and `scripts/check-db.js`).
- **Remote Smoke Suite (`test/smoke-login-main.test.js`):** Environment check passed once `SMOKE_URL`, `SMOKE_EMAIL`, and `SMOKE_PASSWORD` were set, but `GET /` and `POST /api/v1/auth/login` both returned `404 Not Found` (and direct `GET /api/health` also returned `404 Not Found`).

## 4. Findings & Follow-Ups
- **Remote Smoke Target `404 Not Found` (`/` and `/api/health`):** Deferred re-verification to the final Sprint 3 tester task after routing/deployment updates (`module.exports = handler` in `src/index.js` and rewrite rules in `vercel.json`) are deployed.
- **Opt-In DB Suites:** Re-run opt-in integration suites (`AUTH_INTEGRATION=1`, `RESET_INTEGRATION=1`, `USERS_INTEGRATION=1`, `SUPERADMIN_INTEGRATION=1`, `RIGHTS_INTEGRATION=1`) and disposable fixture runners when validating live database transactions end-to-end.
