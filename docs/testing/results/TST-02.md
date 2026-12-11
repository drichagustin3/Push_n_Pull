# TST-02: Payment Recording, Overpayment Guard & Balance Ledger

- **Date:** 2026-12-11
- **Test File:** `test/payments.test.js`
- **Target Endpoint & Logic:** `POST /api/payments` (`src/payments/routes.js`, `src/payments/service.js`), `src/sales/balances.js`, and `public/payments.js`

## Test Coverage Summary

| Requirement Area | Scenario | Expected Outcome |
| --- | --- | --- |
| Payment Validation | Missing/oversized `ORNo` (> 8 chars) or invalid `payDate` | Rejected (`400` validation error) |
| Payment Validation | Zero (`0.00`) or negative (`-25.00`) payment amount | Rejected (`400` validation error) |
| Duplicate Receipt Guard | Reusing an existing `ORNo` | Rejected (`409 duplicate_receipt`) |
| Overpayment Guard | Amount exceeding `billed - paid` remaining balance | Rejected (`422 overpayment`), balance unchanged |
| Balance Ledger | Multiple partial payments reducing balance to `0.00` | `totalPaid` increases and `remainingBalance = total - paid` reaches `0.00` |

## Execution Notes

- Unit and HTTP validation checks run via `node --test test/payments.test.js`.
- Full PostgreSQL integration scenarios run when `PAYMENTS_INTEGRATION=1` with `PGHOST=127.0.0.1` and `PGDATABASE=hopedb_payments_test`.
