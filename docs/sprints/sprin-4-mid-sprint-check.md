# [S4-SM-02] Sprint 4 Mid-Sprint Check Notes: Week 5

**Project:** HOPE, Inc. ERP | **Sprint:** 4 | **Coverage:** Week 7 (Days 1-5) | 

---

## 1. Sprint Statistics

| Metric | Value |
|---|---|
| Merged PRs | 15 of 30 (50%) |
| Sprint time elapsed | 5 of 10 days (50%) |
| Week 1 tasks merged | 15 of 15 due |
| Open impediments | 1 (High) |
| Overall status | **At risk** |

---

## 2. Week 1 Task Status

| Task ID | Task | Role | Due | Status | Notes |
|---|---|---|---|---|---|
| S4-SM-01 | Sprint 4 planning notes and board | Scrum Master | 1 | Merged | |
| S4-DBA-01 | Query: sales totals and line amounts | DB Admin | 2 | Merged | |
| S4-UIX-01 | Wireframes: sales entry and line items | UI/UX Designer | 2 | Merged | |
| S4-DEV-01 | Sales list with search and New Sale header (auto-numbered transaction, customer and salesperson drop-downs) | Developer | 3 | Merged | |
| S4-UIX-02 | Wireframes: payment and balance screens | UI/UX Designer | 3 | Merged | |
| S4-DBA-02 | Payment balance view | DB Admin | 4 | Merged | |
| S4-UIX-03 | Report screens (7 reports, filters, Print / Save as PDF) and audit-viewer design | UI/UX Designer | 4 | Merged | |
| S4-DEV-02 | Sale details: add, edit and delete line items (product, quantity); auto-fill unit price from price history as of sales date | Developer | 5 | Merged | |
| S4-DBA-03 | Report queries: master list, active/all employees, employee job history, Top Customers/Products/Sales (date range, Top N) | DB Admin | 5 | Merged | |
| S4-UIX-04 | Hi-fi mockups and handoff notes | UI/UX Designer | 5 | In Progress | |
| S4-SM-02 | Mid-sprint check and impediment log | Scrum Master | 5 | This document | |
| S4-DEV-03 | Record payment against a transaction | Developer | 6 | Merged | |
| S4-DEV-04 | Reports module, part 1: Product Master List, Active Employees, All Employees, Employee Job History (per-report rights, Print / Save as PDF) | Developer | 6 | Merged | |
| S4-DBA-04 | Audit log query with filters | DB Admin | 6 | Merged | |
| S4-DEV-05 | Reports module, part 2: Top Customers, Top Products, Top Sales (date range, Top N, per-report rights, Print / Save as PDF) | Developer | 7 | Completed ahead of schedule | |
| S4-DEV-06 | Balance view per transaction and customer | Developer | 7 | Completed ahead of schedule | |
| S4-DBA-05 | Verify delete rules for sales with details or payments | DB Admin | 7 | Completed ahead of schedule | |
| S4-DBA-06 | Final DB review: rebuild from migrations, backup, docs | DB Admin | 9 | In Review | |

---

## 3. Velocity Analysis

### Team velocity

| Measure | Value |
|---|---|
| Planned pace | 3.0 PRs/day (30 PRs over 10 days) |
| Actual pace, Week 1 | 3.0 PRs/day (15 PRs over 5 days) |
| Week 1 completion vs. plan | 50% (15 of 15 due) |
| PRs remaining | 15 |
| Pace needed to finish | 3.0 PRs/day |
| Projected total at current pace | 15 of 30 (50%) |

### Velocity by role

| Role | Planned | Merged | Remaining | Needed per day | Projected at current pace | Role minimum | Target |
|---|---|---|---|---|---|---|---|
| Developer | 8 | 6 | 2 | 1.2 | 6 | 5 | 8 |
| DB Admin | 6 | 3 | 3 | 0.8 | 3 | 3 | 6 |
| Tester | 6 | 0 | 6 | 1.0 | 0 | 4 | 6 |
| UI/UX Designer | 5 | 4 | 1 | 0.6 | 4 | 3 | 5 |
| Scrum Master | 5 | 2 | 3 | 0.8 | 2 | 3 | 5 |
| **Team** | **30** | **15** | **15** | **4.4** | **19** | | **30** |


### Observations
- **Pace is going according to the plan:** There are no late pr's this time, only the tester role.
- **Strongest pace:** All role besides tester, we need the tester to start now.

## 4. Additional Notes

### Went well

* The team works according to assigned tasks and time, any bugs that needed to be fixed is always done.
* The team maintains consistent use of the `[S1-ROLE-NN]` naming convention for pull requests.
* Every merged pull request includes peer approval, fulfilling the requirement for a valid PR.

### Needs Attention

* The Tester needs to start his work now to test the works of other team members.
* The correlation of Developer tasks and UI Designs need to work when the testing starts.

## 5. Impediment Log

| ID | Impediment | Category | Affected tasks | Impact | Severity | Mitigation / next action |
| ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| I-01 | **Tester role gap:** the team doesn't have a tester role resulting to be lack off on testing the design and making the teammates work overtime. | Testing / Usability of the project | Work connections and Tests 01 - 06 | Double work, duplicated effort, and late discovery of integration errors. | High | The role must be divided into three so that it will lessen the heavy load of work. Making the testing much easier because the whoever is assigned can personally test their work. |

## 6. Next Check-in

- **Daily sync:** every day from Day 6 to Day 10.
- **Impediment review:** Day 7 (re-check I-01; decide on carryover).
- **Sprint 4 Final review, retrospective and project report:** Day 10 (S4-SM-05).