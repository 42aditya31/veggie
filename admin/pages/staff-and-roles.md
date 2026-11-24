# Staff & roles

The Staff & roles page (internal page key `staff`) shows who works in the back office and at the counters, and the permission matrix for the three roles Owner, Manager and Cashier. It also hosts the prototype's role switcher, "View the panel as", which changes the role the whole Admin panel is rendered for — this is how every role-dependent behaviour in the Admin design (locks, hidden amounts, "No access for this role" screens) is previewed. Employee records, salaries, cashiers and POS terminals are managed on the separate pages [Employees & salary](employees-and-salary.md) and [Cashiers & POS](cashiers-and-pos-terminals.md); shop configuration is on [Settings](settings.md).

Source: Admin v3 template L292–301 (page), L303–305 (lock screen used by other pages); logic `more()` L897–903 (`roleTabs`, `roleNote`, `staff`, `matrix`), L731–732 (`owner`, `roleLabel`); `renderVals()` L1330 (nav), L1411 (`pageTitle`), L1416 (`demoToast`); state `role: 'Owner'` (L679).

Related pages: [App shell](app-shell-and-login.md) (role label, nav) · [Employees & salary](employees-and-salary.md) · [Cashiers & POS](cashiers-and-pos-terminals.md) · [Expenses & advances](expenses.md) · [Settings](settings.md) · POS: [Sign in to a counter](../../pos/pages/sign-in-to-a-counter.md), [Bill history](../../pos/pages/bill-history.md) (PIN approvals named in the matrix).

> **Page label [Confirmed].** Sidebar label and header title **"Staff & roles"** (`['staff', 'Staff & roles', 'user']`) — `renderVals()` L1330, L1408, L1411; the lock-screen copy "Switch the role in Staff & roles to preview Owner or Manager." (L1062, L1191) uses the same name.

## Page summary

