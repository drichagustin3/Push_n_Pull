# Sprint 3 Test Report — 3TST-01 (Department & Job Management Workflows)

- **Task ID & Name:** `3TST-01` — Department and Job management workflow test scenarios & verification
- **Reference:** Student Guide §3.5 (Figures 18, 19, 21, 22) & §4.3 (Test Every Role)
- **Automated Suites:** `test/departments-postgres.test.js`, `test/jobs-postgres.test.js`, `test/hr-rbac-privacy-postgres.test.js`
- **Target URL:** `https://push-n-pull-tau.vercel.app`
- **Date:** December 10, 2026
- **Status:** `Pass (All Scenarios Verified; Zero Defects Found)`

---

## 1. Jobs Workflow Verification

| Test Scenario | Expected Behavior | Outcome | Notes |
| :--- | :--- | :---: | :--- |
| **Create Job** | Creates a new job using a unique `jobCode` and description while enforcing input/uniqueness validation | **Pass** | Verified creation with unique `jobCode` and description |
| **Edit Job Description** | Updates an existing job's description and persists changes cleanly | **Pass** | Verified description update and `EDIT` audit stamp |
| **Soft-Delete Job** | Marks job `status = 'Inactive'` (`is_deleted = true`) and records an audit `stamp` | **Pass** | Verified soft delete transitions row to `Inactive` with audit stamp |
| **Restore Job** | Restores an `Inactive` job back to `Active` status | **Pass** | Verified restore brings job back to `Active` |
| **Search & Filtering** | Filters job rows accurately by search query | **Pass** | Verified search returns matching job records |

---

## 2. Departments Workflow & Referential Integrity Verification

| Test Scenario | Expected Behavior | Outcome | Notes |
| :--- | :--- | :---: | :--- |
| **Create & Edit Test Department** | Creates a synthetic test department and updates its department name cleanly without affecting live records | **Pass** | Verified using a dedicated testing department |
| **Soft-Delete & Restore Test Department** | Soft-deletes an unlinked department to `Inactive` and restores it back to `Active` | **Pass** | Verified full soft-delete and restore lifecycle on the test department |
| **Referential Integrity / Foreign-Key Guard** | Blocks deletion when a department is linked to active job history records | **Pass** | Attempting to delete a linked department displayed `"This department has active job history and cannot be deleted."` and preserved the record |

---

## 3. Role Perspectives — Admin vs. Standard User (Student Guide §3.5 & §4.3)

| Role Perspective | Expected Visibility & UI Controls | Outcome | Notes |
| :--- | :--- | :---: | :--- |
| **Admin View** | Soft-deleted (`Inactive`) rows are visible and shaded; status filter tabs (`Active` / `Inactive` / `All`) appear; `Status` and `Stamp` audit columns are displayed | **Pass** | Confirmed across both Department and Job tables |
| **Standard User View** | Only `Active` rows appear; status filter tabs and `Status` / `Stamp` audit columns are completely absent | **Pass** | Confirmed `Inactive` rows and audit metadata are hidden from standard users |

---

## 4. Defects Found

- **Bugs Logged:** `0` — All Jobs, Departments, referential integrity, and Admin vs. User role perspective checks passed with no defects.