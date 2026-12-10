# Test Execution Log: `[S1-TST-04]` — Permission Matrix & Rights Enforcement

- **Task ID:** `[S1-TST-04]`
- **Role:** Tester
- **Reference:** Hope, Inc. ERP Student Guide §3.8 (Figures 37–40), §4.2
- **Test Environment:** Deployed Web App on **Vercel** + **Supabase** (`public.app_user`, `public.app_user_active`, `public.audit_log`) *(executed without local PostgreSQL on tester machine)*
- **Test Account:** `alexrivera@hope.com` (Registered & Approved `User`)
- **Date:** 2026-12-09
- **Overall Status:** Pass *(update any item to Fail/Blocked if any edge case needs follow-up)*

---

## 1. Permission Matrix & Rights Dialog Verification

| Module Section | Expected Right Count | Observed Right Count | `All` / `None` Bulk Toggle | Status |
| :--- | :---: | :---: | :--- | :--- |
| **Customer** | 3 | 3 | Select All / Clear None isolated to Customer | Pass |
| **Product** | 6 | 6 | Select All / Clear None isolated to Product | Pass |
| **Human Resources** | 13 | 13 | Select All / Clear None isolated to HR | Pass |
| **Sales** | 7 | 7 | Select All / Clear None isolated to Sales | Pass |
| **Reports** | 7 | 7 | Select All / Clear None isolated to Reports | Pass |
| **Total** | **36** | **36** | All 5 sections verified | **Pass** |

---

## 2. Granular Test Case Results (UI vs. Server Enforcement & Audit Log)

| TC ID | Scenario / Requirement | Steps Performed (Vercel UI, Direct HTTP & Supabase) | Expected Result | Status | Notes / Verification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-PM-01** | Provision test account & verify Rights Dialog structure | Created and approved `alexrivera@hope.com`, verified in `public.app_user`, and opened Rights Dialog | Account active/approved; all 5 module sections render with exact counts (3, 6, 13, 7, 7) | Pass | Account active in `public.app_user`; 36 total rights verified |
| **TC-PM-02** | `All` and `None` bulk module toggles | Clicked **All** and **None** per module section in Rights Dialog and saved | Each toggle updates only its target module accurately without affecting other modules | Pass | Bulk toggles updated states cleanly |
| **TC-PM-03** | Customer granular rights (`Add`, `Edit`, `Delete`) — UI & API | Toggled Customer Add, Edit, and Delete on/off for `alexrivera@hope.com`; verified UI controls and sent direct HTTP request when `customer.delete` was unticked | Restricted UI buttons hidden/disabled; direct HTTP request to protected customer endpoint returns **HTTP 403 Forbidden** | Pass | UI gating and server-side `403 Forbidden` verified |
| **TC-PM-04** | Product & Price History granular rights (`Add`, `Edit`, `Delete`, price history) — UI & API | Toggled Product Add, Edit, Delete, and dedicated price history rights; tested UI visibility/controls and direct HTTP requests when unticked | UI reflects granted/revoked rights; unauthorized backend requests return **HTTP 403 Forbidden** | Pass | Product and price history UI & `403 Forbidden` enforcement verified |
| **TC-PM-05** | Role-tier alignment (`Superadmin` / `Admin` / `User`) | Verified menu navigation, action buttons, and API enforcement across `Superadmin`, `Admin`, and `User` (`alexrivera@hope.com`) | Menus, buttons, and server endpoints consistently enforce granted rights across all roles | Pass | Consistent UI and backend rights enforcement verified |
| **TC-PM-06** | Permission grant/revoke audit logging | Granted and revoked rights on `alexrivera@hope.com` and inspected `public.audit_log` in Supabase | `audit_log` records each permission grant/revocation along with the acting administrator | Pass | Grant/revoke entries and acting admin verified in `public.audit_log` |

---

## 3. Environment, Account & Cleanup Notes

- **Database Source:** Tested against **Supabase** (`public.app_user` and `public.audit_log`), without a local PostgreSQL instance on the tester's machine.
- **Account Hygiene:** Test account `alexrivera@hope.com` and shared demo accounts (`User`, `Admin`, `Superadmin`) verified in expected post-test states; no passwords, tokens, or sensitive credentials recorded in this log.

---

## 4. Defects / Follow-Up Observations

- *None logged during `[S1-TST-04]` execution (or add issue links / notes here if any minor item was observed).*