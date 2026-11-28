# Admin Panel v3 — Data Model

This document lists every entity the Admin Panel v3 reads or writes, with field tables, enumerations, lifecycles, relationships and data ownership. Field names, ID formats and defaults come from the shared prototype store (`ui-refrence/vp-store-v2.js`) and the Admin logic. The first sections record the **data requirements established by the design**; the final section is a separate, clearly labelled **[Proposed]** structure for a production build. Entity names match the POS documentation ([../pos/data-model.md](../pos/data-model.md)).

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `ui-refrence/Admin v3.dc.html` line, `S` = `ui-refrence/vp-store-v2.js` line, `POS L` = `ui-refrence/POS v3.dc.html` line. "Sample data" = seed records, used only as format examples. In the prototype all entities live in one JSON document (`localStorage['vp-proto-v1']`); that is prototype mechanics, not a storage design.

## Entity overview

| Entity (canonical name) | Store key | Admin access | Owner | Source |
|---|---|---|---|---|
| [Product](#product) (incl. Stock fields) | `products[]` | Read; update (no create/delete) | Admin | S11–41, S299–346 |
| [Category](#category) | `CATS` constant | Read | Design constant | S5–6 |
| [Price change marks](#price-change-marks) | `priceAt{}`, `costDay` | Write (side effect), read | Admin | S301, S340–346 |
| [Wastage Entry](#wastage-entry) | `wastage[]` | Create, read | Admin | S75, S321 |
| [Customer](#customer) | `customers[]` | Read; update `due` | Shared | S67–74, S323–333 |
| [Udhaar Ledger Entry](#udhaar-ledger-entry) | `customers[].ledger[]` | Create (payments), read | Shared | S72, S313, S323, S369 |
| [Udhaar Payment Receipt](#udhaar-payment-receipt) | number only | Create | Admin | S323 |
| [Counter Bill](#counter-bill-read-only-in-admin) | `bills[]` | Read only | POS | S305–319, S349–381 |
| [Bill Line](#counter-bill-read-only-in-admin) | `bills[].lines[]` | Read | POS | S315 |
| [Bill Edit Log entry](#bill-edit-log-entry) | `bills[].log[]` | Read | POS | S375 |
| [Credit Note](#credit-note) | number only | Read (display) | POS | S370 |
| [Online Order / Online Invoice](#online-order-and-online-invoice-out-of-scope) | `orders[]` | Data present, no v3 UI | Online store (out of scope) | S48–63, S276–298 |
| [Employee](#employee) | `employees[]` | Create, read, update | Admin | S96–103, S395–396 |
| [Staff Payment](#staff-payment) | `employees[].payments[]` | Create, read | Admin | S94–95, S397–400 |
| [Advance Request](#advance-request) | `advReqs[]` | Create (as Paid), read | Admin | S190–193, S398, S414–415 |
| [Expense](#expense) | `expenses[]` + derived payroll rows | Create, read, update, delete | Admin | S160–186, S404–412 |
| [Expense Category](#expense-category) | `EXP_CATS` constant | Read | Design constant | S143–154 |
| [Expense Budget](#expense-budget) | `expBudget{}` | Read, update | Admin | S159, S413 |
| [Cashier](#cashier) | `cashiers[]` | Create, read, update | Admin | S104–109, S387–388 |
| [Terminal](#terminal) | `terminals[]` | Create, read, update | Admin (POS writes session fields) | S110–114, S385–390 |
| [Store Settings](#store-settings) | `settings` | Read; update `gst` | Admin | S78, S92, S304, S324 |
| [Daily Sales Summary](#daily-sales-summary) | `sales`, `hourly` | Read; `sales.cash` += udhaar receipts | POS (Admin adds udhaar cash) | S76–77, S312–314, S323 |
| [Activity Event](#activity-event) | `events[]` | Read (bell, live feed); created by every Admin write | Shared | S218 |
| [Number sequences](#number-sequences) | `counters{}` | Read (series, next IDs); increment | Shared | S66, S93, S158, S193 |
| [Admin screen state](#admin-screen-state-not-persisted) | component state | Local only | Admin UI | L678–686 |

## Visible data requirements

### Product
Source: S11–41 (seed of 24 products), S226–233 (helpers), S299–346 (writers); Admin L720–771, L938–992.

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | integer | Yes | sample 1–24 | unique | "ID 1" in the product form | Bill Line `pid`, Wastage `pid`, `priceAt` key |
| `name` | string | Yes | — | "Add a name." (L751) | English name, e.g. "Tomato", "Amul Taaza Milk 1 L" | — |
| `hi` | string | No | `''` | — | Hindi name in Latin script ("Tamatar"), searched; field "Local name (Hindi)" | — |
| `dev` | string | No | `''` | — | Devanagari name ("टमाटर"); shown, not editable in v3 | — |
| `cat` | enum | Yes | "Vegetables" (new form) | one of [Category](#category) | Category | Category |
| `unit` | enum | Yes | `kg` (new form) | `kg`, `g`, `piece`, `bunch`, `dozen`, `packet` | "Sold by"; `g` = "grams (per kg)": priced and stocked per kg | — |
| `price` | integer ₹ | Yes | derived | ≥ 1; ≤ `mrp` when set (owner form) | Counter selling price = `max(1, round(cost × (1 + margin/100)))` | Copied into POS Bill Line `price` |
| `yday` | number ₹ | No | = `price` | — | Previous price, kept by `setDailyCosts` | — |
| `cost` | number ₹ (2 dp) | Yes | sample `price × 0.7` | > 0 ("Add today's cost.") | Today's purchase cost per unit | Wastage cost, stock value |
| `ycost` | number ₹ | No | — | — | Previous cost | — |
| `margin` | number % | No | derived `round((price/cost − 1) × 100)` | ≥ 0 ("Set the margin.") | Counter margin | — |
| `onMargin` | number % | No | `margin + 5` | ≥ 0 | Online ("App") margin; no input rendered in v3 | Online store |
| `onPrice` | integer ₹ | No | `priceFrom(cost, onMargin)` | — | Online store price; not displayed in Admin v3 grids **[Confirmed]** | Online store |
| `mrp` | number ₹ \| null | No | `null` | price ≤ MRP ("Price goes above MRP ₹X. Lower the margin.") | "MRP (packed items, optional)" | — |
| `track` | boolean | Yes | `true` (new form) | — | "Track stock"; untracked = loose items | — |
| `stock` | number | When `track` | sample | none; may be negative | Quantity on hand (kg for `kg`/`g`) | POS decrements |
| `buffer` | number | No | `0` | — | Held back from online availability; no v3 field | `onlineAvail` |
| `avail` | boolean | Yes | `true` | — | Availability of untracked items ("In stock"/"Out") | POS "OUT" tile |
| `online` | boolean | Yes | `true` | — | Shown in the online store; no v3 field | Online store |
| `mismatch` | boolean | Yes | `false` | — | Set by POS when a sale drives stock below 0; cleared by "Count & correct" | Stock "Mismatches" |
| `fav` | boolean | Yes | `false` | — | POS "Favourites" tab; no Admin control | POS |
| `ic` | string | No | category icon | — | Icon key | — |

Writers: `setDailyCosts`, `setMargins`, `updateProduct`, `setPrices` (unused by v3 UI after the merge — `renderVals` defines a price-entry `savePrices` that `v4()` overrides, L1409–1430), `toggleAvail`, `addStock`, `addWastage`, `correctStock`, POS `posSale`/`editBill`, online `setStatus('Packed')` **[Confirmed]**.

### Category
`CATS = ['Vegetables', 'Leafy', 'Fruits', 'Dairy', 'Staples', 'Oil & Ghee', 'Snacks']` with an icon map **[Confirmed]** S5–6. No create/rename/delete UI **[Confirmed]**. Management in production **[Unknown]**.

### Price change marks
| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `priceAt[pid]` | timestamp (ms) | No | `{}` | — | Last time the price/cost changed. Drives "updated today" counts (Prices, Dashboard) and the POS tile flash (< 2.5 s, POS L612). Never reset per day **[Confirmed]** | Product |
| `costDay` | string `YYYY-MM-DD` | No | — | — | Date costs were last entered; written as fixed `2026-11-17`, not read anywhere in v3 **[Confirmed]** S340 | — |

### Wastage Entry
Source: S75 (sample), S321 (`addWastage`), L782–789.

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `pid` | integer | Yes | first product | — | Product wasted | Product |
| `qty` | number | Yes | — | > 0 to enable "Save wastage"; negative not blocked | Quantity in the product unit | — |
| `reason` | enum | Yes | "Spoiled" | "Spoiled", "Damaged", "Free sample", "Count correction", "Self use" | Reason | — |
| `at` | timestamp | Yes | now | — | Time | — |
| `cost` | number ₹ (2 dp) | Yes | `qty × product.cost` | — | Value at cost | — |

No ID, no actor, no date filter in views **[Confirmed]**.

### Customer
Source: S67–74, S323, S326–333; Admin L793–815. Full field table is in the POS data model ([../pos/data-model.md](../pos/data-model.md#customer-customers)); Admin-relevant points:

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | string | Yes | sample slug (`khan`) or `'c' + base36(time)` (POS) | unique | Customer id | Ledger |
| `name` | string | Yes | `'Customer'` | — | Name | Bill `cust` (copied text) |
| `mobile` | string `+91 XXXXX XXXXX` | Yes | — | 10 digits | Match key (last 10 digits) | Bill `mobile` |
| `pin` | string | No | `''` | — | Pincode ("Pincode" column) | — |
| `tags` | string[] | No | `['Counter']` | "Online", "Counter", "Udhaar", "Weekly" | "Type" chips; "Udhaar" filter uses the tag, not `due` | — |
| `orders` | integer | No | 0 | — | Online orders count | — |
| `visits` | integer | No | 1 | — | "Visits" / "Counter visits" | — |
| `spend` | number ₹ | No | 0 | — | "Lifetime"; not updated by POS or Admin **[Confirmed]** | — |
| `last` | timestamp | No | now | — | "Last seen" | — |
| `due` | number ₹ | No | 0 | — | "Udhaar due" | Ledger |
| `limit` | number ₹ | No | — | not enforced | "Limit ₹X" (sample Mr. Khan ₹5,000) | — |
| `ledger` | Udhaar Ledger Entry[] | No | — | — | Udhaar history; drawer shows the udhaar section only when present | — |

### Udhaar Ledger Entry
| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `d` | string `DD-MM-YYYY` | Yes | fixed `17-11-2026` (prototype) | — | Date | — |
| `t` | string | Yes | — | — | "Credit bill VP-C-…", "Payment received VP-P-…", "Bill edited VP-C-… · udhaar reduced/added" | Bill / receipt by text only |
| `amt` | number ₹ | Yes | — | — | + adds to due, − reduces; drawer shows running balance | — |

### Udhaar Payment Receipt
Not stored as a record: `receivePayment(cid, amt)` takes the number `VP-P-2627-` + 6-digit `counters.pay` (sample next `VP-P-2627-000019`), writes it into the ledger text, the event and the toast **[Confirmed]** S323. Mode always cash; added to `sales.cash`.

### Counter Bill (read-only in Admin)
Created and edited only by POS; full field table in [../pos/data-model.md](../pos/data-model.md#counter-bill-bills). Admin reads: `no`, `lines[{pid, qty, price}]`, `pays{cash, upi, credit}` (net per mode, may be negative after refunds), `at`, `cashier`, `terminal`, `cust`, `rev`, `status`, `log` **[Confirmed]** L821, L1264–1298. Admin recomputes `sub`/`total`/`off` from lines for the receipt preview (L824). Bill numbers `VP-C-2627-NNNNNN`.

### Bill Edit Log entry
Read by Invoices (revision note) and Cashiers & POS "Billing history" (log text) **[Confirmed]** L836, L1297. Fields: `rev`, `at`, `by` (CSH id), `terminal`, `approvedBy` (display name), `reason`, `from`, `to`, `delta`, `removed[]`, `added[]`, `cn`, `refunds[[mode, amt]]`, `prevLines` — see [../pos/data-model.md](../pos/data-model.md#bill-edit-log-entry-billslog).

### Credit Note
Number only, `VP-R-2627-NNNNNN` from `counters.cn` (sample next 000045), stored on the edit log entry when `delta < 0` **[Confirmed]** S370. Admin shows it in the receipt note "CN …", the history log text and Settings "Credit notes" series. The Invoices "Return" toast shows a number but does not consume one (Placeholder) **[Confirmed]** L838.

### Online Order and Online Invoice (out of scope)
`orders[]` (statuses "Placed", "Accepted", "Packed", "Out for delivery", "Delivered", "Cancelled", "Rejected") and online invoices `VP-O-2627-NNNNNN` exist in the store and in unreachable Admin code (`renderVals` orders board, L1356–1424), but Admin v3 renders no Orders page; Customers and Invoices wire online data to empty arrays; Dashboard counts `online = 0` **[Confirmed]** L702, L803, L822. Belongs to the online store (customer app — out of scope).

### Employee
Source: S96–103 (sample EMP-001…006), S187–189, S395–396; Admin L1177–1262.

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | string `EMP-NNN` | Yes | next `counters.emp` (sample next EMP-007) | unique | Employee ID | Cashier `emp`, Advance Request `emp`, payroll expense `emp` |
| `name` | string | Yes | — | "Enter the full name." (add) | Full name | — |
| `role` | string | Yes | "Cashier" (add) | add: chips "Cashier", "Store manager", "Delivery rider", "Packer & helper", "Cleaner"; edit: free text, "Role is required." | Designation | Cashier role mapping (Store manager → Manager) |
| `joined` | string `YYYY-MM-DD` | Yes | `2026-11-17` (add) | "Pick the joining date." | Joining date; tenure shown ("2 yr 4 mo") | — |
| `salary` | number ₹/month | Yes | — | > 0 ("Enter the monthly salary." / "Enter a monthly salary.") | Gross monthly salary | `empPay` |
| `mobile` | string `+91 XXXXX XXXXX` | Yes | — | add: 10 digits ("Enter a 10-digit mobile number."), unique ("This mobile number is already on the staff list."); edit: unique only ("This mobile number belongs to another employee.") | Contact | — |
| `email` | string | No | `''` | — | Email | — |
| `address` | string | No | `''` | — | Address | — |
| `emergency` | string | No | `''` | — | Emergency contact (sample "Prakash Rao (husband) · +91 …") | — |
| `idProof` | string | No | `'Not added'` | — | Masked ID (sample "Aadhaar •••• 4821") | — |
| `bank` | string | No | `'Not added'` | — | "Salary account" (sample "HDFC •••• 2207", "Cash only"); "Cash only" makes Cash the default pay mode; masked "••••" for non-owner | — |
| `shift` | string | No | `'9 AM – 6 PM'` | — | Shift text | — |
| `weeklyOff` | string | No | `'Sunday'` | — | Weekly off | — |
| `status` | enum | Yes | `'Active'` | `Active` \| `Inactive` | "Active employee" / "Inactive · left the shop" | Pay status "Inactive" |
| `advance` | number ₹ | Yes | 0 | — | Advance balance outstanding | Staff advances |
| `emi` | number ₹ | No | 0 (missing on new employees, read as 0) | 0 ≤ emi ≤ advance (`setEmi`) | Monthly advance deduction | `empPay` recovery |
| `leaves` | number | No | 0 | — | "Leaves this month"; not used in any calculation **[Confirmed]** | — |
| `payments` | Staff Payment[] | Yes | `[]` | newest first | Salary payment history | [Staff Payment](#staff-payment) |

### Staff Payment
Source: S94–95, S189, S196–202, S397–400. Shown in "Salary payment history" and, except Recovery, as payroll rows in Expenses.

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | string `SAL-NNNNN` | Yes | next `counters.sal` (sample next SAL-00016) | unique | Payment id; also the expense "Entry" for payroll rows | Advance Request `pay` |
| `kind` | enum | Yes | `Salary` | `Salary`, `Advance`, `Recovery`, `Bonus` | Type | — |
| `month` | string "Mon YYYY" | Yes | `PAY_MONTH` ("Oct 2026"); Advance forced "Nov 2026" | — | Salary month the payment counts towards | `empPay(e, month)` |
| `amt` | number ₹ | Yes | — | > 0 ("Enter an amount."); Salary ≤ left; Advance ≤ salary | Amount (Recovery shown "− ₹X") | — |
| `paidOn` | string `DD-MM-YYYY` | Yes | fixed `17-11-2026` (prototype) | — | Paid date | Expense `date` (converted) |
| `mode` | enum | Yes | Cash / UPI by bank | `Cash`, `UPI`, `Bank`; Recovery = `Deducted` | Payment mode | — |
| `ref` | string | No | "Cash voucher" / "{mode} transfer" / "Advance recovery" | free text ("UPI ref, NEFT no., voucher") | Bank/voucher reference | — |
| `note` | string | No | `''` | — | "Part payment · ₹X balance"; Advance "ADV-002 · recover ₹1,000 × 2 months"; Recovery "Advance balance ₹X" | Advance Request by text |

**Pay status per month** (`empPay(e, month)`, S394) **[Confirmed]**: `paid` = Σ Salary; `rec` = Σ Recovery; `gross` = salary; `planned` = 0 if `rec` > 0, else (Active and paid < gross) `min(emi, advance, gross − paid)`; `recovery` = `rec` or `planned`; `due` (net payable) = gross − recovery; `left` = max(0, due − paid); status = "Inactive" if not Active, "Paid" if paid ≥ due, "Partial" if paid > 0, else "Pending". Advance and Bonus never count towards `paid`.

### Advance Request
Source: S190–193 (sample ADV-001), S398, S414–415; Admin L1135, L1150.

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | string `ADV-NNN` | Yes | next `counters.adv` (sample next ADV-002) | unique | Advance id ("Entry" in "Advance history") | Staff Payment `note` (text) |
| `emp` | string | Yes | — | "Pick the employee." | Employee | Employee |
| `amt` | number ₹ | Yes | — | > 0, ≤ one month's salary | Amount | — |
| `reason` | string | Yes (modal) | `'Advance'` (drawer path) | "Add a short reason." (modal only) | Reason ("School fees") | — |
| `months` | integer | Yes | 2 (modal) / 1 | 1, 2, 3, 4, 6 | Recovery period | `emi` += ceil(amt ÷ months) |
| `on` | string `DD-MM-YYYY` | Yes | `17-11-2026` | — | Requested on | — |
| `status` | enum | Yes | `Paid` (Admin path) | `Requested`, `Paid`, `Rejected` | See [lifecycle](#advance-request-lifecycle) | — |
| `decidedOn` | string | No | `17-11-2026` | — | Decision date ("Paid on") | — |
| `by` | string | No | `'Anil Shah'` (hard-coded) | — | Decided by | — |
| `mode`, `ref` | string | No | — | — | "Paid by" column | — |
| `pay` | string `SAL-NNNNN` | No | — | — | Linked Staff Payment | Staff Payment |

`requestAdvance` and `decideAdvance` exist in the store but have no v3 caller, and `ext()` deletes every non-Paid request on each load (S85) — so only "Paid" requests exist in practice **[Confirmed]**.

### Expense
Source: S160–186 (sample EXP-0001…0038), S404–412; Admin L921–931, L1153–1173.

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | string `EXP-NNNN` | Yes | next `counters.exp` (sample next EXP-0039) | unique | "Entry" | — |
| `date` | string `YYYY-MM-DD` | Yes | `2026-11-17` | "Pick the date." | "Paid on" / "Bill date" | Month filters, budgets |
| `cat` | string | Yes | "Mandi & suppliers" | one of the 8 manual [categories](#expense-category) in the form | Category | Expense Category |
| `payee` | string | Yes | — | "Enter who was paid or what it was for." (trimmed) | "Paid to / what for" | — |
| `amt` | number ₹ (2 dp) | Yes | — | > 0 ("Enter the amount.") | Amount | — |
| `mode` | enum | Yes | `Cash` | `Cash`, `UPI`, `Bank`, `Card` | "Paid by" / "Will pay by" | — |
| `ref` | string | No | `''` | — | "Bill / reference no." (sample "NEFT 90121", "Mandi slip 331") | — |
| `note` | string | No | `''` | — | Note | — |
| `by` | string | Yes | "Anil Shah" (owner) / "Sunita Rao" (non-owner) | — | "Entered by" (hard-coded names) | — |
| `status` | enum | Yes | `Paid` | `Paid` \| `Unpaid` (UI: "Paid" / "To pay" / "Due …" / "Overdue …") | Payment status | — |
| `due` | string `YYYY-MM-DD` \| null | When Unpaid | `2026-11-24` (form) | "Pick the due date." | Due date | Dashboard "due this week" (≤ 2026-11-20) |
| `photo` | string (JPEG data URL) \| null | No | `null` | image/* only ("Pick a photo (JPG or PNG)") | Bill photo (≤ 1,100 px, quality 0.72) | — |

Duplicate rule: same payee (case-insensitive, trimmed) + amount + date → "This looks like EXP-…, already saved with the same amount and date." (manual expenses only) **[Confirmed]** L1156–1157.

**Payroll expense rows** (derived by `expenses()`, S404–409, not stored): one row per Staff Payment except Recovery — `id` = SAL id, `date` = `paidOn` converted, `cat` "Salaries & wages" (Salary, Bonus) or "Staff advances" (Advance), `payee` "{name} · Oct 2026 salary" / "· bonus" / "· advance", `by` "Payroll", `status` Paid, `src: 'payroll'`, `emp` **[Confirmed]**.

### Expense Category
Constant `EXP_CATS` **[Confirmed]** S143–154:

| `n` (name) | `g` (group) | Default `budget` ₹ | Flags |
|---|---|---|---|
| Mandi & suppliers | Stock purchases | 90,000 | — |
| Salaries & wages | Staff | 86,000 | `auto` (payroll only, not in form) |
| Staff advances | Staff | — | `auto`, `recoverable` ("recovered from salary"; no budget input) |
| Rent | Rent & utilities | 35,000 | — |
| Electricity & water | Rent & utilities | 7,000 | — |
| Transport & fuel | Running costs | 5,000 | — |
| Packaging & bags | Running costs | 2,500 | — |
| Repairs & maintenance | Running costs | 3,000 | — |
| Phone & internet | Running costs | 1,500 | — |
| Tea, snacks & misc | Running costs | 1,500 | — |

Each also has a colour `c`. Unknown names fall back to group "Running costs" (S403).

### Expense Budget
`expBudget` map category name → ₹ per month; integer ≥ 0, 0 = "no budget"; one figure for every month; written by `setBudgets` (merge) with event "Expense budgets updated" **[Confirmed]** S159, S413, L1092.

### Cashier
Source: S104–109 (sample CSH-001…004), S387–388; Admin L1281–1311. POS identity with a 4-digit PIN.

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | string `CSH-NNN` | Yes | next `counters.csh` (sample next CSH-005) | unique | Cashier ID | Bill `cashier`, Terminal `cashier`, Edit Log `by` |
| `name` | string | Yes | linked employee name | "Enter a name or link an employee."; unique among active ("An active cashier with this name already exists.") | Full name | — |
| `short` | string | Yes | first word of name | — | Display name ("Ramesh") | — |
| `emp` | string `EMP-NNN` \| null | No | `null` | employee must be Active and unlinked (chip list) | Linked Employee | Employee |
| `role` | enum | Yes | `Cashier` | `Cashier` \| `Manager` ("Manager · can approve edits") | POS role | POS approval |
| `pin` | string (4 digits) | Yes | random 1000–9999 | "PIN must be 4 digits."; unique among active ("Pick a different PIN. Another cashier uses it.") — Create cashier only | POS sign-in and (Manager) approval PIN; plain text in the prototype | — |
| `active` | boolean | Yes | `true` | — | Disabled cashiers are hidden on POS and signed out | Terminal (cleared when false) |
| `created` | string `DD-MM-YYYY` | No | `17-11-2026` | — | Created date | — |
| `mobile` | string | No | — | — | Set only when created from "Add employee" (raw typed value) **[Confirmed]** L1259 | — |

### Terminal
Source: S110–114 (sample POS-01…03), S385–390; Admin L1270–1278, L1313–1319.

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | string `POS-NN` | Yes | next `counters.pos` (sample next POS-04) | unique | Terminal ID | Bill `terminal` |
| `name` | string | Yes | "Counter {N+1}" | "Name the counter."; unique case-insensitive ("A counter with this name already exists.") | "Counter 1" | — |
| `location` | string | Yes | `'Not set'` | — | "Location in shop" | — |
| `device` | string | Yes | `'Not paired yet'` | — | Free text ("Windows PC · 80 mm USB printer"); not read by POS | — |
| `cashier` | string \| null | No | `null` | one terminal per cashier | Signed-in / assigned cashier | Cashier |
| `since` | timestamp \| null | No | `null` | — | Sign-in / assignment time ("since 7:15 AM") | — |
| `online` | boolean | Yes | `false` | — | Set `true` by POS sign-in and by Admin assignment; never set `false` | Status "Offline" |
| `locked` | boolean | Yes | `false` | — | Owner lock; POS blocks sign-in and signs out | Status "Locked" |
| `lastBill` | timestamp | No | — | — | Written by POS `posSale`; not displayed (Admin "Last bill" is derived from bills) | — |

### Store Settings
| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `gst` | enum | Yes | `'none'` | `none` \| `regular` | "Not registered" / "Regular GST"; Admin receipt title only; not read by POS v3 | Invoices preview |
| `mgrPin` | string (4 digits) | Yes | `'1234'` (sample) | — | Owner approval PIN used by POS; **no Admin UI** | POS edit approval |
| `editLimit` | number ₹ | Yes | `500` | — | Refund limit above which POS needs a PIN; **no Admin UI** | POS |
| `paused`, `online` | boolean | — | `false`, `true` | — | Online-store switches; `setPaused` reachable only from unrendered code | Online store |

Shop name, phone, address and UPI ID are **not** stored — they are literal values in the Settings markup and receipt preview **[Confirmed]** L225, L443, L448.

### Daily Sales Summary
`sales {cash, upi, credit, bills}` (sample 7,900 / 10,550 / 0 / 112) and `hourly [[label, ₹] × 14]` "7 AM"…"8 PM" **[Confirmed]** S76–77. Running totals with no date; POS adds sales and edit deltas; Admin `receivePayment` adds udhaar receipts to `cash` (so Dashboard "Sales" counts credit sales and later their cash collection) **[Confirmed]** S312, S323. Day boundary/reset **[Unknown]**.

### Activity Event
`{type, text, n, at, [id, st, cust]}`; newest first; last 40 kept **[Confirmed]** S218. Types and Admin writers: `price` (costs, margins, product edit), `stock` (add stock, wastage, count), `sale` (udhaar payment; POS sale), `expense` (add/update/delete expense, budgets), `staff` (employee add/update, salary/advance paid, EMI change), `pos` (cashier/terminal changes, sign-in/out), `edit` (POS bill edit), `store`, `reset`, `order`, `status` (online store). `toggleAvail` and `setGst` write no event **[Confirmed]** S303, S324.

### Number sequences
`counters` **[Confirmed]** S66, S93, S158, S193:

| Key | Format | Sample next | Used by Admin |
|---|---|---|---|
| `cnt` | `VP-C-2627-NNNNNN` | 000213 | Settings "Counter bills" (display) |
| `cn` | `VP-R-2627-NNNNNN` | 000045 | Settings "Credit notes" (display; formatted `'0000' + cn`) |
| `pay` | `VP-P-2627-NNNNNN` | 000019 | Udhaar receipts |
| `onl` | `VP-O-2627-NNNNNN` | 000123 | Not used (online invoices) |
| `order` | integer | 10456 | Not used (online orders) |
| `emp` | `EMP-NNN` | EMP-007 | Add employee |
| `sal` | `SAL-NNNNN` | SAL-00016 | Staff payments |
| `adv` | `ADV-NNN` | ADV-002 | Advances |
| `exp` | `EXP-NNNN` | EXP-0039 | Expenses |
| `csh` | `CSH-NNN` | CSH-005 | Cashiers |
| `pos` | `POS-NN` | POS-04 | Terminals |
| — | `VP-OFF-C1-0001` | fixed text | Settings "Offline bills (Counter 1)"; no counter exists **[Confirmed]** L908 |

"2627" is probably financial year 2026-27 **[Inferred]**.

### Admin screen state (not persisted)
Held in the Admin component only and lost on reload **[Confirmed]** L678–686: `role` (preview role, default "Owner"), `dayClosed`, `closeReason`, `den` (denomination counts), `upiTick`, `dup` (reprint flags), `paper`, report and range selections, `bellSeen`, wizard step/choices, and all form drafts. Day close results therefore have no stored record.

## Enumerations and statuses

| Enum | Values (exact) | Source |
|---|---|---|
| Salary pay status (per employee per month) | "Paid", "Partial", "Pending", "Inactive" | S394, L1194 |
| Employee status | `Active`, `Inactive` | S395, L1242 |
| Staff Payment kind | `Salary`, `Advance`, `Recovery`, `Bonus` | S397–400, L1218 |
| Staff Payment mode | `Cash`, `UPI`, `Bank`, `Deducted` (Recovery) | L1227, S399 |
| Advance Request status | `Requested`, `Paid`, `Rejected` (only `Paid` survives `ext()`) | S85, S414–415 |
| Advance recovery months | 1, 2, 3, 4, 6 | L1146, L1225 |
| Expense status | `Paid`, `Unpaid` (UI "To pay", "Due {date}", "Overdue {date}", payroll "Payroll") | L1075, S410 |
| Expense mode | `Cash`, `UPI`, `Bank`, `Card` | L1164 |
| Counter Bill status | `Completed`, `Edited`, `Voided` | S315, S376 |
| Invoice row type | "Counter", "Edited", "Voided" ("Online" unreachable) | L821 |
| Terminal status (derived) | "Billing", "Idle", "Offline", "Locked" | L1273 |
| Terminal flags | `online` true/false, `locked` true/false | S110–114 |
| Cashier role | `Cashier`, `Manager` | S104–109 |
| Cashier active | `true` / `false` (UI "enabled" / "disabled") | L1283 |
| Admin preview role | "Owner", "Manager", "Cashier" | L898 |
| Wastage reason | "Spoiled", "Damaged", "Free sample", "Count correction", "Self use" | L784 |
| Day close difference reason | "Wrong change given", "Petty expense", "Counting error", "Other" | L849 |
| Day close result | "Perfect close · counted matches expected", "Short ₹X", "Excess ₹X" | L846 |
| GST mode | `none` "Not registered", `regular` "Regular GST" | L905 |
| Product unit | `kg`, `g`, `piece`, `bunch`, `dozen`, `packet` | S7 |
| Customer tag | "Online", "Counter", "Udhaar", "Weekly" | S68–73 |
| Employee role chips (add) | "Cashier", "Store manager", "Delivery rider", "Packer & helper", "Cleaner" | L1253 |

## Entity lifecycles

### Expense lifecycle
```mermaid
stateDiagram-v2
    [*] --> Paid : Save expense - Already paid
    [*] --> Unpaid : Save bill - Bill to pay later
    Unpaid --> Overdue : due date passes
    Unpaid --> Paid : Mark paid
    Overdue --> Paid : Mark paid
    Paid --> Unpaid : edit and switch to Bill to pay later
    Paid --> Deleted : owner taps Delete twice
    Unpaid --> Deleted : owner taps Delete twice
    Deleted --> [*]
    note right of Overdue
        Display state only
        status stays Unpaid
    end note
```
Source: L1073–1075, L1157–1173; S410–412. "Overdue" is computed (`due < 2026-11-17`), not stored **[Confirmed]**.

### Advance Request lifecycle
```mermaid
stateDiagram-v2
    [*] --> Requested : requestAdvance - no v3 caller
    [*] --> Paid : Pay advance - Admin modal or drawer
    Requested --> Paid : decideAdvance ok - no v3 caller
    Requested --> Rejected : decideAdvance not ok - no v3 caller
    Requested --> Purged : ext on next load
    Rejected --> Purged : ext on next load
    Paid --> [*]
```
Source: S85, S398, S414–415. In v3 every advance is created directly as Paid **[Confirmed]**. The balance is then recovered through Salary payments (see [salary and advance logic](diagrams/admin-diagrams.md#4-salary-and-advance-logic)).

### Monthly salary status
```mermaid
stateDiagram-v2
    [*] --> Pending : new pay month, nothing paid
    Pending --> Partial : Salary payment below net payable
    Pending --> Paid : Salary payment covers net payable
    Partial --> Paid : remaining Salary paid
    Pending --> Inactive : employee set Inactive
    Partial --> Inactive : employee set Inactive
    Paid --> Inactive : employee set Inactive
    Inactive --> Pending : employee set Active again
```
Source: S394, L1242. Net payable = gross − advance recovery. Bonus and Advance payments do not move the status **[Confirmed]**.

### Terminal status (derived)
```mermaid
stateDiagram-v2
    [*] --> Offline : Add terminal
    Offline --> Billing : POS sign-in or Admin assigns cashier
    Billing --> Idle : Sign out or cashier cleared or cashier disabled
    Idle --> Billing : POS sign-in or Admin assigns cashier
    Billing --> Locked : Admin Lock
    Idle --> Locked : Admin Lock
    Offline --> Locked : Admin Lock
    Locked --> Billing : Unlock while cashier field still set
    Locked --> Idle : Unlock with no cashier
    Locked --> Offline : Unlock never online
```
Source: L1273–1278; S385–390; POS L275. Locking does not clear `cashier`, so "Unlock" can show "Billing" although POS has already ended that session **[Confirmed]** — see [open-questions.md](open-questions.md).

### Counter Bill lifecycle (POS-owned, as seen by Admin)
```mermaid
stateDiagram-v2
    [*] --> Completed : POS posSale
    Completed --> Edited : POS editBill with lines left
    Edited --> Edited : further edit
    Completed --> Voided : POS editBill removes every line
    Edited --> Voided : POS editBill removes every line
    Voided --> [*]
```
Source: S305–381. Admin cannot change bill status; "Return" and "Cancel" in Invoices are placeholders **[Confirmed]** L838.

### Product mismatch flag
```mermaid
stateDiagram-v2
    [*] --> Matched
    Matched --> Mismatch : POS sale takes stock below zero
    Mismatch --> Mismatch : further oversell
    Mismatch --> Matched : Count and correct
```
Source: S311, S322. Wastage and bill edits never set or clear the flag **[Confirmed]**.

## Relationships

| Relationship | Cardinality | Notes |
|---|---|---|
| Employee → Staff Payment | 1:N | embedded `payments[]` |
| Employee → Advance Request | 1:N | by `emp` |
| Advance Request → Staff Payment (Advance) | 1:1 | `pay` = SAL id; also note text "ADV-…" |
| Employee → Cashier | 1:0..1 | `cashier.emp`; Admin offers only unlinked active employees |
| Cashier ↔ Terminal | 0..1 : 0..1 | `terminal.cashier`; a cashier holds at most one terminal (S385, S390) |
| Cashier → Counter Bill | 1:N | `bill.cashier` |
| Terminal → Counter Bill | 1:N | `bill.terminal` |
| Counter Bill → Bill Line | 1:N | embedded |
| Product → Bill Line | 1:N | `pid` |
| Counter Bill → Bill Edit Log entry | 1:N | embedded |
| Bill Edit Log entry → Credit Note | 1:0..1 | `cn` |
| Customer → Udhaar Ledger Entry | 1:N | embedded |
| Customer ↔ Counter Bill | N:M by text | bills copy `cust` name and `mobile`; no customer id |
| Product → Wastage Entry | 1:N | `pid` |
| Expense Category → Expense | 1:N | by name |
| Expense Category → Expense Budget | 1:0..1 | map key |
| Staff Payment → payroll expense row | 1:0..1 | derived (Recovery excluded) |
| Product ↔ Category | N:1 | `cat` |

```mermaid
erDiagram
    EMPLOYEE ||--o{ STAFF_PAYMENT : "paid via"
    EMPLOYEE ||--o{ ADVANCE_REQUEST : "receives"
    ADVANCE_REQUEST ||--|| STAFF_PAYMENT : "paid as"
    EMPLOYEE |o--o| CASHIER : "has POS login"
    CASHIER |o--o| TERMINAL : "signed in on"
    CASHIER ||--o{ COUNTER_BILL : "bills"
    TERMINAL ||--o{ COUNTER_BILL : "billed on"
    COUNTER_BILL ||--|{ BILL_LINE : "contains"
    PRODUCT ||--o{ BILL_LINE : "sold as"
    COUNTER_BILL ||--o{ BILL_EDIT_LOG : "has"
    BILL_EDIT_LOG |o--o| CREDIT_NOTE : "issues"
    CATEGORY ||--o{ PRODUCT : "groups"
    PRODUCT ||--o{ WASTAGE_ENTRY : "wasted as"
    CUSTOMER ||--o{ UDHAAR_LEDGER_ENTRY : "has"
    UDHAAR_LEDGER_ENTRY |o--o| UDHAAR_RECEIPT : "records"
    EXPENSE_CATEGORY ||--o{ EXPENSE : "classifies"
    EXPENSE_CATEGORY |o--o| EXPENSE_BUDGET : "limited by"
    STAFF_PAYMENT ||--o| PAYROLL_EXPENSE_ROW : "appears as"
    EMPLOYEE {
        string id PK
        string name
        string role
        float salary
        string status
        float advance
        float emi
    }
    STAFF_PAYMENT {
        string id PK
        string kind
        string month
        float amt
        string paidOn
        string mode
    }
    ADVANCE_REQUEST {
        string id PK
        string emp FK
        float amt
        int months
        string status
        string pay FK
    }
    CASHIER {
        string id PK
        string emp FK
        string role
        string pin
        bool active
    }
    TERMINAL {
        string id PK
        string name
        string cashier FK
        bool online
        bool locked
    }
    COUNTER_BILL {
        string no PK
        string cashier FK
        string terminal FK
        int total
        string status
        int rev
    }
    PRODUCT {
        int id PK
        string cat FK
        float cost
        float margin
        int price
        bool track
        float stock
        bool mismatch
    }
    EXPENSE {
        string id PK
        string cat FK
        float amt
        string status
        string due
        string photo
    }
    CUSTOMER {
        string id PK
        string mobile
        float due
        float limit
    }
```

## Data ownership

| Data | Created / owned by | Admin rights | POS rights |
|---|---|---|---|
| Products, prices, costs, margins, availability, stock receipts, wastage, counts | Admin | Read, update (create/delete placeholder) | Read; writes `stock`, `mismatch` on sale/edit |
| Categories, expense categories | Design constants | Read | Read (CATS) |
| Employees, Staff Payments, Advance Requests | Admin | Full (no delete) | None |
| Expenses, budgets | Admin | Full | None |
| Cashiers (PIN, role, active) | Admin | Create, update | Read |
| Terminals (name, location, device, lock, assignment) | Admin | Create, update | Read; writes `cashier`, `since`, `online`, `lastBill` |
| Store Settings `gst` | Admin | Update | Not read |
| Store Settings `mgrPin`, `editLimit` | Admin (no UI in v3) | None | Read |
| Counter Bills, lines, edit log, credit notes | POS | Read only | Full |
| Daily Sales Summary | POS (Admin adds udhaar cash) | Read; `cash` += receipts | Update |
| Customers | Shared (POS creates counter customers; online store creates online customers) | Read; update `due`, ledger | Create, update `visits`/`last`/placeholder name |
| Udhaar ledger | Shared | Append payments | Append credit bills/edits |
| Activity Events, number sequences | Shared | Append / increment | Append / increment |
| Online Orders, online invoices | Online store (out of scope) | None in v3 UI | None |

## Proposed structure (not in the design)

Everything in this section is **[Proposed]**; none of it is established by the design.

- **Identity**: an `admin_users` table (id, name, mobile, role Owner/Manager, pin_hash, active) so the panel role comes from the signed-in user instead of a preview switch; link Manager users to `cashiers`/`employees` by id rather than the hard-coded "Sunita Rao" attribution **[Proposed]**.
- **Products**: add `created_at`, `created_by`, `archived` (soft delete) and a `product_images` table for the photo placeholder; keep `price_history` (product_id, cost, margin, price, online_price, effective_at, changed_by) instead of `yday`/`ycost`/`priceAt` **[Proposed]**.
- **Stock**: a `stock_movements` ledger (product_id, qty, type receive/sale/edit/wastage/count, ref, at, by) replacing direct `stock` overwrites and giving "Stock movement" report data; store the wastage actor and an id **[Proposed]**.
- **Day close**: `day_closes` (date, terminal or shop, expected, counted, denominations JSON, diff, reason, approved_by, reopened_by/at) and a `cash_float` per terminal, since v3 persists nothing **[Proposed]**.
- **Sales summary**: derive daily/hourly figures from bills by date instead of running counters with no day boundary **[Proposed]**.
- **Udhaar**: an `udhaar_receipts` table (no, customer_id, amount, mode, at, by) and ledger rows referencing bill/receipt ids, not text **[Proposed]**.
- **Payroll**: `pay_months` (month, due_date, status) instead of the `PAY_MONTH` constant; a `salary_payments` table with `kind` and `month`, and an `advances` table holding `emi` and balance per advance rather than one `emi`/`advance` per employee **[Proposed]**.
- **Expenses**: `expense_attachments` (object storage URL instead of data URL), `budgets` keyed by (category, month), and `entered_by_user_id` **[Proposed]**.
- **POS administration**: `pin_hash` on cashiers, a unique constraint on active PINs including the owner PIN, `terminal_sessions` (terminal, cashier, signed_in_at, signed_out_at, signed_out_by, reason) and a heartbeat for `online` **[Proposed]**.
- **Settings**: persist shop profile, UPI IDs, `mgr_pin_hash`, `edit_limit`, GST mode and GSTIN with an audit trail **[Proposed]**.
- **Audit**: a structured `activity_events` table (type, entity, entity_id, actor_id, payload, at) instead of the 40-item text feed **[Proposed]**.
