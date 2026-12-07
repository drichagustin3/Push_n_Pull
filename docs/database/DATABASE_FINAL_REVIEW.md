# Hope, Inc. ERP — Final PostgreSQL Database Review (`[S4-DBA-06]`)

## 1. Executive Summary
- **Database Engine:** PostgreSQL 15+ (Supabase & Local PostgreSQL compatible)
- **Dataset Baseline:** Synchronized with `database/reference/HopeDB_audit.sql.txt` via migration `018_full_hopedb_dataset_s4dba06.sql` with `customer.payterm` (`30D` -> `Net 30`, `45D` -> `Net 45`) and `product.unit` (`ea`/`pc` -> `pcs`) constraint mappings.
- **Core Scope:** 10 core ERP tables (`department`, `job`, `employee`, `jobhistory`, `customer`, `product`, `pricehist`, `sales`, `salesdetail`, `payment`), `<table>_active` views, reporting views (`v_saleline`, `v_sales_summary`, `v_sales_balance`, `v_product_current_price`), append-only `audit_log`, and RBAC tables (`app_user`, `role`, `module`, `rights_catalogue`, `user_permission`).

---

## 2. Entity-Relationship Diagram (ERD)
```mermaid
erDiagram
    DEPARTMENT ||--o{ JOBHISTORY : "deptcode"
    JOB ||--o{ JOBHISTORY : "jobcode"
    EMPLOYEE ||--o{ JOBHISTORY : "empno"
    EMPLOYEE ||--o{ SALES : "empno"
    CUSTOMER ||--o{ SALES : "custno"
    SALES ||--|{ SALESDETAIL : "transno"
    PRODUCT ||--o{ SALESDETAIL : "prodcode"
    PRODUCT ||--o{ PRICEHIST : "prodcode"
    SALES ||--o{ PAYMENT : "transno"
    ROLE ||--o{ APP_USER : "role_code"
    APP_USER ||--o{ USER_PERMISSION : "user_id"
    RIGHTS_CATALOGUE ||--o{ USER_PERMISSION : "right_code"

    DEPARTMENT {
        varchar deptcode PK
        varchar deptname
        boolean is_deleted
        varchar stamp
    }
    JOB {
        varchar jobcode PK
        varchar jobdesc
        boolean is_deleted
        varchar stamp
    }
    EMPLOYEE {
        varchar empno PK
        varchar lastname
        varchar firstname
        char gender
        date birthdate
        date hiredate
        date sepdate
        boolean is_deleted
        varchar stamp
    }
    JOBHISTORY {
        varchar empno PK,FK
        varchar jobcode PK,FK
        date effdate PK
        numeric salary
        varchar deptcode FK
        boolean is_deleted
        varchar stamp
    }
    CUSTOMER {
        varchar custno PK
        varchar custname
        varchar address
        varchar payterm
        boolean is_deleted
        varchar stamp
    }
    PRODUCT {
        varchar prodcode PK
        varchar description
        varchar unit
        boolean is_deleted
        varchar stamp
    }
    PRICEHIST {
        date effdate PK
        varchar prodcode PK,FK
        numeric unitprice
        boolean is_deleted
        varchar stamp
    }
    SALES {
        varchar transno PK
        date salesdate
        varchar custno FK
        varchar empno FK
        boolean is_deleted
        varchar stamp
    }
    SALESDETAIL {
        varchar transno PK,FK
        varchar prodcode PK,FK
        numeric quantity
        boolean is_deleted
        varchar stamp
    }
    PAYMENT {
        varchar orno PK
        date paydate
        numeric amount
        varchar transno FK
        boolean is_deleted
        varchar stamp
    }
    AUDIT_LOG {
        bigint audit_id PK
        varchar table_name
        varchar action
        varchar record_key
        jsonb old_values
        jsonb new_values
        varchar action_by
        timestamptz action_at
    }
    APP_USER {
        int user_id PK
        varchar username
        varchar role_code FK
        varchar empno
        boolean is_active
    }
    ROLE {
        varchar role_code PK
        varchar role_name
    }
    RIGHTS_CATALOGUE {
        varchar right_code PK
        varchar module_code
        varchar description
    }
    USER_PERMISSION {
        int user_id PK,FK
        varchar right_code PK,FK
        boolean is_allowed
    }
```

---

## 3. Data Dictionary

