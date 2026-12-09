# Admin web Phase 4: Customers (plan and record)

> Design: `docs/superpowers/specs/2026-12-09-admin-web-completion-design.md`. Spec: 03 §C.9. Contracts: `customers.ts` (#26–#30).

**Goal:** The owner or manager finds any customer the counter has added, sees their spend and visits, their udhaar (credit) ledger and their bills, and records a cash payment against the udhaar due.

## Tasks (as done)

1. `customers/model/customer-view.ts` (8 tests):
   - type chips (every tag but "online"), the header line, the stat tiles;
   - the limit line and bar ("No limit set" without a limit);
   - ledger amounts (+ amber, − green), the bill-history line;
   - the quick amounts, and the capped "Confirm payment · ₹X" (E6).
2. `customers/api`:
   - queries #26 (infinite), #27, #28, #29 (infinite with "Show more");
   - `useReceiveUdhaar` (#30, one Idempotency-Key per press; refreshes customers, payments, day close, dashboard).
   The ledger and bills keys sit under the customer's detail key, so SSE `customer.updated` refreshes them too.
3. MSW `mocks/handlers/customers.ts`.
4. UI `/customers?filter=&q=&customer=`:
   - the toolbar (search debounced into the URL, "All {n}" / "Udhaar {n}" chips, "Udhaar outstanding ₹X"), the table with a link per row, both empty states;
   - the drawer: stats; the udhaar card (only when `hasLedger`) with ledger, limit bar and Receive payment (`customers:receive_payment`; "Nothing due" at ₹0); bill history linking to `/invoices?bill=`.
5. Page tests written first (9). All failed against the placeholder.

## Rulings

1. **The udhaar card reads the due from the ledger response (#28)**, the card's own data. The stat tile reads #27. After a payment both refresh. If wrong: one field.
2. **The amount field is labelled "Amount received"** for screen readers (visually hidden). The spec names the field only by its ₹ affix. If wrong: one label.
3. **A failed amount (blank or ₹0) is caught before sending** with the toast "Enter an amount" [Confirmed]. The server's `UDHAAR_AMOUNT_INVALID` shows the same toast.

## Process note

The model tests were written before the module but first run after it, so RED was not watched for them. To prove they bite, mutation checks were run: removing the cap fails 2 tests, swapping the ledger colours fails 1, and removing the empty-amount guard fails 1. The page tests were watched failing first.

## Verification (2026-12-09)

- **Automated:** admin-web 518 tests in 53 files. Typecheck, lint and Prettier clean; build OK, with `CustomersPage` a lazy chunk (5.2 KB gzip). `check:bundle` 196.1 KB of 200 KB; `lint:deps` 5 cruises clean.
- **Real backend**, Chrome 1440 × 900, as the Owner (local customer "Asha", 17 real bills; an opening udhaar balance of ₹1,500 with a ₹3,000 limit was added to the scratch database, since v1's POS never sells on credit):
  - The toolbar reads "All 1 · Udhaar 1 · Udhaar outstanding ₹1,500"; "Udhaar" sends `filter=udhaar`; search "98333" sends `q=98333`.
  - The drawer shows "+91 98333 44556", Lifetime ₹1,780, Udhaar due ₹1,500, Counter visits 17, Average bill ₹104.71, "Limit ₹3,000", the ledger "Opening balance +₹1,500 ₹1,500", and the bill history "Counter bill VP-C-2627-000017 · 06-12-2026 · UPI".
  - Receive payment:
    - blank gives "Enter an amount" with nothing sent;
    - typing 2000 shows "Confirm payment · ₹1,500" (capped);
    - ₹500 posts `{"amountPaise":50000}` with an Idempotency-Key (201), then "₹500 received · receipt VP-P-2627-000001". The due becomes ₹1,000 and the ledger gains "Payment received VP-P-2627-000001 −₹500 ₹1,000".
  - axe: no violations on the list or the drawer (beyond the shell logo findings already reported).
