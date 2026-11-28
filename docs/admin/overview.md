# Admin Panel v3 — Overview

The Admin Panel v3 is the back office of Veggie Point, a single neighbourhood vegetable and grocery shop in Andheri, Mumbai (prices in ₹). The owner and manager use it to set each day's prices from purchase costs, manage products and stock, collect udhaar (store credit), check bills and close the day, pay staff and advances, record expenses, and control the POS counters and cashier logins. This overview explains what the panel is for, who uses it, what it is responsible for, how it relates to POS and to the out-of-scope online store, and how its 13 pages are organised. It is written from `ui-refrence/Admin v3.dc.html` and the shared prototype store `ui-refrence/vp-store-v2.js`.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = Admin design line, `S` = store line.

## What the Admin Panel is

- A desktop web back office with a fixed left sidebar ("Menu"), a header (page title, search, notification bell) and one main area **[Confirmed]** L50–72.
- 13 pages, all visible to every role; three are locked for the Cashier preview **[Confirmed]** L1330–1332.
- Live: figures update as POS counters bill, because Admin and POS share one store (prototype: `localStorage` + BroadcastChannel) **[Confirmed]** L705–718, S205–222.
- A high-fidelity clickable prototype: sign-in checks nothing, "today" is fixed at Tue 17-11-2026, the pay month is "Oct 2026", and several features are placeholders (toasts only). These are prototype mechanics, not product requirements.

## Business problems it solves

| Problem at a vegetable shop | How the panel addresses it | Page |
|---|---|---|
| Mandi purchase costs change every morning; prices must follow | Type today's cost per product; selling price = cost + the product's margin, live on POS immediately | Prices & stock |
| Margins drift and are set ad hoc | Owner-only margin editor by category | Products |
| Loose items run out without stock tracking | One-tap "In stock"/"Out" for untracked items | Prices & stock |
| Spoilage and miscounts | Wastage log at cost; mismatch list when POS sold more than recorded | Stock & wastage |
| Regular customers buy on credit (udhaar) | Udhaar balances, ledger, receive payment with receipt number | Customers |
| Disputes about bills and edits at the counter | Receipt preview with revision/credit-note notes; cross-counter billing history with edit log | Invoices, Cashiers & POS |
| Cash drawer differences | Denomination count, expected vs counted, reason required | Payments & day close |
| Staff salaries, part payments and advances | Monthly status per employee, automatic advance recovery from salary | Employees & salary, Expenses & advances |
| Untracked shop spending and unpaid supplier bills | Expense book with bill photos, bills to pay later, budgets, CSV export | Expenses & advances |
| Several counters and cashiers | Terminals, cashier PIN logins, remote sign-out, lock, disable | Cashiers & POS |
| Knowing where the day stands | Dashboard: sales, expenses, net cash, gross profit estimate, to-do list | Dashboard |

## Intended users

| User | In the design | Typical use |
|---|---|---|
| Owner | "Anil Shah" (sidebar footer, greeting "Good afternoon, Anil", approver on day close and advances) **[Confirmed]** L59, L76, L856 | Everything; sole holder of margins, product pricing, payroll payments, employee changes, budgets, expense deletion |
| Manager | "Sunita" / "Sunita Rao" (staff card, expenses entered by a non-owner, Manager cashier CSH-004) **[Confirmed]** L901, L1170, S108 | Daily operations with cost, profit and salary figures hidden; full POS administration |
| Cashier | Preview role only; sign-in copy says "Owner and manager accounts only." **[Confirmed]** L642, L898 | Not an intended Admin user in production **[Inferred]**; works on POS |

Role is a prototype preview switch on "Staff & roles", not derived from sign-in; see [roles-permissions.md](roles-permissions.md).

## Main responsibilities

1. **Pricing** — daily cost entry, margins, MRP checks; prices pushed to POS **[Confirmed]**.
2. **Catalogue** — edit product details and stock tracking (create/delete are placeholders) **[Confirmed]**.
3. **Stock** — receive stock, record wastage, correct counts after POS oversells **[Confirmed]**.
4. **Customers and udhaar** — directory, ledger, receive payments (`VP-P-2627-…`) **[Confirmed]**.
5. **Bills** — read-only view of POS bills, edits, credit notes; reprint preview **[Confirmed]**.
6. **Cash** — payment-mode totals, day-close count (not saved), UPI matching (manual) **[Confirmed]**.
7. **Reporting** — dashboard and three built reports **[Confirmed]**.
8. **People and payroll** — employees (`EMP-NNN`), salary payments (`SAL-NNNNN`), advances (`ADV-NNN`) with recovery **[Confirmed]**.
9. **Expenses** — `EXP-NNNN` entries, bills to pay, budgets, CSV **[Confirmed]**.
10. **POS administration** — terminals (`POS-NN`, "Counter N"), cashiers (`CSH-NNN`, 4-digit PIN), sessions, locks **[Confirmed]**.
11. **Settings** — GST mode (receipt title), number series display, setup wizard (placeholder) **[Confirmed]**.

## Relationship with POS

