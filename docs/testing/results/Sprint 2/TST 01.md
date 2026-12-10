# Customer Management Test Results (`[S2-TST-01]`)

- **Branch:** `feat/2tst1`
- **Target Environment:** `https://push-n-pull-tau.vercel.app/workspace/customer`
- **Execution Date:** 2026-12-10
- **Overall Status:** Pass (after DB schema & stamp trigger alignment)

## Summary of Findings & Schema Fixes Applied

During initial mutation testing (`TC-CUST-01`–`06`), write operations returned HTTP `503` due to schema and trigger mismatches between `public.customer` and `src/customers/mutations.js`:

1. **Column Length Mismatches (`customer_schema_unavailable`):**
   - `public.customer.stamp` (`varchar(60)`), `custname` (`varchar(20)`), and `address` (`varchar(50)`) were narrower than `verifyCustomerAudit` and UI limits (`text` / `>= 100`–`284` chars).
   - **Fix:** Dropped dependent views `public.v_active_customer` and `public.customer_active`, widened `custname`, `address`, and `stamp` to `text`, and recreated both views inside a single atomic transaction.
2. **Audit Stamp Action Mismatch (`customer_stamp_unavailable`):**
   - Shared trigger function `public.trg_set_stamp()` called `audit_stamp('ADD' | 'EDIT' | 'DELETE' | 'RESTORE')`, whereas `writeCustomer` validates `CREATED` / `EDITED` / `DELETED` / `RESTORED`.
   - **Fix:** Created `public.trg_set_customer_stamp()` calling `public.audit_stamp('CREATED' | 'EDITED' | 'DELETED' | 'RESTORED')` and bound it to `public.customer` without altering shared trigger behavior on other tables.
3. **Referential Dependency Protection Verified (`409`):**
   - Attempting to soft-delete `C0004` (`HMS Holdings, Inc`), which has active `public.sales` rows, properly returned HTTP `409` (`customer_has_dependencies`: *"Active sales prevent deleting this customer."*).

## Test Case Results

### Round A — Admin Role

| Test ID | Scenario | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| `TC-CUST-01` | Create customer (`C9999` / `Tester Cust`) | HTTP `201`; record added with `CREATED <actor> <timestamp>` stamp | Returned `201` after schema & trigger fix; `CREATED` stamp recorded | Pass |
| `TC-CUST-02` | Search and filter customer records | Matching records returned accurately across search queries | Matching records displayed accurately | Pass |
| `TC-CUST-03` | Edit existing customer details | HTTP `200`; updated fields saved with `EDITED` stamp | Updated details persisted with `EDITED` stamp | Pass |
| `TC-CUST-04` | Validation & duplicate key handling | Invalid inputs / duplicate customer numbers rejected cleanly | Validation errors enforced as expected | Pass |
| `TC-CUST-05` | Soft-delete customer (`C9999` without active sales; `C0004` dependency check) | `200` with `DELETED` stamp when no active sales; `409` blocked when active sales exist | `C0004` blocked with `409` (`customer_has_dependencies`); `C9999` returned `200`, moved to `Inactive`, and recorded `DELETED` stamp | Pass |
| `TC-CUST-06` | Restore soft-deleted customer (`C9999`) | HTTP `200`; record returns to `Active` with `RESTORED` stamp | Returned `200`, restored to `Active`, and recorded `RESTORED` stamp | Pass |
| `TC-CUST-ROLE-01` | Admin status filter tabs visibility | `Active`, `Inactive`, and `All` tabs visible | All three status tabs visible and functional | Pass |
| `TC-CUST-ROLE-02` | Admin audit columns visibility | `Status` and `Stamp` columns displayed in table | `Status` and `Stamp` columns rendered accurately | Pass |

### Round B — Standard User Role

| Test ID | Scenario | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| `TC-CUST-ROLE-03` | Standard user UI restriction | Status filter tabs and `Status` / `Stamp` columns hidden | Filter tabs and `Status` / `Stamp` columns hidden | Pass |
| `TC-CUST-ROLE-04` | Standard user soft-deleted record exclusion | Soft-deleted customers (`C9999`) excluded from list and search | Soft-deleted customers hidden from table and search results | Pass |