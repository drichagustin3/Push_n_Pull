# [S3-SM-05] Sprint 3 review and retrospective report

- **Project:** HOPE, Inc. ERP
- **Sprint:** 3 of 4 (Weeks 5-6)
- **Date of session:** December 5, 2026
- **Facilitator:** @drichagustin3 (Scrum Master)
- **Attendees:** @AshleyNicole30 (UI/UX Developer), @rickysanglay (Backend Developer), DB Admin and Tester are shared roles.
- **Related task:** S3-SM-05

---

## 1. Sprint Goal

- Build Department and Job CRUD workflows with input validation and protection against deleting records that have dependent children.
- Implement Employee management, profiles with job timelines, and effective-dated job history with unique effective dates.
- Enforce role-based access controls—including restrictions on salary and job history visibility—backed by database views, indexes, backup/restore procedures, and full HR module testing.

**Result:** Goal met. All planned Sprint 3 work was completed within the sprint. Only the lack of Tester roles that's why testing leaves behind.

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
- S2-SM-01: Sprint 3 planning notes and board
- S2-SM-02: Re-prioritize any Sprint 2 carryover
- S2-SM-03: Mid-sprint check and impediment log
- S2-SM-04: Update velocity and Sprint 4 risk register
- S2-SM-05: Sprint 3 review and retrospective report (this document)

**UI/UX Designer (5/5)**
- S2-UIX-01: Wireframes: department and job screens
- S2-UIX-02: Wireframes: employee and profile screens
- S2-UIX-03: Job timeline component design
- S2-UIX-04: Hi-fi mockups and handoff notes
- S2-UIX-05: Usability review of built screens

**Developer (8/8)**
- S2-DEV-01: Department list and CRUD
- S2-DEV-02: Job list and CRUD
- S2-DEV-03: Employee list with search and filter
- S2-DEV-04: Employee create and edit form
- S2-DEV-05: Employee soft delete/restore and separation date
- S2-DEV-06: Job history: add, edit and delete promotion or transfer (effective date, salary)
- S2-DEV-07: Employee profile with job timeline
- S2-DEV-08: Restrict job history and salary visibility with the View Job History right

**DB Admin (6/6)**
- S2-DBA-01: Views/queries: employee current job and department
- S2-DBA-02: Job history validation (no duplicate effective dates)
- S2-DBA-03: Link app_user.empno to employee
- S2-DBA-04: Verify child-record delete checks for employee, department, job
- S2-DBA-05: HR demo data
- S2-DBA-06: Indexes and backup/restore script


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



### Key takeaways
- Prioritize the quality of the work so there won't be do overs.
- Prioritize brief, regular check-ins over lengthy status reports. A quick daily sync would have caught the integration problem much earlier.

---

## 4. Action Items for Sprint 4

| # | Action | Owner | Due |
|---|--------|-------|-----|
| 1 | **Tester Tasks.** Make an effort to do the tester roles so that it won't build up overtime. | All members | Sprint 3, day 1 onward |
| 2 | **Demo Accounts.** User View in the web is empty. | Backend Developer | Starting Sprint 4, day 1 |
| 3 | **Check frontend-backend integration early.** Perform an end-to-end integration test for every new screen against the live API and database during Week 5 (prior to starting Week 6 tasks), and verify functionality on the Vercel deployment. | Developer, UI/UX Designer and Tester | Sprint 4, day 5 |

---

## 5. Summary

Sprint 3 delivered the quick and fast accomplishments of tasks to the fullest access of the HOPE ERP in terms of the Module 4 (Department & Job Management) and Module 5 (Employee Management & Job History) on schedule, with all 24 of 30 planned PRs merged and verified on the Vercel deployment. Building on Sprint 1's foundation, the team maintained strong mid-sprint velocity, while identifying continuous bug verification and smoother end-of-sprint pacing as key focus areas heading into Sprint 4.