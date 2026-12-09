# Admin web Phase 2: Invoices and Billing history (plan and record)

> Design: `docs/superpowers/specs/2026-12-09-admin-web-completion-design.md`. Spec: 03 §C.10 (Invoices), §C.15 (Billing history tab). Contracts: `bills.ts` (#31–#33), settings #87.

**Goal:** The owner or manager finds any counter bill, sees the exact receipt the counter printed (revision and credit-note lines included) and reprints it, which is recorded as a DUPLICATE. "Cashiers & POS" shows today's bills from every counter, with each edit's log line.

## Tasks (as done)

1. `invoices/model/bill-view.ts`, tests first (7):
   - the payment rule (modes with money in, in the order Cash, UPI, Udhaar; a refund in another mode as "{Mode} −₹X"; "—" when all are zero);
   - the type chip, the time label (clock for today, date otherwise), the edit-log line;
   - `toReceiptModel`: stored values only, VOIDED/REVISED revision line, DUPLICATE mark, "Walk-in".
2. `invoices/api`: `useBillsQuery` (infinite, cursor pages), `useBillQuery` (404 handled on the page), `useReprintBill` (updates `reprintCount` in the cache). Keys match the SSE map (`['bills','list']`, `['bills','detail',no]`).
3. `invoices/print/print-receipt.tsx`: a hidden iframe with the page's stylesheets and `@vp/receipt` markup, `@page` sized to the receipt, then `print()`. Loaded only when Reprint is pressed.
4. MSW `mocks/handlers/bills.ts`.
5. UI:
   - the Invoices page (`/invoices?type=&q=&paper=&bill=`): search (debounced 250 ms, written to the URL), type chips, the bill table with a link per row, the receipt panel (paper switch, `ThermalReceipt` preview, Reprint);
   - Cashiers & POS "Billing history" tab (`?tab=history&cashier=&terminal=&status=`): chips, totals strip, table with edit-log lines; the card's "Bills" button and the cashier name lead there; a row opens `/invoices?bill=`.
6. Page tests written first: Invoices 7, Billing history 3. All failed against the placeholder.

## Rulings

1. **`@vp/receipt` is now an admin-web dependency** (workspace package, `workspace:*`; the lockfile was updated by `pnpm install`). The spec names it for the Invoices preview, so the POS print and the Admin preview are the same document. If wrong: one dependency line.
2. **Below 1600 px the preview column is 420 px, not 520 px.** Beside the 248 px sidebar at 1440 px, 520 px left about 600 px for six columns that need about 700. The Customer column collapsed and the headers overlapped (seen in the real-browser check). The 80 mm receipt is 302 px wide, so it fits in 420 px; from 1600 px up the spec's 520 px applies. If wrong: one media query.
3. **`react-dom/server` is kept out of the initial React chunk.** The reprint renderer pulled it in (initial graph 254.9 KB, budget 200 KB). With the pos-web pattern it is back to 196.0 KB, and the print module is a lazy 62 KB chunk loaded only on Reprint.
4. **A walk-in bill shows "Walk-in"** in the table and on the receipt when the stored customer name is empty [Confirmed fallback].
5. **Billing history keeps "No bills for this filter."** even with no filter chosen, as the spec's copy says.

## Verification (2026-12-09)

- **Automated:**
  - admin-web 484 tests in 49 files.
  - Two mutation checks fail their tests: a reprint printed without DUPLICATE, and "Edited" sending no status.
  - Typecheck, lint and Prettier clean; build OK; `check:bundle` 196.0 KB of 200 KB; `lint:deps` 5 cruises clean.
- **Real backend** (17 real POS bills), Chrome 1440 × 900:
  - The list shows the 17 bills with the right types (Counter, Voided, Edited), payments and amounts.
  - With no `bill` in the URL the first row is previewed; VP-C-…017 shows DUPLICATE because it was really reprinted in the POS checks.
  - Search "000016" (`?q=`) finds the voided bill, and its row opens `?bill=VP-C-2627-000016`. The preview reads "VOIDED · REV 2 · WAS ₹68 · CN VP-R-2627-000002", Items 0, ₹0, with no "Paid:" line.
  - "Edited" sends `status=edited` and lists the 3 edited bills.
  - 58 mm and Reprint: POST 201, the toast "Reprinted · marked DUPLICATE", and DUPLICATE now on the preview.
  - Billing history asks `from=to=2026-12-09&include=edits`. There are no bills today, so it shows "No bills for this filter." with the zero strip. The Counter 1 card's "Bills" opens `?tab=history&terminal=POS-01`.
  - axe: no violations on Invoices or Billing history (beyond the shell logo findings already reported).
- **Not checked live:** the edit-log line on a real bill made today (the local bills are from 6 December). The unit and page tests cover it with the contract fixture.
