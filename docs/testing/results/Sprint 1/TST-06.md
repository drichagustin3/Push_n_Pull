# Test Execution & Bug Triage Log: `[S1-TST-06]` — Bug Reports and Fix Verification

- **Task ID:** `[S1-TST-06]`
- **Role:** Tester / DB Admin
- **Reference:** Hope, Inc. ERP Student Guide §3.1–§3.8, §4.2–§4.3
- **Test Environment:** Deployed Web App on **Vercel** (`https://push-n-pull-tau.vercel.app`) + **Supabase** (`public.customer`, `public.customer_active`, `public.v_active_customer`, `public.audit_log`)
- **Branch:** `1tst6` (based on `feat/2tst1` commit `331efd0`)
- **Date:** 2026-12-10
- **Overall Status:** Pass (Defects Logged, Triaged, Resolved & Re-Verified)

---

## 1. Bug Logging & Triage

| Bug ID | Summary | Layer / Triage | Severity / Priority | Status |
| :--- | :--- | :--- | :--- | :--- |
| **BUG-01** | `public.customer` columns (`custname`, `address`, `stamp`) narrower than audit/field requirements (`customer_schema_unavailable` / HTTP `503`), with `ALTER COLUMN` blocked by dependent views `v_active_customer` and `customer_active` | Database Schema & Views | High / P1 | Resolved & Verified |
| **BUG-02** | `trg_set_stamp()` emits `ADD`/`EDIT`/`DELETE`/`RESTORE` via `audit_stamp(...)` while `writeCustomer` expects `CREATED`/`EDITED`/`DELETED`/`RESTORED` (`customer_stamp_unavailable` / HTTP `503`) | Database Trigger / API Contract | High / P1 | Resolved & Verified |

### Detailed Bug Reports

#### `BUG-01` — Narrow `public.customer` Column Widths & Dependent View Lock (`HTTP 503`)
- **Environment:** `https://push-n-pull-tau.vercel.app/workspace/customer` + Supabase
- **Severity / Priority:** High / P1
- **Assigned Layer:** Database Schema & Views
- **Steps to Reproduce:**
  1. Sign in as Admin on `/workspace/customer` and open **Add Customer**.
  2. Enter `C9999` / `Tester Cust` / `New Era Uni` / `COD` and click **Save customer**.
- **Actual Behavior:** Fails with HTTP `503` (`customer_schema_unavailable`) because `custname` (`varchar(20)`), `address` (`varchar(50)`), and `stamp` (`varchar(60)`) are narrower than audit/UI limits (`text`), and direct `ALTER COLUMN` operations are blocked until dependent views (`v_active_customer`, `customer_active`) are dropped and recreated.
- **Expected Behavior:** `custname`, `address`, and `stamp` use `text` with `v_active_customer` and `customer_active` recreated cleanly so customer creation succeeds with HTTP `201`.

#### `BUG-02` — Audit Stamp Action Format Mismatch on `public.customer` (`HTTP 503`)
- **Environment:** `https://push-n-pull-tau.vercel.app/workspace/customer` + Supabase
- **Severity / Priority:** High / P1
- **Assigned Layer:** Database Trigger / API Contract
- **Steps to Reproduce:**
  1. Widen `public.customer` columns (`custname`, `address`, `stamp`) to `text` and submit **Save customer** for `C9999`.
  2. Inspect the `503` response JSON payload.
- **Actual Behavior:** Fails with HTTP `503` (`customer_stamp_unavailable`) because `trg_set_stamp()` sets `ADD` / `EDIT` / `DELETE` / `RESTORE` via `audit_stamp(...)`, whereas `writeCustomer` validates `CREATED` / `EDITED` / `DELETED` / `RESTORED`.
- **Expected Behavior:** Customer mutations produce `CREATED`, `EDITED`, `DELETED`, and `RESTORED` audit stamps matching `writeCustomer` while keeping shared `audit_stamp(...)` behavior intact for other tables.

---

## 2. Resolution & Regression Verification

- **Fix Applied:**
  - Migration `supabase/migrations/20261210_fix_customer_schema_and_stamp.sql` (from `feat/2tst1`, commit `331efd0`) drops `v_active_customer` and `customer_active`, alters `custname`, `address`, and `stamp` to `text`, recreates both views inside `BEGIN ... COMMIT`, and binds `public.trg_set_customer_stamp()` (`CREATED` / `EDITED` / `DELETED` / `RESTORED`) on `public.customer`.
- **Re-Tested & Adjacent Regression Checks:**
  - **Customer CRUD & Soft-Delete/Restore (`C9999`):** Verified create (`201`, `CREATED` stamp), search/edit (`EDITED` stamp), soft-delete (`200`, `DELETED` stamp), and restore (`200`, `RESTORED` stamp).
  - **Referential Integrity / Dependency Guard (`C0004`):** Confirmed attempting to soft-delete a customer with active sales (`C0004`) returns HTTP `409` (`customer_has_dependencies`).
  - **RBAC & Visibility:** Confirmed Admin sees `Active` / `Inactive` / `All` status tabs and `Status` / `Stamp` columns, while Standard User hides status tabs, `Status` / `Stamp` columns, and soft-deleted records.
  - **Baseline Sprint 1 Checks (`[S1-TST-03]`–`[S1-TST-05]`):** Cross-referenced existing Sprint 1 test logs (`TST-03.md`, `TST 04.md`, `TST-05(SmokeTest).md`), where user management, permission matrix/audit logging, and smoke tests already passed with no additional open defects recorded.