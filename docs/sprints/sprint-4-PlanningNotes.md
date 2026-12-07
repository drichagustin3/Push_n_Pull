# Sprint 3 Planning Notes
**Sprint:** Sprint 4 (Weeks 7 - 8)
**Module:** Module 6 (Sales Management & Payments), Module 7 (Reports & Analytics), and System Audit Log (`public/` + `src/sales`, `src/payments`, `src/reports`, `src/audit-log`)

## 1. Sprint Goals
- Build Sales transaction header and line-item workflows—including auto-numbered transaction IDs, customer/employee selectors, sale-date unit pricing, live line/transaction totals, and soft-delete/restore controls.
- Implement payment recording and live balance calculation (`balance = total - payments`) with receipt tracking (`ORNo`) and immediate balance refreshes.
- Deliver the 7 reporting views (Top Customers, Product Master List, Top Products, Active Employees, All Employees, Employee Job History, Top Sales) with date/Top-N/employee filters and Print / Save as PDF support, alongside the Superadmin Audit Log viewer with JSON diff inspection.
- Enforce all 14 client-side and API permission guards across Sales and Reports, complete UI polish/usability passes in vanilla HTML/CSS/JS, and maintain zero automated test regressions while mitigating DB Admin availability constraints.

## 2. Role Priorities & Focus Areas
| Role | Priorities for Sprint 4 |
| --- | --- |
| Scrum Master | Configure the Sprint 4 board across roles with user stories, acceptance criteria, and published planning notes. Coordinate parallel execution and blocker mitigation while DB Admin availability is limited, enforce PR/test gates (`0` test failures), and lead sprint review, retrospective, and demo readiness. |
| Backend Developer | Build and maintain endpoints and business logic under `src/sales`, `src/payments`, `src/reports`, and `src/audit-log` (integrating with `src/customers`, `src/employees`, `src/products`, and `src/rbac`). Enforce sale-date price resolution, payment balance updates, report query filters, audit trail capture, and role/permission authorization. |
| DB Admin | Verify schema integrity, constraints, and reporting/sales views (`v_saleline`, `v_sales_summary`, `PAYMENT`) and complete remaining database checks/migrations cleanly once available so final end-to-end verification can close before sign-off. |
| UI/UX Designer | Build vanilla HTML/CSS/JS modules in `public/` (`sales.*`, `sales-details.js`, `payments.js`, `reports.*`, `audit-log.*`) integrated into `public/workspace.js` (`S4-UIX-01` to `S4-UIX-03`). Hook into `public/permissions.js` and `public/rights.js` for the 14 rights guards, add skeleton/empty/toast/confirm states (`S4-UIX-04`), and run the final usability, responsive, theme, and Student Guide (Figures 23–34) audit (`S4-UIX-05`). |
| Tester | Author and execute test cases covering Sales CRUD and line items, Payment recording and balance updates, all 7 Reports (with filters and Print/Save as PDF), Superadmin Audit Log filtering/diffs, and the 14 RBAC permission checks. Run regression suites, log defects, and verify fixes prior to release sign-off. |