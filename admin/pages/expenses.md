# Expenses & advances

The "Expenses & advances" page (internal page key `expenses`) is the shop's money-out book. It has three tabs — "Overview", "All expenses" and "Staff advances" — plus two always-visible buttons, "Pay advance" and "Add expense". The owner or manager records manual expenses (mandi purchases, rent, electricity, repairs …) with an optional photo of the bill, records bills to pay later and marks them paid, compares this month's spending with per-category monthly budgets, exports the list as CSV, and pays salary advances that are recovered from salary in monthly instalments. Salaries and advances paid through payroll appear here automatically as read-only "Payroll" entries. Cashier accounts are locked out.

Source: Admin v3 template L368–437 (page), L550–571 (expense form `xf`), L573–585 (Pay advance modal `af`), L672 (bill-photo viewer); logic `v3()` L1053–1176 (complete), `openXf()` L921–924, `readPhoto()` L925–931, `v4()` L936 (photo viewer); store `vp-store-v2.js` `EXP_CATS`, `expenses()`, `addExpense()`, `updateExpense()`, `deleteExpense()`, `setBudgets()`, `paySalary()`, `giveAdv()`, `setEmi()`, `empPay()`, `advReqs`.

> **Page label [Confirmed].** Sidebar label and header title **"Expenses & advances"** (`['expenses', 'Expenses & advances', 'ledger']`) — `renderVals()` L1330, L1408, L1411. Payroll rows and the Staff advances list open the employee drawer documented in [Employees & salary](employees-and-salary.md#employee-drawer) (`v2()` L1205–1244).

Related pages: [Employees & salary](employees-and-salary.md) (salary, bonus and advance payments made there appear here as "Payroll" entries; its drawer "Pay advance" opens the same modal) · [Dashboard](dashboard.md) ("Add an expense", "Bills to pay", "Staff advances", "Where the money went") · [Staff & roles](staff-and-roles.md) (role preview) · [Cashiers & POS](cashiers-and-pos-terminals.md) (not linked by data; counter cash is reconciled on [Payments & day close](payments.md)).

## Page summary

| Item | Detail |
|---|---|
| Page name | "Expenses & advances" **[Confirmed]** L1330, L1411; internal page key `expenses`, flags `pgExpenses` / `expAllowed` **[Confirmed]** |
| Purpose | Record and track shop spending and bills to pay; budgets; staff advances **[Confirmed]** |
| Route | Unspecified; internal page key `expenses`; tab state `expTab` = `overview` (default) / `list` / `advances` **[Confirmed]** |
| Layout | Top bar: 3-way segmented tabs (480 px), "Pay advance" (outlined, wallet icon), "Add expense" (filled, + icon) → tab content **[Confirmed]** |
| Sections | Overview: 4 KPIs; "Spending vs budget · Nov 2026"; "Bills to pay"; "Running advances"; "Last 3 months"; "Recent expenses". All expenses: filters, summary line, table. Staff advances: KPI strip; "Running advances · recovered from salary"; "Advance history" **[Confirmed]** |
| Components | Tabs, buttons, KPI cards, budget bars + inline budget editor, due-bill list, advance mini-list, stacked bar chart, expense lists/tables, search, chips, category select, CSV export, EMI steppers, expense form modal, Pay advance modal, photo viewer **[Confirmed]** |
| Actions | Tabs; "Pay advance"; "Add expense"; "Edit budgets" / "Cancel" / "Save budgets"; "Mark paid"; "Open"; "See all"; row clicks; month chips; category select; status chips; "Export CSV"; EMI −/+ **[Confirmed]** |
| Inputs | Search; budget amounts; expense form fields; advance form fields **[Confirmed]** |
| Filters | All expenses: month chips, category select, status chips **[Confirmed]** |
| Search | All expenses tab: placeholder "Paid to, reference or ID"; case-insensitive substring over `payee + cat + id + ref + note` **[Confirmed]** |
| States | Empty texts (exact): "Nothing due. Add a bill as “to pay later” to track it here."; "No advances running. Pay one from the button above when a staff member asks."; "No expenses match these filters."; "No advances running. Everyone is fully recovered."; "No advances paid yet." Locked: "No access for this role". Loading/error: Not shown in design **[Confirmed]** |
| Validation | Expense form and Pay advance modal — exact messages below **[Confirmed]** |
| Business rules | Below |
| Dependencies | Store `expenses`, `expBudget`, `employees` (payments, advance, emi), `advReqs`, `EXP_CATS` **[Confirmed]** |

## Access by role

| Role | Access | Evidence |
|---|---|---|
| Owner | Everything, incl. "Edit budgets", "Delete" expense, EMI −/+ steppers | **[Confirmed]** `budShowEdit = owner && !be`, `canDel = !!f.id && owner`, `canStep: owner` |
| Manager | Page, all tabs, add/edit expenses, "Mark paid", Pay advance, CSV export. No "Edit budgets", no "Delete", no EMI steppers. New expenses are recorded as entered by "Sunita Rao" (Owner → "Anil Shah") — prototype mapping | **[Confirmed]** L1170 |
| Cashier | Page body hidden; lock card "No access for this role" / "Cashier accounts can’t open shop expenses and staff advances. Switch the role in Staff & roles to preview Owner or Manager." | **[Confirmed]** L1062–1063. The card is shown (not a blank page): `renderVals()` spreads `v3()` after `v2()` (L1410), so `v3()`'s `lockOpen: true` overrides `v2()`'s `false` on this page **[Confirmed]**. The sidebar item is still listed for Cashier (L1332). |

Note: Managers see payroll salary amounts here and can pay advances, while the Employees & salary page masks amounts for Managers and the permission matrix gives Managers only "view" on "Employees & salary" **[Confirmed]** — an inconsistency to resolve.

## Expense categories (store `EXP_CATS`) — **[Confirmed]**

| Category | Group | Default monthly budget | Flags |
|---|---|---|---|
| Mandi & suppliers | Stock purchases | ₹90,000 | — |
| Salaries & wages | Staff | ₹86,000 | auto (from payroll) |
| Staff advances | Staff | none | auto, recoverable |
| Rent | Rent & utilities | ₹35,000 | — |
| Electricity & water | Rent & utilities | ₹7,000 | — |
| Transport & fuel | Running costs | ₹5,000 | — |
| Packaging & bags | Running costs | ₹2,500 | — |
| Repairs & maintenance | Running costs | ₹3,000 | — |
| Phone & internet | Running costs | ₹1,500 | — |
| Tea, snacks & misc | Running costs | ₹1,500 | — |

- "auto" categories cannot be chosen in the expense form; they only receive payroll entries **[Confirmed]**.
- Each category has a fixed colour used for dots and bars **[Confirmed]**. An unknown category name falls back to grey, group "Running costs" **[Confirmed]** (`expCat`).
- Categories are fixed; adding/renaming categories is not in the design **[Confirmed]**.

## Where entries come from — `expenses()` (store L404–409) — **[Confirmed]**

The list merges two sources and sorts by date (newest first), then by ID descending:
1. **Manual expenses** (`state.expenses`, source "manual"): ID `EXP-NNNN`.
2. **Payroll entries** generated from every employee's Staff Payments **except kind "Recovery"**: ID = the payment's `SAL-NNNNN`; date = payment `paidOn` converted to YYYY-MM-DD; category "Staff advances" for kind Advance, otherwise "Salaries & wages" (Salary and Bonus); payee "{employee name} · {month} salary" / "· bonus" / "· advance"; mode/ref/note from the payment; `by: 'Payroll'`; status "Paid"; `src: 'payroll'`.

Consequences: advance recoveries are not expenses (they reduce salary paid instead); payroll entries cannot be edited or deleted here **[Confirmed]**.

## Overview tab

### KPI cards (L1082–1086) — **[Confirmed]**

| Label (exact) | Value | Sub-text pattern |
|---|---|---|
| "Spent · Nov 2026" | Σ paid entries dated 2026-11 (manual + payroll) | "▲/▼ {n}% vs Oct 1–17 · {count} payments" (compares with paid entries dated 2026-10-01…17) |
| "Stock purchases" | Σ paid "Mandi & suppliers" in 2026-11 | "{n}% of spending · mandi & suppliers" |
| "Bills to pay" | Σ all unpaid entries (any month); red if any, else green | "{n} bill(s) · next due {DD-MM-YYYY}" or "nothing due" |
| "Advances outstanding" | Σ `employee.advance` (amber) | "{n} staff · recovered from salary" |

Sample data: ₹1,85,039 ("▲ 3% vs Oct 1–17 · 16 payments"); ₹75,750 ("41% of spending · mandi & suppliers"); ₹16,640 ("2 bills · next due 22-11-2026"); ₹2,000 ("1 staff · recovered from salary") **[Confirmed by calculation]**. The current month "Nov 2026" and "today" 2026-11-17 are hard-coded (prototype).

### "Spending vs budget · Nov 2026"

- Sub-line: "₹{spent in budgeted categories} of ₹{sum of budgets} budget used · {n}%" (sample "₹1,85,039 of ₹2,31,500 budget used · 80%") **[Confirmed]**.
- One row per category (all 10), sorted by this month's paid amount, highest first: colour square, name, amount, and a status text **[Confirmed]**:
  - "Staff advances" → "recovered from salary"
  - no budget (0/blank) → "no budget"
  - over budget → "₹{over} over ₹{budget}" (red; bar red)
  - otherwise → "{n}% of ₹{budget}"
- Bar width: budgeted → min(100, spent ÷ budget); not budgeted → share of total spent **[Confirmed]**.
- Sample: "Repairs & maintenance" ₹5,150 → "₹2,150 over ₹3,000" **[Confirmed by calculation]**.
- **"Edit budgets"** (owner only, hidden while editing) → each non-recoverable category shows a ₹ number input prefilled with its budget (blank if none); buttons "Cancel" and "Save budgets" **[Confirmed]**.
  - "Save budgets" → `setBudgets(map)` with each value `max(0, round(number) || 0)` (blank → 0 = "no budget"); toast "Monthly budgets saved"; activity "Expense budgets updated" **[Confirmed]**.
  - "Cancel" → discards edits **[Confirmed]**.
  - Budgets are one amount per category applying to every month (no per-month budgets) **[Confirmed]**. "Salaries & wages" (auto) is still budgetable **[Confirmed]**.

### "Bills to pay"

- Header sum: "₹X pending" or "all paid" **[Confirmed]**.
- Rows = unpaid entries sorted by due date (earliest first): colour square, payee, "Overdue since {DD-MM-YYYY}" (red, due < 17-11-2026) or "Due {DD-MM-YYYY}" (amber) + " · {category}", amount, button "Mark paid" **[Confirmed]**.
- "Mark paid" → opens the expense form in pay mode (`openXf(x, true)`): title "Pay bill · {EXP-id}", "Already paid" selected, date reset to 2026-11-17, button "Mark paid · ₹{amount}" **[Confirmed]**.
- Empty: "Nothing due. Add a bill as “to pay later” to track it here." **[Confirmed]**.
- Sample: "Shree Dairy · 15-day credit" ₹9,800 due 22-11-2026; "Adani Electricity · shop meter" ₹6,840 due 25-11-2026 **[Confirmed]**.

### "Running advances" (mini list)

- Button "Open" → Staff advances tab **[Confirmed]**.
- Rows (employees with advance > 0): initials, name, "₹{EMI} / month from salary · {ceil(advance ÷ EMI)} left" or "no deduction set", balance; click → Staff advances tab **[Confirmed]**.
- Empty: "No advances running. Pay one from the button above when a staff member asks." **[Confirmed]**.

### "Last 3 months"

- Stacked bars for "Sep 2026", "Oct 2026", "Nov 2026 · to date"; label = month total of paid entries; segments by group: "Stock purchases", "Staff", "Rent & utilities", "Running costs" (legend) **[Confirmed]**.
- Sample totals: ₹2,19,869 / ₹2,28,609 / ₹1,85,039 **[Confirmed by calculation]**.

### "Recent expenses"

- Newest 6 **paid** entries (manual or payroll): colour square, payee, "{DD-MM-YYYY} · {category} · {mode}", camera icon (title "Bill photo attached") if a photo exists, amount **[Confirmed]**.
- "See all" → All expenses tab **[Confirmed]**.
- Row click: manual → expense form (edit); payroll → opens the employee drawer over this page (`emp` = employee ID) **[Confirmed]** L1076, L1205; see [Employees & salary](employees-and-salary.md#employee-drawer).

## All expenses tab

- Search (above).
- Month chips: "Nov 2026" (default), "Oct 2026", "Sep 2026", "All" **[Confirmed]** (matches on entry date, incl. bill date for unpaid bills).
- Category select: "All categories" + all 10 categories (incl. auto ones) **[Confirmed]**.
- Status chips: "All", "Paid", "To pay" **[Confirmed]**.
- Summary: "{n} entry/entries · ₹X paid" + " · ₹Y to pay" when any unpaid **[Confirmed]**.
- Note text: "Salaries and advances come in automatically from Employees & salary." **[Confirmed]**.
- **"Export CSV"** → downloads `veggie-point-expenses-{month key}.csv` (e.g. `veggie-point-expenses-2026-11.csv`, or `-all.csv`) containing exactly the currently filtered rows; toast "{n} expenses exported" **[Confirmed]**.
  - Columns (exact): Date, Entry, Paid to, Category, Mode, Reference, Note, Amount, Status, Due date, Entered by, Bill photo. Date/due as DD-MM-YYYY; Amount as a plain number; Status "Paid"/"To pay"; Bill photo "Yes"/"No". Values containing `"`, `,` or newline are quoted with `"` doubled **[Confirmed]**.

Table columns (exact): **Date · Entry · Paid to · Category · Mode · Entered by · Amount · Status · Bill** **[Confirmed]**.

| Column | Content |
|---|---|
| Date | DD-MM-YYYY |
| Entry | `EXP-NNNN` or `SAL-NNNNN` |
| Paid to | Payee (bold) + second line: "{ref} · {note}", or "From Employees & salary" for payroll, or "—" |
| Category | Colour square + name |
| Mode | Cash / UPI / Bank / Card / "—" |
| Entered by | "Anil Shah", "Sunita Rao" or "Payroll" |
| Amount | ₹ |
| Status pill | unpaid: "Due {DD-MM-YYYY}" (amber) or "Overdue {DD-MM-YYYY}" (red, due before 17-11-2026); payroll: "Payroll" (blue); else "Paid" (green) |
| Bill | 36 px photo thumbnail (aria-label "Bill photo") or "—" |

Row click → manual: expense form; payroll: employee drawer **[Confirmed]** ([Employees & salary](employees-and-salary.md#employee-drawer)). Empty: "No expenses match these filters." **[Confirmed]**. Sample: Nov 2026 has 18 entries (16 paid + 2 to pay) **[Confirmed by calculation]**.

## Staff advances tab

### KPI strip (L1128) — **[Confirmed]**

| Label (exact) | Value |
|---|---|
| "Outstanding" | Σ `employee.advance` (amber) |
| "Recovery in {PAY_MONTH} salary" e.g. "Recovery in Oct 2026 salary" | Σ `empPay(e).recovery` over all employees |
| "Staff with an advance" | count with advance > 0 |
| "Advances given in 2026" | Σ Advance payments whose paidOn ends with "2026" |

Sample: ₹2,000 · ₹1,000 · 1 · ₹2,000 **[Confirmed by calculation]**.

### "Running advances · recovered from salary"

Columns (exact): **Employee · Given · Recovered · Balance · Monthly deduction · Next deduction** **[Confirmed]**.

| Column | Content | Evidence |
|---|---|---|
| Employee | Initials, name, ID; button → opens the employee drawer ([Employees & salary](employees-and-salary.md#employee-drawer)) | **[Confirmed]** L1133, L1205 |
| Given | Σ all Advance payments ever | **[Confirmed]** |
| Recovered | Σ all Recovery payments ever (green) | **[Confirmed]** |
| Balance | `employee.advance` (amber) | **[Confirmed]** |
| Monthly deduction | `employee.emi` as ₹ or "Not set"; below: "{n} month(s) left" (= ceil(balance ÷ EMI)) or "no deduction"; owner sees "−"/"+" buttons (aria "Less"/"More") changing EMI by ₹500 | **[Confirmed]** |
| Next deduction | recovery already booked → "₹X deducted from {PAY_MONTH} salary"; planned → "₹X from {PAY_MONTH} salary"; EMI set but nothing planned this month → "From next month’s salary"; no EMI → "Set a monthly deduction" | **[Confirmed]** |

- EMI stepper → `setEmi(empId, emi ± 500)`; store clamps to 0 … current balance; activity "Advance deduction changed · {name}"; no toast **[Confirmed]**.
- Empty: "No advances running. Everyone is fully recovered." **[Confirmed]**.
- Sample: Pooja Kadam EMP-003 — Given ₹2,000, Recovered ₹0, Balance ₹2,000, ₹1,000 "2 months left", "₹1,000 from Oct 2026 salary" **[Confirmed by calculation]**.

### "Advance history"

Columns (exact): **Entry · Employee · Amount · Reason · Paid on · Recover over · Per month · Paid by** **[Confirmed]**. Rows: Advance Requests with status "Paid": ID, employee name, amount, reason, `decidedOn` (or `on`), "{n} month(s)", ceil(amount ÷ months), "{mode} · {ref}" or "—". Empty: "No advances paid yet." Sample: ADV-001, Pooja Kadam, ₹2,000, "School fees", 20-10-2026, "2 months", ₹1,000, "Cash · Cash voucher 131" **[Confirmed]**.

### Advance recovery (EMI) rules — **[Confirmed]** (store)

- Paying an advance adds `amount` to `employee.advance` and `ceil(amount ÷ months)` to `employee.emi` (EMIs from several advances add up).
- Each month the recovery = `min(emi, advance, gross − salary already paid)` (planned), booked as a "Recovery" payment of `min(emi, advance)` when the first salary of that month is paid; balance reduces; EMI resets to 0 when the balance reaches 0. Full math: [employees-and-salary.md](employees-and-salary.md#salary-math-emppay).
- Because of ceiling rounding, the last instalment can be smaller (e.g. ₹2,500 over 3 months → ₹834 + ₹834 + ₹832).
- Request/approval flow: the store has `requestAdvance()` (status "Requested") and `decideAdvance()` (approve & pay / "Rejected"), but **no Admin or POS screen calls them**, and the store's load hook `ext()` drops every Advance Request that is not "Paid" on each load/sync **[Confirmed]**. Only direct "Pay advance" exists in the design.

```mermaid
flowchart TD
    A["Pay advance saved"] --> B["advance += amount, emi += ceil of amount over months"]
    B --> C["Monthly planned recovery = min of emi, advance, unpaid salary"]
    C --> D{"First salary payment of the month?"}
    D -- Yes --> E["Recovery payment booked = min of emi and advance"]
    E --> F{"Balance zero?"}
    F -- Yes --> G["emi reset to 0, advance closed"]
    F -- No --> C
    D -- No --> C
```

## Expense form modal (`xfOpen`)

Centered dialog 600 px; backdrop click or ✕ closes without saving **[Confirmed]** L550–571.

Opened by: "Add expense" (new) · [Dashboard](dashboard.md) "Add an expense" (also switches to the Overview tab) · row click on a manual entry (edit) · "Mark paid" (pay mode) **[Confirmed]**.

| Mode | Title (exact) | Save button (exact) |
|---|---|---|
| New, "Already paid" | "Add expense" | "Save expense" + " · ₹{amount}" when amount > 0 |
| New, "Bill to pay later" | "Add expense" | "Save bill" + " · ₹{amount}" |
| Edit existing | "Expense {EXP-id}" | "Save changes" |
| Existing unpaid bill switched to / opened as paid | "Pay bill · {EXP-id}" | "Mark paid · ₹{amount}" |

Fields (exact labels) — **[Confirmed]**:

| Field | Control | Default (new) | Notes |
|---|---|---|---|
| Paid/due switch | 2-way segment "Already paid" / "Bill to pay later" | "Already paid" | Changes labels below |
| "Category" | chips with colour dot — the 8 non-auto categories | "Mandi & suppliers" | single choice |
| "Paid to / what for" | text, placeholder "e.g. Vashi APMC · vegetables" | empty | required |
| "Amount" | ₹ number | empty | required > 0; stored rounded to 2 decimals |
| "Paid on" / "Bill date" | date | 2026-11-17 | label depends on switch |
| "Due date" | date (amber), only for "Bill to pay later" | 2026-11-24 | required for bills |
| "Paid by" / "Will pay by" | chips "Cash", "UPI", "Bank", "Card" | "Cash" | |
| "Bill / reference no. (optional)" | text, placeholder "Invoice, slip or UPI ref" | empty | trimmed |
| "Note (optional)" | text | empty | trimmed |
| "Bill photo (optional)" | upload tile "Take a photo or upload the bill" / "JPG or PNG · kept with this expense" (file input `accept="image/*"`) | none | see below |

### Validation (exact messages, first failing rule shown)

1. Payee blank → "Enter who was paid or what it was for."
2. Amount not > 0 → "Enter the amount."
3. Date blank → "Pick the date."
4. Bill to pay later without due date → "Pick the due date."
5. Duplicate: another manual expense with the same payee (trimmed, case-insensitive), same amount and same date → "This looks like {EXP-id}, already saved with the same amount and date."

- Errors are shown only after a save attempt, in red above the buttons; typing in a text/date field clears the shown error (category chip and paid/due switch also clear it; mode chips do not) **[Confirmed]**.
- Not validated: due date before bill date, future dates, amount upper limit **[Confirmed]**.

### Save — **[Confirmed]**

- Record written: `{ cat, amt (2 dp), date, payee, mode, ref, note, status: 'Paid' | 'Unpaid', due: null when paid else due date, photo }`.
- New → `addExpense({ ...record, by })` → ID `EXP-` + 4 digits (`counters.exp`; next in sample: EXP-0039), `by` "Anil Shah" (Owner) or "Sunita Rao" (Manager); activity "Expense ₹X · {category}".
- Existing → `updateExpense(id, record)`; activity "Expense {id} updated". Opening an unpaid bill by row click and switching to "Already paid" keeps its bill date as the paid-on date; only "Mark paid" resets it to 2026-11-17.
- Toasts: "Expense ₹X saved · {category}" / "Bill ₹X saved · {category}" / "Expense {id} updated" / "{payee} marked paid · ₹X".

### Delete — owner only, existing entries only — **[Confirmed]**

- Button "Delete" → first tap turns it pink "Tap again to delete" → second tap `deleteExpense(id)`, closes, toast "Expense {id} deleted" (x icon); activity "Expense {id} deleted". No undo.

### Bill photo — **[Confirmed]** (`readPhoto`, L925–931)

- Picking a non-image file → toast "Pick a photo (JPG or PNG)" (alert); nothing attached.
- Image is scaled so its longest side is at most 1100 px, re-encoded as JPEG quality 0.72, stored as a data URL in `expense.photo` (inside the record; no separate file storage in the prototype).
- Attached state: 64 px thumbnail (click → viewer), "Bill photo attached", file name (or "Saved with {EXP-id}" for a saved expense), "View", "Replace" (pick again), "Remove" (red; clears the photo in the form; saved on "Save").
- Camera capture: the input accepts images; whether the device camera opens is browser behaviour — no explicit `capture` attribute **[Confirmed]**.
- Production storage, size limits and retention **[Unknown]**.

### Bill photo viewer (`photoOpen`)

- Full-screen dark overlay (z-index above modals) showing the photo scaled to fit; "Close" button (✕) top-right; clicking anywhere closes **[Confirmed]** L672, L936.
- Opened from the expense form ("View" or thumbnail) **[Confirmed]**. The table thumbnails in "All expenses" are not separate buttons; clicking the row opens the form **[Confirmed]**.

```mermaid
stateDiagram-v2
    [*] --> Paid: Save expense
    [*] --> Unpaid: Save bill to pay later
    Unpaid --> Paid: Mark paid
    Unpaid --> Unpaid: Save changes
    Paid --> Paid: Save changes
    Paid --> Unpaid: Edit and switch to Bill to pay later
    Paid --> [*]: Delete owner only
    Unpaid --> [*]: Delete owner only
```

## Pay advance modal (`afOpen`)

Centered dialog 520 px; opened by "Pay advance" in the page header (`newAdv`) **[Confirmed]**. The employee drawer's "Pay advance" button opens the **same** modal pre-filled with that employee, 2 months, and mode "Cash" when the salary account is "Cash only", else "UPI" (`ep.newAdv`, L1214) **[Confirmed]**; that button is not role-gated, so a Manager can also pay from the drawer. The drawer's own pay form can also book an advance (owner only, no Reason field) — see [Employees & salary](employees-and-salary.md#pay-form-pf2).

- Title "Pay advance"; sub "Booked under Staff advances in expenses and recovered from salary." **[Confirmed]**.

| Field (exact) | Control | Default | Notes |
|---|---|---|---|
| "Employee" | select: "Select employee" + active employees as "{name} · {role}" | none | Choosing an employee whose salary account is "Cash only" switches "Paid by" to Cash |
| Context line | text | — | "Salary ₹X · advance running ₹Y" + " (₹EMI / month)" when an EMI exists |
| "Amount" | ₹ number | empty | |
| "Reason" | text, placeholder "e.g. Medical, school fees" | empty | |
| "Recover from salary over" | chips "1 month", "2 months", "3 months", "4 months", "6 months" | "2 months" | |
| Plan line | text | — | "₹{per} a month deducted from salary · net salary becomes ₹{salary − min(salary, existing EMI + per)}"; before an amount: "Pick how many months to recover it over." |
| "Paid by" | chips "Cash", "UPI", "Bank" | "Cash" | |
| "Reference (optional)" | text, placeholder "UPI ref, voucher no." | empty | default ref "Cash voucher" / "{mode} transfer" |

All **[Confirmed]** L1138–1150.

Validation (exact, first failing, shown after a save attempt) **[Confirmed]**:
1. No employee → "Pick the employee."
2. Amount not > 0 → "Enter the amount."
3. Amount > that employee's monthly salary → "An advance can’t be more than one month’s salary (₹{salary})." (single advance only; an existing balance is not added)
4. Reason blank → "Add a short reason."

Save (button "Pay advance" + " · ₹{amount}") → `paySalary(empId, { month: PAY_MONTH, kind: 'Advance', amt, months, mode, ref, reason })` (store effects in [employees-and-salary.md](employees-and-salary.md#recording-a-payment-paysalary)); closes; toast "Advance ₹{amount} paid to {first name} · ₹{per} / month from salary" **[Confirmed]**. The advance then appears in "Running advances", "Advance history", the expense list (category "Staff advances", by "Payroll", dated 2026-11-17) and the employee's payment history **[Confirmed]**.

Edge: the "net salary becomes" figure is a preview; actual monthly recovery is also capped by the unpaid salary of the month **[Confirmed]**. "Cancel" / backdrop / ✕ discard the form **[Confirmed]**.

## Components & interactions (summary)

| Component | Does | Appears when | Interaction result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Tabs | Switch section | Always (allowed roles) | Section swaps | — | `expTab` | — | — | — |
| "Add expense" | Open new expense form | Always | Modal | — | — | — | — | — |
| "Pay advance" | Open advance modal | Always | Modal | employees | — | — | — | — |
| Budget editor | Set monthly budgets | Owner | Inputs → save | `expBudget` | `expBudget` | none (clamped ≥ 0) | "Monthly budgets saved" | — |
| "Mark paid" | Settle a bill | Unpaid bill rows | Form in pay mode | expense | `status`, `date`, `due` | form rules | "{payee} marked paid · ₹X" | error line |
| Mini-list / "Open" / "See all" | Navigate tabs | Overview | Tab switch | — | `expTab` | — | — | — |
| List filters + search | Narrow list | All expenses | Live | expenses | UI | — | rows | "No expenses match these filters." |
| "Export CSV" | Download filtered rows | All expenses | File download | rows | — | — | "{n} expenses exported" | — |
| Manual row | Edit expense | Lists | Form opens | expense | — | — | — | — |
| Payroll row / advance employee | Show employee | Lists | Opens employee drawer ([Employees & salary](employees-and-salary.md#employee-drawer)) | employee | `emp` (UI) | — | — | — |
| EMI −/+ | Change monthly deduction | Owner, running advance | EMI ±₹500 (clamped) | employee | `emi` | clamp 0…balance | figures update | — |
| Expense form | Create/edit/pay/delete | Modal | see above | expenses | expenses | 5 rules | toasts | error line |
| Pay advance modal | Pay advance | Modal | see above | employees | payments, advance, emi, advReqs | 4 rules | toast | error line |
| Photo viewer | Show bill photo | "View"/thumbnail | Overlay | form photo | — | — | — | — |
