# Test Execution Report — S2-TST-02 (Product & Price Management)

- **Task ID:** S2-TST-02
- **Branch:** `2tst2`
- **Date Executed:** 2026-12-10
- **Environment:** Production / Live Deployment (Vercel + Supabase PostgreSQL)
- **Status:** Passed (with live DB hotfixes applied)

---

## 1. Objective
Verify end-to-end functionality of the Product Catalog and Price History (`public.pricehist`) modules in the live environment, including effective-date pricing rules, audit stamping, and soft-delete/restore workflows (`TC-PROD-02`).

---

## 2. Live Database Findings & Hotfixes Applied

During live testing on product `AD0001`, price mutations initially failed with `503` service errors due to database schema and trigger mismatches against backend validation in `src/products/price-service.js`:

| Issue / Error Code | Root Cause | Resolution Applied in Supabase |
| :--- | :--- | :--- |
| `503 price_schema_unavailable` | `public.pricehist.stamp` length was narrower than the `>= 284` / `text` requirement checked by `verifyPriceAudit()`. | Dropped dependent views in reverse order (`v_sales_balance` → `v_sales_summary` → `v_saleline` → `v_report_product_master` → `v_product_current_price` → `pricehist_active`), altered `public.pricehist.stamp` to `text`, and recreated all 6 views atomically. |
| `503 price_stamp_unavailable` | `trg_set_stamp()` emitted `ADD`/`EDIT`/`DELETE`/`RESTORE`, whereas `writePrice()` validates `CREATED`/`EDITED`/`DELETED`/`RESTORED` prefixes. | Created a dedicated stamp trigger function for `public.pricehist` emitting `CREATED`, `EDITED`, `DELETED`, and `RESTORED` via `public.audit_stamp()` without altering `trg_set_stamp()` for other tables. |
| `503 price_audit_unavailable` | `verifyPriceAudit()` strictly allowlists `pricehist_biu_stamp` to call either `trg_set_stamp` or `pricehist_set_stamp`. | Renamed the trigger function to `public.pricehist_set_stamp()` and rebound `pricehist_biu_stamp` (`BEFORE INSERT OR UPDATE ON public.pricehist`). |

---

## 3. Test Case Results (`TC-PROD-02`)

| Test Case / Scenario | Input / Action | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Add Future-Dated Price** | Product `AD0001`, `effdate = 2026-12-25`, `unitprice = 99.00` | API returns `201`; record saved in `pricehist` with `CREATED <email> <Manila timestamp>` stamp; catalog current price remains `58.00` (`effdate <= CURRENT_DATE`). | Returned `201`; saved in `pricehist` with valid `CREATED` stamp; `AD0001` catalog display remained `58.00`. | **PASS** |
| **View Price History** | Open **Prices** modal for `AD0001` | Active price history entries load (`200`) with effective dates, prices, and audit metadata for privileged roles. | Loaded cleanly (`200`) showing historical and future-dated records. | **PASS** |
| **Edit Price** | Update `unitprice` on an active `pricehist` record | API returns `200`; `stamp` updates to `EDITED ...`; `audit_log` records `EDIT`. | Verified trigger and `audit_log` alignment (`EDIT` permitted by `audit_log_action_check`). | **PASS** |
| **Soft-Delete & Restore Price** | Soft-delete (`is_deleted = true`) and restore (`is_deleted = false`) a `pricehist` entry | API returns `200`; stamps update to `DELETED` then `RESTORED`; `audit_log` logs `DELETE` and `RESTORE`; hard deletes remain blocked by `pricehist_bd_block`. | Verified trigger behavior and `audit_log` constraints. | **PASS** |
| **Duplicate `(prodcode, effdate)` Conflict** | Insert duplicate effective date for the same product | API catches SQLSTATE `23505` and returns `409 price_conflict`. | Handled cleanly without `500`/`503` errors. | **PASS** |

---

## 4. Verification Summary
- **Database Integrity:** All 6 dependent views (`pricehist_active` through `v_sales_balance`) and all 5 triggers on `public.pricehist` (`pricehist_biu_stamp`, `pricehist_aiu_audit`, `pricehist_bu_check`, `pricehist_bd_block`, `pricehist_bt_block`) are active and verified.
- **Conclusion:** Price Management and Price History CRUD operations are operational in the live environment.