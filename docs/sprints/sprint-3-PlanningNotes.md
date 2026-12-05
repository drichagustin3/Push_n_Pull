# Sprint 3 Planning Notes
**Sprint:** Sprint 3 (Weeks 5 - 6)
**Module:** Module 4 (Department & Job Management) and Module 5 (Employee Management & Job History)

## 1. Sprint Goals
- Build Department and Job CRUD workflows with input validation and protection against deleting records that have dependent children.
- Implement Employee management, profiles with job timelines, and effective-dated job history with unique effective dates.
- Enforce role-based access controls—including restrictions on salary and job history visibility—backed by database views, indexes, backup/restore procedures, and full HR module testing.

## 2. Role Priorities & Focus Areas
| Role | Priorities for Sprint 3 |
| --- | --- |
| Scrum Master | Set up Sprint 3 planning notes and the project board with user stories and acceptance criteria, while re-prioritizing any carryover work from Sprint 2. Lead mid-sprint check-ins, track blockers in the impediment log, update team velocity and the Sprint 4 risk register, and run the Sprint 3 review and retrospective. |
| Backend Developer | Develop CRUD and workflow endpoints for Departments, Jobs, and Employees, including linking `app_user.empno` to employee records and building employee profile timelines. Implement validation to prevent duplicate effective dates in job history, add child-record deletion guards, and enforce role-based restrictions on salary and job history visibility. |
| DB Admin | Build database views and queries for current employee job and department details, and load HR seed/demo data. Add performance indexes, create backup and restore scripts, and keep schema migrations, constraints, and delete checks clean and reversible. |
| UI/UX Designer | Create wireframes for the Department, Job, Employee, and profile views along with the job timeline component. Deliver high-fidelity mockups with developer handoff specs for all UI states, and perform a usability audit of implemented screens with a prioritized fix list. |
| Tester | Author and run test cases covering Department/Job workflows, Employee records, and Job History (effective dates and salary), alongside salary visibility and HR permission checks. Execute Sprint 1–2 regression tests, document defects, and verify bug fixes. |