# Test Execution Log: `[S1-TST-03]` — User Management

- **Task ID:** `[S1-TST-03]`
- **Role:** Tester
- **Reference:** Hope, Inc. ERP Student Guide §1.2, §3.8 (Figures 35–36)
- **Test Environment:** Deployed Web App on **Vercel** + **Supabase** (`public.app_user` / `public.app_user_active`) *(executed without local PostgreSQL on tester machine)*
- **Date:** 2026-12-09
- **Overall Status:** Pass *(update any item to Fail/Blocked if any edge case needs follow-up)*

---

## 1. Test Case Results

| TC ID | Scenario / Requirement | Steps Performed (Vercel UI + Supabase) | Expected Result | Status | Notes / Verification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-UM-01** | Admin cannot see Superadmin accounts | Signed in as `Admin` on Vercel and opened **User Management**; compared against `public.app_user` | Superadmin accounts are completely absent from the Admin user list | Pass | Superadmin accounts hidden from Admin view |
| **TC-UM-02** | Admin cannot modify peer Admin rows | Viewed peer `Admin` rows while signed in as `Admin` | Peer Admin rows show a dash (`—`) in `ACTIONS` and cannot be modified | Pass | Peer Admin actions restricted to `—` |
| **TC-UM-03** | Superadmin sees and manages all users | Signed in as `Superadmin` and opened **User Management** | All user tiers (`Superadmin`, `Admin`, `User`) are visible and manageable (subject to last-superadmin guard) | Pass | Full visibility and management available for Superadmin |
| **TC-UM-ADD-01** | Add new user & first-login flow | Created a new `User` via **+ Add User**, verified row in `public.app_user`, and tested initial login | Row persists in `public.app_user` as `User`; first login prompts initial password setup and opens `User` view with rights-gated modules | Pass | Verified in `public.app_user`; initial password prompt and empty-rights `User` view confirmed |
| **TC-UM-APR-01** | Account approval / activation | Tested approval/activation flow on test user and checked `public.app_user` | Account is active/approved and able to sign in with updated state | Pass | Approval/activation flow verified |
| **TC-UM-EDT-01** | Edit user details | Edited test user fields in **User Management**, saved, and checked `public.app_user` | Updates persist across reload and in `public.app_user` with updated audit stamp | Pass | Edits persisted in UI and `public.app_user` |
| **TC-UM-DLG-01 / 02** | Admin role delegation & escalation guard | Tested role assignment/delegation behavior across `Superadmin` and `Admin` sessions | Role updates work as permitted; regular `Admin` cannot escalate to `Superadmin` or modify peer `Admin`s | Pass | Role boundaries and delegation rules verified |
| **TC-BLK-01** | Block active user UI state | Blocked test user from **User Management** | Status badge turns red (`Blocked`) and action button updates to `Unblock` | Pass | Red badge and `Unblock` control confirmed |
| **TC-BLK-02** | Immediate rejection of blocked user | Attempted login / authenticated access while user was blocked | Blocked user is immediately prevented from signing in / accessing protected endpoints | Pass | Blocked access rejected immediately |
| **TC-BLK-03** | Unblock user & restore access | Unblocked test user and signed back in | Status returns to `Active`, action reverts to `Block`, and user logs in normally | Pass | Unblock and re-login verified |
| **TC-SA-01** | Last-superadmin safeguard | With a single active `Superadmin` in `public.app_user`, attempted delete, demote, and block | Fails with **HTTP 403 Forbidden** and a clear warning message; sole Superadmin remains active | Pass | HTTP `403` guard and warning verified |

---

## 2. Environment, Account & Cleanup Notes

- **Database Source:** Tested against **Supabase** (`public.app_user`), not a local PostgreSQL instance on the tester's machine.
- **Demo & Presentation Accounts:** Shared demo accounts (`User`, `Admin`, `Superadmin`) were preserved; dedicated `User` account setup for the professor presentation and temporary test data cleanup handled as needed.
- **Secrets & Data Hygiene:** No passwords, tokens, or sensitive credentials recorded in this log.

---

## 3. Defects / Follow-Up Observations

- *None logged during `[S1-TST-03]` execution (or add issue links / notes here if any minor UI or API item was spotted).*