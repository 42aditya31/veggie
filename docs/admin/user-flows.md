# Admin Panel v3 — User Flows

This document follows each Admin user type through the panel: how they enter, the navigation path they take, the actions and decision points on the way, the outcomes and the alternatives. Roles are the three the design defines — Owner ("Anil Shah" in the prototype), Manager ("Sunita Rao") and Cashier — and in the prototype they are reached through the "View the panel as" switch, not through sign-in. Business steps are detailed in [workflows.md](workflows.md); permissions in [roles-permissions.md](roles-permissions.md).

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `ui-refrence/Admin v3.dc.html` line.

## Entry for every role

1. Open the panel → "Sign in to the back office" ("Owner and manager accounts only.") → "Sign in" → Dashboard **[Confirmed]** L638–650.
2. The panel always starts as **Owner**. To act as Manager or Cashier, go to "Staff & roles" → "View the panel as" **[Confirmed]** L679, L899.
3. There is no sign-out; closing the tab ends the prototype session (`sessionStorage`) **[Confirmed absent]**.

```mermaid
flowchart TD
    S["Sign in to the back office"] --> D["Dashboard as Owner"]
    D --> R{"Preview another role"}
    R -- "No" --> O["Owner flows"]
    R -- "Yes" --> SR["Staff and roles: View the panel as"]
    SR --> M["Manager flows: cost and profit hidden"]
    SR --> C["Cashier flows: three pages locked"]
    M --> SR
    C --> SR
```

## 1. Owner

### Entry
Sign in → Dashboard "Good afternoon, Anil", range "Today" **[Confirmed]** L76.