### 3.1 Core ERP Tables
| Table | Primary Key | Foreign Keys | Key `CHECK` / Business Rules | Soft-Delete & Audit |
| :--- | :--- | :--- | :--- | :--- |
| `public.department` | `deptcode` | None | Non-blank `deptname` | `is_deleted`, `stamp`, `audit_log` |
| `public.job` | `jobcode` | None | Non-blank `jobdesc` | `is_deleted`, `stamp`, `audit_log` |
| `public.employee` | `empno` | None | `gender_ck` (`M`/`F`), `sepdate >= hiredate` when set | `is_deleted`, `stamp`, `audit_log` |
| `public.jobhistory` | `(empno, jobcode, effdate)` | `empno -> employee`, `jobcode -> job`, `deptcode -> department` | Non-negative `salary`, unique `(empno, effdate)` guard | `is_deleted`, `stamp`, `audit_log` |
| `public.customer` | `custno` | None | `custname_not_blank_ck`, `pay_ck` (`Net 15`, `Net 30`, `Net 45`, `COD`, `Prepaid`) | `is_deleted`, `stamp`, `audit_log` |
| `public.product` | `prodcode` | None | `unit_ck` (`pcs`, `can`, `pair`, `meter`, `box`, `kg`, `set`) | `is_deleted`, `stamp`, `audit_log` |
| `public.pricehist` | `(effdate, prodcode)` | `prodcode -> product` | Positive `unitprice` | `is_deleted`, `stamp`, `audit_log` |
| `public.sales` | `transno` | `custno -> customer`, `empno -> employee` | Blocks soft-delete when active child rows exist | `is_deleted`, `stamp`, `audit_log` |
| `public.salesdetail` | `(transno, prodcode)` | `transno -> sales`, `prodcode -> product` | Non-negative `quantity` | `is_deleted`, `stamp`, `audit_log` |
| `public.payment` | `orno` | `transno -> sales` (`NO ACTION` on delete) | Positive `amount` | `is_deleted`, `stamp`, `audit_log` |

### 3.2 Views & Supporting Objects
| Object | Type | Source Objects | Purpose |
| :--- | :--- | :--- | :--- |
| `public.<table_name>_active` (10 views) | View | Each of the 10 core ERP tables | Filters out soft-deleted rows (`WHERE NOT is_deleted`) for active queries and reports |
| `public.v_product_current_price` | View | `product_active`, `pricehist_active` | Resolves the current effective unit price (`effdate <= CURRENT_DATE`) per product |
| `public.v_saleline` | View | `sales_active`, `salesdetail_active`, `product_active`, `pricehist_active` | Resolves historical effective unit price on `salesdate` and calculates line totals (`quantity * unitprice`) |
| `public.v_sales_summary` | View | `sales_active`, `customer_active`, `employee_active`, `v_saleline` | Aggregates transaction-level item counts, quantities, and sales totals dynamically |
| `public.v_sales_balance` | View | `v_sales_summary`, `payment_active` | Computes total paid, remaining balance (`total_amount - total_paid`), and payment status |
| `public.audit_log` | Table | Trigger-populated (`trg_audit_log`) | Append-only audit trail protected from `UPDATE`, `DELETE`, and `TRUNCATE` |
| `public.app_user`, `role`, `module`, `rights_catalogue`, `user_permission` | Tables | RBAC schema | Manages application user accounts, roles, modules, and permission overrides |

---

## 4. Verification Log (`[S4-DBA-06]`)

### 4.1 Migration & Dataset Synchronization
- Verified sequential migrations (`001` through `018`) across `database/migrations/` and `supabase/migrations/`.
- Applied `018_full_hopedb_dataset_s4dba06.sql` with `BEGIN`/`COMMIT`, temporary `DISABLE TRIGGER USER` / `ENABLE TRIGGER USER`, `ON CONFLICT DO NOTHING`, and `stamp` backfilling.
- Mapped legacy `customer.payterm` (`30D` -> `Net 30`, `45D` -> `Net 45`) and `product.unit` (`ea`/`pc` -> `pcs`) values to satisfy `pay_ck` and `unit_ck`.
- Cleaned unreferenced non-reference demo/test rows from the 10 core tables while keeping `app_user` and RBAC tables untouched.

### 4.2 Target Row Counts (`HopeDB_audit.sql.txt`)
| Table | Expected Count | Verified Count | Status |
| :--- | :---: | :---: | :--- |
| `department` | 8 | 8 | Pass |
| `job` | 14 | 14 | Pass |
| `employee` | 32 | 32 | Pass |
| `jobhistory` | 54 | 54 | Pass |
| `customer` | 82 | 82 | Pass |
| `product` | 57 | 57 | Pass |
| `pricehist` | 79 | 79 | Pass |
| `sales` | 124 | 124 | Pass |
| `salesdetail` | 313 | 313 | Pass |
| `payment` | 165 | 165 | Pass |

### 4.3 Integrity, Triggers, Backup/Restore & Statistics
- **Orphaned Rows:** Verified `0` orphaned rows across `jobhistory`, `sales`, `salesdetail`, `payment`, and `pricehist` foreign-key joins (`verify_s4dba06_final_review.sql`).
- **Constraints & Triggers:** Confirmed `FOREIGN KEY` and `CHECK` constraints are validated (`convalidated = true`), `trg_check_children()` blocks soft-deleting parent records with active children, and `trg_block_hard_delete()` blocks hard `DELETE`/`TRUNCATE`.
- **Backup & Restore:** Verified snapshot backup and restore workflow in `database/backup/007_full_database_backup_restore.sql` (alongside `database/backup/006_hr_backup_restore.sql`) while preserving `app_user`, RBAC tables, and `audit_log`.
- **Statistics & Indexes:** Ran `ANALYZE` across all 10 core tables and `audit_log` to refresh planner statistics and confirmed active B-tree/foreign-key/date/audit indexes.