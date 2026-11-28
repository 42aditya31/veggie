# Admin Panel v3 — page index

Index of every Admin Panel v3 page document, in sidebar order. The sidebar ("Menu") has 13 items; each item's label is also that page's header title (`pages` list and `titles[s.page]`, `ui-refrence/Admin v3.dc.html` `renderVals()` L1330, L1408, L1411) **[Confirmed]**. The prototype has no URLs: pages are switched with the in-app state `page`, recorded below as the internal page key. Role visibility is what the prototype enforces when a role is previewed with "View the panel as" on [Staff & roles](staff-and-roles.md); the sidebar itself shows all 13 items to every role (L1332).

Shared chrome (login, sidebar, header, bell, toasts, live sync, render merge order): [App shell, login and global chrome](app-shell-and-login.md).

## Pages in sidebar order

| # | Nav label (exact) | Page key | Purpose | Owner | Manager | Cashier (preview) | Doc |
|---|---|---|---|---|---|---|---|
| 1 | Dashboard | `dashboard` | Money in/out for Today / Last 7 days / This month, quick actions, drill-down tiles, "Needs attention", top products, sales by hour | Full | "Est. gross profit", "Salary still to pay", "Stock value at cost" shown as "₹ ••••"; salary attention row hidden | Same as Manager | [dashboard.md](dashboard.md) |
| 2 | Prices & stock | `prices` | Enter today's cost per product; selling prices recalculate from margins and go live on the POS; availability toggle for untracked items | Full | Full except "Edit margins" (toast "Only the owner can change margins") | Same as Manager — not blocked | [prices.md](prices.md) |
| 3 | Products | `products` | Product catalogue, product form, bulk "Update margins" | Full | Cost and margin hidden (lock icons); no margin drawer | Same as Manager | [products.md](products.md) |
| 4 | Stock & wastage | `stock` | Stock levels and "Add stock", wastage log, mismatch count & correct | Full | Full (no checks) | Full (no checks) | [stock.md](stock.md) |
| 5 | Customers | `customers` | Customer list, Udhaar ledger, "Receive payment" | Full | Full (no checks) | Full (no checks) | [customers.md](customers.md) |
| 6 | Invoices | `invoices` | Counter bill list with thermal receipt preview; Reprint and demo actions | Full | Full (no checks) | Full (no checks) | [invoices.md](invoices.md) |
| 7 | Payments & day close | `payments` | Payment-mode totals, cash drawer count, day-close approval, UPI matching | Full | Full ("Reopen · owner only" not enforced) | Full (no checks) | [payments.md](payments.md) |
| 8 | Reports | `reports` | Report hub; "Daily sales", "Payment modes", "Wastage" built, five "next build" cards | Full | Full (no checks) | Full (no checks) | [reports.md](reports.md) |
| 9 | Employees & salary | `employees` | Staff register, monthly salary status, pay salary/advance/bonus, edit employee, add employee (+ POS login) | Full | Amounts masked; no "Add employee", "Edit" or pay button; can still use drawer "Pay advance" | Locked ("No access for this role") | [employees-and-salary.md](employees-and-salary.md) |
| 10 | Expenses & advances | `expenses` | Expense book, bills to pay, budgets, CSV export, staff advances and EMI recovery | Full | No "Edit budgets", no delete, no EMI steppers; can add/edit expenses and pay advances | Locked | [expenses.md](expenses.md) |
| 11 | Cashiers & POS | `terminals` | Live terminals (assign, sign out, lock), cashier logins (create, Reset PIN, enable/disable), billing history across counters | Full | Full (no owner checks) | Locked | [cashiers-and-pos-terminals.md](cashiers-and-pos-terminals.md) |
| 12 | Staff & roles | `staff` | Role preview switch, staff cards (sample), permission matrix | Full | Full (no checks) | Full (can switch back to Owner) | [staff-and-roles.md](staff-and-roles.md) |
| 13 | Settings | `settings` | Shop profile (display), GST mode, number series, UPI ID test QR, setup wizard | Full | Full (no checks; matrix says owner only) | Full (no checks) | [settings.md](settings.md) |

