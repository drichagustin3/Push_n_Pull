# Sprint 4 Test Plan & Results — S4-TST-01: Sales Transactions & Price-As-Of-Date Lookups

- **Task ID & Name:** `S4-TST-01` — Sales transactions and price-as-of-date (`PRICEHIST`) verification
- **Test Suite File:** `test/sales.test.js`
- **Mapped Routes:** `/api/sales`, `/api/sales/:transNo/details`, `/api/sales/:transNo/details/:prodCode`, `/api/sales/lookups/customers`, `/api/sales/lookups/employees` (`src/sales/routes.js`)
- **Date:** 2026-12-11
- **References:** Hope, Inc. ERP Student Guide §2.5 (Pricing lookup) & §3.6 (Sales header & detail lines, Figures 23–26)

---

## 1. Test Scenarios & Acceptance Criteria Matrix

| Case ID | Category | Scenario / Acceptance Criterion | Input / Preconditions | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-SH-01** | Sales Header | Auto-incremented transaction ID generation | `POST /api/sales` with `{ salesDate, custNo, empNo }` | System generates `transNo` (`201 Created`) without client input | **Mapped in `test/sales.test.js`** |
| **TC-SH-02** | Sales Header | Client-forged `transNo` rejected | `POST /api/sales` including `transNo` | Rejected with `400 validation_error` (`validateSale`) | **Mapped in `test/sales.test.js`** |
| **TC-SH-03** | Sales Header (FK) | Active customer & salesperson required | `POST /api/sales` with inactive/missing `custNo` or `empNo` | Rejected with `422 active_customer_required` / `active_employee_required` | **Mapped in `test/sales.test.js`** |
| **TC-SH-04** | Sales Header (Boundary) | Missing/invalid required fields (`salesDate`, `custNo`, `empNo`) | `POST /api/sales` with invalid date or missing fields | Rejected with `400 validation_error` | **Mapped in `test/sales.test.js`** |
| **TC-HP-01** | Historical Pricing | Unit price resolves to active `PRICEHIST` on or before `salesDate` | `PRICEHIST` rows on `2026-01-01` (`10.00`) and `2026-06-01` (`25.00`); sale on `2026-03-15` | Resolves `10.00` (`effdate <= salesdate`, latest `effdate`) | **Mapped in `test/sales.test.js`** |
| **TC-HP-02** | Historical Pricing | Later catalog price changes do not alter past sales | Sale dated `2026-03-15` vs. `PRICEHIST` entry on `2026-06-01` | Historical sale unit price and total remain unaffected by later price | **Mapped in `test/sales.test.js`** |
| **TC-HP-03** | Historical Pricing (Edge) | Exact effective date match (`effdate = salesdate`) and missing prior price | Sale on exact `effdate` vs. sale before any active `PRICEHIST` row | Exact `effdate` matches; missing effective price fails cleanly | **Mapped in `test/sales.test.js`** |
| **TC-LI-01** | Line Items CRUD | Add line item & calculate `lineTotal = quantity * unitPrice` | `POST /api/sales/:transNo/details` with `{ prodCode, quantity }` | Returns `201 Created`; line total and sale total reflect `qty * unitPrice` | **Mapped in `test/sales.test.js`** |
| **TC-LI-02** | Line Items CRUD | Edit line quantity (`PUT`) & reject out-of-range quantity | `PUT /api/sales/:transNo/details/:prodCode` with `{ quantity: 4 }` | Returns `200 OK`; recalculates line and transaction totals | **Mapped in `test/sales.test.js`** |
| **TC-LI-03** | Line Items CRUD | Soft-delete line item (`DELETE`) & recalculate total | `DELETE /api/sales/:transNo/details/:prodCode` (no body) | Returns `200 OK`; soft-deleted line excluded from active total | **Mapped in `test/sales.test.js`** |
| **TC-SL-01** | Sales List & Search | Search sales list by `transNo`, customer, or salesperson | `GET /api/sales?search=...&status=...` | Returns matching sales and accurate server-computed `total` | **Mapped in `test/sales.test.js`** |

---

## 2. Execution Log (`2026-12-11`)

- **Command:** `SALES_INTEGRATION=1 PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=... node --test test/sales.test.js`
- **Local Execution Outcome:** Skipped/unrun in local Windows shell without an active PostgreSQL daemon on `127.0.0.1:5432` (`SALES_INTEGRATION` not set). Run with `SALES_INTEGRATION=1` against a PostgreSQL instance to execute live assertions.
