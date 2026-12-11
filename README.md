# Push_n_Pull | SoftEngProj | HOPE Inc.

![Node](https://img.shields.io/badge/Node-%E2%89%A524-339933?logo=nodedotjs&logoColor=white) ![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white) ![CSS3](https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?logo=javascript&logoColor=black) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white) ![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)

A relational database-powered Enterprise Resource Planning (ERP) application built for **Hope, Inc.** It unifies customer records, product catalogs, employee management, and sales operations under strict role-based access control (RBAC), Row Level Security (RLS), and complete activity auditing.

---

## Table of Contents

1. [About the Project](#1-about-the-project)
2. [System Modules](#2-system-modules)
3. [Features](#3-features)
4. [User Roles & Access Control](#4-user-roles--access-control)
5. [Key Design Rules](#5-key-design-rules)
6. [Tech Stack](#6-tech-stack)
7. [Team & Roles](#7-team--roles)
8. [Team Workflow](#8-team-workflow)
9. [Installation / Local Development Setup](#installation--local-development-setup)
10. [Configuration](#configuration)
11. [Structure and Lifecycle](#structure-and-lifecycle)
12. [Documentation Index](#12-documentation-index)

---

## 1. About the Project

Rather than relying on disconnected departmental spreadsheets, this **Enterprise Resource Planning (ERP)** platform consolidates core business data into a single PostgreSQL database. Every view in the web interface renders live database records, and each user's visibility and actions are governed by server-enforced roles and granular permissions.

---

## 2. System Modules

| Module | Core Scope | Primary Tables |
| :--- | :--- | :--- |
| **Customers** | Client directory, billing addresses, and payment terms | `customer` |
| **Products** | Item catalog and effective-dated price tracking | `product`, `pricehist` |
| **Human Resources** | Staff profiles, job titles, departments, and career/pay history | `employee`, `job`, `department`, `jobhistory` |
| **Sales** | Order headers, line-item entries, payments, and running balances | `sales`, `salesdetail`, `payment` |
| **Reports** | Seven read-only analytical reports with Print / Save as PDF support | *Queries across the tables above* |
| **User Management** | Account lifecycle, approvals, blocks, and action-level permissions | `app_user`, `role`, `module`, `rights`, `user_permission`, `password_reset_token` |
| **Audit Log** | Superadmin activity trail tracking creations, edits, deletions, restorations, and permission updates | audit tables |

---

## 3. Features

- **Account & Session Security:** Self-registration (awaiting admin approval), credential sign-in, password recovery flows, and one-time onboarding password links.
- **Granular Permission Matrix:** Action-by-action controls across every module (up to 36 distinct rights), including dedicated visibility rights for individual reports.
- **Customer & Catalog Administration:** Search, record creation, updates, soft deletion/restoration, and effective-date price history with automatic current-price resolution.
- **Workforce & HR Tracking:** Department and job definitions, employee directories, separation tracking, and chronological position/salary progression (`jobhistory`).
- **Order Processing & Collections:** Auto-numbered sales orders, line items that look up historical unit prices by transaction date, dynamic order totals, partial or full payment logging, and customer/invoice balances.
- **Operational Reporting:** Product Master List, Active Employees, All Employees, Employee Job History, Top Customers, Top Products, and Top Sales (supporting date-range and Top-N filtering, plus Print / Save as PDF).
- **Activity Audit Trail:** Filterable Superadmin log viewer recording administrative updates and data mutations.

---

## 4. User Roles & Access Control

| Role | Scope & Boundaries |
| :--- | :--- |
| **Superadmin** | Unrestricted platform control, including approving registrations, promoting Admins, inspecting audit logs, and assigning any role. |
| **Admin** | Administers standard User accounts and action-level rights; cannot view or alter Superadmin profiles. |
| **User** | Limited exclusively to the modules and operations explicitly granted by an Admin (up to 36 individual rights). |

> [!NOTE]
> **Registration Defaults & Development Seeding:** Newly registered accounts always start under the **User** role in a `Pending` state until reviewed and approved. In local development environments, team member accounts are seeded as **Superadmin**.

---

## 5. Key Design Rules

- **Non-Destructive Deletion (Soft Delete):** Removing a record marks `status = 'Inactive'` instead of purging the row, preserving referential history and enabling restoration. Standard Users view only `Active` items, whereas Admins see both active and inactive records.
- **Row-Level Audit Stamps:** Every database record captures its most recent operation, the acting user, and the exact timestamp.
- **Dynamic Calculation of Derived Values:** Totals, outstanding balances, and active item prices are calculated on the fly from `salesdetail`, `payment`, and `pricehist` rather than persisted as static columns.
- **Defense-in-Depth Security:** UI element hiding is never treated as a security boundary. Every API endpoint enforces authentication and permission checks on the server, paired with **Row Level Security (RLS)** policies in PostgreSQL.

---

## 6. Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Vanilla HTML, CSS, and JavaScript |
| **Backend** | Node.js (>= 24), Express, `pg`, `bcryptjs`, `helmet`, `express-rate-limit`, `nodemailer` |
| **Database** | PostgreSQL / Supabase (ordered SQL migrations in `supabase/migrations/`) |
| **Testing** | Node.js built-in test runner (`node --test`) |
| **Hosting** | Vercel |

---

## 7. Team & Roles

### 👥 Group 6 — 3 BSCS 1

| Team Member | GitHub | Role |
| :--- | :--- | :--- |
| **Aldrich Rodolf Agustin** | `@drichagustin3` | 🥇 `Scrum Master` |
| **Ashley Nicole Marticio** | `@AshleyNicoleMarticio30` | 🎨 `UI/UX Developer` |
| **Ricky Joe Sanglay** | `@rickysanglay` | ⚙️ `Developer` |
| **Aldrich Agustin/Ashley Marticio** | `Shared Role` | 🗄️ `DB Admin` |
| **Ashley Marticio/Aldrich Agustin** | `Shared Role` | 🔍 `Tester` |

### Sprint Roadmap

| Sprint | Timeline | Deliverables |
| :--- | :--- | :--- |
| **Sprint 1** | Weeks 1–2 | Project scaffold, registration / login / password reset, User Management, permission matrix, and workspace shell |
| **Sprint 2** | Weeks 3–4 | Customer directory and Product catalog (including effective-date price history) |
| **Sprint 3** | Weeks 5–6 | Human Resources (departments, job titles, employee records, and job history) |
| **Sprint 4** | Weeks 7–8 | Sales orders, payment balances, operational reports, audit log viewer, and final QA sign-off |

---

## 8. Team Workflow

1. Select a sprint backlog item and log an issue using the **Sprint Task** template.
2. Branch off from the base branch for your work. **Never push commits directly to `main`.**
3. Submit a pull request using the PR template, referencing the Task ID and linked issue (`Closes #n`).
4. Request a review from at least one teammate and address all feedback threads.
5. Merge only after peer approval and verification checks pass.

**Definition of Done:** self-tested locally · acceptance criteria satisfied · adheres to team code standards · approved by a peer · all review comments resolved.

### Security Guidelines

- Keep `.env` files, credentials, and tokens out of version control.
- Persist hashed passwords only—never store plaintext secrets.
- Enable RLS policies on every newly created database table.
- Validate permissions in backend middleware rather than relying solely on client-side checks.

## 9. Project Structure
```
Push_n_Pull/
├── src/                   Express app, server entry points, and feature modules
│   ├── create-app.js        Express application factory
│   ├── index.js             Application entry point
│   ├── server.js            HTTP server startup and shutdown lifecycle
│   ├── config/              Environment and app configuration
│   ├── db/                  PostgreSQL pool and database helpers
│   ├── security/            Security helpers and middleware
│   ├── rbac/                Role-based access control and permissions
│   ├── auth/                Authentication and session handling
│   ├── registration/        Account registration flows
│   ├── password-reset/      Password reset and recovery flows
│   ├── users/               User management endpoints and logic
│   ├── workspace/           Workspace navigation and session views
│   ├── customers/           Customer module routes and handlers
│   ├── products/            Product catalog and price history module
│   ├── departments/         Department management module
│   ├── jobs/                Job titles module
│   ├── employees/           Employee records and job history module
│   ├── sales/               Sales orders, details, and balances module
│   ├── payments/            Payment recording and balance logic
│   ├── reports/             Operational reports endpoints and queries
│   ├── audit-log/           Audit log retrieval and filtering
│   └── styles/              Shared style assets
├── public/                Vanilla HTML, CSS, and client-side JavaScript pages
├── views/                 Server/view templates (`auth/`, `users/`)
├── wireframes/            Early HTML screen wireframes
├── database/              SQL migrations, seeds, backups, tests, tools, and reference SQL
├── supabase/              Supabase migrations, schemas, and `config.toml`
├── scripts/               DB check, migration, seed, and verification scripts
├── docs/                  Architecture notes, sprint docs, team guides, and UI/hifi specs
├── test/                  Node test runner unit and PostgreSQL integration suites
├── certs/                 TLS/CA certificates (`supabase-ca.crt`)
├── .github/               PR template, issue templates, and Copilot instructions
├── .env.example           Environment variable template
├── package.json           Dependencies and npm scripts
└── vercel.json            Vercel deployment configuration
```

## 10. Installation / Local Development Setup

### Prerequisites

Install Git, Node.js 24 or newer, and npm. Use a running PostgreSQL server and
install the PostgreSQL client tools if you need to create a database. VS Code is
optional. Express can connect directly to an existing PostgreSQL server without
Docker. The full local Supabase stack requires Docker or a compatible container
runtime.

### Clone and install

```bash
git clone https://github.com/drichagustin3/Push_n_Pull.git
cd Push_n_Pull
git branch --show-current
npm ci
```

In Windows PowerShell, use `npm.cmd ci` to avoid the execution-policy restriction
on `npm.ps1`. If you already have a checkout, start in its repository root.
Some Sprint 2 features are available only on unmerged branches. Check the
feature's pull request and your current branch before troubleshooting a missing
screen or endpoint.

### Configure your local environment

If you do not already have a repository-root `.env`, copy the example.

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
```

**macOS or Linux**

```bash
cp .env.example .env
```

- Replace the example `SESSION_SECRET` with a private random value of at least
  32 bytes. Run the following command in your terminal and paste the result into
  `.env`. Keep the secret and database credentials out of Git.
- Set `APP_ORIGIN` to the exact origin you will open in your browser, such as
  `http://localhost:3000`, with no trailing slash or path. Set `APP_URL` to the
  same value for password-reset links. If you change `PORT`, update both URLs.
- Set `PGHOST`, `PGPORT`, and `PGDATABASE` for your local server. Replace the
  `PGUSER` and `PGPASSWORD` placeholders with your local PostgreSQL credentials.
  Use `PGSSLMODE=disable` for a local server without TLS.
- For local password-reset email delivery, set `MAIL_FROM`, `SMTP_HOST`, and
  `SMTP_PORT`. If the server requires authentication, set `SMTP_USER` and
  `SMTP_PASS` together. With `NODE_ENV=development` and no `SMTP_HOST`, the app
  prints private reset links in the server console. Outside development, SMTP
  and a valid sender address are required.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

### Prepare PostgreSQL

If the local `hopedb` database does not exist, create it with a PostgreSQL role
that can create databases. Replace `YOUR_POSTGRES_USER` with that role. Run
`createdb` from the PostgreSQL installation's `bin` directory if it is missing
from your `PATH`.

```bash
createdb -h 127.0.0.1 -p 5432 -U YOUR_POSTGRES_USER -W hopedb
```

An empty database can pass a connectivity check. Application startup also needs
the expected columns in `app_user` and `auth_session` from DBA-03 and in
`password_reset_token` from DBA-04. Authentication requires an approved local
account that can sign in. Business screens can have further schema requirements,
including operational soft-delete columns.

Use the team's schema baseline for your branch. The files in
[`supabase/migrations/`](supabase/migrations/) are ordered migration scripts.
[`HopeDB_audit.sql.txt`](database/reference/HopeDB_audit.sql.txt) is reference SQL
that includes its own table creation and sample data. Follow the
[database setup guide](database/README.md) and confirm the required baseline with
the DBA if your local schema is missing objects. The app applies no migrations or
seed data on startup. Obtain authorization before applying changes to shared
Supabase.

### Run and verify the app

| Action | macOS or Linux | Windows PowerShell |
| :--- | :--- | :--- |
| Check PostgreSQL connectivity | `npm run db:check` | `npm.cmd run db:check` |
| Start the application | `npm start` | `npm.cmd start` |
| Restart automatically when source files change | `npm run dev` | `npm.cmd run dev` |
| Run the default automated tests | `npm test` | `npm.cmd test` |

Run the connectivity check first, then choose either start command. The
connectivity check runs `SELECT 1`. Startup also validates the session and reset
configuration and checks the authentication and reset-token schema before
listening. With the default port, successful startup prints
`HOPE ERP listening on port 3000.`

Open the following paths at the configured origin, for example
`http://localhost:3000`.

| Path | What to verify |
| :--- | :--- |
| `/health` or `/api/health` | Returns `{"status":"ok"}` as a liveness check. |
| `/register`, `/login`, `/forgot-password` | Public registration, sign-in, and password recovery pages. |
| `/account`, `/workspace` | Available after sign-in and any required initial password setup. Workspace modules depend on your effective permissions. |
| `/users` | User Management for Admins and Superadmins. |

The default test suite runs with installed dependencies and can open loopback
HTTP ports. It does not require a configured PostgreSQL database. PostgreSQL
integration suites are opt-in and require an authorized local test database.
Some Customer and Product runners require a disposable Unix-socket PostgreSQL
cluster. See the relevant feature notes for prerequisites.

### Common setup problems

| Symptom | What to check |
| :--- | :--- |
| PowerShell blocks `npm.ps1` | Use the corresponding `npm.cmd` command. |
| Database connection fails | Confirm PostgreSQL is running, check the host, port, database, role, and password, then rerun the connectivity check. |
| Connectivity passes and startup reports a schema error | Confirm the configured database has the DBA-03 and DBA-04 schema before starting the server. |
| Session or reset configuration is rejected | Replace the example secret and check that `APP_ORIGIN` and `APP_URL` match the exact browser origin. |
| The HTTP port is in use | Stop the process using that port or set a free `PORT` and update both application URLs. |
| A feature is missing | Check `git branch --show-current` and verify the feature's PR and merge status. |

### Sprint 1 implementation notes

- [Registration](docs/S1-DEV-02.md), [authentication and sessions](docs/S1-DEV-03.md),
  and [password reset and SMTP](docs/S1-DEV-04.md).
- [User Management](docs/S1-DEV-05.md), [Superadmin controls](docs/S1-DEV-06.md),
  and [per-action rights](docs/S1-DEV-07.md).
- [Workspace navigation, RBAC, and database dependencies](docs/S1-DEV-08.md).

### Configuration

The application loads the repository-root `.env`; existing process environment
variables take precedence. `.env` and its variants are ignored by Git; only the
placeholder `.env.example` is tracked. Never commit actual credentials.

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `PORT` | `3000` | HTTP port, integer 1–65535 |
| `PGHOST` | `127.0.0.1` | PostgreSQL host |
| `PGPORT` | `5432` | PostgreSQL port, integer 1–65535 |
| `PGDATABASE` | `hopedb` | PostgreSQL database name |
| `PGUSER` | Required | PostgreSQL role |
| `PGPASSWORD` | Required | Nonempty PostgreSQL password |
| `PGSSLMODE` | `disable` | `disable` or `verify-full` |

For a hosted PostgreSQL connection, use the database administrator's connection
settings and `PGSSLMODE=verify-full` for certificate-verified TLS. A private CA can
be trusted using Node's `NODE_EXTRA_CA_CERTS` environment variable at launch.
The existing [database guide](database/README.md) describes the team's Supabase
migration workflow; those files are preserved. No hosted connection or applied
migration history is assumed by this scaffold.

### Structure and lifecycle

- `src/app.js`: Express app factory, JSON parsing, liveness and terminal handlers.
- `src/config/env.js`: environment loading and validation, with safe error messages.
- `src/db/pool.js`: pool factory and read-only `SELECT 1` connectivity check.
- `src/server.js`: one pool per process, database verification before listening,
  startup cleanup, and SIGINT/SIGTERM shutdown (10-second deadline).
- `scripts/check-db.js`: standalone connectivity check with pool cleanup.
- `test/`: Node test runner tests for configuration, HTTP behavior, and lifecycle.

Reuse the process's pool for future database operations. Use parameterized queries
for input values (`pool.query('... WHERE id = $1', [id])`); transactions must use
one checked-out client with `release()` in `finally`.
Do not create a pool per request. Pool capacity is 10; acquisition and query
timeouts are 5 seconds, and idle connections expire after 30 seconds.

Invalid configuration, unavailable PostgreSQL, and an occupied HTTP port produce
exit code 1. Messages omit driver details and credentials. Check PostgreSQL's
availability, your private `.env` settings, and whether the HTTP port is free.

`npm test` requires no configured database: successful lifecycle tests use a pool
double, while connection-refusal tests use the actual `pg` driver. A successful
`npm run db:check` and application startup against your configured PostgreSQL
instance are separate integration checks.

## 11. Documentation Index

| Resource | Path |
| :--- | :--- |
| Database Setup Guide | [`database/README.md`](database/README.md) |
| Reference SQL Schema & Seed Data | [`database/reference/HopeDB_audit.sql.txt`](database/reference/HopeDB_audit.sql.txt) |
| Ordered Supabase Migrations | [`supabase/migrations/`](supabase/migrations/) |
| Sprint Technical & Implementation Docs | [`docs/`](docs/) |
