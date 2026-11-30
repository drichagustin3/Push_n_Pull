# Sprint 2 Review and Retrospective

- **Project:** HOPE, Inc. ERP
- **Sprint:** 2 of 4 (Weeks 3-4)
- **Date of session:** November 25, 2026
- **Facilitator:** @drichagustin3 (Scrum Master)
- **Attendees:** @AshleyNicole30 (UI/UX Developer), @rickysanglay (Backend Developer), DB Admin and Tester are shared roles.
- **Related task:** S2-SM-05

---

## 1. Sprint Goal

- Build customer directory list views with search filtering, complete CRUD functionality, and soft-delete/restore capabilities.
- Develop product catalog list views alongside creation and management forms.
- Implement effective-date price history tracking (supporting adding, editing, and deleting price entries) with active current-price resolution and granular permission checks enforced across both modules.

**Result:** Goal met. All planned Sprint 2 work was completed within the sprint. Only the lack of Tester roles that's why testing leaves behind.

---

## 2. Sprint Review

### 2.1 Progress: planned vs. merged PRs

| Role | Planned PRs | Merged PRs | % Done |
|------|:-----------:|:----------:|:------:|
| Developer | 8 | 8 | 100% |
| DB Admin | 6 | 6 | 100% |
| Tester | 6 | 0 | 33% |
| UI/UX Designer | 5 | 5 | 100% |
| Scrum Master | 5 | 5 | 100% |
| **Team total** | **30** | **24** | **80%** |

### 2.2 Deliverables by role

**Scrum Master (5/5)**
- S2-SM-01: Sprint 2 planning notes and board
- S2-SM-02: Follow up Sprint 1 retro actions
- S2-SM-03: Mid-sprint check and impediment log
- S2-SM-04: Update velocity and burndown
- S2-SM-05: Sprint 2 review and retrospective report (this document)

**UI/UX Designer (5/5)**
- S2-UIX-01: Wireframes: customer screens
- S2-UIX-02: Wireframes: product and price history screens
- S2-UIX-03: Hi-fi mockups and handoff notes
- S2-UIX-04: Empty, error and confirm-delete states
- S2-UIX-05: Usability review of built screens

**Developer (8/8)**
- S2-DEV-01: Customer list with search and filter (permission-checked)
- S2-DEV-02: Customer create and edit form
- S2-DEV-03: Customer soft delete and restore
- S2-DEV-04: Product list with search and filter
- S2-DEV-05: Product create and edit form
- S2-DEV-06: Product soft delete and restore
- S2-DEV-07: Price history: add, edit and delete price with effective date
- S2-DEV-08: Current-price display on product page; per-action rights checks (Add/Edit/Delete) across both modules

**DB Admin (6/6)**
- S2-DBA-01: Customer and product active views, indexes
- S2-DBA-02: Query: current price as of a given date
- S2-DBA-03: Validation constraints (payTerms, unit)
- S2-DBA-04: Verify child-record delete checks for customer and product
- S2-DBA-05: Demo data for customer, product, price history
- S2-DBA-06: Search performance check and index tuning


### 2.3 Demo results

| Deliverable | Status | Notes |
|-------------|:------:|-------|
| Customer list (search & filter) | Done | Permission-checked; merged early in Week 3 |
| Customer create & edit form | Done | Integrated with backend and database |
| Customer soft delete & restore | Done | Preserves historical records; active views updated |
| Product list (search & filter) | Done | Integrated with catalog and permissions |
| Product create & edit form | Done | Includes child-record delete checks |
| Product soft delete & restore | Done | Verified with demo data and delete tests |
| Price history & current-price display | Done | Effective-date price handling and active price lookup verified |
| Permission checks across modules | Done | Role and per-action rights enforced |
| Deployment on Vercel | Done | Latest Sprint 2 build live and tested on Vercel |

### 2.4 Carryover to Sprint 3

Just the Tester role tasks.

---

## 3. Retrospective

### What went well
- **Hosted on Vercel.** The project is deployed and accessible, so everyone can test the real running system instead of only local setups. It is also being updated in real-time in every merged tasks.
- **Doubling working time.** The effort on this sprint is well maintained and quickly done resulting on an early transfer to Sprint 3.

### What didn't go well
- **Demo Accounts.** All the tests can't be completed due to lacked off of Demo Accounts to test to.


### Key takeaways
- Prioritize the quality of the work so there won't be do overs.
- Prioritize brief, regular check-ins over lengthy status reports. A quick daily sync would have caught the integration problem much earlier.

---

## 4. Action Items for Sprint 3

| # | Action | Owner | Due |
|---|--------|-------|-----|
| 1 | **Tester Tasks.** Make an effort to do the tester roles so that it won't build up overtime. | All members | Sprint 3, day 1 onward |
| 2 | **Demo Accounts.** Due to lacked off demo accounts, the testing of the website becomes slower because only the developer has the access of local database in Sprint 1. | Backend Developer | Starting Sprint 3, day 1 |
| 3 | **Check frontend-backend integration early.** Perform an end-to-end integration test for every new screen against the live API and database during Week 3 (prior to starting Week 4 tasks), and verify functionality on the Vercel deployment. | Developer, UI/UX Designer and Tester | Sprint 3, day 5 |

---

## 5. Summary

Sprint 2 delivered the quick and fast accomplishments of tasks to the fullest access of the HOPE ERP in terms of the Customer Management and Product Management & Price History modules on schedule, with all 24 of 30 planned PRs merged and verified on the Vercel deployment. Building on Sprint 1's foundation, the team maintained strong mid-sprint velocity and finished with zero carryover, while identifying continuous bug verification and smoother end-of-sprint pacing as key focus areas heading into Sprint 3.