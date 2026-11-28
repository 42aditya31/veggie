# Employees & salary

The "Employees & salary" page (internal page key `employees`) is the staff register and monthly payroll screen. It lists every Employee (`EMP-NNN`) with role, shift, joining date, tenure, monthly salary, contact and a pay-status column for the current pay month ("Oct 2026" in the prototype). Clicking a row opens the employee drawer, where the owner pays salary, an advance or a bonus, edits the employee's details (including making them inactive, which also disables their POS login), and sees the full payment history. "Add employee" (owner only) creates the employee and, for a Cashier or Store manager, can create a POS login with a generated PIN in the same step. Cashier accounts are locked out; for a Manager every amount is masked as "₹ ••••" and the pay and edit controls are hidden.

Source: Admin v3 template L303–325 (lock + page), L514–548 (employee drawer incl. pay form, edit form), L573–585 (Pay advance modal, shared with Expenses), L587–594 (Add employee modal); logic `v2()` L1186–1262 (helpers, role gate, KPIs, rows, drawer, pay form, edit, add employee), `v3()` L1138–1150 (Pay advance modal); `renderVals()` L1330 (nav label), L1408/L1411 (`pageTitle`); store `vp-store-v2.js` L393–400 (`PAY_MONTH`, `PAY_DUE`, `empPay()`, `addEmployee()`, `updateEmployee()`, `paySalary()`), L387–388 (`addCashier()`, `updateCashier()`).

Related pages: [Expenses & advances](expenses.md) (payroll payments appear there as expenses; its "Pay advance" modal is the same one the drawer opens) · [Cashiers & POS](cashiers-and-pos-terminals.md) (POS logins linked to employees) · [Staff & roles](staff-and-roles.md) (role preview and permission matrix) · [Dashboard](dashboard.md) ("Salary still to pay" tile and attention row) · POS: [Sign in to a counter](../../pos/pages/sign-in-to-a-counter.md) (where a login created here is used).

## Page summary

| Item | Detail |
|---|---|
| Page name | Sidebar label and header title **"Employees & salary"** (`['employees', 'Employees & salary', 'wallet']`) **[Confirmed]** L1330, L1408, L1411 |
| Purpose | Keep employee records; track each month's salary status; pay salary / advance / bonus; create employees and their POS logins **[Confirmed]** |
| Route | Unspecified; internal page key `employees` **[Confirmed]** |
| Layout | KPI row (4 cards) → toolbar (search, "{month} salary" label, status chips with counts, "Add employee") → horizontally scrollable table (min width 1000 px); overlays: employee drawer (640 px, right), Add employee modal, Pay advance modal **[Confirmed]** |
| Sections | KPIs · Toolbar · Employee table · Employee drawer · Add employee modal **[Confirmed]** |
| Components | KPI cards, search input, filter chips, "Add employee" button, employee rows (buttons), lock card, drawer (stats, salary card with pay form, "Salary advance", details / edit form, "Salary payment history"), modals **[Confirmed]** |
| Actions | Search; chips "All" / "Paid" / "Partial" / "Pending"; "Add employee"; row click; drawer "Edit", "Pay …" / "Confirm payment", "Cancel", "Pay advance", "Save changes"; modal "Add employee" **[Confirmed]** |
| Inputs | Search text; pay form; edit form; add-employee form (below) **[Confirmed]** |
| Filters | Pay-status chips with counts **[Confirmed]** L1201 |
| Search | Placeholder "Name, role, ID or mobile". Case-insensitive substring over `name + role + id + mobile` concatenated; combined with the chip filter; live on each keystroke **[Confirmed]** L1199–1202 |
| States | Empty: "No employees match." when no row passes search + chip (`noEmp`) **[Confirmed]** L1204. Drawer history empty: "No payments yet. First salary is due on {PAY_DUE}." Cashier → lock card. Loading/error: Not shown in design |
| Validation | Pay form 4 messages; edit form 3; Add employee 5; Pay advance 4 (below) **[Confirmed]** |
| Business rules | Salary math `empPay`, payment booking `paySalary` (below) **[Confirmed]** |
| Dependencies | Store `employees`, `cashiers`, `counters.emp`, `counters.csh`, `PAY_MONTH`, `PAY_DUE`. Payroll payments feed [Expenses & advances](expenses.md) and the [Dashboard](dashboard.md) **[Confirmed]** |

