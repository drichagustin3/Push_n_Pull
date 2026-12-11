# Sprint 4 Walkthrough, Lessons Learned & Final Project Wrap-Up

**System:** HOPE, Inc. ERP Platform  
**Deliverable Code:** S4-SM-05  
**Lead / Writer:** @drichagustin3 (Scrum Master)  
**Iteration Window:** Sprint 4 of 4 (Weeks 7–8 — Final Release)  
**Date:** December 11, 2026  

---

## Part 1: Sprint 4 Walkthrough & Closing Demo

### 1.1 Outcome Against Sprint Objectives
- **Core Scope:** Module 6 (Sales Orders, Payments & Balances, Seven Printable Reports, Superadmin Audit Trail Viewer) plus end-to-end release readiness.
- **Completion Status:** Finished & Verified

### 1.2 Delivered Sprint 4 Items
| Task Range | Feature / Deliverable | Owner | Demo & Verification Result |
| :--- | :--- | :--- | :--- |
| **S4-DEV-01 – 08** | Sales headers & line items (pulling unit prices from `PRICEHIST`), payment entry, customer/order balances, soft delete/restore, 7 reports (Print / Save as PDF), and Superadmin Audit Trail Viewer | Developer (`@rickysanglay`) | End-to-end behavior confirmed; totals, filters, and report access rules operate as intended. |
| **S4-DBA-01 – 06** | Sales and line-total queries, payment balance logic, 7 report SQL queries, filtered audit log queries, deletion safeguards, and final database rebuild/backup check | DB Admin | Clean schema recreation from `supabase/migrations/`, RLS enforcement, and foreign-key integrity verified. |
| **S4-TST-01 – 06** | Sales & effective-date pricing tests, payment/balance scenarios, all 7 report checks, full end-to-end flow test, full regression suite, and final QA sign-off | Tester | Automated (`PGlite`) and manual E2E/regression runs passed with zero blocking issues. |
| **S4-UIX-01 – 05** | Wireframes for sales entry, payment/balance views, 7 reports & audit viewer, high-fidelity screens/handoff specs, and final UI/UX polish pass | UI/UX Designer (`@AshleyNicoleMarticio30`) | Consistent vanilla CSS styling, status pills, audit stamps, and responsive layouts confirmed across all 6 modules. |
| **S4-SM-01 – 05** | Sprint 4 backlog/board setup, mid-sprint check & blocker log, release checklist & demo runbook, final peer reviews, and final walkthrough/retro/project report | Scrum Master (`@drichagustin3`) | All ceremonies, documentation, PR tracking, and peer evaluations completed. |

---

## Part 2: Sprint 4 & Project-Wide Retrospective

### 2.1 Positives to Carry Forward
- **Full Six-Module Delivery:** Completed all six ERP modules across four two-week sprints (120 planned tasks across Sprints 1–4) aligned with course guidelines.
- **Shared Engineering Standards:** Setting up repeatable CRUD patterns, soft deletes (`status` + `stamp`), route-level auth/permission guards (`requireAuth` / `requirePermission`), and Row Level Security (RLS) in Sprint 1 kept later sprints moving quickly.
- **Repeatable Migrations & Fast Tests:** Versioned SQL files in `supabase/migrations/` paired with Node's test runner and in-memory `PGlite` made schema resets predictable and regression runs fast.

### 2.2 Friction Points & Areas for Improvement
- **Mid-Sprint Crunch & School Commitments:** Overlapping coursework slowed early PR starts during the first half of Sprint 4, squeezing coding, code reviews, and QA into Days 6–10.
- **Environment & Preview Setup:** Aligning environment variables and preview deployments across Vercel (`frontend` and `backend`) took extra debugging mid-sprint before locking in the final build.

### 2.3 Key Takeaways for Future Sprints
1. **Integrate Earlier:** Opening draft PRs sooner and checking frontend-backend integration on live preview URLs avoids late-stage merge bottlenecks.
2. **Keep Strict Task Traceability:** Tying every PR to a Sprint Task Plan ID and GitHub issue (`Closes #n`) with peer review sign-off protected code quality even under deadline pressure.
3. **Surface Blockers Quickly:** Recording impediments right away helped sequence critical dependencies (DB views/queries -> API endpoints -> UI components -> QA verification) on schedule.

