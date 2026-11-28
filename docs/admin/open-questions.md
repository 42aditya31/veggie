# Admin Panel v3 — Edge Cases and Open Questions

This document collects the edge cases found in the Admin Panel v3 design and the questions a product owner must answer before a production build, grouped as product/business, technical, integration and UX/interaction. Every item was re-verified against the complete design file (`ui-refrence/Admin v3.dc.html`, 1,436 lines) and the shared store; items that earlier handoff notes marked "unknown because the source was truncated" have been resolved or removed. The inconsistencies between the in-app role matrix and actual behaviour are listed in [roles-permissions.md](roles-permissions.md#contradictions) and only summarised here.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `ui-refrence/Admin v3.dc.html` line, `S` = `ui-refrence/vp-store-v2.js` line, `POS L` = `ui-refrence/POS v3.dc.html` line.

## Resolved since the truncated copy

| Earlier gap | Resolution (full file) |
|---|---|
| Nav labels, order, badges, page titles | 13 items "Dashboard" … "Settings"; title = label; badge only for a non-existent `orders` item, so never shown **[Confirmed]** L1330–1332, L1408 |
| Bell unseen rule | Dot when newest event number > last seen number (screen state); ≤ 12 events; `order`/`status` excluded **[Confirmed]** L1414–1415 |
| "Top products today", "Sales by hour" | Top products hard-coded 5 rows; hourly from store `hourly` **[Confirmed]** L1353–1355 |
| Price category chips, review open/close | "All" + 7 categories; `review` flag **[Confirmed]** L1425–1427 |
| Merge order and Cashier lock on Expenses | `more`, `v2`, `v3`, `renderVals` keys, `v4` last; lock card renders on all three locked pages **[Confirmed]** L1409–1430 |
| Employees, drawer, pay form, add employee | Fully defined; see [features.md](features.md#j-employees--salary-page-key-employees) **[Confirmed]** L1177–1262 |
| Terminals, cashiers, billing history, create cashier, add terminal | Fully defined and wired to the store **[Confirmed]** L1263–1320 |
| `demoToast` | Toast "Demo only" **[Confirmed]** L1416 |

## A. Product / business

1. **Authentication and roles** — Sign-in checks nothing and always yields Owner; the role comes from a preview switch. How do real Owner/Manager logins work, how is Manager identified (is it the Manager cashier CSH-004?), is there sign-out/session timeout, and may cashiers enter the back office at all ("Owner and manager accounts only.")? **[Unknown]** L679, L735, L642.
2. **Who may change prices?** Prices & stock has no role check, so any role can save costs (and therefore prices) and toggle availability, against the matrix row "Change prices" (Cashier —) **[Confirmed]** L962, L903.
3. **Price rounding** — the review modal says prices are "rounded up to the next rupee"; the code rounds to the nearest rupee (`Math.round`). Which is intended? **[Confirmed]** L463, S336.
4. **"Updated today" never resets** — `priceAt` is permanent, so after the first day every product counts as updated and the attention row "Today's cost not entered…" never returns; margin and product edits also count **[Confirmed]** L953, S344–346. Should progress be per calendar day (`costDay` exists but is unused)?
5. **Dashboard "Sales" double counts udhaar** — sales = cash + UPI + credit, and a later udhaar receipt is added to `sales.cash` again **[Confirmed]** L703, S323. Is "Sales" meant as billed value or money collected?
6. **Est. gross profit** uses Σcost/Σprice across the catalogue, not cost of goods sold **[Confirmed]** L1003. Acceptable estimate?
7. **Day close** — expected cash is the constant ₹20,530 ("Opening ₹2,000 + cash sales − refunds" is not computed); drawer header "Counter 1 · Ramesh" is fixed; nothing is saved; "Day not closed yet" is always on the Dashboard; "Reopen · owner only" is unchecked; "summary sent to owner" goes nowhere. Is close per counter or per shop, where is the opening float set, who approves/reopens, and what is stored? **[Confirmed]** L844–856, L1049.
8. **Periods and dates** — "today" is fixed at 17-11-2026 across pages; "bills due this week" uses `due ≤ 2026-11-20`; `sales`/`hourly` have no date or reset; Stock "Wastage today", POS KPI "Counter sales today" and "Bill edits today" sum all stored records **[Confirmed]** L1042, L1013, L1272. Define day boundaries.
9. **Dashboard money-flow totals** ("Money in", "Money out", "Left over") cover the chart window (7 or 17 days), not the selected range, so "Today" shows 7-day totals **[Confirmed]** L1024–1028.
10. **Product lifecycle** — create ("Demo only: new product not added"), delete ("Demo only"), photos and Devanagari name editing are absent. How are products created, archived and given IDs? **[Confirmed]** L767, L494, L476.
11. **Online-store fields** — Admin keeps computing `onPrice`/`onMargin` on every cost/margin change but shows no online margin input, `online` toggle or `buffer` field **[Confirmed]** L657, L491. Should v3 expose them or stop computing them?
12. **Stock receipts** carry no supplier, cost or link to an expense; chips set instead of add **[Confirmed]** L781.
13. **Udhaar** — POS v3 has no Udhaar checkout, yet Admin shows udhaar balances and "Udhaar given"; the prototype posts any credit to Mr. Khan; the "Udhaar" filter uses the tag, not the balance; `limit` is never enforced; payment mode is always cash; no receipt print/share **[Confirmed]** S313, L795, L814. How are credit sales created and limited?
14. **Customer data** — "Lifetime" (`spend`) is never updated; the drawer "Bill history" is hard-coded per sample customer **[Confirmed]** L804.
15. **Invoices "Return" / "Cancel"** — toasts only. Should Admin perform returns/cancellations (reusing POS bill edits and PIN approval), and what does "number kept as cancelled" mean given bills only have Completed/Edited/Voided? **[Confirmed]** L838.
16. **Reports** — range chips are cosmetic, past days hard-coded, five reports "next build", Excel export a toast **[Confirmed]** L864–895.
17. **Payroll month** — `PAY_MONTH` is the constant "Oct 2026" (due 05-11-2026) while advances are booked to "Nov 2026"; no month rollover, pro-rating (Imran joined 05-10-2026 owes a full month), leave deduction (`leaves` unused) or overpayment guard beyond Salary ≤ left **[Confirmed]** S392–400.
18. **Advance recovery booking** — the first Salary payment of a month books the full `min(emi, advance)` even when that payment is smaller **[Confirmed]** S399.
19. **Bonus** — recorded as kind Bonus but the event says "Salary ₹X paid" and it is filed under "Salaries & wages" **[Confirmed]** S400, S407.
20. **Advance limits** — the "one month's salary" cap is per advance, not on the total balance; the plan line "net salary becomes ₹X" can reach ₹0; the drawer "Pay advance" button also shows for Inactive employees and for Managers **[Confirmed]** L1142, L1147, L535.
21. **Advance requests** — the store supports Requested → Paid/Rejected (`requestAdvance`, `decideAdvance`) but v3 has no request/approval UI and `ext()` deletes non-Paid requests on every load. Is a staff request/approval flow planned? **[Confirmed]** S85, S414–415.
22. **Expenses** — duplicate check covers manual expenses only; no check that due date ≥ bill date; no amount cap; "Entered by" is hard-coded "Anil Shah"/"Sunita Rao"; budgets are one figure for all months; "Salaries & wages" budget compares against payroll rows **[Confirmed]** L1156–1170, L1093.
23. **Settings** — shop profile and UPI ID are not editable/saved; owner PIN (`mgrPin` 1234) and POS refund limit (`editLimit` ₹500) have no Admin control; "Offline bills (Counter 1)" `VP-OFF-C1-0001` is fixed text and POS v3 has no offline mode **[Confirmed]** L443–448, L908.
24. **Owner at the counter** — the matrix gives the Owner "Bill at the counter" but the owner has no Cashier record; should the owner get a POS login? **[Confirmed]** S104–109.
25. **Hidden matrix column** — the matrix data has a fourth column sliced off; what role/channel was it? **[Unknown]** L903.

## B. Technical

1. **Persistence and sync** — everything is one JSON document in `localStorage` with BroadcastChannel sync and whole-state re-read before each write (prototype). Production storage, API and conflict handling **[Unknown]** S205–222.
2. **Client-generated IDs** — EMP, SAL, ADV, EXP, CSH, POS and VP-P numbers come from shared counters incremented in the browser; concurrent writers could collide in production **[Inferred]**.
3. **Events** — text only, no actor, capped at 40; `toggleAvail` and `setGst` write none **[Confirmed]** S218, S303, S324.
4. **Terminal lock keeps the cashier** — `updateTerminal({locked: true})` does not clear `cashier`; POS ends its session itself. On "Unlock" the card shows "Billing" with the old cashier and POS shows the counter "In use" although nobody is signed in **[Confirmed]** L1277, POS L264–276.
5. **Assign without sign-in** — "Assigned cashier" sets `{cashier, online: true}`; the card says "Billing" though the cashier has not signed in on the device; it ends any session on that counter and on the cashier's previous counter **[Confirmed]** L1276, S390.
6. **`online` is only ever set to true** (POS sign-in, Admin assign); "Offline" means "never used". Heartbeat/offline detection **[Unknown]** S385, S390.
7. **PIN handling** — "Reset PIN" does not end a running POS session and has no uniqueness check; "Add employee" generates a PIN without any clash check; "Create cashier" checks only active cashiers; none exclude the owner PIN `1234`, and POS accepts a typed PIN equal to `mgrPin` as owner approval — so a cashier whose PIN is 1234 could approve their own restricted edits as "Anil Shah (owner)" **[Confirmed]** L1259, L1284, L1305, POS L313.
8. **PINs in plain text** in the store and shown in toasts **[Confirmed]**.
9. **Employee ↔ cashier sync** — deactivating an employee disables the linked cashier, but reactivating does not re-enable it; disabling a cashier does not change the employee **[Confirmed]** L1242, L1283.
10. **Mobile validation** — Add employee requires 10 digits; Edit employee only checks uniqueness, not format; cashiers created from Add employee store the raw typed mobile **[Confirmed]** L1240, L1251, L1259.
11. **Cashier statistics** — "Edits · refunds" counts edits on bills the cashier billed, not edits the cashier made (`log.by`) **[Confirmed]** L1265.
12. **Net payment display** — Invoices and Billing history list only modes with amounts > 0, so a negative mode after a cross-mode refund (e.g. cash refund on a UPI bill) disappears from "Payment" **[Confirmed]** L819, L1296.
13. **Receipt totals** are recomputed from lines in Admin, and the receipt date is fixed text "17-11-2026" **[Confirmed]** L824, L834.
14. **Credit-note series formatting** — Settings and the Return toast build `'VP-R-2627-0000' + cn`, correct only while `cn` has two digits (POS pads to 6) **[Confirmed]** L838, L908, S370.
15. **Expense photos as data URLs** inside the store will hit `localStorage` size limits; production storage **[Unknown]** L929.
16. **Hourly sales** — every POS sale is added to slot "1 PM" in the prototype **[Confirmed]** S314.
17. **Unreachable code** — online orders board, online-store settings (`store` page, `setPaused`) and an older direct price editor (`setPrices`) are still in the logic but overridden or unbound. Remove, or are they future scope? **[Confirmed]** L1356–1428, L683–684, L736.
18. **Customer search** matches the stored "+91 XXXXX XXXXX" text, so "98444 55667" works but "9844455667" does not **[Confirmed]** L798.
19. **Negative values** are accepted in Add stock, wastage quantity, count and udhaar payment (a negative payment increases the due) **[Confirmed]** L781, L787, L791, L814.

## C. Integration

1. **POS link** — which Admin changes must reach POS instantly (prices, availability, locks, disables) and what POS should show if offline **[Unknown]**; see [../admin-pos-integration.md](../admin-pos-integration.md).
2. **GST** — switching to "Regular GST" changes only the Admin preview title; POS v3 ignores `settings.gst`; no HSN/tax split is computed. Define tax rules and whether POS must print tax invoices **[Confirmed]** L906–907.
3. **UPI** — provider, dynamic QR per bill, automatic reconciliation instead of the manual "matched with the bank app" ticks **[Unknown]** L857–859.
4. **WhatsApp** — mechanism for Invoices "WhatsApp" (and POS bills) **[Unknown]** L838.
5. **Printing from Admin** — which printer "Reprint" uses; reprint audit **[Unknown]**.
6. **PDF / Excel** — generation and formats; Excel product import **[Unknown]** L838, L865, L911.
7. **Day-close summary** — channel for "summary sent to owner" **[Unknown]** L852.
8. **PIN delivery** — how a cashier receives a new or reset PIN other than reading a 2.5 s toast **[Unknown]**.
9. **Photo storage** — service, retention, privacy for bill photos **[Unknown]**.
10. **Online store** — whether Admin v4 regains online-order handling; Admin v3 still writes online prices **[Unknown]**.

## D. UX / interaction

1. No sign-out control in the panel **[Confirmed absent]** L50–60.
2. Global search shows "Ctrl K" but no shortcut is bound and the button says "Demo only" **[Confirmed]** L65.
3. "Edit margins" on Prices & stock jumps to Products, leaving unsaved cost drafts behind (kept in screen state) **[Confirmed]** L965.
4. No confirmations for "Sign out", "Lock", cashier disable, "Reset PIN", GST switch or availability toggles; only expense delete has two taps **[Confirmed]**.
5. Report range chips highlight but change nothing **[Confirmed]** L866.
6. Expenses list photo thumbnail has no click handler (the viewer opens only from the form) **[Confirmed]** L411.
7. Mismatch rows always say "Counter sold more than stock on 16-11-2026" **[Confirmed]** L791.
8. Low-stock rules differ: Dashboard "running low" uses 0 < stock ≤ 3; Stock KPI "Running low" and the quick action use stock ≤ 3 (including zero/negative); one threshold for kg and pieces **[Confirmed]** L773, L1021, L1042.
9. "Last seen" shows hours beyond a day ("120 h 0 m ago") **[Confirmed]** S257.
10. Setup wizard "Go to dashboard" only closes the wizard; choices are not saved **[Confirmed]** L633, L912.
11. Matrix row "Cashiers & POS terminals" vs sidebar "Cashiers & POS" **[Confirmed]** L903, L1330.
12. Stock Overview computes "reserved" and online availability but shows only "Product", "Stock", "Level" **[Confirmed]** L170, L779.
13. Form errors appear only after the first save attempt on most modals, but immediately (with a disabled button) on the product form — inconsistent **[Confirmed]** L489, L1168.

## Edge cases for QA

| # | Case | Expected per design |
|---|---|---|
| E1 | Enter a cost equal to the current cost | Ignored (not counted) |
| E2 | Enter cost 0.4 with margin 40 % | Price ₹1 (minimum) |
| E3 | Cost change of +60 % | "1 big change", warning row; save allowed |
| E4 | Save margins with one product blank in another category | Toast "Fill a margin for every product" |
| E5 | Owner product edit with price above MRP | "Price goes above MRP ₹X. Lower the margin.", Save disabled |
| E6 | Receive udhaar ₹5,000 on ₹1,200 due | Capped to ₹1,200; due 0 |
| E7 | Pay Salary more than left | "Only ₹X of Oct 2026 salary is left. Pay the extra as Bonus." |
| E8 | Pooja (EMP-003) Oct 2026 | Partial; net ₹12,000 after ₹1,000 planned recovery; left ₹4,000 |
| E9 | Pay advance ₹15,000 to Ramesh (salary ₹15,000) | Allowed; above ₹15,000 → "An advance can’t be more than one month’s salary (₹15,000)." |
| E10 | Create cashier with PIN 2222 | "Pick a different PIN. Another cashier uses it." |
| E11 | Create cashier with PIN 1234 | Accepted (owner PIN not checked) |
| E12 | Lock Counter 1, then Unlock | POS signed out; card returns to "Billing · Ramesh" |
| E13 | Assign Pooja (signed in on Counter 2) to Counter 3 | Her Counter 2 session ends; Counter 3 shows "Billing · Pooja" although nobody signed in there |
| E14 | Deactivate employee Ramesh | CSH-001 disabled; POS signed out; reactivating leaves CSH-001 disabled |
| E15 | Add terminal named "counter 2" | "A counter with this name already exists." |
| E16 | Expense same payee, amount, date as EXP-0021 | "This looks like EXP-0021, already saved with the same amount and date." |
| E17 | Cashier preview on Expenses & advances | Lock card; on Prices & stock can still save costs |
| E18 | Day close counted ₹20,500 | "Short ₹30"; Approve disabled until a reason is chosen |
