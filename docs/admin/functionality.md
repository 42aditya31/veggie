# Admin Panel v3 — Functionality Reference

This is the component and interaction reference for the whole Admin Panel v3: first the shared UI patterns used on every page (toasts, drawers, modals, chips, segmented tabs, toggles, two-tap delete, owner lock icons, CSV export, bell panel), then a per-component catalogue that answers the same eight questions for each interactive component — what it does, when it appears, interaction result, data read, data changed, validation, after success, after failure. Field-by-field detail stays in the [page docs](pages/README.md); this file links to them rather than repeating them.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `ui-refrence/Admin v3.dc.html` line, `S` = `ui-refrence/vp-store-v2.js` line.

## Part 1 — How the screen is assembled

- One component renders every page; the visible page is the screen state `page` (13 keys, see [features.md](features.md#f2-sidebar-navigation)) **[Confirmed]** L678, L1330.
- The template's bindings are produced by four logic functions merged in this order: `more()`, then `v2()`, then `v3()`, then the keys defined directly in `renderVals()`, then `v4()` last — so `v4()` wins for every key it defines (Dashboard `stats`/`attention`/`donut`/`split`, the Prices cost grid, the Products list) **[Confirmed]** L1409–1430. Older definitions in `renderVals()` (an online-order attention row, a "Day close: next build" toast, a direct price editor using `setPrices` with toast "… live on POS and app") are therefore never visible **[Confirmed]**.
- Lock screens: `v2()` sets `lockOpen` for Employees & salary and Cashiers & POS; `v3()` sets it for Expenses & advances only when needed, so the lock card renders correctly on all three pages **[Confirmed]** L1062, L1190.
- Every store write goes through `commit()`, which bumps a revision, appends an Activity Event (when given) and notifies all open Admin and POS tabs (prototype mechanics) **[Confirmed]** S213–222.

## Part 2 — Shared patterns

### 2.1 Toast
- **What**: one dark pill at a time with an icon and text **[Confirmed]** L673, L700, L1429.
- **When**: after almost every action; also for placeholders ("Demo only", "{name}: next build", "PDF downloaded (demo)").
- **Behaviour**: replaces any visible toast; auto-hides after 2.5 s; icons `checkCircle` (default), `info`, `alert` (errors such as "Enter an amount"), `lock` (owner-only and PIN messages), `xCircle` (delete).
- **Data**: none. **Note**: generated PINs ("New PIN for Ramesh: 4821", "Cashier CSH-005 created · PIN 4821", "… · POS CSH-005 · PIN 4821") are only ever shown in this 2.5 s toast **[Confirmed]** L1259, L1284, L1310.

### 2.2 Drawers (right-side panels)
- Product form ("Edit product"/"New product"), customer drawer, employee drawer, margin editor ("Update margins") **[Confirmed]** L469, L498, L514, L651.
- Open from a row or button; close with the × button or by clicking the dimmed backdrop; sidebar navigation also closes them (L1332). Unsaved drafts are discarded on close.

### 2.3 Modals (centred dialogs)
- Review costs, Add stock, Add expense / Pay bill, Pay advance, Add employee, Create cashier, Add POS terminal, setup wizard, bill photo viewer **[Confirmed]** L457, L613, L550, L573, L587, L596, L606, L623, L672.
- Close via "Cancel", ×, or backdrop. Validation errors appear only after the first save attempt (`err: 'x'` flag), then update live as the user types — pattern used by expense, advance, employee, cashier and terminal forms **[Confirmed]** e.g. L1168, L1256. The product form shows its error immediately and disables "Save product" instead **[Confirmed]** L489, L494.

### 2.4 Chips (filters and pickers)
- Pill buttons; selected = dark green fill, white text (`chipS`) **[Confirmed]** L727.
- Used as filters with counts (Products, Customers, Employees), filters without counts (Invoices, Expenses month/status, Billing history), single-choice pickers (categories, units, reasons, modes, months, roles, counters) and amount presets ("+5", "₹500", "Full", "Quick 20%").
- Preset chips **set** the field value; they never add to it (e.g. "+10" in Add stock sets 10) **[Confirmed]** L781.

### 2.5 Segmented tabs
- Sliding underline control (`segT`/`segX`) for: Stock ("Overview", "Wastage", "Mismatches · n"), Invoices paper ("80 mm", "58 mm"), Expenses ("Overview", "All expenses", "Staff advances"), expense form ("Already paid", "Bill to pay later"), Cashiers & POS ("Live terminals", "Cashiers", "Billing history"), Staff & roles ("Owner", "Manager", "Cashier"), Settings GST ("Not registered", "Regular GST") **[Confirmed]** L777, L832, L1070, L1160, L1268, L899, L906.
- Selection is screen state, except GST which writes the store.

### 2.6 Toggles (switches)
- Green = on. Instances: loose-item "In stock"/"Out" (writes immediately, no toast), product "Track stock" (draft until save), employee status "Active employee"/"Inactive · left the shop" (draft until save), Add employee "Create POS login" (draft), cashier "Active" (writes immediately with toast) **[Confirmed]** L951, L764, L1241, L1254, L1283.

### 2.7 Two-tap delete
- Only for expenses: "Delete" → button turns red "Tap again to delete" → second tap deletes; closing the form resets it **[Confirmed]** L1165, L1173. No other entity can be deleted in v3.

### 2.8 Owner lock icons and masking
- Non-owner previews see a lock icon in place of product cost/margin, "₹ ••••" for salaries, payroll totals, gross profit and stock value on the Dashboard, "••••" for the salary account, and inline notes "Only the owner can change cost and margin." / "Only the owner can see amounts and pay salaries." **[Confirmed]** L971, L1011, L1015, L1187, L1217, L485, L532.
- Owner-only actions are hidden (budgets, delete, EMI, add/edit employee) or answer with a lock toast ("Only the owner can change margins").
- Full matrix: [roles-permissions.md](roles-permissions.md).

### 2.9 Lock screen ("No access for this role")
- Replaces the page body for the Cashier preview on Employees & salary, Expenses & advances, Cashiers & POS, with the text "Cashier accounts can’t open … Switch the role in Staff & roles to preview Owner or Manager." **[Confirmed]** L303–305.

### 2.10 Search fields
- Case-insensitive substring search on concatenated fields, filtering as you type: Prices ("Find a product": name + Hindi), Products ("Search products, Hindi names"), Customers ("Name or mobile": name + formatted mobile), Invoices ("Bill number or customer"), Employees ("Name, role, ID or mobile"), Expenses ("Paid to, reference or ID": payee + category + id + ref + note) **[Confirmed]** L943, L742, L798, L826, L1202, L1111. The header search is a placeholder ("Demo only").

### 2.11 CSV export
- Only Expenses "Export CSV" creates a real file: client-side Blob, comma-separated, quotes escaped, 12 columns, filtered rows, name `veggie-point-expenses-{month}.csv` **[Confirmed]** L1117–1123. "Export Excel" (Reports) and "PDF" (Invoices) are toasts only.

### 2.12 Bell panel
- Header bell with unseen dot → "Activity" dropdown with up to 12 events (icon, text, "x min ago"), excluding online `order`/`status` events; empty "No activity yet today." **[Confirmed]** L67–68, L1414–1415. See [features.md](features.md#f3-activity-bell).

### 2.13 Live values
- Dashboard "Sales" flashes and counts up when POS sells; Prices/Stock rows animate after save; a new wastage row and the customer ledger flash after save **[Confirmed]** L705–718, L948, L788, L810.

## Part 3 — Component catalogue

Each row: **Does** · **Appears** · **Result** · **Reads** · **Changes** · **Validation** · **After success** · **After failure**.

### 3.1 App shell ([page doc](pages/app-shell-and-login.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| "Sign in" button | Opens panel | No admin session | Spinner → intro → panel | — | `sessionStorage` flag | None | Dashboard as Owner | — (cannot fail) |
| Sidebar item | Switches page | Always | Page + title change | — | `page`; closes overlays | — | New page | — |
| Header search | Placeholder | Always | Toast "Demo only" | — | — | — | — | — |
| Bell | Toggles "Activity" | Always | Panel open/close | `events` | `bellSeen` (screen) | — | Dot clears | — |

### 3.2 Dashboard ([page doc](pages/dashboard.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Range chips | Set period | Always | Cards, donut, categories recompute | `sales`, `expenses()` | `dash` (screen) | — | Label e.g. "Wed 11 – Tue 17 Nov 2026" | — |
| Quick action cards (4) | Navigate | Always | Prices / Expenses + form / Payments / Stock | `priceAt`, products | `page`, tab | — | Target page | — |
| Strip tiles (8) | Navigate with filter | Always | e.g. Customers filtered "Udhaar" | customers, expenses, employees, products, wastage | `page`, filter | — | Target page | — |
| "All expenses" | Navigate | Always | Expenses "All expenses" | — | `page`, `expTab` | — | — | — |
| Attention row | Navigate | When condition holds | Target page/tab | products, expenses, employees | `page` | — | — | — |

### 3.3 Prices & stock ([page doc](pages/prices.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| "Today's cost" input | Draft cost | Every row | Row highlights, new price preview | cost, margin | `edits` (screen) | > 0 and ≠ cost to count | Bar updates | Ignored silently |
| Enter key | Next row | Input focused | Focus moves down | — | — | — | — | — |
| Availability toggle | Flip `avail` | Untracked rows | "In stock"/"Out" | `avail` | Product `avail` | — | POS tile on/off | — |
| "Discard" | Clear drafts | Drafts exist | Bar disappears | — | `edits` | — | — | — |
| "Review & save" | Open review | Drafts exist | Modal "Review {n} costs entered · {k} prices change" | drafts | `review` | — | — | — |
| "Save & update prices" | Save costs | In modal | `setDailyCosts` | products | cost, price, onPrice, margins, `priceAt`, event | none blocking | Toast "{n} costs saved · new prices live on the POS" | — |
| "Back to edit" | Close modal | In modal | Return to grid | — | `review` | — | Drafts kept | — |
| "Edit margins" | Open margin editor | Always | Owner: Products + drawer; others: lock toast | role | `page`, `mg` | role | Drawer open | "Only the owner can change margins" |

### 3.4 Products ([page doc](pages/products.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Filter chips / search | Filter list | Always | Rows filter | products | screen | — | — | "—" none designed for empty |
| Product row | Open form | Always | "Edit product" drawer | product | `pf` | — | — | — |
| "Save product" | Save edits | Form valid | `updateProduct` | draft | product fields, `priceAt`, event | 4 messages (F14) | Toast "Saved · selling at ₹X" | Button disabled, error shown |
| "Add product" | Open blank form | Always | "New product" | — | `pf` | same | Toast "Demo only: new product not added" | — |
| "Delete product" | Placeholder | In form | Toast "Demo only" | — | — | — | — | — |
| "Update margins" | Margin drawer | Always | Owner: drawer; others: lock toast | margins | `mg` | role | — | Lock toast |
| "Apply to {n} products" | Bulk set draft | In drawer | Rows updated | `mgM` | `mg` (screen) | "Type a margin first" | Toast "Applied to {n} products · review and save" | Alert toast |
| "Save margins" | Save | In drawer | `setMargins` | drafts | margin, price, onPrice, `priceAt`, event | "Fill a margin for every product" | Toast "Margins saved for {n} products · prices updated" | Alert toast / close if no changes |

### 3.5 Stock & wastage ([page doc](pages/stock.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| "Add stock" (row) | Open modal | Overview, tracked rows | "Add stock · {name}" | stock | `addStock` id | — | — | — |
| "Add to stock" | Receive qty | In modal | `addStock` | qty | stock, event | non-zero | Toast "{name} +{qty} added" | Nothing happens |
| "Save wastage" | Log wastage | Wastage tab | `addWastage` | product cost | stock, wastage[], event | qty > 0 (button disabled) | Toast "Wastage saved · {name}" | Disabled |
| "Count & correct" | Fix stock | Mismatch rows | `correctStock` | counted | stock, mismatch, event | not blank | Toast "{name} corrected to {qty}" | Toast "Enter the counted quantity" |

### 3.6 Customers ([page doc](pages/customers.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Customer row | Open drawer | Always | Drawer with stats/ledger | customer | `cd` | — | — | — |
| "Receive payment" → "Confirm payment · ₹X" | Collect udhaar | Ledger customers | `receivePayment` | due | due, ledger, `sales.cash`, `counters.pay`, event | amount > 0 (capped at due) | Toast "₹X received · receipt VP-P-…" | Toast "Enter an amount" |

### 3.7 Invoices ([page doc](pages/invoices.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Bill row | Select | Always | Receipt preview | bill, cashier, gst | `inv` (screen) | — | — | — |
| "80 mm"/"58 mm" | Paper width | Always | Preview width/font | — | `paper` | — | — | — |
| "Reprint" | Mark duplicate | Bill selected | "DUPLICATE" watermark | — | `dup` (screen) | — | Toast "Reprinted · marked DUPLICATE" | — |
| "PDF" / "WhatsApp" / "Return" / "Cancel" | Placeholder | Bill selected | Toast only | `counters.cn` (Return text) | — | — | Demo toasts | — |

### 3.8 Payments & day close ([page doc](pages/payments.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Denomination −/+/input | Count cash | Always | Totals recompute, flash | — | `den` (screen) | integer ≥ 0 | — | — |
| Reason chips | Explain difference | Counted ≠ expected | Enables approve | — | `closeReason` | required if diff | — | — |
| "Approve day close" | Close day | Always | Banner | counted, expected | `dayClosed` (screen) | diff = 0 or reason | Toast "Day closed · summary sent to owner" | Disabled |
| "Reopen · owner only" | Undo close | Day closed | Back to count | — | `dayClosed` | none (not role-checked) | — | — |
| UPI tick | Mark matched | Always | "{n} of 6 matched with the bank app" | — | `upiTick` | — | — | — |

### 3.9 Reports ([page doc](pages/reports.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Report card | Open or placeholder | Hub | 3 open a report; 5 toast "{name}: next build" | `sales`, wastage | `report` | — | — | — |
| Range chips | Cosmetic | In report | Chip highlights only | — | `repRange` | — | — | — |
| "Export Excel" | Placeholder | In report | Toast "Excel exported (demo)" | — | — | — | — | — |

### 3.10 Employees & salary ([page doc](pages/employees-and-salary.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Status chips / search | Filter | Page open | Rows filter | `empPay` | screen | — | "No employees match." when empty | — |
| Employee row | Open drawer | Always | Drawer | employee, cashier | `emp` | — | — | — |
| "Pay ₹X" / "Confirm payment · ₹X" | Pay | Owner, Active employee | First tap opens form; second pays | `empPay` | Staff Payment(s), advance/emi, ADV (if Advance), event | 4 messages (F36) | Toast "{kind} ₹X paid to {first}" | Error under form |
| Drawer "Pay advance" | Open Pay advance modal | Always (not gated) | Modal with employee pre-selected | employee | `advF` | see 3.11 | — | — |
| "Edit" → "Save changes" | Edit employee | Owner | `updateEmployee` (+ `updateCashier` if deactivated) | employee | employee, cashier `active`, events | 3 messages (F37) | Toast "{first} updated" | Error shown |
| "Add employee" | Create | Owner | `addEmployee` (+ `addCashier`) | counters | employee, cashier, events | 5 messages (F38) | Toast with EMP id (and CSH id + PIN) | Error shown |

### 3.11 Expenses & advances ([page doc](pages/expenses.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| "Add expense" / row click | Open form | Owner, Manager | Form "Add expense" / "Expense EXP-…" | expense | `xf` | — | — | — |
| "Save expense"/"Save bill"/"Save changes"/"Mark paid · ₹X" | Save | In form | `addExpense`/`updateExpense` | expenses | expense, event | 5 messages (F40) | Toast per case | Error shown |
| Photo picker / "View" / "Replace" / "Remove" | Attach bill photo | In form | Thumbnail; full-screen viewer | file | `xf.photo` (saved with expense) | image only | — | Toast "Pick a photo (JPG or PNG)" |
| "Delete" (two-tap) | Delete | Owner, existing entry | `deleteExpense` | — | expenses, event | — | Toast "Expense EXP-… deleted" | — |
| "Mark paid" (Bills to pay) | Pay a bill | Unpaid exists | Form in pay mode | expense | — | — | — | — |
| "Edit budgets" → "Save budgets" | Budgets | Owner | `setBudgets` | budgets | `expBudget`, event | none (invalid → 0) | Toast "Monthly budgets saved" | — |
| Month/category/status filters, search | Filter list | List tab | Rows + summary | expenses() | screen | — | "No expenses match these filters." when empty | — |
| "Export CSV" | Download | List tab | File download | filtered rows | — | — | Toast "{n} expenses exported" | — |
| EMI −/+ | Change deduction | Owner, advances tab | `setEmi` | employee | `emi`, event | clamp 0…balance | Row updates | — |
| "Pay advance" → "Pay advance · ₹X" | Pay advance | Owner, Manager | `paySalary(kind Advance)` | employees | ADV, Staff Payment, advance, emi, event | 4 messages (F46) | Toast "Advance ₹X paid to {first} · ₹Y / month from salary" | Error shown |

### 3.12 Cashiers & POS ([page doc](pages/cashiers-and-pos-terminals.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Terminal "Sign out" | End session | Cashier on terminal | `posSignOut(id,'admin')` | terminal | `cashier`, `since`, event "… by admin" | — | Toast "{short} signed out of {Counter}"; POS signs out | — |
| "Assigned cashier" select | Assign/clear | Every card | `updateTerminal` | cashiers | `cashier`, `since`, `online: true`; clears other terminal | — | Toast "{short} assigned to {Counter}" / "{Counter} cleared" | — |
| "Lock"/"Unlock" | Block counter | Every card | `updateTerminal({locked})` | terminal | `locked`, event | — | Toast "{Counter} locked · cashier signed out" / "{Counter} unlocked"; POS locks | — |
| "Bills" | Filter history | Every card | Billing history for counter | — | `posTab`, `ht` | — | — | — |
| "Add terminal" → "Add terminal" | Create terminal | Live tab | `addTerminal` | counters | terminal, event | 2 messages (F53) | Toast "{name} added · POS-NN" | Error shown |
| Cashier name | Filter history | Cashiers tab | Billing history for cashier | — | `hc` | — | — | — |
| "Reset PIN" | New PIN | Cashiers tab | `updateCashier({pin})` | — | `pin`, event | none | Toast "New PIN for {short}: NNNN" | — |
| Active toggle | Enable/disable | Cashiers tab | `updateCashier({active})` | — | `active`, terminals cleared, event | — | Toast "… disabled · signed out of all counters" / "… enabled" | — |
| "Create cashier" | Create login | Cashiers tab | `addCashier` (+ `updateTerminal`) | employees, cashiers, terminals | cashier, terminal, events | 4 messages (F52) | Toast "Cashier CSH-NNN created · PIN NNNN" | Error shown |
| History chips / row | Filter / open | History tab | Strip and rows; row → Invoices | bills, logs | `hc`,`ht`,`hs`; `page`,`inv` | — | "No bills for this filter." when empty | — |

### 3.13 Staff & roles ([page doc](pages/staff-and-roles.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| "View the panel as" | Preview role | Always | Masks/locks across pages | — | `role` (screen) | — | Toast "Viewing as {role}…" | — |
| "Add staff" | Placeholder | Always | Toast "Demo only" | — | — | — | — | — |
| Permission matrix | Display | Always | — | constant | — | — | — | — |

### 3.14 Settings ([page doc](pages/settings.md))

| Component | Does | Appears | Result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Shop profile / UPI inputs | Display only | Always | Not editable in practice | literals | — | — | — | — |
| GST segmented | Set mode | Always | `setGst` | `settings.gst` | `settings.gst` (no event) | — | Toast "Bills now print as “Tax Invoice”"/"“Bill”" | — |
| Test QR | Display | Always | Generated pattern | — | — | — | — | — |
| "Run setup wizard" | Placeholder flow | Always | 6-step modal | — | `wiz` (screen) | — | "You're ready to bill!" | — |

## Part 4 — Admin functionality checklist

Use for QA of a rebuild; each item is established by the design.

- [ ] 13 sidebar items in the documented order; header title equals the label; no Orders/Online Store page.
- [ ] Bell shows ≤ 12 events, hides online `order`/`status` events, dot clears on open.
- [ ] Daily cost entry: Enter moves down; > 50 % change warns; save updates POS price and flash; price = max(1, round(cost × (1 + margin/100))).
- [ ] Margins owner only; "Fill a margin for every product" blocks save.
- [ ] Product form: 4 validation messages; non-owner cannot change cost/margin/price.
- [ ] Add stock / wastage / count & correct update stock and events; mismatch cleared only by count.
- [ ] Udhaar payment capped at due, issues `VP-P-2627-NNNNNN`, adds to cash.
- [ ] Invoices shows "REVISED BILL · REV n · WAS ₹X · CN …" for edited bills and "VOIDED" for voided ones.
- [ ] Day close requires a reason when counted ≠ ₹20,530.
- [ ] Salary payments book advance recovery once per month; status Paid/Partial/Pending/Inactive.
- [ ] Advance ≤ one month's salary; EMI = ceil(amount ÷ months), added to existing EMI.
- [ ] Expense duplicate check; owner-only delete (two taps) and budgets; CSV has 12 columns.
- [ ] Cashier preview locked out of Employees & salary, Expenses & advances, Cashiers & POS only.
- [ ] Terminal lock/sign out/assign/disable end the POS session; Reset PIN does not.
- [ ] Create cashier rejects duplicate active names and PINs; Add terminal rejects duplicate counter names.
