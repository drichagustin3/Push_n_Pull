# Hope, Inc. ERP — End-to-End System Release Checklist & Live Demo Script

**Sprint:** Sprint 4 (Weeks 7–8: Final System Integration & Production Readiness)  
**Document Owner:** Scrum Master & Database/Backend Lead  
**Document Path:** `docs/sprints/sprint-4-release-checklist.md`  
**Reference Issue:** [S4-SM-03] *(update if your repository uses a different issue number)*  

---

## Part 1: Production Release Readiness Checklist

### 1.1 Database Migrations & Schema Integrity (Supabase)
- [ ] All SQL migrations (Sprints 1–4) applied cleanly to the target Supabase database with zero errors.
- [ ] Active views (`v_active_customer`, `v_active_product`, etc.) and reporting views/indexes verified.
- [ ] Domain & check constraints verified (`payTerms`, `unit`, non-negative quantities/prices, payment <= balance, composite key `empNo` + `jobCode` + `effDate`, and valid date ranges).
- [ ] Referential integrity and database audit (`HopeDB_audit.sql.txt`) verified with zero orphaned records across core tables (`users`, `user_rights`, `customer`, `product`, `price_hist`, `employee`, `department`, `job`, `job_history`, `sales`, `sales_detail`, `payment`, and `audit_log`).
- [ ] Soft-delete (`status = 'Inactive'`) and audit `stamp` columns verified across supported entities, and backup/restore procedures confirmed.

### 1.2 Environment Configuration & Vercel Deployment
- [ ] Deterministic seed data loaded (Superadmin, Admin, Standard User accounts, Customers, Products with multi-date `price_hist`, HR Employees/Departments/Jobs, and sample Sales/Payments).
- [ ] Production environment variables (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` or service keys, session/auth secrets) configured in Vercel without committing `.env` secrets.
- [ ] Vercel deployment and Node.js / JavaScript build or syntax checks complete with zero errors.

### 1.3 Security & Access Control Invariants
- [ ] **Three-Role Hierarchy Enforced:** Superadmin, Admin, and User permissions enforced on both UI screens/sub-routes and server API routes.
- [ ] **Last-Superadmin Safeguard:** System blocks deactivating, demoting, or removing the final active Superadmin account.
- [ ] **Granular Per-Action Rights:** All Customer, Product, Price, HR (13 rights), Sales, and Report permissions enforced server-side (returning HTTP `403 Forbidden` on unauthorized direct requests).
- [ ] **RA 10173 (Data Privacy Act) Compliance:** Employee salary and sensitive HR compensation fields restricted to authorized roles and never leaked in unauthorized list or history endpoints.
- [ ] **Audit Logging:** Critical mutations (approvals, rights changes, soft-deletes, restores, sales, payments) recorded in `audit_log`.

### 1.4 Automated Test Coverage & QA Sign-Off
- [ ] Unit, integration, and smoke tests (`npm run test`, `npm run test:smoke`) passing against the target environment or mocked fixtures.
- [ ] End-to-End workflow verification (`S4-TST-04`) passing cleanly without manual DB edits during the run.
- [ ] Full regression suite (`S4-TST-05`) passing with zero regressions.
- [ ] Zero open Critical or High severity defects; QA Sign-Off (`S4-TST-06`) completed.

---

## Part 2: Comprehensive Live Demo Script (End-to-End Walkthrough)

**Target Duration:** 12–15 minutes  
**Target Environment:** Vercel Production/Preview URL + Supabase  
**Demo User Account:** `demo.user@hopeinc.test` *(use a dedicated test password stored outside the repo)*  
**Roles Demonstrated:** Standard User, Admin, Superadmin  
**Modules Covered:** Auth & User Management, Customers & Products, HR, Sales & Payments, Executive BI Reports, Audit Log Viewer

### Step 1: User Registration (Standard User)
1. Open the deployed Vercel application login/register page in a clean browser session.
2. Register the demo user account `demo.user@hopeinc.test`.
3. **Verify:** Account is created in `Pending` status; attempting to sign in before approval is blocked with a clear pending-approval message.

### Step 2: Admin Approval & Rights Assignment (Admin / Superadmin)
1. Log in as **Admin** (or **Superadmin**).
2. Navigate to **User Management → Pending Approvals** and approve `demo.user@hopeinc.test`.
3. Open **Rights Assignment** for `demo.user@hopeinc.test` and grant granular permissions (e.g., Customer View/Create, Product View, Sales Create/View, Payment Create).
4. **Verify:** Audit log records the approval and rights assignment; last-superadmin safeguard remains active.

### Step 3: Customer, Product & HR Checks (Authorized User / Admin)
1. Log in as `demo.user@hopeinc.test` and verify only permitted modules, sub-routes, and actions appear.
2. Navigate to **Customers**: create a new customer, update a field, and demonstrate live search.
3. Navigate to **Products**: open a product's **Price History** modal showing chronological effective dates (`effDate`).
4. Navigate to **HR** *(if included in your walkthrough)*: confirm role-appropriate visibility and RA 10173 salary/job-history gating.
5. *(As Admin)* Demonstrate **Soft Delete** (`Inactive`) and **Restore** on a test record, verifying `stamp` metadata updates.

### Step 4: Sales Order Creation & Historical Price Auto-Fill
1. Navigate to **Sales → New Sale**.
2. Select an active **Customer** and an active **Employee** (salesperson) and set the **Sales Date**.
3. Add line items by selecting **Products**.
4. **Verify:** Unit price resolves from `price_hist` using the active price effective on or before the sales date.
5. Submit the sale and confirm the generated transaction number and initial unpaid status.

### Step 5: Payment Recording & Live Balance View
1. Open the newly created Sale's **Detail / Payment** view.
2. Record a **partial payment** (e.g., 50% of the total amount).
3. **Verify:** Remaining balance updates immediately and sale status transitions to **Partial**.
4. Record the **remaining balance** payment and verify status transitions to **Paid** with zero remaining balance.

### Step 6: Executive BI Reports
1. Navigate to **Reports → Executive BI Dashboard** (as Admin/Superadmin).
2. Walk through the **Executive BI Reports** (Top Sales Transactions, Top Customers by Revenue, Top Selling Products, Salesperson Performance, Unpaid & Partial Balances Aging, Monthly Revenue Summary, and Product Price History Audit).
3. **Verify:** The newly created sale and payments appear accurately in the reports; demonstrate **PDF/Print** and **CSV** export.

### Step 7: Superadmin Audit Log Viewer
1. Log in as **Superadmin** and open **System → Audit Log Viewer**.
2. Filter by recent actions or user (`demo.user@hopeinc.test`).
3. **Verify:** Complete trail of registration, approval, rights assignment, record changes, sale creation, and payment recording is visible.