Notes:
- "Cashier (preview)" is the prototype's role switch; the login copy says "Owner and manager accounts only." — whether a cashier can ever sign in to the back office is an open question ([App shell](app-shell-and-login.md#open-questions)).
- Where the permission matrix and the enforced behaviour disagree, see the role model table in [Staff & roles](staff-and-roles.md#role-model).

## Admin pages that act on the POS

| Admin page | What it changes on the POS | POS doc |
|---|---|---|
| [Prices & stock](prices.md), [Products](products.md) | Tile prices, names, availability; new prices flash on the POS | [Billing](../../pos/pages/billing.md) |
| [Stock & wastage](stock.md) | Stock shown on tiles; oversell warning | [Billing](../../pos/pages/billing.md), [Weight entry](../../pos/pages/weight-entry.md) |
| [Cashiers & POS](cashiers-and-pos-terminals.md) | Lock / sign out / reassign / disable end the POS session; counters and cashiers listed at sign-in; PINs | [Sign in to a counter](../../pos/pages/sign-in-to-a-counter.md), [Cashier menu](../../pos/pages/cashier-menu.md), [Counter devices](../../pos/pages/counter-devices.md) |
| [Employees & salary](employees-and-salary.md) | "Add employee" can create a POS login; making an employee inactive disables it | [Sign in to a counter](../../pos/pages/sign-in-to-a-counter.md) |
| [Invoices](invoices.md), [Cashiers & POS](cashiers-and-pos-terminals.md) (Billing history) | Read-only views of bills and edits made on the POS | [Bill history](../../pos/pages/bill-history.md) |

## Not part of v3

These exist in the design file's logic or state but have **no markup and no sidebar item** in Admin v3, so they are not documented as pages **[Confirmed]**:

- **Online orders board** (page key `orders`). Leftovers: component prop `page` accepts `'orders'` (L676, L693); state `drawer`, `view: 'board'`, `rejecting`, `notified`, `badge` (L678); `open(id)` → `VP.markSeen` (L719); `renderVals()` builds board columns, a table, an order drawer, reject reasons, "Notify on WhatsApp" and a "Simulate order" action (L1356–1390, L1418–1424) that no template binding uses. Consequences in v3: the nav badge (`k === 'orders'`) never shows because there is no `orders` item (L1332); the older Dashboard attention row "{n} new online order(s) waiting" is overridden by `v4()` and never appears; the bell hides `order`/`status` events (L1415); [Customers](customers.md) and [Invoices](invoices.md) read an empty list instead of online orders; Dashboard "online" sales are fixed at 0 (L702). Opening the panel with `page: 'orders'` shows an empty main area with a blank title.
- **Online store settings** (page key `store`). Leftovers: flag `pgStore` (L736); state `storeTab`, `daysOff`, `pins` (400053 Andheri West, 400058 Andheri East, 400061 Versova), `fees` {fee 30, free 499, min 199, cod 2000}, `banOff`, `minVer` "1.0.0", `force`, push message "Alphonso season starts today", `aud`, `policy` (L683–684); `renderVals()` "Store open" / "Store paused" pill with `togglePause` → `VP.setPaused` (L1413) — not bound in the template.
- **Older price editor** in `renderVals()` (direct price edits, `setPrices`, toast "… live on POS and app", L1392–1406, L1428) — overridden by `v4()`'s cost-entry grid ([Prices & stock](prices.md)).
- The online store itself (customer app) is out of scope for this documentation; Admin v3 only keeps its data fields (online price/margin, `online`, `buffer`, reservations) without any UI.

Placeholders that **are** rendered but do nothing beyond a toast are documented on their pages: global search and "Delete product" and "Add staff" ("Demo only"), "Add product" save ("Demo only: new product not added"), five report cards ("… next build"), Invoices PDF / WhatsApp / Return / Cancel.