## Access by role

| Role | What happens | Evidence |
|---|---|---|
| Owner | Page shown; all amounts visible; "Add employee", drawer "Edit" and pay controls available | **[Confirmed]** L1187, L1200, L1216, L1219 |
| Manager | Page shown; every amount (KPIs, "Monthly salary" column, "₹X left", drawer stats, history amounts, "Salary account") shown as "₹ ••••" / "••••"; "Add employee" not rendered; drawer has no "Edit" and no pay button, and shows "Only the owner can see amounts and pay salaries." — **but** the drawer's "Pay advance" button is not role-gated, and the Pay advance modal shows the employee's salary in clear ("Salary ₹22,000 · advance running …") and lets the Manager pay | **[Confirmed]** L1187, L1200, L1216–1219, L1214, L1145–1150 |
| Cashier | Lock card: "No access for this role" / "Cashier accounts can’t open employee and salary records. Switch the role in Staff & roles to preview Owner or Manager." (sidebar item still shown) | **[Confirmed]** L1190–1192, L1332 |

The permission matrix row "Employees & salary" says Owner ✓ / Manager lock "view" / Cashier — ([Staff & roles](staff-and-roles.md)) — consistent with the list and drawer, inconsistent with the Manager being able to pay advances (here and on [Expenses & advances](expenses.md)).

## KPI cards

Source: L1198 **[Confirmed]**

| Label (exact) | Value | Sub-text (exact pattern) |
|---|---|---|
| "Active staff" | count of `status === 'Active'` | "{n} inactive · {m} with POS login" (m = active cashiers) |
| "Monthly payroll" | Σ salary of active staff (masked for non-owner) | "fixed salaries before deductions" |
| "Paid · {PAY_MONTH}" e.g. "Paid · Oct 2026" | "{n with status Paid} of {active count}" (green) | "salary due by {PAY_DUE}" e.g. "salary due by 05-11-2026" |
| "Still to pay" | Σ `left` of active staff with left > 0 (masked); red if > 0 else green | "{n} people · partial or pending" |

Sample data: "Active staff" 6 ("0 inactive · 4 with POS login"), "Monthly payroll" ₹86,000, "Paid · Oct 2026" "3 of 6", "Still to pay" ₹26,000 ("3 people · partial or pending") **[Confirmed by calculation]**.

## Toolbar

- Search (above).
- Label "{PAY_MONTH} salary", e.g. "Oct 2026 salary" **[Confirmed]**. `PAY_MONTH` = "Oct 2026", `PAY_DUE` = "05-11-2026" are store constants (prototype); there is no month picker. How the pay month advances in production is **[Unknown]**.
- Chips "All", "Paid", "Partial", "Pending", each with a count. "All" counts all employees including inactive; the others count employees whose `empPay` status equals the chip. No "Inactive" chip — inactive employees appear only under "All" **[Confirmed]** L1201. Sample counts: All 6, Paid 3, Partial 1, Pending 2.
- "Add employee" (owner only, + icon) → opens the Add employee modal **[Confirmed]** L1200, L1246.

## Employee table

Columns (exact): **Employee · Role · Joined · Monthly salary · Contact · {PAY_MONTH}** (e.g. "Oct 2026") **[Confirmed]** L313.

