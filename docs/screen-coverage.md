# Screen Coverage Audit

This audit lists every screen, overlay and visible state found in **Admin Panel v3** and **POS v3**, with the document that covers each. It is the completeness check for the documentation set. A screen only counts as documented if its doc covers its purpose, components, interactions and states, not just its name.

**Result:** Admin, 49 screens and states identified, 49 documented and verified. POS, 26 identified, 26 documented and verified. **0 gaps.**

Back to [documentation home](README.md) · [Admin pages index](admin/pages/README.md) · [POS screens index](pos/pages/README.md)

## How each column was established

| Column | Method |
|---|---|
| **Documented** | The doc file exists and holds a dedicated section for the screen. |
| **Components Covered** | The page doc includes the required page table (Layout, Sections, Components, Actions, Inputs, Filters, Search, States, Validation, Business Rules, Dependencies). Each modal, drawer, form, table, tab, chip filter and toggle is described in a "Components & interactions" section. |
| **Interactions Covered** | Every button and handler on the screen is traced to the design logic, with its result, the store call, the toast and the validation messages. The page-doc authors did this per screen. For Admin, it was then redone against the **complete** 1,436-line file (see the note below). |
| **Verified** | **Automated cross-check**, rerun at the end: for each row, one or more exact UI labels or validation messages must appear **both** in the doc **and** in the design source (`ui-refrence/Admin v3.dc.html`, `ui-refrence/POS v3.dc.html` or `ui-refrence/vp-store-v2.js`). Rows also had manual spot-checks; for example, every handler on "Cashiers & POS" was re-read against Admin L1273–1318. |

> **Note on the Admin source.** The first copy of `Admin v3.dc.html` read from claude.ai/design was cut off at 256 KiB (line 1202 of 1436), because that is the read limit. The full file was then exported into `ui-refrence/`. Every Admin page doc was re-checked against the complete file, and no "source truncated" markers remain.

## Admin Panel v3