### Navigation path (typical day)
1. **Morning** — Dashboard → attention "Today's cost not entered for {n} products" or quick action "Enter today's costs" → **Prices & stock**: type costs → "Review & save" → "Save & update prices" ([W2](workflows.md#w2-morning-cost-entry-to-live-prices)).
2. Mark loose items "Out" that did not arrive ([W5](workflows.md#w5-mark-a-loose-item-out-or-back-in)).
3. **Stock & wastage** → "Add stock" for deliveries; "Mismatches" for yesterday's overselling ([W6](workflows.md#w6-receive-stock), [W8](workflows.md#w8-oversell-to-mismatch-to-count-and-correct)).
4. **Expenses & advances** → "Add expense" with bill photo for the mandi payment; "Mark paid" on due bills ([W12](workflows.md#w12-record-a-paid-expense), [W13](workflows.md#w13-record-a-bill-to-pay-later-and-mark-it-paid)).
5. **During the day** — **Cashiers & POS**: watch "Live counter activity", assign/sign out/lock counters, reset a forgotten PIN ([W24](workflows.md#w24-assign-a-cashier-to-a-counter)–[W28](workflows.md#w28-reset-a-cashier-pin)); **Customers**: take udhaar payments ([W9](workflows.md#w9-collect-udhaar)).
6. **Payday** — **Employees & salary**: filter "Pending"/"Partial" → open employee → "Pay ₹X" ([W17](workflows.md#w17-pay-salary-with-automatic-advance-recovery)); advances via "Pay advance" ([W18](workflows.md#w18-pay-a-salary-advance)).
7. **Evening** — **Cashiers & POS** "Billing history" filtered "Edited"/"Voided" to review refunds ([W29](workflows.md#w29-audit-bill-edits-across-counters)); **Payments & day close**: count drawer → "Approve day close" ([W11](workflows.md#w11-close-the-day)).
8. **Periodic** — **Products** "Update margins"; **Expenses** "Edit budgets", "Export CSV"; **Reports**; **Settings** GST mode.

### Decision points
- A cost moved more than 50 % → "Big cost change. Check it is not a typo." → back to edit or save.
- Price above MRP → lower the margin ("Price goes above MRP ₹X. Lower the margin.").
- Salary amount: pay all of "left" (status Paid) or part (Partial, note "Part payment · ₹X balance"); extra money must be "Bonus".
- Advance: choose 1/2/3/4/6 months — sets the monthly deduction.
- Day close difference → pick one of four reasons.
- Counter problems → "Sign out" (session only), "Lock" (blocks the counter) or disable the cashier (blocks the person).

### Outcomes
Prices live on POS; stock, expenses, payroll, POS logins and terminals updated; day close shown as closed for the session.

### Alternatives
- Dashboard tiles/attention rows instead of sidebar navigation.
- Pay an advance from the employee drawer or from Expenses.
- Create a POS login while adding an employee, or later via "Create cashier".

## 2. Manager

### Entry
Owner switches to "Manager" (toast "Viewing as Manager · cost and profit hidden"). Production entry (own sign-in mapped to the Manager role) **[Unknown]**.

### Navigation path
- Same sidebar (13 items). Dashboard shows "₹ ••••" for "Est. gross profit", "Salary still to pay", "Stock value at cost"; no salary attention row **[Confirmed]** L1011, L1015, L1046.
- **Prices & stock**: can enter today's costs and save prices; "Edit margins" → toast "Only the owner can change margins".
- **Products**: cost/margin show locks; can edit name, category, unit, MRP, tracking, stock; pricing section says "Only the owner can change cost and margin."
- **Stock & wastage**, **Customers**, **Invoices**, **Payments & day close**, **Reports**, **Settings**: full use.
- **Employees & salary**: list and drawer with masked amounts, "Only the owner can see amounts and pay salaries."; no "Add employee", no "Edit"; drawer "Pay advance" still works.
- **Expenses & advances**: add/edit expenses (entered by "Sunita Rao"), mark paid, pay advances, export CSV; no delete, no budgets edit, no EMI −/+.
- **Cashiers & POS**: full control (no owner checks).

### Decision points
Same as Owner where allowed; blocked actions end in a lock toast or a hidden button.

### Outcomes
Day-to-day operations without visibility of margins, gross profit and salaries on the Employees page (but see contradictions C3–C4 in [roles-permissions.md](roles-permissions.md#contradictions)).

### Alternatives
Switch back to "Owner" from Staff & roles — the prototype does not prevent it **[Confirmed]**.

## 3. Cashier (preview only)

### Entry
Owner switches to "Cashier" (toast "Viewing as Cashier · cost and profit hidden"). Sign-in copy excludes cashiers ("Owner and manager accounts only."); whether a cashier can enter the back office in production **[Unknown]**. Cashiers' real workspace is the POS ([../pos/user-flows.md](../pos/user-flows.md)).

### Navigation path
- Same masking as Manager on Dashboard and Products.
- **Locked** with "No access for this role": Employees & salary, Expenses & advances, Cashiers & POS **[Confirmed]** L1062, L1190.
- **Usable without restriction**: Prices & stock (including saving costs), Stock & wastage, Customers (including receive payment), Invoices, Payments & day close (including approve), Reports, Staff & roles (including switching back to Owner), Settings (including GST) **[Confirmed]**.

### Decision points
None specific; the lock card suggests "Switch the role in Staff & roles to preview Owner or Manager."

### Outcomes
Demonstrates the intended restriction model; the enforced restrictions are narrower than the displayed matrix (see [roles-permissions.md](roles-permissions.md#contradictions)).

## 4. Indirect actors

- **POS cashiers and managers** — their sales, edits and sign-ins appear in Admin (Dashboard counters, bell, "Live counter activity", "Billing history", mismatches) and are controlled from Cashiers & POS ([../admin-pos-integration.md](../admin-pos-integration.md)).
- **Online store customers** — out of scope; v3 shows none of their orders.

## Unknown or not defined

- Real sign-in, role assignment and sign-out **[Unknown]**.
- Whether several Admin users can work at once and how conflicts are handled (prototype: last write wins per commit) **[Unknown]**.
- Notifications outside the panel (e.g. "summary sent to owner") **[Unknown]**.
