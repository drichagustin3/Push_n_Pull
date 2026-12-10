# Sprint 2 Test Execution Report — `2TST-04`

**Module / Scope:** Customer, Product & Price Per-Right Permissions (9 Rights) & "Spot the Gap" Bypass Checks  
**Environment:** Vercel (`https://push-n-pull-tau.vercel.app`) backed by Supabase  
**Test Account:** Alex Rivera (`role: user`, `customer.edit` & `product.edit` active; `customer.delete` & `price.add` unchecked)  
**Status:** Verified (Spot-the-Gap & Observed UI/API Checks Complete)

---

## 1. 9-Rights Permission Matrix

| # | Module | Right Key | UI Control (Unchecked) | Backend Guard | Observed UI / API Result | Status |
| :- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Customer | `customer.add` | `#customerAdd` (Add Customer) | `POST /api/customers` → `requireRight('customer.add')` | Hidden/absent on Customers view for Alex Rivera | UI Verified |
| 2 | Customer | `customer.edit` | Edit button in `#customerRows` | `PUT /api/customers/:custNo` → `requireRight('customer.edit')` | Edit button visible on Customers view for Alex Rivera | UI Verified |
| 3 | Customer | `customer.delete` | Delete button in `#customerRows` | `DELETE /api/customers/:custNo` → `requireRight('customer.delete')` | Delete button absent in UI; direct `DELETE /api/customers/C0001` returned `403 Forbidden` | **Pass** |
| 4 | Product | `product.add` | `#productAdd` (Add Product) | `POST /api/products` → `requireRight('product.add')` | Hidden/absent on Products view for Alex Rivera | UI Verified |
| 5 | Product | `product.edit` | `Edit` button in `#productRows` | `PUT /api/products/:prodCode` → `requireRight('product.edit')` | Edit button visible on Products view for Alex Rivera | UI Verified |
| 6 | Product | `product.delete` | `Delete` button in `#productRows` | `DELETE /api/products/:prodCode` → `requireRight('product.delete')` | Delete button absent on Products view for Alex Rivera | UI Verified |
| 7 | Product (Price) | `price.add` | `#priceForm` (`Add price` / `+ Add Price`) | `POST /api/products/:prodCode/prices` → `requireRight('price.add')` | Direct `POST /api/products/PF0002/prices` returned `403 Forbidden` | **Pass** |
| 8 | Product (Price) | `price.edit` | `Edit price` button in `#priceRows` | `PUT /api/products/:prodCode/prices/:effDate` → `requireRight('price.edit')` | Code-audited via `public/price-history.js` & `src/products/routes.js` (`requireRight('price.edit')`) | Code Verified |
| 9 | Product (Price) | `price.delete` | `Delete price` button in `#priceRows` | `DELETE /api/products/:prodCode/prices/:effDate` → `requireRight('price.delete')` | Code-audited via `public/price-history.js` & `src/products/routes.js` (`requireRight('price.delete')`) | Code Verified |

---

## 2. "Spot the Gap" Bypass Checks (§4.2)

| Test Case | Condition | UI Check | Direct API Request | Expected Response | Actual Response | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Bypass-01** | `customer.delete` unchecked | Delete button absent in UI | `DELETE /api/customers/C0001` | HTTP `403 Forbidden` | `403 (Forbidden)` — `{"error":"forbidden","message":"You do not have permission to access this resource."}` | **Pass** |
| **Bypass-02** | `price.add` unchecked | Add price gated by `capabilities.add` in `public/price-history.js` | `POST /api/products/PF0002/prices` | HTTP `403 Forbidden` | `403 (Forbidden)` — `{"error":"forbidden","message":"You do not have permission to access this resource."}` | **Pass** |

---

## 3. Notes & Defects

* **No authorization bypass defects found** on `DELETE /api/customers/C0001` or `POST /api/products/PF0002/prices` when called with an active `user` session lacking those rights.
* When testing external PowerShell requests against the Vercel deployment, requests must include a valid session cookie and matching `Origin` header (`https://push-n-pull-tau.vercel.app`); running `fetch()` from the signed-in browser session avoids cookie-serialization/cross-request issues.