---

## Part 3: HOPE, Inc. ERP — Final Project Summary

### 3.1 Project Overview
The **HOPE, Inc. ERP Platform** is a full-stack, relational database-backed Enterprise Resource Planning web application delivered over eight weeks (four two-week sprints). It unifies everyday operations—Authentication & User Administration, Customers, Products & Pricing History, Human Resources, Sales & Payments, and Reporting—backed by role-based permissions and audit tracking.

### 3.2 Team Roster & Responsibilities
| Role | Member | GitHub Handle | Primary Focus |
| :--- | :--- | :--- | :--- |
| **Scrum Master** | Agustin, Aldrich Rodolf T. | `@drichagustin3` | Sprint planning, board tracking, velocity/burndown metrics, impediment logs, reviews/retros, release handoff |
| **UI/UX Designer** | Marticio, Ashley Nicole M. | `@AshleyNicoleMarticio30` | Visual system, wireframes, high-fidelity mockups, dev handoff notes, final UI polish & usability pass |
| **Developer** | Sanglay, Ricky | `@rickysanglay` | Vanilla frontend (HTML, CSS, JavaScript) & Backend (Node.js, Express 5) features across all 6 modules |
| **DB Admin** | Shared Role | `@` | PostgreSQL/Supabase migrations, views, analytical SQL queries, RLS rules, seed data, backup/rebuild checks |
| **Tester** | Shared Role | `@` | Test plans, automated `PGlite` test suites, permission & edge-case checks, E2E and regression sign-off |

### 3.3 Sprint Progression & Module Breakdown
| Sprint | Period | Scope Delivered | Highlights & Milestones |
| :--- | :--- | :--- | :--- |
| **Sprint 1** | Weeks 1–2 | **Module 1:** Authentication & User Administration | Repository setup, CI/PR/issue templates, initial schema & seed data, sign-up/login/password reset, account approval/blocking, 36-right permission catalog & roles, first Vercel deployment. |
| **Sprint 2** | Weeks 3–4 | **Module 2:** Customer Administration<br>**Module 3:** Product Catalog & Pricing History | Customer CRUD with search and soft delete/restore; Product catalog CRUD; effective-dated `PRICEHIST` records and current-price lookup. |
| **Sprint 3** | Weeks 5–6 | **Module 4:** Departments & Job Titles<br>**Module 5:** Employee Records & Job History | Department and Job CRUD; Employee master data and offboarding tracking; chronological `JOBHISTORY` assignments and pay history. |
| **Sprint 4** | Weeks 7–8 | **Module 6:** Sales Orders, Payments & Reporting | Auto-numbered Sales headers & line items with historical pricing; partial/full payment entry & balance tracking; 7 printable/PDF reports with granular user permissions; Superadmin Audit Trail viewer; full E2E & regression sign-off. |

### 3.4 Stack & Quality Summary
- **Frontend:** Vanilla HTML, CSS, and JavaScript (deployed on Vercel).
- **Backend:** Node.js, Express 5, `pg`, `bcryptjs`, `helmet`, `express-rate-limit`, `nodemailer`.
- **Database:** PostgreSQL on Supabase with timestamped SQL migrations, `status`/`stamp` soft-delete auditing on tables, and Row Level Security (RLS).
- **Security & Testing:** Protected routes gated by server-side `requireAuth` and `requirePermission` checks, rate-limited auth routes, clean secret hygiene, and automated unit/integration tests.

---

## Sign-Off Checklist (`S4-SM-05`)
- [x] **Walkthrough & Demo Finished:** Reviewed Sprint 4 and full-project deliverables against goals with the team.
- [x] **Retrospective Recorded:** Captured Sprint 4 and overall project reflections, challenges, and process lessons.
- [x] **Final Summary Ready:** Compiled the closing report covering deliverables, sprint milestones, and final outcomes.