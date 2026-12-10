# Sprint 2 Test Execution Report — `TST-03`

**Module / Scope:** Soft Delete, Restore, Role/Status Guards & Foreign-Key / Child-Record Integrity (`Customer` & `Product`)  
**Status:** Passed (with Schema Remediation Verified)

---

## 1. Environment & Schema Remediation

* **Database:** PostgreSQL (Supabase)
* **Schema Issue Discovered During `TC-FK-02`:**
  * Soft-deleting `PF0002` initially returned HTTP `503` (`product_schema_unavailable`) because `public.product.stamp` was defined as `character varying(60)`, failing `verifyProductAudit()`'s `stamp` length/type check (`text` or `max >= 284`).
* **Remediation Applied:**
  * Temporarily dropped dependent views (`product_active`, `v_active_product`, `v_product_current_price`, `v_report_product_master`, `v_saleline`, `v_sales_summary`, and `v_sales_balance`) inside a transaction.
  * Altered `public.product.stamp` to `text`.
  * Recreated all seven views in dependency order (`create_order` `1` → `3`).
  * Re-tested `PF0002` soft-delete and confirmed the `503` schema error was resolved.

---

## 2. Test Case Results

| Test ID | Scenario / Target | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **`TC-DEL-01` / `02` / `03`** | Customer soft-delete and restore (`C0020`) | Soft-delete marks `C0020` inactive (`is_deleted = true`) and displays Restore option; Restore sets `is_deleted = false` and returns `C0020` to active list with `RESTORED` stamp. | `C0020` appeared inactive/shaded with Restore control upon soft-delete and returned to active status upon restore. | **Pass** |
| **Customer Active-Sales Guard** | Soft-delete customer with active sales (`C0001`, 3 linked sales) | Blocked (`409` / dependency error) by `writeCustomer` and `customer_bu_check` (`trg_check_children()`); active sales and `C0001` remain protected. | Blocked (`409 customer_has_dependencies` / active sales guard); customer with active sales cannot be deleted while active sales exist. | **Pass** |
| **`TC-DEL-04`** | Role-based permission check on status/restore transitions | Admin/Superadmin allowed; standard non-admin `User` denied (`403` / forbidden). | Admin/Superadmin transitions succeeded; standard `User` was denied restore access. | **Pass** |
| **`TC-FK-01`** | Hard `DELETE` protection on `public.customer` (`C0001`) | Direct `DELETE` is blocked at the database layer (`customer_bd_block` / `trg_block_hard_delete()`) with `P0001`. | Hard `DELETE` on `public.customer` raised `P0001` and did not delete the record. | **Pass** |
| **`TC-FK-02`** | Product soft-delete & `pricehist` integrity (`PF0002`, 2 `pricehist` rows) | After widening `product.stamp` to `text`, soft-delete is evaluated cleanly; `trg_check_children()` blocks deactivation while active (`is_deleted = false`) `pricehist` rows exist (`409 product_dependencies`), leaving `pricehist` records intact. | `503` schema error resolved after widening `product.stamp` to `text`; soft-deleting `PF0002` returned `409` (`product_dependencies`: `"Product cannot be deactivated while active related records exist. Contact the administrator."`) with all 57 products still active and both `PF0002` `pricehist` rows (`2010-08-16` at `58.41`, `2010-05-15` at `64.25`) preserved. | **Pass** |

---

## 3. Key Trigger & Guard Observations

* **`customer`:** `customer_biu_stamp` (`trg_set_stamp`), `trg_set_customer_stamp`, `customer_bu_check` (`trg_check_children()`), and `customer_bd_block` (`trg_block_hard_delete()`) enforce audit stamping, active-sales checks on soft-delete, and hard-delete blocking (`P0001`).
* **`product`:** `trg_check_children()` checks active (`NOT is_deleted`) rows in both `public.salesdetail` and `public.pricehist` before allowing a product soft-delete (`OLD.is_deleted = false` → `NEW.is_deleted = true`).

---

## 4. Follow-Up Notes

* Optionally run `SELECT custno, is_deleted, stamp FROM public.customer WHERE custno = 'C0020';` if you want to record the exact `RESTORED` stamp string in Section 2.
* Consider consolidating the redundant `trg_set_customer_stamp` trigger on `public.customer` if only a single stamp trigger is intended for Sprint 3/4 cleanup.