| # | Area | Screen / state | Doc | Documented | Components Covered | Interactions Covered | Verified |
|---|---|---|---|---|---|---|---|
| 1 | App shell | Login — "Sign in to the back office" form | [app-shell-and-login.md](admin/pages/app-shell-and-login.md) | Yes | Yes | Yes | Yes |
| 2 | App shell | Login — welcome intro animation | [app-shell-and-login.md](admin/pages/app-shell-and-login.md) | Yes | Yes | Yes | Yes |
| 3 | App shell | Sidebar "Menu" — 13 nav items + user footer | [app-shell-and-login.md](admin/pages/app-shell-and-login.md) | Yes | Yes | Yes | Yes |
| 4 | App shell | Header — page title, global search, "Store open" pill, bell | [app-shell-and-login.md](admin/pages/app-shell-and-login.md) | Yes | Yes | Yes | Yes |
| 5 | App shell | Bell panel — "Activity" | [app-shell-and-login.md](admin/pages/app-shell-and-login.md) | Yes | Yes | Yes | Yes |
| 6 | App shell | Toast | [app-shell-and-login.md](admin/pages/app-shell-and-login.md) | Yes | Yes | Yes | Yes |
| 7 | Dashboard | Dashboard (range chips, KPIs, Needs attention, Payment split, Top products today, Sales by hour) | [dashboard.md](admin/pages/dashboard.md) | Yes | Yes | Yes | Yes |
| 8 | Prices & stock | Prices & stock grid (cost entry, category chips, sticky bar) | [prices.md](admin/pages/prices.md) | Yes | Yes | Yes | Yes |
| 9 | Prices & stock | Price review modal | [prices.md](admin/pages/prices.md) | Yes | Yes | Yes | Yes |
| 10 | Products | Products list (filters "All" / "Out of stock" / "Not tracked") | [products.md](admin/pages/products.md) | Yes | Yes | Yes | Yes |
| 11 | Products | Product form drawer — "Edit product" / "New product" | [products.md](admin/pages/products.md) | Yes | Yes | Yes | Yes |
| 12 | Products | "Update margins" drawer | [products.md](admin/pages/products.md) | Yes | Yes | Yes | Yes |
| 13 | Stock & wastage | Stock — Overview tab | [stock.md](admin/pages/stock.md) | Yes | Yes | Yes | Yes |
| 14 | Stock & wastage | "Add stock" modal | [stock.md](admin/pages/stock.md) | Yes | Yes | Yes | Yes |
| 15 | Stock & wastage | Stock — Wastage tab ("Record wastage") | [stock.md](admin/pages/stock.md) | Yes | Yes | Yes | Yes |
| 16 | Stock & wastage | Stock — Mismatches tab (+ empty "All counts match") | [stock.md](admin/pages/stock.md) | Yes | Yes | Yes | Yes |
| 17 | Customers | Customers list | [customers.md](admin/pages/customers.md) | Yes | Yes | Yes | Yes |
| 18 | Customers | Customer drawer (ledger, "Receive payment") | [customers.md](admin/pages/customers.md) | Yes | Yes | Yes | Yes |
| 19 | Invoices | Invoices — list + receipt preview | [invoices.md](admin/pages/invoices.md) | Yes | Yes | Yes | Yes |
| 20 | Invoices | Invoices — "DUPLICATE" reprint state | [invoices.md](admin/pages/invoices.md) | Yes | Yes | Yes | Yes |
| 21 | Payments & day close | Cash drawer count / Expected vs counted / UPI received today | [payments.md](admin/pages/payments.md) | Yes | Yes | Yes | Yes |
| 22 | Payments & day close | Difference reason (required) state | [payments.md](admin/pages/payments.md) | Yes | Yes | Yes | Yes |
| 23 | Payments & day close | Day closed banner | [payments.md](admin/pages/payments.md) | Yes | Yes | Yes | Yes |
| 24 | Reports | Reports hub (8 cards) | [reports.md](admin/pages/reports.md) | Yes | Yes | Yes | Yes |
| 25 | Reports | Report — "Daily sales" | [reports.md](admin/pages/reports.md) | Yes | Yes | Yes | Yes |
| 26 | Reports | Report — "Payment modes" | [reports.md](admin/pages/reports.md) | Yes | Yes | Yes | Yes |
| 27 | Reports | Report — "Wastage" | [reports.md](admin/pages/reports.md) | Yes | Yes | Yes | Yes |
| 28 | Reports | Unbuilt report cards (toast "… : next build") — Placeholder | [reports.md](admin/pages/reports.md) | Yes | Yes | Yes | Yes |
| 29 | Employees & salary | Employees list | [employees-and-salary.md](admin/pages/employees-and-salary.md) | Yes | Yes | Yes | Yes |
| 30 | Employees & salary | Employee drawer (stats, salary card, payment history) | [employees-and-salary.md](admin/pages/employees-and-salary.md) | Yes | Yes | Yes | Yes |
| 31 | Employees & salary | Pay form (Salary / Advance / Bonus) | [employees-and-salary.md](admin/pages/employees-and-salary.md) | Yes | Yes | Yes | Yes |
| 32 | Employees & salary | "Edit details" form | [employees-and-salary.md](admin/pages/employees-and-salary.md) | Yes | Yes | Yes | Yes |
| 33 | Employees & salary | "Add employee" modal (optional POS login) | [employees-and-salary.md](admin/pages/employees-and-salary.md) | Yes | Yes | Yes | Yes |
| 34 | Expenses & advances | Expenses — "Overview" (budgets) | [expenses.md](admin/pages/expenses.md) | Yes | Yes | Yes | Yes |
| 35 | Expenses & advances | Expenses — "All expenses" | [expenses.md](admin/pages/expenses.md) | Yes | Yes | Yes | Yes |
| 36 | Expenses & advances | Expenses — "Staff advances" | [expenses.md](admin/pages/expenses.md) | Yes | Yes | Yes | Yes |
| 37 | Expenses & advances | Expense form ("Add expense" / edit / "Pay bill") | [expenses.md](admin/pages/expenses.md) | Yes | Yes | Yes | Yes |
| 38 | Expenses & advances | "Pay advance" modal | [expenses.md](admin/pages/expenses.md) | Yes | Yes | Yes | Yes |
| 39 | Expenses & advances | Bill photo viewer | [expenses.md](admin/pages/expenses.md) | Yes | Yes | Yes | Yes |
| 40 | Cashiers & POS | "Live terminals" tab (Billing / Idle / Offline / Locked; assign, Lock, Sign out) | [cashiers-and-pos-terminals.md](admin/pages/cashiers-and-pos-terminals.md) | Yes | Yes | Yes | Yes |
| 41 | Cashiers & POS | "Live counter activity" feed | [cashiers-and-pos-terminals.md](admin/pages/cashiers-and-pos-terminals.md) | Yes | Yes | Yes | Yes |
| 42 | Cashiers & POS | "Cashiers" tab (Reset PIN, Active toggle) | [cashiers-and-pos-terminals.md](admin/pages/cashiers-and-pos-terminals.md) | Yes | Yes | Yes | Yes |
| 43 | Cashiers & POS | "Billing history" tab | [cashiers-and-pos-terminals.md](admin/pages/cashiers-and-pos-terminals.md) | Yes | Yes | Yes | Yes |
| 44 | Cashiers & POS | "Create cashier" modal | [cashiers-and-pos-terminals.md](admin/pages/cashiers-and-pos-terminals.md) | Yes | Yes | Yes | Yes |
| 45 | Cashiers & POS | "Add POS terminal" modal | [cashiers-and-pos-terminals.md](admin/pages/cashiers-and-pos-terminals.md) | Yes | Yes | Yes | Yes |
| 46 | Staff & roles | Staff & roles (role "Viewing as" switch, staff cards, permission matrix) | [staff-and-roles.md](admin/pages/staff-and-roles.md) | Yes | Yes | Yes | Yes |
| 47 | Staff & roles | Lock card "No access for this role" (shown on 3 pages) | [staff-and-roles.md](admin/pages/staff-and-roles.md) | Yes | Yes | Yes | Yes |
| 48 | Settings | Settings (shop profile, UPI ID, GST) | [settings.md](admin/pages/settings.md) | Yes | Yes | Yes | Yes |
| 49 | Settings | Setup wizard (6 steps + "You're ready to bill!") | [settings.md](admin/pages/settings.md) | Yes | Yes | Yes | Yes |