| Column | Content | Evidence |
|---|---|---|
| Employee | Initials avatar; name; ID (e.g. "EMP-003"); blue badge "POS {CSH-id}" when a cashier record links to this employee (`cashier.emp`) | **[Confirmed]** L315, L1202–1203 |
| Role | Role text and shift below (e.g. "1 PM – 9 PM") | **[Confirmed]** |
| Joined | DD-MM-YYYY; tenure below: "new this month" (< 1 month), "{n} mo", "{y} yr {m} mo", counted to a fixed "today" 17-11-2026 | **[Confirmed]** L1185 |
| Monthly salary | ₹ amount, "₹ ••••" for non-owner | **[Confirmed]** |
| Contact | Mobile | **[Confirmed]** |
| {PAY_MONTH} | Pill **"Paid"** (green) / **"Partial"** (amber) / **"Pending"** (red) / **"Inactive"** (grey) and sub-text: Partial → "₹X left"; Pending → "overdue since {PAY_DUE}" (always, regardless of today's date); Paid → "on {paid-on date of the latest Salary payment for the month}"; Inactive → none | **[Confirmed]** L1194, L1203 |

- Row order: store order (EMP-001 first); no sorting **[Confirmed]**.
- Row click → opens the employee drawer (`emp = id`, pay form and edit form closed) **[Confirmed]** L1203. The same drawer opens from [Expenses & advances](expenses.md) payroll rows and the Staff advances list (L1076, L1133); it is rendered outside the page blocks (L514), so it can sit over the Expenses page.

## Salary math (empPay)

Source: **[Confirmed]** (store L393–394)

Store comment: "net payable = gross salary − advance recovery; recovery is booked on the first salary payment of the month".

For employee `e` and month `M` (default `PAY_MONTH`), using only payments with `month === M`:

| Name | Formula | Meaning |
|---|---|---|
| `paid` | Σ amounts of kind **Salary** | Salary paid for M. Advance and Bonus payments do **not** count |
| `rec` | Σ amounts of kind **Recovery** | Advance recovery already booked for M |
| `gross` | `e.salary` | Fixed monthly salary |
| `planned` | `rec` > 0 → 0; else if Active and `paid < gross` → `min(e.emi, e.advance, gross − paid)`; else 0 | Recovery still to deduct for M |
| `recovery` | `rec` if > 0, else `planned` | Deduction for M |
| `recDone` | `rec > 0` | Recovery already booked |
| `due` | `gross − recovery` | Net payable |
| `left` | `max(0, due − paid)` | Still to pay |
| `status` | not Active → **"Inactive"**; `paid ≥ due` → **"Paid"**; `paid > 0` → **"Partial"**; else **"Pending"** | Pay status |

Consequences: no pro-rating for mid-month joiners or leaves (Imran, joined 05-10-2026, owes the full ₹12,000 for Oct 2026); the `leaves` field is display-only ("Leaves this month"); `left` floors at 0.

### Worked examples (sample data, Oct 2026) **[Confirmed by calculation]**

| Employee | Salary | Oct payments | EMI / advance | recovery | due (net) | paid | left | status |
|---|---|---|---|---|---|---|---|---|
| Sunita Rao EMP-001 | 22,000 | Salary 22,000 | 0 / 0 | 0 | 22,000 | 22,000 | 0 | Paid |
| Pooja Kadam EMP-003 | 13,000 | Salary 8,000 ("Part payment · ₹5,000 balance") + Advance 2,000 | 1,000 / 2,000 | 1,000 (planned) | 12,000 | 8,000 | 4,000 | Partial |
| Imran Shaikh EMP-004 | 12,000 | none | 0 / 0 | 0 | 12,000 | 0 | 12,000 | Pending |
| Lakshmi Gowda EMP-006 | 10,000 | none (Aug and Sep only) | 0 / 0 | 0 | 10,000 | 0 | 10,000 | Pending |

Pooja's seed note says ₹5,000 balance but `left` is ₹4,000 because the planned ₹1,000 advance recovery is deducted — a useful QA check.

## Employee drawer

Opened by a row click (or from Expenses); closed by the X button or the backdrop (`closeEmp` clears `emp`, `payF`, `empEdit`) **[Confirmed]** L1205. Switching page from the sidebar also closes it (L1332).

### Header

Source: **[Confirmed]** L516, L1210, L1219
Initials, name, "{EMP-id} · {role} · {status}"; **"Edit"** button when not editing and the role is Owner (`canEdit: owner`); close X.

### Stats tiles

Source: **[Confirmed]** L1211

| Label | Value | Sub |
|---|---|---|
| "Monthly salary" | ₹ salary (masked) | shift |
| "Joined" | DD-MM-YYYY | tenure |
| "Salary paid in 2026" | Σ Salary-kind payments whose month ends in "2026" (masked) | "{n} payments on file" (n = all Salary-kind payments) |
| "Advance outstanding" | ₹ `advance` (masked) | "₹X / month from salary" or "nothing to recover" |

### Salary card

Source: **[Confirmed]** L520–533, L1210–1216
- "{PAY_MONTH} salary"; "Paid ₹{paid} of ₹{due} · due {PAY_DUE}"; status pill; progress bar = paid ÷ due (max 100 %).
- When a recovery applies for the month: "Gross salary" ₹gross; **"Advance recovery · deducted on payment"** (not yet booked) or **"Advance recovered"** (booked) "− ₹X"; "Net payable" ₹due.
- Primary button (owner and Active employee only, `canPay`): label **"Pay ₹{left}"** when something is left, else **"Pay advance or bonus"**; while the pay form is open **"Confirm payment"** + " · ₹{amount}" when an amount is typed; plus **"Cancel"** (closes the form).
- Non-owner: lock line **"Only the owner can see amounts and pay salaries."** (`payLocked = !owner`). For an Inactive employee the owner sees neither the button nor the lock line.

### Pay form (`pf2`)

Source: **[Confirmed]** L1221–1235
- **Opens** on the first press of the primary button with: Amount = `left` (blank if 0); "Paid by" = "Cash" if the employee's salary account is "Cash only", else "UPI"; Payment type = "Salary" if something is left, else "Advance"; Reference blank.
- **Fields:** "Payment type" chips **"Salary" / "Advance" / "Bonus"** (choosing Salary resets Amount to `left`); "Amount" (₹ number); "Reference (optional)" (placeholder "UPI ref, NEFT no., voucher"); for Advance only, "Recover from salary over" chips "1 month", "2 months", "3 months", "4 months", "6 months" (default 1 month) with note "₹{ceil(amount ÷ months)} a month will be deducted from salary · booked under Staff advances in expenses" (or "Booked under Staff advances in expenses" before an amount is typed); "Paid by" chips "Cash" / "UPI" / "Bank".
- **Validation** (shown after pressing "Confirm payment"; cleared on typing or changing type), in order:
  1. "Enter an amount."
  2. Salary when nothing is left: "{PAY_MONTH} salary is already fully paid. Use Advance or Bonus."
  3. Salary above what is left: "Only ₹{left} of {PAY_MONTH} salary is left. Pay the extra as Bonus."
  4. Advance above one month's salary: "An advance can’t be more than one month’s salary (₹{salary})."
  Bonus has no upper limit.
- **On success:** `VP.paySalary(id, { month: PAY_MONTH, amt, mode, ref, kind, months, note })` where `ref` defaults to "Cash voucher" (Cash) or "{mode} transfer", and a Salary payment that leaves a balance gets note "Part payment · ₹{balance} balance". Form closes; toast **"{Salary|Advance|Bonus} ₹{amt} paid to {first name}"**. The drawer, row status, KPIs, [Expenses & advances](expenses.md) and [Dashboard](dashboard.md) update.
- **Advance from this form** has no Reason field, so the Advance Request gets reason "Advance" (store default).

### "Salary advance" card

Source: **[Confirmed]** L535–537, L1213–1214
- Sub: "₹X outstanding · ₹Y deducted each month" / "₹X outstanding · no deduction set" / "No advance running".
- **"Pay advance"** (shown for every role that can open the page) opens the shared **Pay advance** modal pre-filled with this employee, 2 months, and "Cash" if the salary account is "Cash only", else "UPI". Modal (L573–585, logic L1138–1150): "Employee" select (active employees), context "Salary ₹X · advance running ₹Y (₹Z / month)" (not masked), "Amount", "Reason" (placeholder "e.g. Medical, school fees"), "Recover from salary over" 1/2/3/4/6 months with "₹X a month deducted from salary · net salary becomes ₹Y", "Paid by" Cash/UPI/Bank, "Reference (optional)". Validation: "Pick the employee." · "Enter the amount." · "An advance can’t be more than one month’s salary (₹X)." · "Add a short reason." Success: `paySalary(kind 'Advance')`, toast "Advance ₹X paid to {first name} · ₹Y / month from salary". Full description: [Expenses & advances](expenses.md).

### "Employee details" (when not editing)

Source: **[Confirmed]** L1217
Tiles: "Role / designation", "Mobile", "Email" ("—" if blank), "Shift" ("{shift} · weekly off {day}"), "Address", "Emergency contact", "ID proof", "Salary account" (owner: value, others "••••"), "POS login" ("{CSH-id} · {Cashier|Manager}" + " · disabled" when inactive, or "No POS login"), "Leaves this month" ("{n} days").

### "Edit details" (owner)

Source: **[Confirmed]** L541–543, L1236–1242
- **Opens** with "Edit"; pre-filled from the record. Fields (exact): "Role / designation", "Monthly salary (₹)", "Mobile", "Email", "Shift", "Weekly off", "Address", "Emergency contact", "ID proof", "Salary account" — all free text except salary (number). Name and joining date are **not** editable.
- **Status toggle:** **"Active employee"** / **"Inactive · left the shop"**.
- **Validation** (after first save attempt), in order: "Role is required." · "Enter a monthly salary." · "This mobile number belongs to another employee." (last 10 digits compared).
- **"Save changes":** `VP.updateEmployee(id, patch)` (all ten fields + `status`); activity "{name} updated". If the employee was made **Inactive** and has an **active** POS login, Admin also calls `VP.updateCashier(cshId, { active: false })` — the login is disabled and removed from every counter, so a running POS session ends with "You were signed out from the back office" (see [Cashiers & POS](cashiers-and-pos-terminals.md#cashier-actions--exact-handlers)). Toast **"{first name} updated"** + " · new salary ₹X" when the salary changed. Re-activating an employee does **not** re-enable the POS login.
- **"Cancel"** discards the edit.

### "Salary payment history"

Source: **[Confirmed]** L544–546, L1218
Columns (exact): "Month", "Type", "Amount", "Paid on", "Mode", "Reference". All payments (all months), newest first. Type pill colours: Salary green, Advance amber, Recovery grey, Bonus blue. Recovery amounts prefixed "− ". Reference = `ref` or the SAL id, with the note in amber below. Amounts masked for non-owner. Empty: "No payments yet. First salary is due on {PAY_DUE}."

## Recording a payment (paySalary)

Source: **[Confirmed]** (store L397–400)

`p = { month, kind, amt, mode, ref, months?, reason?, note? }`. Only store function that writes Staff Payments. Admin call sites: drawer pay form (L1233, kinds Salary / Advance / Bonus) and the Pay advance modal (L1150, kind Advance).

1. **Advance** → Advance Request `ADV-NNN` (status "Paid", by "Anil Shah", dates "17-11-2026") + `giveAdv()`: Staff Payment `SAL-NNNNN` kind "Advance", month fixed to **"Nov 2026"**, note "ADV-NNN · recover ₹{per} × {n} month(s)"; `advance += amt`; `emi += ceil(amt ÷ months)`. Activity "Advance ₹X paid · {name}".
2. **Salary**, first one for the month → if `min(emi, advance) > 0`, a "Recovery" payment (mode "Deducted", ref "Advance recovery", note "Advance balance ₹X") is booked and `advance` reduced; `emi` reset to 0 when the advance reaches 0. The recovery is not capped by the payment amount.
3. Then (Salary or Bonus) `{ id: SAL-NNNNN, kind, month, amt, mode, ref, note, paidOn: '17-11-2026' }`. Activity "Salary ₹X paid · {name}" (also for Bonus).

```mermaid
sequenceDiagram
    participant U as Owner
    participant D as Employee drawer
    participant S as Store paySalary
    U->>D: Pay amount (first press)
    D-->>U: Pay form prefilled with amount left
    U->>D: Confirm payment
    D->>D: Validate amount, type, cap
    D->>S: kind, month, amount, mode, ref, months, note
    S->>S: Book Recovery on first Salary of the month
    S->>S: Add SAL payment
    S-->>D: empPay recomputes due, left, status
    D-->>U: Toast and refreshed drawer
```

## Add employee modal

Source: **[Confirmed]** L587–594, L1246–1261

- **Opens:** "Add employee" (owner). Prefill: Joining date 17-11-2026, Shift "9 AM – 6 PM", Role "Cashier", "Create POS login" on.
- **Fields (exact):** "Full name" (placeholder "e.g. Imran Shaikh"), "Mobile" ("+91 98200 00000"), "Joining date" (date), "Monthly salary (₹)" (number, "12000"), "Shift" (text); "Role / designation" chips **"Cashier", "Store manager", "Delivery rider", "Packer & helper", "Cleaner"**.
- **"Create POS login"** toggle, shown only for Cashier or Store manager, with note "New ID CSH-NNN with a 4-digit PIN · can bill on any counter". There is no PIN field — the PIN is generated.
- **Validation** (after first save attempt), in order: "Enter the full name." · "Enter a 10-digit mobile number." (last 10 digits of what is typed) · "This mobile number is already on the staff list." · "Enter the monthly salary." · "Pick the joining date."
- **On success:** `VP.addEmployee({ name, role, mobile: '+91 XXXXX XXXXX', joined, salary, shift })` → `EMP-NNN` (sample next EMP-007), status Active, defaults email/address/emergency '', ID proof and salary account "Not added", weekly off "Sunday"; activity "{name} added to staff". If the login toggle is on and the role allows it: random PIN 1000–9999 and `VP.addCashier({ name, emp: EMP id, role: 'Manager' for Store manager else 'Cashier', pin, mobile })` → `CSH-NNN`, active; activity "Cashier {name} created". Modal closes; toast **"{name} added · {EMP-id}"** + **" · POS {CSH-id} · PIN {PIN}"** when a login was created.
- **Differences from "Create cashier"** on [Cashiers & POS](cashiers-and-pos-terminals.md#create-cashier-modal): no check that the PIN or name is unused by another cashier; the PIN is shown only in the 2.5-second toast; the login is not assigned to a counter. The new cashier immediately appears on the POS sign-in list ([Sign in to a counter](../../pos/pages/sign-in-to-a-counter.md)).
- An empty "Shift" overwrites the default with an empty string (no check) **[Confirmed by code reading]**.

## Components & interactions

| Component | Does | Appears when | Interaction result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Search | Filter rows | Page allowed | Live filter | employees | `empQ` (UI) | — | Matching rows | "No employees match." |
| Status chips | Filter by pay status | Page allowed | Live filter | `empPay` | `empF` (UI) | — | Matching rows | "No employees match." |
| "Add employee" | Open modal | Owner | Modal with defaults | employees, `counters` | `addEmp` (UI) | — | — | — |
| Add employee modal | Create employee (+ POS login) | `addEmp` set | `addEmployee` (+ `addCashier`) | employees | `employees`, `cashiers`, `events` | 5 messages | Close; toast with EMP id (+ CSH id and PIN) | Error line |
| Employee row | Open drawer | Always | Drawer | employee, cashiers | `emp` (UI) | — | — | — |
| Drawer pay button | Open form / confirm | Owner + Active | Form, then `paySalary` | `empPay` | `employees.payments`, `advance`, `emi`, `advReqs`, `events` | 4 messages | Toast "{kind} ₹X paid to {name}" | Error line |
| "Pay advance" (drawer) | Open Pay advance modal | Always in drawer | Modal pre-filled | employee | `advF` (UI) → `paySalary` | 4 messages | Toast "Advance ₹X paid to …" | Error line |
| "Edit" / "Save changes" | Edit details, status | Owner | `updateEmployee` (+ `updateCashier` on deactivate) | employee | `employees`, `cashiers`, `terminals`, `events` | 3 messages | Toast "{name} updated[ · new salary ₹X]" | Error line |
| Lock card | Block Cashier | role Cashier | — | role | — | — | — | — |

## Open questions

- Pay-month rollover, pro-rating for joiners/leaves, and whether overpayment as Bonus needs approval.
- Should a Manager be able to pay advances (drawer and Expenses) while salary amounts are masked?
- Should "Add employee" enforce unique PINs and deliver the PIN some way other than a toast?
- Should re-activating an employee offer to re-enable the POS login?
- Recovery is booked in full on the first Salary payment even if that payment is smaller than the deduction.
