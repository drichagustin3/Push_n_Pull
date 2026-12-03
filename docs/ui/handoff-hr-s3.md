# Sprint 3 HR Hi-Fi Mockups & Developer Handoff Notes (`S3-UIX-04`)

**Project:** Hope, Inc. ERP  
**UI Owner:** `@AshleyNicoleMarticio30` (UI/UX Designer)  
**Frontend Files:** `public/hr.html`, `public/hr.css`, `public/hr.js` (aligned with `workspace.css`, `customers.css` / `customers.js` conventions)  
**Backend Boundary (`src/`):** Route handlers, RBAC guards (`requireModuleAccess` / `requireRight` from `src/rbac/`), and PostgreSQL queries live under `src/hr/` and mount in `src/create-app.js`—no backend or schema edits made in `public/`.

---

## 1. Screen Mockup Specs & Layout

### Main HR Workspace (`Employees`, `Jobs`, `Departments`)
* **Shell:** Persistent `.ws-sidebar` (`HOPE, INC. ERP`) and `.ws-header` with active user, role badge (`Superadmin`, `Admin`, `User`), and role preview selector.
* **Tab Bar & Primary CTA:** `Employees`, `Jobs`, `Departments` tabs + `+ Add Employee` / `+ Add Job` / `+ Add Department` (visible to `Admin` and `Superadmin`).
* **Status Filter Tabs (`Admin` / `Superadmin` only):** `Active`, `Inactive`, `All` pills with live counts; hidden for standard `User` (active records only).
* **Search & Filter:** Debounced search (`200 ms`) across `empNo`, `firstName`, and `lastName` on `Employees` (and code/description/name on `Jobs` and `Departments`), plus department dropdown filter on `Jobs`.
* **Tables & Badges:**
  * `Employees`: `EMP NO`, `LAST NAME`, `FIRST NAME`, `GENDER` (`M`/`F`), `BIRTH DATE`, `HIRE DATE`, `SEP DATE` (`—` when blank), plus `STATUS` (`.badge`, `.badge-active`, `.badge-inactive` with `white-space: nowrap;`), `STAMP`, and `ACTIONS` (`History`, `Edit`, `Delete` / `Restore` for privileged roles).
  * `Jobs`: `JOB CODE`, `DESCRIPTION`, plus `STATUS`, `STAMP`, and `ACTIONS` for privileged roles.
  * `Departments`: `DEPT CODE`, `DEPARTMENT NAME`, plus `STATUS`, `STAMP`, and `ACTIONS` for privileged roles.

### Job History Modal & Career Timeline (Figures 16 & 17)
* **Modal Header:** Title formatted as `Job History — <Employee Name> / <empNo>` with `(X)` dismiss button.
* **Role Controls:** `Active`, `Inactive`, `All` status pills (with live counts) and `+ Add History` button visible for `Admin` and `Superadmin`; hidden for standard `User`.
* **Career Timeline:** Chronological milestone cards showing effective date, job description/code, department, and formatted currency salary (`₱`).
* **History Table:** Columns `EFF DATE`, `JOB` (`code — title`), `DEPARTMENT` (`code — name`), `SALARY` (currency formatted), and for `Admin` / `Superadmin`: `STATUS`, `STAMP`, and `ACTIONS` (`Edit`, `Delete` / `Restore`). Inactive rows render with `.is-inactive`.
* **Add / Edit Job History Sub-Modal:** Fields for `effDate` (date), `salary` (number, formatted as currency on display), `jobCode` (populated from active `/api/hr/jobs`), and `deptCode` (populated from active `/api/hr/departments`).

---

## 2. Component States & Interaction Flows
* **Default:** Active records rendered with role-appropriate columns and actions.
* **Loading:** Skeleton blocks (`#hrTableSkeleton`, `#hrHistorySkeleton`) displayed while `fetch(...)` is in flight.
* **Empty:** Friendly empty-filter or no-records banner when filtered results are empty.
* **Validation & Error States:**
  * Client-side checks on Employee modal (`empNo`, `lastName`, `firstName`, `gender` in `M`/`F`, `birthDate < hireDate`, `sepDate >= hireDate`) and Job History sub-modal (`effDate >= hireDate`, non-negative `salary`, required `jobCode` and `deptCode`).
  * `401` redirects to `./login.html`; `403` displays an access-denied toast/banner; `400`/`500` displays inline modal/banner errors and toast feedback.
* **Auto-Refresh & Toasts:** Create/Edit/Delete/Restore calls refresh the table, career timeline, and counts and display a toast notification.

---

## 3. Backend Endpoint Contract (`src/hr/` ↔ `public/hr.js`)
* `GET /api/hr/employees`, `POST /api/hr/employees`, `PUT /api/hr/employees/:empNo`, `DELETE /api/hr/employees/:empNo`, `PATCH /api/hr/employees/:empNo`
* `GET /api/hr/employees/:empNo/history`, `POST /api/hr/employees/:empNo/history`, `PUT /api/hr/employees/:empNo/history/:historyId`, `DELETE /api/hr/employees/:empNo/history/:historyId`, `PATCH /api/hr/employees/:empNo/history/:historyId`
* `GET /api/hr/jobs`, `POST /api/hr/jobs`, `PUT /api/hr/jobs/:jobCode`, `DELETE /api/hr/jobs/:jobCode`, `PATCH /api/hr/jobs/:jobCode`
* `GET /api/hr/departments`, `POST /api/hr/departments`, `PUT /api/hr/departments/:deptCode`, `DELETE /api/hr/departments/:deptCode`, `PATCH /api/hr/departments/:deptCode`