### Present in Admin v3 code but not rendered (not part of v3)

| Item | Evidence | Treatment |
|---|---|---|
| Online orders board, order drawer, "Notify on WhatsApp", reject reasons | Logic in `renderVals()` (Admin L1322–1425) feeds bindings that no template markup uses. There is no `orders` sidebar item, so the nav badge never shows. | Documented as legacy, non-rendered state in [admin/pages/README.md](admin/pages/README.md). Not a v3 screen. |
| Online-store settings page (`page: 'store'` with delivery areas, fees, push message, app version) | State in Admin L683; `pgStore` computed at L736 but no markup | Same as above. |
| Older price editor and dashboard values in `renderVals()` | Overridden by `v4()` in the render merge (`more`, then `v2`, then `v3`, then `renderVals`, then `v4`) | Noted in [dashboard.md](admin/pages/dashboard.md) and [prices.md](admin/pages/prices.md). |

## POS v3

| # | Area | Screen / state | Doc | Documented | Components Covered | Interactions Covered | Verified |
|---|---|---|---|---|---|---|---|
| 1 | Sign-in | Sign-in screen "Sign in to a counter" | [sign-in-to-a-counter.md](pos/pages/sign-in-to-a-counter.md) | Yes | Yes | Yes | Yes |
| 2 | Sign-in | Forced sign-out message pill | [sign-in-to-a-counter.md](pos/pages/sign-in-to-a-counter.md) | Yes | Yes | Yes | Yes |
| 3 | Sign-in | Takeover note (signing in ends another session) | [sign-in-to-a-counter.md](pos/pages/sign-in-to-a-counter.md) | Yes | Yes | Yes | Yes |
| 4 | Billing | Billing screen — top bar, category tabs, product tiles, cart | [billing.md](pos/pages/billing.md) | Yes | Yes | Yes | Yes |
| 5 | Billing | Empty cart state | [billing.md](pos/pages/billing.md) | Yes | Yes | Yes | Yes |
| 6 | Billing | No search match state | [billing.md](pos/pages/billing.md) | Yes | Yes | Yes | Yes |
| 7 | Billing | OUT tile / price flash / low stock | [billing.md](pos/pages/billing.md) | Yes | Yes | Yes | Yes |
| 8 | Payment | Payment panel — Cash | [payment.md](pos/pages/payment.md) | Yes | Yes | Yes | Yes |
| 9 | Payment | Payment panel — UPI | [payment.md](pos/pages/payment.md) | Yes | Yes | Yes | Yes |
| 10 | Payment | Payment panel — Cash + UPI (split) | [payment.md](pos/pages/payment.md) | Yes | Yes | Yes | Yes |
| 11 | Sale complete | Sale complete overlay ("₹X received") | [sale-complete.md](pos/pages/sale-complete.md) | Yes | Yes | Yes | Yes |
| 12 | Sale complete | Held / add-number sub-states | [sale-complete.md](pos/pages/sale-complete.md) | Yes | Yes | Yes | Yes |
| 13 | Bill history | Bill history — list + bill view (scopes, search, Reprint) | [bill-history.md](pos/pages/bill-history.md) | Yes | Yes | Yes | Yes |
| 14 | Bill history | Empty list state | [bill-history.md](pos/pages/bill-history.md) | Yes | Yes | Yes | Yes |
| 15 | Bill history | Voided bill state | [bill-history.md](pos/pages/bill-history.md) | Yes | Yes | Yes | Yes |
| 16 | Bill history | Edit mode (reasons, refund/collect mode, Save) | [bill-history.md](pos/pages/bill-history.md) | Yes | Yes | Yes | Yes |
| 17 | Bill history | Manager PIN block | [bill-history.md](pos/pages/bill-history.md) | Yes | Yes | Yes | Yes |
| 18 | Weight entry | Weight entry — "From scale" (tare) | [weight-entry.md](pos/pages/weight-entry.md) | Yes | Yes | Yes | Yes |
| 19 | Weight entry | Weight entry — "Type weight" (kg / grams / ₹ amount) | [weight-entry.md](pos/pages/weight-entry.md) | Yes | Yes | Yes | Yes |
| 20 | Weight entry | Grams hint / stock warning | [weight-entry.md](pos/pages/weight-entry.md) | Yes | Yes | Yes | Yes |
| 21 | Customer mobile | Customer mobile modal (bill / pay) | [customer-mobile.md](pos/pages/customer-mobile.md) | Yes | Yes | Yes | Yes |
| 22 | Customer mobile | Send bill on WhatsApp (send / history) | [customer-mobile.md](pos/pages/customer-mobile.md) | Yes | Yes | Yes | Yes |
| 23 | Menu | Cashier menu popover ("Sign out · switch cashier") | [cashier-menu.md](pos/pages/cashier-menu.md) | Yes | Yes | Yes | Yes |
| 24 | Devices | "Counter devices" popover | [counter-devices.md](pos/pages/counter-devices.md) | Yes | Yes | Yes | Yes |
| 25 | Global | Toast | [functionality.md](pos/functionality.md) | Yes | Yes | Yes | Yes |
| 26 | Global | Keyboard shortcuts (F2/F4/F6/F8/F9/F12/Esc/Enter…) | [functionality.md](pos/functionality.md) | Yes | Yes | Yes | Yes |

