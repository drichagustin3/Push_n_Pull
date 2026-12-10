# [S1-TST-05] Automated Smoke Test: Login and Main Page

- **Date:** 2026-12-10
- **Branch:** `feat/1tst5`
- **Target Environment:** `https://push-n-pull-tau.vercel.app/`
- **Test Account:** `qa.tester@hope.com` (password supplied via `SMOKE_PASSWORD` env var; omitted from report)
- **Runner:** `npm test` (`node --test` with native `fetch`, zero extra dependencies)

## What Was Verified

- **Startup & Login Page Reachability (`GET /`):** Confirmed HTTP `200` and presence of login form markup and password input.
- **Invalid Credential Rejection (`POST /api/v1/auth/login`):** Confirmed failed authentication (`400`/`401`), no session cookie issued, and no internal stack/database/account-existence details leaked.
- **Valid Sign-In & Session Establishment (`POST /api/v1/auth/login`, `GET /api/v1/auth/session`):** Confirmed HTTP `200`, session cookie issuance, and active session validation.
- **Main Workspace, Navigation & Metrics (`GET /workspace`, `GET /api/navigation`, `GET /api/dashboard/metrics`):** Confirmed HTTP `200` and main workspace rendering for the authenticated session.

## Test Run Summary

- **Total Tests:** 220
- **Suites:** 4
- **Passed:** 191
- **Failed:** 0
- **Skipped:** 29
- **Duration:** ~15.87s (`15867.6605 ms`)