POS v3 ([../pos/README.md](../pos/README.md)) is the counter billing app. Admin configures what POS sells and who may use it; POS produces the bills and sales Admin reports on. Full contract: [../admin-pos-integration.md](../admin-pos-integration.md).

| Direction | Data | Admin handler → POS effect |
|---|---|---|
| Admin → POS | Product price, cost-driven re-pricing | `savePrices` → `setDailyCosts`; `saveMg` → `setMargins`; `savePf` → `updateProduct` → tile price changes and flashes |
| Admin → POS | Loose-item availability | `r.toggle` (price row) → `toggleAvail` → tile "OUT" |
| Admin → POS | Stock | `saveAs` → `addStock`; `wSave` → `addWastage`; `m.correct` → `correctStock` → tile stock label, oversell warning |
| Admin → POS | Cashier logins | `saveAc` → `addCashier`; `saveAe` → `addEmployee` + `addCashier`; `r.resetPin`, `r.toggle` (cashier row) → `updateCashier`; `saveEmpEdit` (inactive) → `updateCashier` → sign-in grid, forced sign-out |
| Admin → POS | Terminals | `saveAt` → `addTerminal`; `t.onAssign`, `t.toggleLock` → `updateTerminal`; `t.signOut` → `posSignOut` → sign-in list, lock, forced sign-out |
| Admin → POS | Udhaar balance | `cd.recvAct` → `receivePayment` → POS lookup "Udhaar ₹X" |
| POS → Admin | Bills, edits, credit notes | `posSale`, `editBill` → Invoices, Billing history, Dashboard |
| POS → Admin | Sales totals | `sales`, `hourly` → Dashboard, Payments, Reports |
| POS → Admin | Mismatch flag | `posSale` → Stock "Mismatches", Dashboard attention |
| POS → Admin | Customers | `saveCustomer` → Customers |
| POS → Admin | Sign-in/out events | `posSignIn`, `posSignOut` → Terminal cards, "Live counter activity", bell |

Not connected in v3: `settings.gst` (POS ignores it), `settings.mgrPin` and `settings.editLimit` (POS reads them, Admin cannot edit them), day close (no POS shift data) **[Confirmed]**.

## Relationship with the online store (customer app — out of scope)

The store still contains online orders, online invoices (`VP-O-2627-…`), online prices/margins, product visibility, buffers and reservations, and Admin keeps recalculating online prices whenever costs or margins change. Admin v3, however, has **no Orders page and no Online Store page**; online data is wired to empty lists, Dashboard online sales are 0, and the bell hides online events **[Confirmed]** L702, L803, L822, L1415. Online-store behaviour is out of scope for this documentation.

## Product structure

```mermaid
flowchart TD
    APP["Admin Panel v3"] --> SHELL["App shell: sign-in, sidebar, header search, Activity bell, toasts"]
    APP --> OPS["Daily operations"]
    APP --> MONEY["Money"]
    APP --> PEOPLE["People and counters"]
    APP --> CONF["Configuration"]
    OPS --> P1["Dashboard"]
    OPS --> P2["Prices and stock"]
    OPS --> P3["Products"]
    OPS --> P4["Stock and wastage"]
    OPS --> P5["Customers"]
    MONEY --> P6["Invoices"]
    MONEY --> P7["Payments and day close"]
    MONEY --> P8["Reports"]
    MONEY --> P10["Expenses and advances"]
    PEOPLE --> P9["Employees and salary"]
    PEOPLE --> P11["Cashiers and POS"]
    PEOPLE --> P12["Staff and roles"]
    CONF --> P13["Settings"]
```

Sidebar order (exact labels, internal page key): 1 "Dashboard" (`dashboard`) · 2 "Prices & stock" (`prices`) · 3 "Products" (`products`) · 4 "Stock & wastage" (`stock`) · 5 "Customers" (`customers`) · 6 "Invoices" (`invoices`) · 7 "Payments & day close" (`payments`) · 8 "Reports" (`reports`) · 9 "Employees & salary" (`employees`) · 10 "Expenses & advances" (`expenses`) · 11 "Cashiers & POS" (`terminals`) · 12 "Staff & roles" (`staff`) · 13 "Settings" (`settings`) **[Confirmed]** L1330. The grouping in the diagram is editorial; the sidebar itself is a flat list. The prototype has no URLs — routes are **[Unknown]**.

## Prototype mechanics (not product requirements)

- `sessionStorage['vp-admin-auth']` sign-in flag; role preview switch; role resets to Owner on reload.
- Shared store in `localStorage['vp-proto-v1']`, BroadcastChannel sync, 40-event feed, revision counter.
- Fixed dates (17-11-2026, Oct 2026 pay month, due ≤ 2026-11-20), hard-coded history arrays (Dashboard, Reports), sample customers' bill history, staff cards, UPI references, day-close expected cash ₹20,530.
- Hard-coded actor names ("Anil Shah", "Sunita Rao", "Counter 1 · Ramesh").
- Unrendered logic for an online orders board, online-store settings and an older price editor.