## Placeholders (present in the design, no real behaviour)

These are documented as **Placeholder in v3** on their pages so nobody builds them by mistake from a screenshot.

| App | Control | Behaviour in design | Doc |
|---|---|---|---|
| Admin | Global search "Search bills, products, customers" | Toast "Demo only" | [app-shell-and-login.md](admin/pages/app-shell-and-login.md) |
| Admin | "New product" save, "Delete product", product photo | Toast "Demo only: new product not added" / "Demo only"; photo area has no handler | [products.md](admin/pages/products.md) |
| Admin | Invoices: Reprint, PDF, WhatsApp, Return, Cancel | Toasts only; no store writes | [invoices.md](admin/pages/invoices.md) |
| Admin | Reports: 5 cards (Product sales, Customers, Udhaar book, GST summary, Stock movement), range chips, "Export Excel" | Toast "… : next build" / no effect | [reports.md](admin/pages/reports.md) |
| Admin | Settings: shop profile and UPI ID fields; setup wizard choices | Not saved (only the GST switch persists) | [settings.md](admin/pages/settings.md) |
| Admin | Staff & roles "Add staff" | Toast "Demo only" | [staff-and-roles.md](admin/pages/staff-and-roles.md) |
| POS | F4 "Customer lookup", F8 "Hold bill", F9 "Discount" | Toast "…: next build" | [functionality.md](pos/functionality.md) |

## Functionality audit summary

| Check | Result |
|---|---|
| Every meaningful button documented | Yes. Each page doc has an Actions table that names the handler. |
| Every form documented with validation | Yes. Exact error strings are quoted, e.g. "PIN must be 4 digits.", "Enter a 10-digit mobile number.", "Name the counter.", "Wrong PIN. Try again." |
| Every table documented | Yes. Exact column headers are quoted. |
| Every filter and search documented | Yes. Chip labels, search scope and matching rules are given. |
| Every modal, drawer and popover documented | Yes. There are 15 Admin overlays (login, bell, price review, product form, Update margins, Add stock, customer drawer, employee drawer, Add employee, expense form, Pay advance, bill photo, Create cashier, Add POS terminal, setup wizard) and 8 POS overlays (sign-in, payment, sale complete, Bill history, weight entry, customer mobile, cashier menu, Counter devices). |
| Every visible state accounted for | Yes. Empty, locked, voided, day-closed, error and success states are covered. Loading states are **not shown in the designs** and are marked so. |
| Business rules captured | Yes, with source line references. Contradictions are listed in [admin-pos-integration.md §9](admin-pos-integration.md#9-integration-gaps-and-contradictions). |
