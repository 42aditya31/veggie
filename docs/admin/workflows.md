# Admin Panel v3 — Business Workflows

This document describes every business workflow the Admin Panel v3 design supports, from the owner's morning cost entry to payroll, expenses, POS administration and day close. Each workflow lists trigger, preconditions, actors, steps, data touched, result, success signal and failure/exception paths; key workflows have a Mermaid flowchart. Screen-level detail is in the [page docs](pages/README.md) and the feature catalogue in [features.md](features.md).

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `ui-refrence/Admin v3.dc.html` line, `S` = `ui-refrence/vp-store-v2.js` line, `POS L` = `ui-refrence/POS v3.dc.html` line. "Role" means the preview role in `state.role` (see [roles-permissions.md](roles-permissions.md)); dates such as 17-11-2026 are prototype constants.

## Workflow index

| # | Workflow | Area | Actors |
|---|---|---|---|
| [W1](#w1-sign-in-to-the-back-office) | Sign in to the back office | App shell | Owner, Manager |
| [W2](#w2-morning-cost-entry-to-live-prices) | Morning cost entry to live prices | Prices & stock | Owner (any role in v3) |
| [W3](#w3-update-margins) | Update margins | Products | Owner |
| [W4](#w4-edit-a-product) | Edit a product | Products | Owner, Manager |
| [W5](#w5-mark-a-loose-item-out-or-back-in) | Mark a loose item out or back in | Prices & stock | Any |
| [W6](#w6-receive-stock) | Receive stock | Stock & wastage | Any |
| [W7](#w7-record-wastage) | Record wastage | Stock & wastage | Any |
| [W8](#w8-oversell-to-mismatch-to-count-and-correct) | Oversell to mismatch to count and correct | Stock & wastage + POS | Cashier (POS), staff |
| [W9](#w9-collect-udhaar) | Collect udhaar | Customers | Any |
| [W10](#w10-look-up-reprint-or-review-a-bill) | Look up, reprint or review a bill | Invoices | Any |
| [W11](#w11-close-the-day) | Close the day | Payments & day close | Owner, Manager |
| [W12](#w12-record-a-paid-expense) | Record a paid expense | Expenses & advances | Owner, Manager |
| [W13](#w13-record-a-bill-to-pay-later-and-mark-it-paid) | Record a bill to pay later and mark it paid | Expenses & advances | Owner, Manager |
| [W14](#w14-edit-or-delete-an-expense) | Edit or delete an expense | Expenses & advances | Owner (delete), Manager (edit) |
| [W15](#w15-set-monthly-budgets) | Set monthly budgets | Expenses & advances | Owner |
| [W16](#w16-export-expenses-to-csv) | Export expenses to CSV | Expenses & advances | Owner, Manager |
| [W17](#w17-pay-salary-with-automatic-advance-recovery) | Pay salary with automatic advance recovery | Employees & salary | Owner |
| [W18](#w18-pay-a-salary-advance) | Pay a salary advance | Expenses & advances / Employees | Owner, Manager |
| [W19](#w19-change-an-advance-deduction) | Change an advance deduction | Expenses & advances | Owner |
| [W20](#w20-add-an-employee-with-a-pos-login) | Add an employee with a POS login | Employees & salary | Owner |
| [W21](#w21-edit-or-deactivate-an-employee) | Edit or deactivate an employee | Employees & salary | Owner |
| [W22](#w22-create-a-cashier) | Create a cashier | Cashiers & POS | Owner, Manager |
| [W23](#w23-add-a-pos-terminal) | Add a POS terminal | Cashiers & POS | Owner, Manager |
| [W24](#w24-assign-a-cashier-to-a-counter) | Assign a cashier to a counter | Cashiers & POS | Owner, Manager |
| [W25](#w25-sign-a-cashier-out-remotely) | Sign a cashier out remotely | Cashiers & POS | Owner, Manager |
| [W26](#w26-lock-or-unlock-a-counter) | Lock or unlock a counter | Cashiers & POS | Owner, Manager |
| [W27](#w27-disable-or-enable-a-cashier) | Disable or enable a cashier | Cashiers & POS | Owner, Manager |
| [W28](#w28-reset-a-cashier-pin) | Reset a cashier PIN | Cashiers & POS | Owner, Manager |
| [W29](#w29-audit-bill-edits-across-counters) | Audit bill edits across counters | Cashiers & POS | Owner, Manager |
| [W30](#w30-switch-gst-mode) | Switch GST mode | Settings | Any |
| [W31](#w31-preview-the-panel-as-another-role) | Preview the panel as another role | Staff & roles | Any |
| [W32](#w32-run-the-setup-wizard) | Run the setup wizard (placeholder) | Settings | Any |
| [W33](#w33-morning-check-and-drill-down-from-the-dashboard) | Morning check and drill-down from the Dashboard | Dashboard | Owner, Manager |

---

## W1 Sign in to the back office
- **Trigger**: opening the panel with no `sessionStorage['vp-admin-auth']`.
- **Preconditions**: not embedded.
- **Actors**: Owner or Manager ("Owner and manager accounts only.").
- **Steps**: 1. Screen "Sign in to the back office" shows a pre-filled mobile and PIN dots. 2. Tap "Sign in". 3. Spinner for 700 ms, then the session flag is set and the logo intro plays. 4. At 1,300 ms the Dashboard opens with role "Owner".
- **Data**: `sessionStorage['vp-admin-auth'] = '1'` (prototype).
- **Result / success**: panel visible; footer "Anil Shah · Owner".
- **Failure / exceptions**: none designed — no credential check, wrong-PIN message, lockout, "Forgot PIN?" flow (copy only: "Ask the owner to reset it.") or sign-out **[Confirmed absent]**. Production auth **[Unknown]**.

Source: L638–650; logic L734–735.

## W2 Morning cost entry to live prices
- **Trigger**: start of day; Dashboard "Enter today's costs" or attention row "Today's cost not entered for {n} products".
- **Preconditions**: products have a margin (derived from price/cost when never set).
- **Actors**: Owner (copy and quick action target the owner); any role can do it in v3 **[Confirmed]**.
- **Steps**: 1. Open "Prices & stock". 2. Optionally filter by category chip or "Find a product". 3. Type today's cost per row; Enter jumps to the next row. 4. Rows with a valid changed cost turn green and preview the new price; the bar shows "{n} costs entered · {k} prices change" and "{n} big changes" when a cost moved > 50 %. 5. "Review & save". 6. Check the modal; "Big cost change. Check it is not a typo." marks risky rows. 7. "Save & update prices" (or "Back to edit"). 8. `setDailyCosts` updates cost, price, online price and `priceAt`. 9. Toast "{n} costs saved · new prices live on the POS"; rows animate; progress "{done} of {N} products updated today" rises. 10. POS tiles show the new price and flash for 2.5 s.
- **Data**: Product `cost`, `ycost`, `price`, `yday`, `margin`, `onMargin`, `onPrice`; `priceAt`; `costDay`; Activity Event `price`.
- **Result / success**: new prices live on every counter; bills already made keep their price.
- **Failure / exceptions**: blank, zero, negative or unchanged costs are ignored silently; "Discard" clears all drafts; leaving via "Edit margins" or the sidebar keeps drafts in screen state only; price never below ₹1 **[Confirmed]**.

```mermaid
flowchart TD
    A["Open Prices and stock"] --> B["Type today's cost per row"]
    B --> C{"Cost valid and changed"}
    C -- "No" --> B
    C -- "Yes" --> D["Row previews new price"]
    D --> E{"More rows"}
    E -- "Yes" --> B
    E -- "No" --> F["Review and save"]
    F --> G{"Big change over 50 percent"}
    G -- "Yes" --> H["Warning: check it is not a typo"]
    G -- "No" --> I["Save and update prices"]
    H --> J{"Owner confirms"}
    J -- "Back to edit" --> B
    J -- "Save" --> I
    I --> K["setDailyCosts: price = round of cost x 1 plus margin"]
    K --> L["priceAt updated, event written"]
    L --> M["POS tiles show new price and flash"]
```

Source: L125–147, L457–466; logic L938–962; S336–341; POS L612.

## W3 Update margins
- **Trigger**: Products "Update margins" or Prices "Edit margins".
- **Preconditions**: role Owner.
- **Actors**: Owner.
- **Steps**: 1. Drawer "Update margins" opens with every product's margin. 2. Pick a category chip ("All products" or one of 7). 3. Either type "Margin %" and "Apply to {n} products" (toast "Applied to {n} products · review and save") or edit single rows. 4. Footer shows "{n} products changed · prices update on save". 5. "Save margins".
- **Data**: `setMargins` → `margin`, `price`, `onPrice` (online margin kept), `priceAt` where price changed; event "Margins updated for {n} products".
- **Result / success**: toast "Margins saved for {n} products · prices updated"; POS prices change.
- **Failure / exceptions**: non-owner → toast "Only the owner can change margins" and nothing opens; "Type a margin first"; "Fill a margin for every product" (blocks save if any product in any category is blank/negative); no changes → drawer closes silently.

Source: L651–670; logic L963–992; S342–345.

## W4 Edit a product
- **Trigger**: click a product row.
- **Preconditions**: product exists (create is a placeholder).
- **Actors**: Owner (all fields); Manager/Cashier (basics, MRP field still shown but pricing locked).
- **Steps**: 1. Drawer "Edit product". 2. Change name, Hindi name, category, unit; owner changes cost, margin (or Quick 20/30/40/50 %), MRP; set "Track stock" and "In stock". 3. Errors appear live; Save disabled while one shows. 4. "Save product".
- **Data**: `updateProduct` patch; owner patch adds cost, margin, onMargin, price, onPrice; event "{name} updated".
- **Result / success**: toast "Saved · selling at ₹X"; POS tile updates.
- **Failure / exceptions**: "Add a name."; owner: "Add today's cost.", "Set the margin.", "Price goes above MRP ₹X. Lower the margin."; "Delete product" → "Demo only"; stock typed here overwrites stock without audit.

Source: L469–497; logic L745–771; S346.

## W5 Mark a loose item out or back in
- **Trigger**: a loose (untracked) item runs out or comes back.
- **Actors**: any role. **Preconditions**: `track = false`.
- **Steps**: Prices & stock → toggle "In stock"/"Out" on the row.
- **Data**: `toggleAvail` flips `avail`; no event, no toast.
- **Result / success**: POS tile shows "OUT" and cannot be added; online availability 0.
- **Failure / exceptions**: no confirmation or undo prompt; tracked items have no toggle (they go out when stock ≤ 0).

Source: L142; logic L951; S303; POS L348, L611.

## W6 Receive stock
- **Trigger**: delivery arrives. **Actors**: any role. **Preconditions**: tracked product.
- **Steps**: 1. Stock & wastage → Overview → "Add stock" on the row. 2. Modal "Add stock · {name}" ("Now {qty}"). 3. Type "Quantity received ({unit})" or tap "+5"/"+10"/"+25". 4. "Add to stock".
- **Data**: `addStock` → `stock += qty`; event "Stock added: {name} +{qty}".
- **Result / success**: toast "{name} +{qty} added"; POS stock label updates.
- **Failure / exceptions**: blank/0 ignored; negative accepted; chips replace rather than add; no supplier, cost or expense link **[Confirmed]**.

Source: L613–622; logic L780–781; S320.

## W7 Record wastage
- **Trigger**: spoiled, damaged, sampled or self-used stock. **Actors**: any role.
- **Steps**: 1. Stock & wastage → "Wastage" (or Dashboard "Wastage today"). 2. Pick "Product", type "Quantity", choose "Reason". 3. Check "≈ ₹X at cost · stock goes down". 4. "Save wastage".
- **Data**: `addWastage` → stock −qty (tracked only); Wastage Entry with cost; event "Wastage: {name} {qty} · {reason}".
- **Result / success**: toast "Wastage saved · {name}"; new row flashes in "Today's wastage"; Dashboard and Reports "Wastage" update.
- **Failure / exceptions**: Save disabled until a quantity; stock can go negative without a mismatch flag.

Source: L178–189; logic L782–789; S321.

## W8 Oversell to mismatch to count and correct
- **Trigger**: a POS cashier sells a tracked item beyond its recorded stock (POS warns "Stock shows {qty}. Sell anyway? Enter adds it and flags a count check.").
- **Preconditions**: tracked product.
- **Actors**: Cashier (POS), shop staff/owner (Admin).
- **Steps**: 1. POS `posSale` takes stock below 0 and sets `mismatch = true`. 2. Admin shows Dashboard attention "{n} stock mismatch(es)" / "{name} sold below zero", Stock tab "Mismatches · {n}", KPI "Count mismatches". 3. Staff count the shelf. 4. Enter "Counted now ({unit})". 5. "Count & correct".
- **Data**: `correctStock` → `stock = counted`, `mismatch = false`; event "{name} counted & corrected".
- **Result / success**: toast "{name} corrected to {qty}"; tab shows "All counts match" when none left.
- **Failure / exceptions**: blank count → "Enter the counted quantity"; negative count accepted; the row note always says "on 16-11-2026" (hard-coded).

```mermaid
flowchart LR
    P1["POS sells tracked item beyond stock"] --> P2["posSale: stock below zero"]
    P2 --> P3["mismatch = true"]
    P3 --> A1["Dashboard: stock mismatch row"]
    P3 --> A2["Stock tab: Mismatches count"]
    A1 --> A3["Count the shelf"]
    A2 --> A3
    A3 --> A4{"Counted value entered"}
    A4 -- "No" --> A5["Toast: Enter the counted quantity"]
    A4 -- "Yes" --> A6["correctStock: stock = counted, mismatch = false"]
    A6 --> A7["Toast: corrected to qty"]
```

Source: logic L773–791, L1047; S311, S322; POS L626.

## W9 Collect udhaar
- **Trigger**: a credit customer pays part or all of the tab.
- **Preconditions**: the customer has a ledger (`ledger` present) and `due` > 0. Credit sales come from POS; in the prototype they always post to Mr. Khan (production rule **[Unknown]**), and POS v3 has no Udhaar checkout.
- **Actors**: Owner/Manager (any role in v3).
- **Steps**: 1. Customers → chip "Udhaar" (or Dashboard "Udhaar outstanding"). 2. Open the customer. 3. "Receive payment". 4. Type an amount or tap "₹500"/"₹1,000"/"₹1,500"/"Full". 5. "Confirm payment · ₹X".
- **Data**: `receivePayment` → receipt `VP-P-2627-NNNNNN`, `due` −amount, ledger "Payment received VP-P-…", `sales.cash` +amount; event "Udhaar payment ₹X received".
- **Result / success**: toast "₹X received · receipt VP-P-2627-000019"; ledger and balance flash; POS lookup shows the lower "Udhaar ₹X".
- **Failure / exceptions**: blank → "Enter an amount"; overpayment capped at due; negative not guarded (would increase due); mode is always cash; no receipt print/share.

```mermaid
flowchart TD
    A["Customers, filter Udhaar"] --> B["Open customer drawer"]
    B --> C{"Customer has a ledger"}
    C -- "No" --> D["No Receive payment button"]
    C -- "Yes" --> E["Receive payment"]
    E --> F["Type amount or tap chip"]
    F --> G{"Amount above zero"}
    G -- "No" --> H["Toast: Enter an amount"]
    G -- "Yes" --> I["Cap at due"]
    I --> J["receivePayment: receipt VP-P number"]
    J --> K["due reduced, ledger line, sales cash increased"]
    K --> L["Toast: received, receipt number"]
```

Source: L498–513; logic L793–815; S323.

## W10 Look up, reprint or review a bill
- **Trigger**: customer query, reprint request, or a check on a POS edit.
- **Actors**: any role.
- **Steps**: 1. Invoices (or Dashboard "Average bill", or a Billing-history row). 2. Search "Bill number or customer" or chip "Counter"/"Edited". 3. Select a row; the preview shows the receipt with cashier line and any "REVISED BILL · REV n · WAS ₹X · CN …" or "VOIDED" note. 4. Switch "80 mm"/"58 mm". 5. "Reprint" → "DUPLICATE" watermark; "PDF", "WhatsApp", "Return", "Cancel" show toasts only.
- **Data**: reads `bills`, `cashiers`, `settings.gst`; no writes.
- **Result / success**: receipt preview; toast "Reprinted · marked DUPLICATE".
- **Failure / exceptions**: online invoices never appear; Return/Cancel do not change the bill ("Needs manager PIN · number kept as cancelled" is text only) **[Confirmed]**.

Source: L211–243; logic L817–838.

## W11 Close the day
- **Trigger**: end of day (Dashboard "Close the day" or "Day not closed yet" — "Count notes and coins after 9 PM").
- **Preconditions**: none.
- **Actors**: Owner or Manager (no check); matrix says Owner approves, Manager may "reopen".
- **Steps**: 1. Payments & day close. 2. Count each denomination (₹500…₹1) with −/+ or typing. 3. Compare "Counted cash" with "Expected cash" ₹20,530. 4. If different, read "Short ₹X"/"Excess ₹X" and pick a reason chip. 5. "Approve day close". 6. Optionally "Reopen · owner only".
- **Data**: screen state only (`den`, `closeReason`, `dayClosed`); nothing stored.
- **Result / success**: banner "Perfect close · 17-11-2026" or "Day closed · 17-11-2026" with "Expected … · counted … · approved by Anil Shah"; toast "Day closed · summary sent to owner".
- **Failure / exceptions**: Approve disabled until counted = expected or a reason is chosen; reload loses the close; Reopen has no role check; expected cash is not computed from POS **[Confirmed]**. The sending channel for "summary sent to owner" **[Unknown]**.

```mermaid
flowchart TD
    A["Payments and day close"] --> B["Count denominations"]
    B --> C["Counted cash total"]
    C --> D{"Counted equals expected 20530"}
    D -- "Yes" --> E["Perfect close message"]
    D -- "No" --> F["Short or Excess message"]
    F --> G{"Reason chip picked"}
    G -- "No" --> H["Approve day close disabled"]
    H --> G
    G -- "Yes" --> I["Approve day close enabled"]
    E --> I
    I --> J["dayClosed = true in screen state"]
    J --> K["Banner and toast: summary sent to owner"]
    K --> L{"Reopen tapped"}
    L -- "Yes" --> B
```

Source: L245–269; logic L840–856.

## W12 Record a paid expense
- **Trigger**: money paid out (mandi, rent, repairs …); "Add expense" or Dashboard "Add an expense".
- **Preconditions**: role is not Cashier (lock screen otherwise).
- **Actors**: Owner, Manager.
- **Steps**: 1. Form "Add expense", "Already paid". 2. Pick a category chip. 3. "Paid to / what for", "Amount", "Paid on", "Paid by" (Cash/UPI/Bank/Card), optional reference/note. 4. Optional bill photo (camera/upload). 5. "Save expense · ₹X".
- **Data**: `addExpense` → `EXP-NNNN`, `by` "Anil Shah"/"Sunita Rao", status Paid, photo data URL; event "Expense ₹X · {cat}".
- **Result / success**: toast "Expense ₹X saved · {cat}"; appears in KPIs, budgets, lists and Dashboard "Expenses paid".
- **Failure / exceptions**: "Enter who was paid or what it was for.", "Enter the amount.", "Pick the date.", duplicate "This looks like EXP-…, already saved with the same amount and date."; non-image photo → "Pick a photo (JPG or PNG)".

```mermaid
flowchart TD
    A["Add expense"] --> B{"Already paid or Bill to pay later"}
    B -- "Already paid" --> C["Paid on date, Paid by mode"]
    B -- "Bill to pay later" --> D["Bill date, Due date, Will pay by"]
    C --> E["Category, payee, amount, optional photo"]
    D --> E
    E --> F{"Validation passes"}
    F -- "No" --> G["Show first error message"]
    G --> E
    F -- "Yes" --> H{"Duplicate payee amount date"}
    H -- "Yes" --> I["This looks like EXP id"]
    I --> E
    H -- "No" --> J["addExpense: EXP-NNNN"]
    J --> K{"Status"}
    K -- "Paid" --> L["Counts in spend and budgets"]
    K -- "Unpaid" --> M["Listed in Bills to pay"]
    M --> N["Mark paid later"]
    N --> L
```

Source: L550–572; logic L921–931, L1153–1173; S410.

## W13 Record a bill to pay later and mark it paid
- **Trigger**: supplier credit or a utility bill due later.
- **Actors**: Owner, Manager.
- **Steps**: 1. "Add expense" → "Bill to pay later". 2. "Bill date", "Due date" (default 2026-11-24), "Will pay by". 3. "Save bill · ₹X" (status Unpaid). 4. Later: Overview "Bills to pay" → "Mark paid" (or row in list). 5. Form "Pay bill · EXP-…" with "Already paid" and date reset to 2026-11-17. 6. "Mark paid · ₹X".
- **Data**: `addExpense` (Unpaid, due); then `updateExpense` (Paid, `due = null`).
- **Result / success**: toasts "Bill ₹X saved · {cat}" then "{payee} marked paid · ₹X"; KPI "Bills to pay" and Dashboard tile drop.
- **Failure / exceptions**: "Pick the due date." when due missing; no check that due ≥ bill date; past due shows "Overdue since …"; Dashboard counts only bills due ≤ 2026-11-20 as "due this week".

Source: logic L923, L1097, L1167–1171.

## W14 Edit or delete an expense
- **Trigger**: correction. **Actors**: Owner, Manager (edit); Owner (delete).
- **Steps**: 1. Click a manual expense row (payroll rows open the employee drawer instead). 2. Edit fields → "Save changes" (toast "Expense EXP-… updated"). 3. Owner: "Delete" → "Tap again to delete" → deleted (toast "Expense EXP-… deleted").
- **Data**: `updateExpense` / `deleteExpense`; events.
- **Failure / exceptions**: same validation as W12; Delete hidden for Manager; payroll entries cannot be edited or deleted here.

Source: logic L1076, L1165–1173; S411–412.

## W15 Set monthly budgets
- **Trigger**: planning. **Actors**: Owner. **Preconditions**: role Owner ("Edit budgets" hidden otherwise).
- **Steps**: Overview → "Edit budgets" → type ₹ per category (Staff advances excluded) → "Save budgets" or "Cancel".
- **Data**: `setBudgets` (rounded, ≥ 0, merged).
- **Result / success**: toast "Monthly budgets saved"; bars show "{n}% of ₹X" or "₹X over ₹Y" (red).
- **Failure / exceptions**: non-numbers become 0 ("no budget"); one figure for all months.

Source: L378–381; logic L1087–1096; S413.

## W16 Export expenses to CSV
- **Trigger**: accountant request. **Actors**: Owner, Manager.
- **Steps**: "All expenses" → set month/category/status/search → "Export CSV".
- **Data**: filtered rows (manual + payroll) → 12-column CSV, file `veggie-point-expenses-{2026-11|2026-10|2026-09|all}.csv`.
- **Result / success**: browser download; toast "{n} expenses exported".
- **Failure / exceptions**: an empty filter exports headers only; photos exported as "Yes"/"No" only.

Source: L408; logic L1117–1123.

## W17 Pay salary with automatic advance recovery
- **Trigger**: payday (KPI "Still to pay", attention "Salary still to pay · ₹X", status chips "Partial"/"Pending").
- **Preconditions**: role Owner; employee Active.
- **Actors**: Owner.
- **Steps**: 1. Employees & salary → open the employee. 2. Salary card shows "Paid ₹X of ₹Y · due 05-11-2026" and, if an advance is running, "Gross salary", "Advance recovery · deducted on payment − ₹Z", "Net payable". 3. Tap "Pay ₹{left}". 4. Form opens with type "Salary", amount = left, mode Cash (if "Cash only") or UPI. 5. Adjust amount, reference, mode. 6. "Confirm payment · ₹X".
- **Data**: `paySalary(kind Salary, month 'Oct 2026')`: if no Recovery exists for that month, book Recovery = `min(emi, advance)` (mode "Deducted", ref "Advance recovery", note "Advance balance ₹X"), reduce `advance`, set `emi = 0` when the balance reaches 0; then add the Salary payment (`SAL-NNNNN`, paidOn 17-11-2026, note "Part payment · ₹X balance" when partial); event "Salary ₹X paid · {name}".
- **Result / success**: toast "Salary ₹X paid to {first}"; status becomes Paid or Partial; payroll row in Expenses ("Salaries & wages").
- **Failure / exceptions**: "Enter an amount."; "Oct 2026 salary is already fully paid. Use Advance or Bonus."; "Only ₹X of Oct 2026 salary is left. Pay the extra as Bonus."; non-owner sees "Only the owner can see amounts and pay salaries."; inactive employees show no pay button. The recovery is booked in full even when the salary payment is smaller than it **[Confirmed]** S399.

```mermaid
flowchart TD
    A["Open employee, Pay left amount"] --> B["Choose Salary, Advance or Bonus"]
    B --> C{"Kind"}
    C -- "Salary" --> D{"Amount valid and not above left"}
    D -- "No" --> E["Error: already fully paid or pay extra as Bonus"]
    D -- "Yes" --> F{"Recovery already booked this month"}
    F -- "No" --> G{"emi and advance above zero"}
    G -- "Yes" --> H["Book Recovery = min of emi and advance, mode Deducted"]
    H --> I["advance reduced, emi zero when cleared"]
    G -- "No" --> J["Add Salary payment SAL id"]
    I --> J
    F -- "Yes" --> J
    C -- "Advance" --> K{"Amount not above monthly salary"}
    K -- "No" --> L["Error: advance above one month salary"]
    K -- "Yes" --> M["Create ADV id Paid and Advance payment, advance and emi increase"]
    C -- "Bonus" --> N["Add Bonus payment, no recovery"]
    J --> O["Status recomputed: Paid or Partial"]
    M --> O
    N --> O
```

Source: L514–548; logic L1205–1235; S394, S397–400.

## W18 Pay a salary advance
- **Trigger**: a staff member asks for money ahead of salary.
- **Preconditions**: role Owner or Manager (modal path); Owner (drawer pay-form path).
- **Actors**: Owner, Manager.
- **Steps (modal)**: 1. Expenses & advances "Pay advance" (or drawer "Pay advance", which pre-selects the employee). 2. Pick "Employee" (active staff); context "Salary ₹X · advance running ₹Y". 3. "Amount", "Reason", "Recover from salary over" 1/2/3/4/6 months; plan "₹X a month deducted from salary · net salary becomes ₹Y". 4. "Paid by", reference. 5. "Pay advance · ₹X".
- **Steps (drawer pay form)**: Pay → type "Advance" → amount, months, mode → "Confirm payment · ₹X" (reason stored as "Advance").
- **Data**: `paySalary(kind Advance)` → Advance Request `ADV-NNN` status Paid (by "Anil Shah", on 17-11-2026), Staff Payment kind Advance with month "Nov 2026" and note "ADV-… · recover ₹X × n months", `advance += amt`, `emi += ceil(amt ÷ months)`; event "Advance ₹X paid · {name}".
- **Result / success**: toast "Advance ₹X paid to {first} · ₹Y / month from salary" (modal) or "Advance ₹X paid to {first}" (drawer); appears in "Running advances", "Advance history", Expenses "Staff advances" category.
- **Failure / exceptions**: "Pick the employee.", "Enter the amount.", "An advance can’t be more than one month’s salary (₹X).", "Add a short reason." (modal). The cap is per advance, not on the total balance; the drawer "Pay advance" button is shown for Manager and for inactive employees **[Confirmed]** L535.

Source: L573–586; logic L1138–1151, L1214, L1224–1234; S196–202, S398.

## W19 Change an advance deduction
- **Trigger**: an employee needs a smaller or larger monthly cut. **Actors**: Owner.
- **Steps**: Expenses & advances → "Staff advances" → −/+ beside "Monthly deduction".
- **Data**: `setEmi(emp, emi ± 500)` clamped to 0…balance; event "Advance deduction changed · {name}".
- **Result / success**: "Next deduction" and months left update; no toast.
- **Failure / exceptions**: buttons hidden for Manager; setting 0 shows "Set a monthly deduction" and stops recovery.

Source: L424; logic L1129–1133; S416.

## W20 Add an employee with a POS login
- **Trigger**: new hire. **Actors**: Owner. **Preconditions**: role Owner ("Add employee" hidden otherwise).
- **Steps**: 1. "Add employee". 2. "Full name", "Mobile", "Joining date", "Monthly salary (₹)", "Shift". 3. Role chip. 4. For "Cashier" or "Store manager", keep "Create POS login" on (shows "New ID CSH-005 with a 4-digit PIN · can bill on any counter"). 5. "Add employee".
- **Data**: `addEmployee` → `EMP-NNN` (defaults email/address/emergency empty, idProof/bank "Not added", weekly off Sunday, Active, advance 0); optional `addCashier` with random PIN and role Manager for Store manager; events "{name} added to staff", "Cashier {name} created".
- **Result / success**: toast "{name} added · EMP-007 · POS CSH-005 · PIN 4821"; employee appears with "POS CSH-005"; cashier appears on POS sign-in grid.
- **Failure / exceptions**: "Enter the full name.", "Enter a 10-digit mobile number.", "This mobile number is already on the staff list.", "Enter the monthly salary.", "Pick the joining date."; the PIN is only visible in the 2.5 s toast and is not checked for clashes **[Confirmed]**.

```mermaid
flowchart TD
    A["Add employee"] --> B["Name, mobile, joining date, salary, shift, role"]
    B --> C{"Valid"}
    C -- "No" --> D["Show first error"]
    D --> B
    C -- "Yes" --> E["addEmployee: EMP-NNN"]
    E --> F{"Role is Cashier or Store manager and POS login on"}
    F -- "No" --> G["Toast: added with EMP id"]
    F -- "Yes" --> H["Random 4-digit PIN"]
    H --> I["addCashier: CSH-NNN, Manager if Store manager"]
    I --> J["Toast: EMP id, POS CSH id, PIN"]
    J --> K["Cashier visible on POS sign-in"]
```

Source: L587–594; logic L1246–1261; S387, S395.

## W21 Edit or deactivate an employee
- **Trigger**: change of salary, contact, role, or the employee leaves. **Actors**: Owner.
- **Steps**: drawer → "Edit" → change fields; toggle "Active employee" / "Inactive · left the shop" → "Save changes".
- **Data**: `updateEmployee` (status Active/Inactive); if set Inactive and a linked cashier is active → `updateCashier(active false)` which also clears that cashier from every terminal.
- **Result / success**: toast "{first} updated[ · new salary ₹X]"; Inactive employees show status "Inactive"; their POS session ends ("You were signed out from the back office").
- **Failure / exceptions**: "Role is required.", "Enter a monthly salary.", "This mobile number belongs to another employee."; reactivating the employee does not re-enable the cashier **[Confirmed]**.

Source: L538–541; logic L1236–1243; S388, S396.

## W22 Create a cashier
- **Trigger**: someone needs a POS login. **Actors**: Owner, Manager. **Preconditions**: role not Cashier.
- **Steps**: 1. Cashiers & POS → "Cashiers" → "Create cashier". 2. Optional "Link to employee" chip (fills name; Store manager → role Manager). 3. "Name", "4-digit PIN" (random pre-filled). 4. "Role". 5. Optional "Assign to counter". 6. "Create cashier".
- **Data**: `addCashier` → `CSH-NNN`, active, created 17-11-2026; optional `updateTerminal(term, {cashier, online: true})`.
- **Result / success**: toast "Cashier CSH-005 created · PIN 4821"; "Cashiers" tab shows the row.
- **Failure / exceptions**: "Enter a name or link an employee.", "PIN must be 4 digits.", "An active cashier with this name already exists.", "Pick a different PIN. Another cashier uses it."; owner PIN `1234` is not treated as taken.

Source: L596–604; logic L1301–1311; S387.

## W23 Add a POS terminal
- **Trigger**: new counter device. **Actors**: Owner, Manager.
- **Steps**: "Live terminals" → "Add terminal" → "Counter name" (default "Counter 4"), "Location in shop", "Device" → "Add terminal" → then on the device open POS and pick the counter.
- **Data**: `addTerminal` → `POS-NN`, offline, unlocked, device "Not paired yet" if blank.
- **Result / success**: toast "{name} added · POS-04"; card shows "Offline"; the counter appears on the POS sign-in list.
- **Failure / exceptions**: "Name the counter.", "A counter with this name already exists."; pairing is not verified **[Confirmed]**.

Source: L606–611; logic L1313–1319; S389.

## W24 Assign a cashier to a counter
- **Trigger**: planning shifts. **Actors**: Owner, Manager.
- **Steps**: "Live terminals" → "Assigned cashier" select → choose a cashier (busy ones show "(on Counter 2)") or "— No cashier —".
- **Data**: `updateTerminal(id, {cashier, online: true})` — removes the cashier from any other terminal and sets `since`; or `{cashier: null}`.
- **Result / success**: toast "{short} assigned to {Counter}" / "{Counter} cleared"; card shows "Billing" with that cashier.
- **Failure / exceptions**: a POS already signed in on this counter (or on the cashier's previous counter) is forced out ("You were signed out from the back office"); the assigned cashier still has to sign in with the PIN on the device — Admin status says "Billing" meanwhile **[Confirmed]** POS L264–276.

Source: L340; logic L1275–1276; S390.

## W25 Sign a cashier out remotely
- **Trigger**: shift end, cashier left without signing out. **Actors**: Owner, Manager.
- **Steps**: "Live terminals" → card "Sign out".
- **Data**: `posSignOut(id, 'admin')` → `cashier = null`, `since = null`; event "{short} signed out of {Counter} by admin".
- **Result / success**: toast "{short} signed out of {Counter}"; POS shows the sign-in screen with "You were signed out from the back office".
- **Failure / exceptions**: no confirmation; an unsaved POS cart is lost.

Source: L337; logic L1278; S386; POS L275.

## W26 Lock or unlock a counter
- **Trigger**: counter out of use or misuse. **Actors**: Owner, Manager (matrix gives Manager access to "Cashiers & POS terminals").
- **Steps**: card "Lock" / "Unlock".
- **Data**: `updateTerminal(id, {locked})`.
- **Result / success**: toast "{Counter} locked · cashier signed out" / "{Counter} unlocked"; POS shows "Counter locked from the back office" and refuses sign-in with "This counter is locked by the owner".
- **Failure / exceptions**: lock does not clear `terminal.cashier`, so after "Unlock" the card shows "Billing" with the old cashier although no POS session exists **[Confirmed]**.

```mermaid
flowchart LR
    A["Admin control"] --> B{"Which control"}
    B -- "Sign out" --> C["posSignOut: cashier cleared"]
    B -- "Assign cashier" --> D["updateTerminal: cashier set, online true"]
    B -- "Lock" --> E["updateTerminal: locked true"]
    B -- "Disable cashier" --> F["updateCashier: active false, cleared from terminals"]
    B -- "Reset PIN" --> G["updateCashier: new pin"]
    C --> H["POS: You were signed out from the back office"]
    D --> H
    F --> H
    E --> I["POS: Counter locked from the back office"]
    G --> J["No effect until next sign-in or approval"]
```

Source: L341; logic L1277; S390; POS L264–285.

## W27 Disable or enable a cashier
- **Trigger**: cashier leaves or is suspended. **Actors**: Owner, Manager.
- **Steps**: "Cashiers" → "Active" toggle.
- **Data**: `updateCashier(id, {active})`; disabling clears the cashier from all terminals.
- **Result / success**: toast "{short} disabled · signed out of all counters" / "{short} enabled"; disabled cashiers are hidden on POS sign-in; row dims.
- **Failure / exceptions**: the linked employee's status is not changed **[Confirmed]**.

Source: L351; logic L1283; S388.

## W28 Reset a cashier PIN
- **Trigger**: forgotten PIN ("Forgot PIN? Ask the owner to reset it."). **Actors**: Owner, Manager.
- **Steps**: "Cashiers" → "Reset PIN".
- **Data**: `updateCashier(id, {pin})` with a random 4-digit PIN.
- **Result / success**: toast "New PIN for {short}: {pin}" (lock icon, 2.5 s).
- **Failure / exceptions**: no confirmation; no uniqueness check (may equal another cashier's or the owner PIN); running POS sessions continue **[Confirmed]**.

Source: L351; logic L1284.

## W29 Audit bill edits across counters
- **Trigger**: daily review of refunds/voids. **Actors**: Owner, Manager.
- **Steps**: 1. Cashiers & POS → "Billing history" (or "Bills" on a terminal card, or a cashier name). 2. Filter by cashier, counter, status "Edited"/"Voided". 3. Read the strip ("Edits · refunds") and each log line ("Rev 2 · 12:31 PM · Pooja: removed Tomato 1.5 kg · ₹308 → ₹248 · refund ₹60 UPI · VP-R-2627-000044 · Customer changed mind"). 4. Click a row to open it in Invoices.
- **Data**: reads `bills[].log`; no writes.
- **Result / success**: refunds traced to cashier, counter, approver and reason.
- **Failure / exceptions**: no date filter (all stored bills); "Edits" on Cashiers tab counts edits on bills a cashier billed, not edits they performed.

Source: L355–364; logic L1287–1299.

## W30 Switch GST mode
- **Trigger**: shop registers for GST. **Actors**: any role (matrix says Owner only).
- **Steps**: Settings → "GST" → "Regular GST" or "Not registered".
- **Data**: `setGst`; no event.
- **Result / success**: toast "Bills now print as “Tax Invoice”" / "Bills now print as “Bill”"; Invoices preview title and GSTIN change.
- **Failure / exceptions**: no confirmation; POS receipts are unaffected in v3; no tax computation **[Confirmed]**.

Source: L444; logic L905–907; S324.

## W31 Preview the panel as another role
- **Trigger**: owner checks what staff see. **Actors**: anyone on Staff & roles.
- **Steps**: "View the panel as" → "Owner" / "Manager" / "Cashier".
- **Data**: screen state `role`.
- **Result / success**: toast "Viewing as Manager · cost and profit hidden"; cost/margin locks, masked amounts, hidden owner buttons; Cashier sees "No access for this role" on Employees & salary, Expenses & advances, Cashiers & POS.
- **Failure / exceptions**: role reverts to Owner on reload; a non-owner can switch back to Owner (prototype) **[Confirmed]**.

Source: L294; logic L898–900.

## W32 Run the setup wizard
- **Status**: **Placeholder in v3** — choices are not saved.
- **Trigger**: Settings "Run setup wizard". **Actors**: any.
- **Steps**: 6 steps (Shop, GST, UPI, Products, Staff, Printer), "Continue"/"Back", "Finish setup" → "You're ready to bill!" → "Go to dashboard" (closes the wizard only). "Skip for now" closes.
- **Data / result**: none written **[Confirmed]** L911–918.

## W33 Morning check and drill-down from the Dashboard
- **Trigger**: opening the panel. **Actors**: Owner (full), Manager (masked).
- **Steps**: 1. Read "Sales", "Expenses paid", "Net cash", "Est. gross profit" for "Today". 2. Switch to "Last 7 days"/"This month". 3. Work through "Needs attention" rows (each opens its page with the right tab/filter). 4. Use strip tiles to jump to Invoices, Customers (Udhaar), Expenses (Overview or Staff advances), Employees, Stock (Overview or Wastage).
- **Data**: read only.
- **Result / success**: owner reaches each pending job in one click.
- **Failure / exceptions**: "Day not closed yet" never disappears (the day close is not stored); "Top products today" is static sample data.

Source: L74–123; logic L994–1050.