| Item | Detail |
|---|---|
| Page name | "Staff & roles" **[Confirmed]** L1330, L1411; internal page key `staff`, flag `pgStaff` **[Confirmed]** |
| Purpose | See staff at a glance, see what each role may do, and (prototype) switch the role the panel is viewed as **[Confirmed]** |
| Route | Unspecified; internal page key `staff` **[Confirmed]** |
| Layout | Top bar: "View the panel as" + 3-way segmented switch + role note + "Add staff" button; row of 4 staff cards; permission matrix table **[Confirmed]** |
| Sections | Role switcher bar · Staff cards · Permission matrix **[Confirmed]** |
| Components | Segmented control (Owner / Manager / Cashier), "Add staff" button, staff cards, permission table **[Confirmed]** |
| Actions | Choose role; "Add staff" **[Confirmed]** |
| Inputs | None **[Confirmed]** |
| Filters / Search | None **[Confirmed]** |
| States | Role note text varies; Empty/loading/error: Not shown in design **[Confirmed]** |
| Validation | None **[Confirmed]** |
| Business rules | See [Role model](#role-model) |
| Dependencies | Component state `role`; nothing read from the store (staff cards are hard-coded) **[Confirmed]** |

## Role switcher — "View the panel as"

- Options (exact): "Owner", "Manager", "Cashier". Default "Owner" **[Confirmed]**.
- On click: `state.role` changes, toast "Viewing as {role}" + for Manager/Cashier " · cost and profit hidden" (info icon), e.g. "Viewing as Manager · cost and profit hidden" **[Confirmed]**.
- Role note next to the switch: Owner → "Sees everything"; others → "Cost & profit hidden, shown as a lock" **[Confirmed]**.
- The sidebar footer shows "Anil Shah" with the current role as subtitle (`roleLabel`) **[Confirmed]** (L59, L732).
- The role is component state only: not saved, resets to Owner on reload, not tied to the logged-in user **[Confirmed]**. This is a **prototype preview mechanism**; how a real user's role is determined (login identity, role assignment) is **[Unknown]**. The login screen says "Owner and manager accounts only." ([App shell](app-shell-and-login.md)) **[Confirmed]**, which conflicts with a Cashier view of the Admin — see open questions.

## "Add staff" button

- Calls `demoToast` → toast **"Demo only"** (info icon); nothing else happens **[Confirmed]** L294, L1416. The working "add" flows are elsewhere: "Add employee" on [Employees & salary](employees-and-salary.md#add-employee-modal) (owner only; can also create a POS login with a generated PIN) and "Create cashier" on [Cashiers & POS](cashiers-and-pos-terminals.md#create-cashier-modal) (Owner or Manager). The staff cards on this page are hard-coded and do not show people added there.

## Staff cards

Four hard-coded cards (sample data; not read from `employees` or `cashiers`) **[Confirmed]**:

| Name | Role line | Mobile | Status (dot) |
|---|---|---|---|
| Anil Shah | Owner | +91 98200 12345 | "Online now" (green) |
| Sunita | Manager | +91 98200 22331 | "12 min ago" (grey) |
| Ramesh | Cashier · Counter 1 | +91 98200 44512 | "Billing now" (green) |
| Pooja | Cashier | +91 98200 66710 | "Yesterday" (grey) |

Each card: initials avatar, status dot + text, name, role, mobile, "PIN ••••" **[Confirmed]**. Cards are not clickable **[Confirmed]**. Note: Anil Shah (Owner) is not an Employee record (`employees` has no owner) **[Confirmed]**.

## Permission matrix

Columns (exact): "Permission", "Owner", "Manager", "Cashier" **[Confirmed]**. Cell types: ✓ (green check), "—" (not allowed), lock icon + text (restricted) **[Confirmed]**.

| Permission (exact) | Owner | Manager | Cashier |
|---|---|---|---|
| Bill at the counter | ✓ | ✓ | ✓ |
| Discount up to 5% or ₹50 | ✓ | ✓ | ✓ |
| Bigger discounts | ✓ | ✓ | Lock "PIN" |
| Cancel or return a bill | ✓ | ✓ | Lock "PIN" |
| Edit a completed bill | ✓ | ✓ | Lock "own · PIN" |
| Cashiers & POS terminals | ✓ | ✓ | — |
| Employees & salary | ✓ | Lock "view" | — |
| Change prices | ✓ | ✓ | — |
| See cost & profit | ✓ | — | — |
| Stock & wastage | ✓ | ✓ | Lock "view" |
| Approve day close | ✓ | Lock "reopen" | — |
| Staff & settings | ✓ | — | — |

Source L903. The data defines a 4th value per row that is cut off by `cells.slice(0, 3)` (all "—") **[Confirmed]**; its meaning (e.g. a further role) is **[Unknown]**.

## Role model

What the matrix states vs what the prototype logic enforces across the Admin pages. General rule **[Confirmed]**: the sidebar shows all 13 items to every role (L1330–1332); only three pages lock out the Cashier (Expenses & advances, Employees & salary, Cashiers & POS); every other check is Owner vs non-owner (Manager and Cashier behave the same).

| Rule | Matrix says | Enforced in available code | Evidence |
|---|---|---|---|
| Cashier opens Expenses | (no Expenses row in the matrix) | Blocked: lock screen "Cashier accounts can’t open shop expenses and staff advances. …" | **[Confirmed]** L1062–1063 |
| Cashier opens Employees & salary | — | Blocked: "Cashier accounts can’t open employee and salary records. …" | **[Confirmed]** L1190–1192 |
| Cashier opens Cashiers & POS (matrix row "Cashiers & POS terminals") | — | Blocked: "Cashier accounts can’t open cashier and terminal management. …" | **[Confirmed]** L1190–1192 |
| Manager on Employees & salary | Lock: view | Amounts masked "₹ ••••"; "Add employee", drawer "Edit" and the drawer pay button hidden; drawer shows "Only the owner can see amounts and pay salaries." — but the drawer's "Pay advance" opens the Pay advance modal (salary shown in clear) and the Manager can pay | **[Confirmed]** L1187, L1200, L1214–1219 ([employees-and-salary.md](employees-and-salary.md#access-by-role)) |
| Manager on Cashiers & POS | ✓ | Full control: create cashier, Reset PIN (incl. a Manager's approval PIN), disable, lock/unlock, sign out, assign, add terminal — no owner check | **[Confirmed]** L1263–1319 ([cashiers-and-pos-terminals.md](cashiers-and-pos-terminals.md#access-by-role)) |
| Change prices | Owner ✓, Manager ✓, Cashier — | Not enforced: any role, including a Cashier preview, can enter costs and save prices on Prices & stock; only "Edit margins" and cost/margin fields on Products are owner-only | **[Confirmed]** ([prices.md](prices.md#owner-vs-non-owner)) |
| See cost & profit | Owner only | Partly enforced: masked on Dashboard and Products; "Last cost" and "Margin" are visible to all roles on Prices & stock; "Stock value at cost" KPI on Stock & wastage is not masked | **[Confirmed]** |
| Stock & wastage | Cashier lock "view" | Not enforced: a Cashier preview can add stock, record wastage and correct counts | **[Confirmed]** ([stock.md](stock.md)) |
| Approve / reopen day close | Owner ✓; Manager Lock: reopen | Not enforced: any role can approve and press "Reopen · owner only" | **[Confirmed]** ([payments.md](payments.md)) |
| Staff & settings owner-only | Owner only | Not enforced: both pages open for every role (a Cashier preview can even switch itself back to Owner here) | **[Confirmed]** |
| Edit/delete expenses, budgets | (not in matrix) | Delete expense and "Edit budgets" owner-only; Manager can add/edit expenses and pay advances | **[Confirmed]** ([expenses.md](expenses.md)) |
| Advance EMI change | (not in matrix) | Owner only (`canStep: owner`) | **[Confirmed]** |
| Cancel/return/edit bill PIN | Lock: PIN | Enforced on POS (manager/owner PIN, `editLimit` ₹500); Admin "Cancel" only toasts "Needs manager PIN · number kept as cancelled" | **[Confirmed]** POS v3 L306–313; Admin L838 |

### Lock screen ("No access for this role")

Shared component (L303–305), shown when `lockOpen` is true **[Confirmed]**:
- Lock icon, title "No access for this role", body `lockText` **[Confirmed]**.
- Set for Cashier on `expenses` (v3) and on `employees` / `terminals` (v2) **[Confirmed]**.
- Not rendered inside `pgStaff`; it is page-level and replaces the page content (the page body is gated by `expAllowed` / `empAllowed` / `posAllowed`) **[Confirmed]**.
- Merge order **[Confirmed]**: `renderVals()` returns `{...more(), ...v2(), ...v3(), …, ...v4()}` (L1410, L1430). `v2()` always sets `lockOpen` (true on `employees`/`terminals` for Cashier, otherwise false); `v3()` sets `lockOpen: true` only on `expenses` for Cashier and otherwise leaves the key out. Because `v3()` is spread after `v2()`, the Expenses lock card shows correctly; no page shows a blank body.

## Components & interactions

| Component | Does | Appears when | Interaction result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Role segmented control | Switch previewed role | Always on this page | Thumb slides; whole panel re-renders for role; toast | `state.role` | `state.role` | — | Toast "Viewing as …" | — |
| "Add staff" | Placeholder | Always | Toast "Demo only" **[Confirmed]** L1416 | — | — | — | — | — |
| Staff card | Display | Always | None | hard-coded | — | — | — | — |
| Permission matrix | Display | Always | None | hard-coded | — | — | — | — |

All **[Confirmed]** except where marked.
