# Admin Panel v3 — Features

This document lists every feature in the Admin Panel v3 design, grouped by the 13 sidebar pages plus the global app shell. Each feature records purpose, users, entry point, main components, actions, inputs/outputs, business rules, validation (exact on-screen strings), dependencies and related pages. Features that only show a toast, show a "Demo only" toast, or write nothing are marked **Placeholder in v3**. Page-level detail (every field, state and column) lives in the [page docs](pages/README.md); this file is the feature catalogue.

Evidence tags: **[Confirmed]** (visible in markup or logic), **[Inferred]**, **[Proposed]**, **[Unknown]**. Line references: `L` = `ui-refrence/Admin v3.dc.html` (template L1–676, logic L677–1436), `S` = `ui-refrence/vp-store-v2.js`, `POS L` = `ui-refrence/POS v3.dc.html`. "Non-owner" means the previewed role is Manager or Cashier (`s.role !== 'Owner'`); see [roles-permissions.md](roles-permissions.md).

## Feature index

| # | Sidebar area | Feature | Status | Page doc |
|---|---|---|---|---|
| F1 | App shell | [Back-office sign-in](#f1-back-office-sign-in) | Prototype (no credential check) | [app-shell-and-login.md](pages/app-shell-and-login.md) |
| F2 | App shell | [Sidebar navigation](#f2-sidebar-navigation) | Built | [app-shell-and-login.md](pages/app-shell-and-login.md) |
| F3 | App shell | [Activity bell](#f3-activity-bell) | Built | [app-shell-and-login.md](pages/app-shell-and-login.md) |
| F4 | App shell | [Global search](#f4-global-search) | **Placeholder in v3** | [app-shell-and-login.md](pages/app-shell-and-login.md) |
| F5 | App shell | [Live sync and KPI count-up](#f5-live-sync-and-kpi-count-up) | Built (prototype transport) | [app-shell-and-login.md](pages/app-shell-and-login.md) |
| F6 | Dashboard | [Range selector and headline cards](#f6-range-selector-and-headline-cards) | Built | [dashboard.md](pages/dashboard.md) |
| F7 | Dashboard | [Quick actions](#f7-quick-actions) | Built | [dashboard.md](pages/dashboard.md) |
| F8 | Dashboard | [KPI strip drill-down](#f8-kpi-strip-drill-down) | Built | [dashboard.md](pages/dashboard.md) |
| F9 | Dashboard | [Dashboard charts](#f9-dashboard-charts) | Built; "Top products today" is hard-coded | [dashboard.md](pages/dashboard.md) |
| F10 | Dashboard | [Needs attention list](#f10-needs-attention-list) | Built | [dashboard.md](pages/dashboard.md) |
| F11 | Prices & stock | [Daily cost entry and auto price](#f11-daily-cost-entry-and-auto-price) | Built | [prices.md](pages/prices.md) |
| F12 | Prices & stock | [Loose-item availability toggle](#f12-loose-item-availability-toggle) | Built | [prices.md](pages/prices.md) |
| F13 | Products | [Product catalogue list](#f13-product-catalogue-list) | Built | [products.md](pages/products.md) |
| F14 | Products | [Edit product](#f14-edit-product) | Built | [products.md](pages/products.md) |
| F15 | Products | [Add product](#f15-add-product) | **Placeholder in v3** | [products.md](pages/products.md) |
| F16 | Products | [Delete product](#f16-delete-product) | **Placeholder in v3** | [products.md](pages/products.md) |
| F17 | Products | [Product photos](#f17-product-photos) | **Placeholder in v3** | [products.md](pages/products.md) |
| F18 | Products | [Margin editor](#f18-margin-editor) | Built (owner only) | [products.md](pages/products.md) |
| F19 | Stock & wastage | [Stock overview](#f19-stock-overview) | Built | [stock.md](pages/stock.md) |
| F20 | Stock & wastage | [Add stock](#f20-add-stock) | Built | [stock.md](pages/stock.md) |
| F21 | Stock & wastage | [Record wastage](#f21-record-wastage) | Built | [stock.md](pages/stock.md) |
| F22 | Stock & wastage | [Mismatch count and correct](#f22-mismatch-count-and-correct) | Built | [stock.md](pages/stock.md) |
| F23 | Customers | [Customer directory](#f23-customer-directory) | Built | [customers.md](pages/customers.md) |
| F24 | Customers | [Customer drawer and udhaar ledger](#f24-customer-drawer-and-udhaar-ledger) | Built; bill history hard-coded | [customers.md](pages/customers.md) |
| F25 | Customers | [Receive udhaar payment](#f25-receive-udhaar-payment) | Built | [customers.md](pages/customers.md) |
| F26 | Invoices | [Bill lookup and receipt preview](#f26-bill-lookup-and-receipt-preview) | Built | [invoices.md](pages/invoices.md) |
| F27 | Invoices | [Reprint as duplicate](#f27-reprint-as-duplicate) | Built (screen-local only) | [invoices.md](pages/invoices.md) |
| F28 | Invoices | [PDF, WhatsApp, Return, Cancel](#f28-pdf-whatsapp-return-cancel) | **Placeholder in v3** | [invoices.md](pages/invoices.md) |
| F29 | Payments & day close | [Payment-mode KPIs](#f29-payment-mode-kpis) | Built | [payments.md](pages/payments.md) |
| F30 | Payments & day close | [Cash count and day close](#f30-cash-count-and-day-close) | Built (not persisted) | [payments.md](pages/payments.md) |
| F31 | Payments & day close | [UPI matching checklist](#f31-upi-matching-checklist) | Built (hard-coded list, not persisted) | [payments.md](pages/payments.md) |
| F32 | Reports | [Report hub and built reports](#f32-report-hub-and-built-reports) | Built (3 of 8) | [reports.md](pages/reports.md) |
| F33 | Reports | [Unbuilt reports and Export Excel](#f33-unbuilt-reports-and-export-excel) | **Placeholder in v3** | [reports.md](pages/reports.md) |
| F34 | Employees & salary | [Employee register and payroll status](#f34-employee-register-and-payroll-status) | Built | [employees-and-salary.md](pages/employees-and-salary.md) |
| F35 | Employees & salary | [Employee drawer](#f35-employee-drawer) | Built | [employees-and-salary.md](pages/employees-and-salary.md) |
| F36 | Employees & salary | [Pay salary, advance or bonus](#f36-pay-salary-advance-or-bonus) | Built (owner only) | [employees-and-salary.md](pages/employees-and-salary.md) |
| F37 | Employees & salary | [Edit employee and deactivate](#f37-edit-employee-and-deactivate) | Built (owner only) | [employees-and-salary.md](pages/employees-and-salary.md) |
| F38 | Employees & salary | [Add employee with optional POS login](#f38-add-employee-with-optional-pos-login) | Built (owner only) | [employees-and-salary.md](pages/employees-and-salary.md) |
| F39 | Expenses & advances | [Expense overview](#f39-expense-overview) | Built | [expenses.md](pages/expenses.md) |
| F40 | Expenses & advances | [Add or edit expense with bill photo](#f40-add-or-edit-expense-with-bill-photo) | Built | [expenses.md](pages/expenses.md) |
| F41 | Expenses & advances | [Bills to pay later and mark paid](#f41-bills-to-pay-later-and-mark-paid) | Built | [expenses.md](pages/expenses.md) |
| F42 | Expenses & advances | [Delete expense](#f42-delete-expense) | Built (owner only) | [expenses.md](pages/expenses.md) |
| F43 | Expenses & advances | [Monthly budgets](#f43-monthly-budgets) | Built (owner only edit) | [expenses.md](pages/expenses.md) |
| F44 | Expenses & advances | [Expense list, filters and CSV export](#f44-expense-list-filters-and-csv-export) | Built | [expenses.md](pages/expenses.md) |
| F45 | Expenses & advances | [Staff advances and EMI adjustment](#f45-staff-advances-and-emi-adjustment) | Built | [expenses.md](pages/expenses.md) |
| F46 | Expenses & advances | [Pay advance modal](#f46-pay-advance-modal) | Built | [expenses.md](pages/expenses.md) |
| F47 | Cashiers & POS | [POS KPIs](#f47-pos-kpis) | Built | [cashiers-and-pos-terminals.md](pages/cashiers-and-pos-terminals.md) |
| F48 | Cashiers & POS | [Live terminals control](#f48-live-terminals-control) | Built | [cashiers-and-pos-terminals.md](pages/cashiers-and-pos-terminals.md) |
| F49 | Cashiers & POS | [Live counter activity](#f49-live-counter-activity) | Built | [cashiers-and-pos-terminals.md](pages/cashiers-and-pos-terminals.md) |
| F50 | Cashiers & POS | [Cashier accounts](#f50-cashier-accounts) | Built | [cashiers-and-pos-terminals.md](pages/cashiers-and-pos-terminals.md) |
| F51 | Cashiers & POS | [Billing history and edit audit](#f51-billing-history-and-edit-audit) | Built | [cashiers-and-pos-terminals.md](pages/cashiers-and-pos-terminals.md) |
| F52 | Cashiers & POS | [Create cashier](#f52-create-cashier) | Built | [cashiers-and-pos-terminals.md](pages/cashiers-and-pos-terminals.md) |
| F53 | Cashiers & POS | [Add POS terminal](#f53-add-pos-terminal) | Built | [cashiers-and-pos-terminals.md](pages/cashiers-and-pos-terminals.md) |
| F54 | Staff & roles | [Role preview and lock screen](#f54-role-preview-and-lock-screen) | Built (prototype role switch) | [staff-and-roles.md](pages/staff-and-roles.md) |
| F55 | Staff & roles | [Staff cards](#f55-staff-cards) | Built (hard-coded) | [staff-and-roles.md](pages/staff-and-roles.md) |
| F56 | Staff & roles | [Permission matrix](#f56-permission-matrix) | Display only | [staff-and-roles.md](pages/staff-and-roles.md) |
| F57 | Staff & roles | [Add staff](#f57-add-staff) | **Placeholder in v3** | [staff-and-roles.md](pages/staff-and-roles.md) |
| F58 | Settings | [Shop profile and UPI ID](#f58-shop-profile-and-upi-id) | **Placeholder in v3** (display only) | [settings.md](pages/settings.md) |
| F59 | Settings | [GST mode](#f59-gst-mode) | Built | [settings.md](pages/settings.md) |
| F60 | Settings | [Invoice series](#f60-invoice-series) | Built (display) | [settings.md](pages/settings.md) |
| F61 | Settings | [Setup wizard](#f61-setup-wizard) | **Placeholder in v3** (nothing saved) | [settings.md](pages/settings.md) |

Counts: 61 features; 9 fully placeholder (F4, F15, F16, F17, F28, F33, F57, F58, F61); several built features contain hard-coded or demo data, noted inline.

---

## A. App shell (all pages)

### F1 Back-office sign-in
- **Purpose**: gate the panel behind a sign-in screen "Sign in to the back office" with copy "Owner and manager accounts only." **[Confirmed]** L642.
- **Users**: Owner, Manager (by copy). The design does not derive the role from the sign-in; the panel always opens as `role: 'Owner'` **[Confirmed]** L679.
- **Entry point**: app load when `sessionStorage['vp-admin-auth']` is missing and the component is not embedded (`showLogin = !s.authed && !emb`) **[Confirmed]** L734.
- **Main components**: logo, "Mobile number" input (pre-filled "+91 98200 12345", no change handler), "PIN" dots, "Sign in" button with spinner, helper "Demo: tap Sign in. Forgot PIN? Ask the owner to reset it.", monogram logo intro **[Confirmed]** L638–650.
- **Actions**: "Sign in".
- **Inputs / outputs**: no real inputs are read. Output: `sessionStorage['vp-admin-auth'] = '1'` after 700 ms, intro animation, panel at 1,300 ms **[Confirmed]** L735.
- **Business rules**: no credential check, no OTP, no lockout, no sign-out control in the panel **[Confirmed absent]**. Production authentication **[Unknown]**.
- **Validation**: none.
- **Dependencies**: none.
- **Related pages**: all.

Source: L638–650; logic L734–735.

### F2 Sidebar navigation
- **Purpose**: move between the 13 pages.
- **Users**: all roles; there is no nav hiding per role — locked pages render a lock card instead **[Confirmed]** L1330–1332, L303–305.
- **Entry point**: left sidebar "Menu".
- **Main components**: 13 buttons with icon and label in this order: "Dashboard", "Prices & stock", "Products", "Stock & wastage", "Customers", "Invoices", "Payments & day close", "Reports", "Employees & salary", "Expenses & advances", "Cashiers & POS", "Staff & roles", "Settings"; active indicator (`navY` = index × 46 px); footer "Anil Shah" + current role label **[Confirmed]** L50–60, L1330–1332.
- **Actions**: click a page. Navigation closes open drawers/modals: `drawer, pf, cd, report, emp, payF, empEdit, xf, advF, budEdit, mg, photoView, review` **[Confirmed]** L1332.
- **Outputs**: `state.page` = internal page key (`dashboard`, `prices`, `products`, `stock`, `customers`, `invoices`, `payments`, `reports`, `employees`, `expenses`, `terminals`, `staff`, `settings`); header title = the nav label (`titles[s.page]`) **[Confirmed]** L1408, L1411.
- **Business rules**: a badge exists only for an `orders` key that is not in the list, so no badge ever renders **[Confirmed]** L1332. There is no Orders or Online Store page in v3 **[Confirmed]**.
- **Validation**: none. **Dependencies**: none. **Related pages**: all.

Source: L50–60, L1330–1332, L1408–1412.

### F3 Activity bell
- **Purpose**: show recent activity from POS, Admin and the shared store.
- **Users**: all roles.
- **Entry point**: bell icon in the header (`aria-label="Notifications"`).
- **Main components**: unseen dot, "Activity" panel listing icon + text + relative time, empty text "No activity yet today." **[Confirmed]** L67–68.
- **Actions**: toggle the panel; opening records the newest event number as seen.
- **Inputs / outputs**: reads `events[]` (store keeps 40); shows up to 12, excluding types `order` and `status` (online-store events) **[Confirmed]** L1415.
- **Business rules**: unseen dot when newest `events[0].n` > last seen number held in screen state (`bellSeen`) — not persisted per user **[Confirmed]** L1414. Icon map: order→bag, status→scooter, sale→receipt, price→tag, store→store, reset→refresh, expense→ledger, staff→wallet, pos→monitor, others (stock, edit)→info **[Confirmed]** L1407.
- **Dependencies**: every store write that passes an event to `commit()` (S218).
- **Related pages**: [Cashiers & POS](#f49-live-counter-activity) shows a POS-only feed.

Source: L67–68; logic L1407, L1414–1415.

### F4 Global search
- **Status**: **Placeholder in v3**.
- **Purpose (intended)**: "Search bills, products, customers" with a "Ctrl K" hint **[Confirmed label]** L65.
- **Behaviour**: clicking calls `demoToast` → toast "Demo only" (info icon). No keyboard shortcut is bound, no search runs **[Confirmed]** L65, L1416.
- **Users / entry point**: header, all roles. **Dependencies**: none. **Related**: page-level searches (Products, Customers, Invoices, Employees, Expenses).

Source: L65; logic L1416.

### F5 Live sync and KPI count-up
- **Purpose**: keep Admin figures live while POS counters bill.
- **Users**: all roles. **Entry point**: automatic.
- **Behaviour**: the component subscribes to the shared store; on each change it recomputes `kpis()` (sales, bills, cash, upi), flashes changed values and animates them over 500 ms (cubic ease) **[Confirmed]** L692, L705–718. All pages re-render with the latest store data.
- **Business rules**: prototype transport is `localStorage['vp-proto-v1']` + `BroadcastChannel('vp-proto')`; production sync mechanism **[Unknown]**.
- **Dependencies**: POS `posSale`, `editBill`; every Admin write.

Source: logic L688–718; S205–222.

---

## B. Dashboard

### F6 Range selector and headline cards
- **Purpose**: answer "money in, money out, what is left" for a period.
- **Users**: all roles; "Est. gross profit" is owner only.
- **Entry point**: default page after sign-in.
- **Main components**: greeting "Good afternoon, Anil" (static), range label ("Tue, 17-11-2026 · live" / "Wed 11 – Tue 17 Nov 2026" / "1 – 17 Nov 2026"), chips "Today", "Last 7 days", "This month"; 4 cards: "Sales", "Expenses paid", "Net cash", "Est. gross profit" **[Confirmed]** L76–83, L1007–1011, L1022–1023.
- **Actions**: pick a range (screen state `dash`).
- **Outputs**: Sales = Σ daily sales (today = live `sales.cash + upi + credit`; past days from a hard-coded `HIST` array) with "{n} bills & orders"; Expenses paid = Σ paid expenses dated in range with "{n} payments"; Net cash = sales − expenses ("sales minus expenses paid"); Est. gross profit = sales × (1 − Σcost/Σprice over the catalogue), sub "~{pct}% of sales, from your margins"; non-owner sees "₹ ••••" and "owner only" **[Confirmed]** L995–1011.
- **Business rules**: deltas compare with yesterday / last week / "Oct 1–17"; the Sales card has no delta in "This month"; the Expenses delta uses inverted colours (up = red) **[Confirmed]** L1004–1006. Past-day bills = HIST ÷ 127 **[Confirmed]** L997 (demo data).
- **Validation**: none. **Dependencies**: `sales`, `expenses()`, `products` cost/price. **Related**: [Expenses](#f39-expense-overview), [Invoices](#f26-bill-lookup-and-receipt-preview).

Source: L74–83; logic L994–1011, L1022–1023.

### F7 Quick actions
- **Purpose**: one-tap shortcuts to the four daily jobs.
- **Users**: all roles. **Entry point**: Dashboard top row.
- **Components / actions**: "Enter today's costs" ("{done} of {N} updated today") → Prices & stock; "Add an expense" ("With a photo of the bill") → Expenses & advances (Overview) and opens the expense form; "Close the day" ("Count cash and approve") → Payments & day close; "Stock & wastage" ("{n} items running low", tracked stock ≤ 3) → Stock Overview **[Confirmed]** L1017–1021.
- **Business rules**: "{done}" counts products with any `priceAt` timestamp, which never resets per day **[Confirmed]** L953.
- **Dependencies**: `priceAt`, products. **Related**: F11, F40, F30, F19.

Source: L77; logic L1017–1021.

### F8 KPI strip drill-down
- **Purpose**: eight balances, each a link.
- **Users**: all; two tiles masked for non-owner.
- **Tiles → destination** **[Confirmed]** L1015: "Average bill" → Invoices; "Udhaar outstanding" (Σ customer `due`) → Customers filtered "Udhaar"; "Bills to pay" (Σ unpaid expenses) → Expenses Overview; "Salary still to pay" (Σ `empPay().left` of active staff; non-owner "₹ ••••") → Employees & salary; "Staff advances" (Σ `advance`, not masked) → Expenses "Staff advances"; "Stock value at cost" (Σ max(0,stock) × cost, tracked; non-owner "₹ ••••") → Stock Overview; "Wastage today" (Σ all wastage cost) → Stock "Wastage"; "Customers with udhaar" (count due > 0) → Customers "Udhaar".
- **Business rules**: "Wastage today" sums every stored wastage entry with no date filter **[Confirmed]** L1013.
- **Dependencies**: customers, expenses, employees, products, wastage.

Source: L85; logic L1012–1015.

### F9 Dashboard charts
- **Purpose**: visual summaries.
- **Components** **[Confirmed]**:
  - "Money in vs money out" bars (Sales vs Expenses paid) for 11–17 Nov (or 1–17 Nov in "This month"), hover tip "{day}: sales ₹X · expenses ₹Y", totals "Money in", "Money out", "Left over" — totals cover the whole chart window, not the selected range (so "Today" still shows 7 days) L1024–1028.
  - "Payment split" donut "Collected": Cash, UPI, Udhaar; past days split 44 % cash / 56 % UPI (fixed ratio), today from live `sales` L1030–1034.
  - "Where the money went" — top 6 paid expense categories in range, "All expenses" → Expenses list; empty "No expenses paid in this period." L1036–1040, L99–101.
  - "Top products today" — five hard-coded rows (Tomato 38 kg ₹1,520 … Coriander 96 bunch ₹960); not computed from bills **[Confirmed]** L1355.
  - "Sales by hour · today" — 14 bars from `hourly`; slot 7 ("1 PM", index 6) highlighted amber; subtitle "Morning peak 8–11 AM · evening peak expected 6–8 PM" is static L1353–1354, L116–120.
- **Business rules**: POS adds every sale to the "1 PM" slot in the prototype (S314) — production hourly bucketing **[Unknown]**.
- **Dependencies**: `sales`, `hourly`, `expenses()`, `EXP_CATS` colours.

Source: L88–120; logic L1024–1040, L1353–1355.

### F10 Needs attention list
- **Purpose**: to-do list with counts ("{n} items").
- **Users**: all; salary row owner only.
- **Rows (in order, each clickable)** **[Confirmed]** L1042–1050:
  1. "Today's cost not entered for {n} products" / "Prices stay at yesterday’s rate until you do" → Prices & stock (when not every product has a `priceAt`).
  2. "{n} bill(s) due this week · ₹X" → Expenses Overview (unpaid with `due` ≤ fixed `2026-11-20`).
  3. "Salary still to pay · ₹X" / "Due by 05-11-2026" → Employees & salary (owner only).
  4. "{n} stock mismatch(es)" / "{name} sold below zero" → Stock "Mismatches".
  5. "{n} item(s) running low" (tracked, 0 < stock ≤ 3) → Stock Overview.
  6. "Day not closed yet" / "Count notes and coins after 9 PM" → Payments & day close — always shown.
- **Dependencies**: products, expenses, employees.

Source: L107–108; logic L1041–1050.

---

## C. Prices & stock (page key `prices`)

### F11 Daily cost entry and auto price
- **Purpose**: "Enter today's cost. Prices update themselves." — the owner types each day's purchase cost and the selling price follows the product margin **[Confirmed]** L128–129.
- **Users**: any role — no role check on this page **[Confirmed]** (contradicts the matrix row "Change prices", see [roles-permissions.md](roles-permissions.md)).
- **Entry point**: sidebar "Prices & stock"; Dashboard quick action and attention row.
- **Main components**: 3 steps ("Type today's cost", "Your margin is added", "New price goes live on the POS"); progress "{done} of {N} products updated today"; "Edit margins"; search "Find a product"; category chips "All" + 7 categories; grid columns "Product", "Last cost", "Today's cost", "Margin", "Selling price", "Stock"; sticky bar; review modal **[Confirmed]** L125–147, L457–466, L1425.
- **Actions**: type a cost (Enter moves to the next row); "Discard"; "Review & save"; in the modal "Back to edit" / "Save & update prices".
- **Inputs**: cost per unit (number); a value counts only if > 0 and different from the current cost **[Confirmed]** L938–939.
- **Outputs**: live preview of new price and struck-through old price; bar "{n} costs entered · {k} prices change" and "{n} big change(s)"; modal rows "cost ₹a → ₹b", "price ₹x → ₹y" with warning "Big cost change. Check it is not a typo." for > 50 % change; on save `setDailyCosts(map)` → for each product: margin and online margin frozen, `ycost`/`yday` kept, `cost` = new cost, `price = max(1, round(cost × (1 + margin/100)))`, `onPrice` from online margin, `priceAt[pid] = now`; store `costDay = '2026-11-17'`; event "Today's cost entered for {n} items · prices updated"; toast "{n} costs saved · new prices live on the POS"; rows animate **[Confirmed]** L945–962, S336–341.
- **Business rules**: modal copy says prices are "rounded up to the next rupee" but the code rounds to nearest (`Math.round`) **[Confirmed]** L463, S336. "Bills already made keep their price." (POS cart lines keep the captured price; POS L335) **[Confirmed]**. Invalid entries are silently ignored. Big changes warn but do not block.
- **Validation**: none blocking.
- **Dependencies**: product `cost`, `margin`, `onMargin`; POS tile price and flash (POS L612).
- **Related**: [F18 Margin editor](#f18-margin-editor) ("Edit margins" switches to Products and opens the drawer for the owner; non-owner gets toast "Only the owner can change margins") L965.

Source: L125–147, L457–466; logic L938–966, L1425–1427; S336–341.

### F12 Loose-item availability toggle
- **Purpose**: mark an untracked (loose) item in or out of stock for the day.
- **Users**: any role. **Entry point**: Prices & stock grid, "Stock" column, only for products with `track = false`.
- **Actions / output**: toggle "In stock" / "Out" → `toggleAvail(pid)`; no toast, no event **[Confirmed]** L951, S303.
- **Business rules**: POS disables the tile ("OUT") when `!track && !avail` (POS L348, L611); online availability becomes 0 (S230).
- **Dependencies**: POS tiles. **Related**: [F13](#f13-product-catalogue-list) filter "Out of stock".

Source: L142; logic L951; S303.

---

## D. Products

### F13 Product catalogue list
- **Purpose**: browse the 24-product catalogue with stock and pricing.
- **Users**: all; cost and margin show a lock icon for non-owner **[Confirmed]** L971.
- **Entry point**: sidebar "Products".
- **Components**: search "Search products, Hindi names" (matches `name` + `hi`); chips "All", "Out of stock", "Not tracked" with counts; "Update margins"; "Add product"; table "Product", "Category", "Unit", "Cost", "Margin", "Selling price", "Stock" **[Confirmed]** L150–163, L738–743, L968–972.
- **Business rules**: "Out of stock" = tracked with stock ≤ 0, or untracked with `avail` false. Stock colour amber when ≤ 3, red when out.
- **Actions**: row → [F14](#f14-edit-product).

Source: L150–163; logic L738–743, L968–972.

### F14 Edit product
- **Purpose**: change a product's basics, pricing (owner) and stock settings.
- **Users**: all; pricing section owner only.
- **Entry point**: click a product row → drawer "Edit product", sub "{category} · ID {id} · changes go live on the POS" **[Confirmed]** L755.
- **Components**: "Basic info" (Name, "Local name (Hindi)", Category chips (7), "Sold by" chips: kg, grams (per kg), piece, bunch, dozen, packet); "Photos" placeholder; "Pricing" ("Today's cost / {unit}", "Margin" %, "Quick" 20/30/40/50 %, "Selling price", earnings line, "MRP (packed items, optional)"); non-owner sees "Only the owner can change cost and margin."; "Track stock" toggle ("Off for loose items you never count") and "In stock ({unit})"; buttons "Delete product", "Cancel", "Save product" **[Confirmed]** L469–497.
- **Outputs**: `updateProduct(id, patch)` with name, hi, cat, unit, mrp, track, stock, buffer, online; owner also cost, margin, onMargin, price, onPrice; `priceAt` set if price changed; event "{name} updated"; toast "Saved · selling at ₹X" **[Confirmed]** L767–770, S346.
- **Validation (exact)**: "Add a name." · (owner only) "Add today's cost." · "Set the margin." · "Price goes above MRP ₹X. Lower the margin." — Save is disabled while an error shows **[Confirmed]** L751, L494.
- **Business rules**: typing "In stock" overwrites stock with no audit entry **[Confirmed]**. The `online` and `buffer` values are carried in state but have no visible field in v3 **[Confirmed]** L491.
- **Dependencies**: POS tile name/unit/price/stock.

Source: L469–497; logic L720–724, L745–771; S346.

### F15 Add product
- **Status**: **Placeholder in v3**.
- "Add product" opens "New product" ("Fill the basics. Photos can come later.", defaults: Vegetables, kg, margin 40, app margin 45, track on). "Save product" with a valid form shows toast "Demo only: new product not added" and closes; nothing is written **[Confirmed]** L721, L767. Production product creation and ID assignment **[Unknown]**.

Source: L152; logic L721, L743, L767.

### F16 Delete product
- **Status**: **Placeholder in v3**. "Delete product" calls `demoToast` → "Demo only"; no store function exists **[Confirmed]** L494, L1416.

### F17 Product photos
- **Status**: **Placeholder in v3**. "Photos" area "Drop photo · 1:1 crop off-white background" has no handler **[Confirmed]** L476.

### F18 Margin editor
- **Purpose**: "Update margins" — "Set once. When you enter today's cost, the selling price follows this margin." **[Confirmed]** L654.
- **Users**: Owner only; others get toast "Only the owner can change margins" (lock icon) **[Confirmed]** L964.
- **Entry point**: Products "Update margins"; Prices & stock "Edit margins" (switches page to Products).
- **Components**: category chips "All products" + 7; bulk "Same margin for {category}" + "Margin %" + "Apply to {n} products"; rows "Product", "Cost", "Margin %", "Selling price" with "earns ₹X / unit"; footer count; "Cancel", "Save margins" **[Confirmed]** L651–670.
- **Outputs**: `setMargins(map)` recomputes price and online price from current cost (online margin kept); `priceAt` set where the price changed; event "Margins updated for {n} products"; toasts "Applied to {n} products · review and save", "Margins saved for {n} products · prices updated" **[Confirmed]** L982, L991, S342–345.
- **Validation (exact)**: "Type a margin first" (apply with empty margin); "Fill a margin for every product" (any product blank or negative, across all categories); no changes → drawer just closes **[Confirmed]** L982–991. Footer: "{n} products missing a margin" / "{n} products changed · prices update on save" / "No changes yet".
- **Business rules**: the online ("App") margin is in state (`mgOm`) but no input is rendered **[Confirmed]** L657.

Source: L651–670; logic L963–966, L974–992; S342–345.

---

## E. Stock & wastage

### F19 Stock overview
- **Purpose**: see stock levels of tracked items and four KPIs.
- **Users**: all roles, no masking on this page **[Confirmed]**.
- **Components**: tabs "Overview", "Wastage", "Mismatches · {n}"; KPIs "Stock value at cost", "Running low" (tracked ≤ 3, names listed), "Wastage today" ("{n} entries at cost price"), "Count mismatches" ("Count & correct below" / "All counts match"); table "Product", "Stock", "Level" (bar = stock ÷ 50 for kg/g, ÷ 30 otherwise) with "Add stock" per row **[Confirmed]** L165–177, L773–779.
- **Dependencies**: products; online reservations are computed (`reserved`, `onlineAvail`) but not displayed **[Confirmed]** L779, L170.

### F20 Add stock
- **Purpose**: receive stock.
- **Entry point**: "Add stock" on an Overview row → modal "Add stock · {name}", "Now {qty}".
- **Inputs**: "Quantity received ({unit})"; chips "+5", "+10", "+25" {unit} set (not add to) the field.
- **Output**: "Add to stock" → `addStock(pid, qty)`; event "Stock added: {name} +{qty}"; toast "{name} +{qty} added" **[Confirmed]** L781, S320.
- **Validation**: blank or 0 ignored silently; negative accepted **[Confirmed]**. No supplier, cost or bill capture **[Confirmed absent]**.

Source: L613–622; logic L780–781.

### F21 Record wastage
- **Purpose**: log spoiled/damaged stock at cost.
- **Entry point**: Stock "Wastage" tab; Dashboard "Wastage today".
- **Inputs**: "Product" (all 24), "Quantity ({unit})" ("e.g. 1.5"), "Reason" chips "Spoiled" (default), "Damaged", "Free sample", "Count correction", "Self use".
- **Outputs**: preview "≈ ₹X at cost · stock goes down"; "Save wastage" (disabled until a quantity) → `addWastage(pid, qty, reason)`: stock −qty if tracked, entry `{pid, qty, reason, at, cost = qty × cost}`; event "Wastage: {name} {qty} · {reason}"; toast "Wastage saved · {name}"; log "Today's wastage" with "{total} at cost" **[Confirmed]** L178–189, L782–789, S321.
- **Business rules**: the log is not date-filtered; wastage can push stock negative without setting `mismatch` **[Confirmed]**.

### F22 Mismatch count and correct
- **Purpose**: fix stock after the counter sold more than the system showed.
- **Trigger**: POS `posSale` sets `mismatch = true` when stock goes below zero (S311).
- **Components**: rows with note "Counter sold more than stock on 16-11-2026. Count the shelf and correct." (date hard-coded), "System shows", "Counted now ({unit})" ("Count on shelf"), "Count & correct"; empty state "All counts match" / "Mismatches appear when the counter sells more than the system shows." **[Confirmed]** L191–193, L791.
- **Output**: `correctStock(pid, qty)` → stock = counted, `mismatch = false`; event "{name} counted & corrected"; toast "{name} corrected to {qty}" **[Confirmed]** S322.
- **Validation**: "Enter the counted quantity" (blank) **[Confirmed]** L791.

Source: L165–196; logic L773–791; S320–322.

---

## F. Customers

### F23 Customer directory
- **Purpose**: list counter (and online) customers with udhaar balances.
- **Components**: search "Name or mobile" (substring of name + stored mobile, so a typed number must match the "+91 XXXXX XXXXX" spacing); chips "All", "Udhaar" (by tag, not by due) with counts; header "Udhaar outstanding ₹X"; table "Customer", "Pincode", "Type", "Visits", "Lifetime", "Last seen", "Due" **[Confirmed]** L198–209, L793–799.
- **Business rules**: "Last seen" uses hours past 24 h ("120 h 0 m ago") **[Confirmed]** S257. New counter customers are created by POS `saveCustomer` (tag "Counter").

### F24 Customer drawer and udhaar ledger
- **Components**: stats "Lifetime", "Udhaar due", "Counter visits", "Average bill"; for customers with a ledger: "Udhaar due", "Limit ₹X" bar, ledger rows (date, text, ±amount, running balance); "Bill history" **[Confirmed]** L498–513, L801–814.
- **Business rules**: "Bill history" rows are hard-coded per sample customer (e.g. Mr. Khan VP-C-2627-000209, 000154), not read from `bills` **[Confirmed]** L804. Online orders list is wired to an empty array **[Confirmed]** L803. The udhaar `limit` is display only — never enforced **[Confirmed]**.

### F25 Receive udhaar payment
- **Purpose**: collect money against a customer's udhaar (credit tab).
- **Entry point**: drawer "Receive payment" (only for ledger customers).
- **Inputs**: amount; chips "₹500", "₹1,000", "₹1,500", "Full".
- **Output**: "Confirm payment · ₹X" → `receivePayment(cid, min(amount, due))`: receipt number `VP-P-2627-NNNNNN`, `due` reduced, ledger line "Payment received VP-P-…", `sales.cash` += amount; event "Udhaar payment ₹X received"; toast "₹X received · receipt VP-P-2627-000019" **[Confirmed]** L814, S323.
- **Validation**: "Enter an amount" **[Confirmed]**. Over-payment is capped at the due; negative amounts are not guarded **[Confirmed]**. Payment mode is always cash; no receipt print/share **[Confirmed]**.
- **Dependencies**: POS lookup shows "Udhaar ₹X" (POS L577).

Source: L498–513; logic L793–815; S323.

---

## G. Invoices

### F26 Bill lookup and receipt preview
- **Purpose**: find any counter bill and see the printed receipt, including revisions.
- **Users**: all roles (no check).
- **Entry point**: sidebar "Invoices"; Dashboard "Average bill"; Cashiers & POS billing-history row (selects that bill).
- **Components**: search "Bill number or customer"; chips "All", "Counter", "Edited"; table "Number", "Type" (Counter / Edited / Voided), "Customer", "Payment", "Amount", "Time"; paper switch "80 mm" / "58 mm", "Thermal preview · 1-bit"; receipt with shop header, "GSTIN 27ABCDE1234F1Z5" (GST on), title "BILL"/"TAX INVOICE", "Cashier {short} {CSH-id} · {POS-id}", revision note "REVISED BILL · REV n · WAS ₹X · CN VP-R-…" or "VOIDED …", lines, "Items n", "Round off", "TOTAL", "Paid: {modes}", footer "Thank you · Fresh Everyday / veggiepoint@okaxis" **[Confirmed]** L211–243, L817–837.
- **Business rules**: totals are recomputed from lines; date line is hard-coded "17-11-2026"; "Edited" chip excludes Voided bills; online invoices (`VP-O-…`) are never listed (wired to an empty array) **[Confirmed]** L822, L826, L834.
- **Dependencies**: `bills` (POS), `cashiers`, `settings.gst`.

### F27 Reprint as duplicate
- "Reprint" sets a screen-only flag, shows "DUPLICATE" on the preview and toast "Reprinted · marked DUPLICATE" **[Confirmed]** L838. No print job, no store write, no reprint log.

### F28 PDF, WhatsApp, Return, Cancel
- **Status**: **Placeholder in v3**. Toasts only, nothing written **[Confirmed]** L838:
  - "PDF" → "PDF downloaded (demo)"; "WhatsApp" → "Opened in WhatsApp"; "Return" → "Credit note VP-R-2627-0000{n} created" (number not consumed); "Cancel" → "Needs manager PIN · number kept as cancelled".
- Real return/cancel flows from Admin, and whether they reuse POS `editBill`, are **[Unknown]**.

Source: L211–243; logic L817–838.

---

## H. Payments & day close

### F29 Payment-mode KPIs
- Cards "Cash" ("counter sales + udhaar received"), "UPI" ("veggiepoint@okaxis"), "Total collected" ("cash + UPI today"), "Udhaar given" ("added to credit book today") from running `sales` totals **[Confirmed]** L861. `sales` has no date; reset rule **[Unknown]**.

### F30 Cash count and day close
- **Purpose**: count the drawer, compare with expected, approve the close.
- **Users**: all roles (no check).
- **Entry point**: sidebar; Dashboard "Close the day" and "Day not closed yet".
- **Components**: "Count the cash drawer" "Counter 1 · Ramesh" (hard-coded); 9 denominations ₹500…₹1 tagged Note/Coin with −/+ and input; "Notes ₹X", "Coins ₹Y", "Counted cash"; "Expected vs counted": "Expected cash" ₹20,530 ("Opening ₹2,000 + cash sales − refunds") — a fixed number **[Confirmed]** L844; result "Perfect close · counted matches expected" / "Short ₹X" / "Excess ₹X"; "Reason for the difference (required)" chips "Wrong change given", "Petty expense", "Counting error", "Other"; "Approve day close" **[Confirmed]** L245–262, L840–856.
- **Outputs**: banner "Perfect close · 17-11-2026" or "Day closed · 17-11-2026", sub "Expected ₹X · counted ₹Y · short/excess ₹Z (reason) · approved by Anil Shah"; toast "Day closed · summary sent to owner"; "Reopen · owner only" clears the flag **[Confirmed]** L852–856.
- **Validation**: approve disabled until counted = expected or a reason chip is picked **[Confirmed]** L850–851.
- **Business rules**: nothing is persisted (screen state only); "Reopen · owner only" is not role-checked; no link to POS sessions **[Confirmed]**.

### F31 UPI matching checklist
- "UPI received today" lists six hard-coded references ("UPI 482913", 12:52 PM, ₹186 …); tick toggles; "{n} of 6 matched with the bank app" **[Confirmed]** L857–859. Screen-only; no bank or gateway feed **[Confirmed]**.

Source: L245–269; logic L840–861.

---

## I. Reports

### F32 Report hub and built reports
- **Hub**: 8 cards: "Daily sales", "Payment modes", "Wastage", "Product sales", "Customers", "Udhaar book", "GST summary" ("Shown when GST registered"), "Stock movement" **[Confirmed]** L864.
- **Built (3)**: each has "Reports" back link, title, range chips "Today" / "Last 7 days" / "This month" (cosmetic — they do not change the data), 4 KPIs, a 7-day bar chart (today live, other days hard-coded) and a table **[Confirmed]** L866–895.
  - "Daily sales": "Sales · 7 days", "Bills", "Average bill", "Best day"; table Day/Bills/Sales/Average bill + Total.
  - "Payment modes": "Cash", "UPI", "Udhaar given", "Split bills" (fixed "41"); table Day/Cash/UPI/UPI share.
  - "Wastage": "Wastage · 7 days", "Top item", "Top reason", "Today"; item table hard-coded.
- **Users**: all roles (no check).

### F33 Unbuilt reports and Export Excel
- **Status**: **Placeholder in v3**. The five other cards toast "{name}: next build"; "Export Excel" toasts "Excel exported (demo)" **[Confirmed]** L864–865.

Source: L271–290; logic L863–896.

---

## J. Employees & salary (page key `employees`)

### F34 Employee register and payroll status
- **Purpose**: staff list with this month's salary status.
- **Users**: Owner (full), Manager (amounts "₹ ••••", no "Add employee"), Cashier locked out ("No access for this role") **[Confirmed]** L1187–1192, L1200.
- **Components**: KPIs "Active staff" ("{n} inactive · {m} with POS login"), "Monthly payroll" ("fixed salaries before deductions"), "Paid · Oct 2026" ("{paid} of {active}", "salary due by 05-11-2026"), "Still to pay" ("{n} people · partial or pending"); search "Name, role, ID or mobile"; "{month} salary" chips "All", "Paid", "Partial", "Pending" with counts; "Add employee"; table "Employee" (initials, name, `EMP-NNN`, badge "POS CSH-NNN"), "Role" (+ shift), "Joined" (+ tenure "2 yr 4 mo"), "Monthly salary", "Contact", "{month}" status chip with sub ("₹X left" / "overdue since 05-11-2026" / "on 01-11-2026"); empty "No employees match." **[Confirmed]** L307–325, L1194–1204.
- **Business rules**: pay month is the constant `PAY_MONTH = 'Oct 2026'`, due `05-11-2026` **[Confirmed]** S392. Status from `empPay()` (see [data-model.md](data-model.md#staff-payment)): Inactive / Paid / Partial / Pending.

### F35 Employee drawer
- **Entry point**: employee row; Expenses payroll rows and "Running advances" rows also open it **[Confirmed]** L1076, L1133.
- **Components**: header "{name}", "{EMP-id} · {role} · {Active|Inactive}", "Edit" (owner), close; stats "Monthly salary", "Joined", "Salary paid in 2026", "Advance outstanding"; salary card "{month} salary", "Paid ₹X of ₹Y · due 05-11-2026", status, progress, and when recovery applies "Gross salary", "Advance recovery · deducted on payment" / "Advance recovered", "Net payable"; pay button or lock note "Only the owner can see amounts and pay salaries."; "Salary advance" with sub and "Pay advance"; "Employee details" (10 rows incl. "Salary account" masked "••••" for non-owner, "POS login" "CSH-001 · Cashier" / "No POS login" / "· disabled", "Leaves this month"); "Salary payment history" (Month, Type, Amount, Paid on, Mode, Reference, note; Recovery shown "− ₹X"); empty "No payments yet. First salary is due on 05-11-2026." **[Confirmed]** L514–548, L1205–1219.

### F36 Pay salary, advance or bonus
- **Users**: Owner and only for Active employees (`canPay = owner && status === 'Active'`) **[Confirmed]** L1216.
- **Entry point**: drawer button "Pay ₹{left}" (or "Pay advance or bonus" when nothing is left).
- **Inputs**: "Payment type" chips "Salary", "Advance", "Bonus"; "Amount" (pre-filled with what is left for Salary); "Reference (optional)" ("UPI ref, NEFT no., voucher"); for Advance "Recover from salary over" 1/2/3/4/6 months with note "₹X a month will be deducted from salary · booked under Staff advances in expenses"; "Paid by" Cash / UPI / Bank (default Cash when bank is "Cash only", else UPI) **[Confirmed]** L524–531, L1221–1229.
- **Outputs**: "Confirm payment · ₹X" → `paySalary(id, {month: 'Oct 2026', amt, mode, ref, kind, months, note})` (default ref "Cash voucher" / "{mode} transfer"; Salary part payments get note "Part payment · ₹X balance"); toast "{kind} ₹X paid to {first name}" **[Confirmed]** L1228–1234. Store behaviour (advance recovery booking, ADV creation) in [workflows.md](workflows.md#w17-pay-salary-with-automatic-advance-recovery).
- **Validation (exact)**: "Enter an amount." · "Oct 2026 salary is already fully paid. Use Advance or Bonus." · "Only ₹X of Oct 2026 salary is left. Pay the extra as Bonus." · "An advance can’t be more than one month’s salary (₹X)." **[Confirmed]** L1221.

### F37 Edit employee and deactivate
- **Users**: Owner (`canEdit = owner`) **[Confirmed]** L1219.
- **Inputs**: "Role / designation", "Monthly salary (₹)", "Mobile", "Email", "Shift", "Weekly off", "Address", "Emergency contact", "ID proof", "Salary account"; status toggle "Active employee" / "Inactive · left the shop" **[Confirmed]** L538–541.
- **Output**: "Save changes" → `updateEmployee(id, patch)` (status Active/Inactive); if set inactive and a linked cashier is active → `updateCashier(csh, {active: false})` (POS login disabled and signed out); toast "{first} updated[ · new salary ₹X]" **[Confirmed]** L1242.
- **Validation (exact)**: "Role is required." · "Enter a monthly salary." · "This mobile number belongs to another employee." **[Confirmed]** L1240. Mobile format is not checked on edit.

### F38 Add employee with optional POS login
- **Users**: Owner (`canAddEmp`) **[Confirmed]** L1200.
- **Components**: modal "Add employee" — "An employee ID is created on save. Cashiers can get a POS login straight away."; "Full name" ("e.g. Imran Shaikh"), "Mobile" ("+91 98200 00000"), "Joining date" (default 2026-11-17), "Monthly salary (₹)" ("12000"), "Shift" (default "9 AM – 6 PM"); "Role / designation" chips "Cashier" (default), "Store manager", "Delivery rider", "Packer & helper", "Cleaner"; for Cashier/Store manager a toggle "Create POS login" — "New ID CSH-NNN with a 4-digit PIN · can bill on any counter" (default on) **[Confirmed]** L587–594, L1246–1254.
- **Output**: `addEmployee` → `EMP-NNN` (sample next EMP-007); with login → `addCashier({name, emp, role: Manager for Store manager else Cashier, pin: random 4 digits, mobile})`; toast "{name} added · EMP-007[ · POS CSH-005 · PIN 4821]" — the PIN is shown only in the 2.5 s toast **[Confirmed]** L1255–1260.
- **Validation (exact)**: "Enter the full name." · "Enter a 10-digit mobile number." · "This mobile number is already on the staff list." · "Enter the monthly salary." · "Pick the joining date." **[Confirmed]** L1251. The random PIN is not checked for clashes **[Confirmed]**.

Source: L307–325, L514–548, L587–594; logic L1177–1262; S392–400.

---

## K. Expenses & advances (page key `expenses`)

### F39 Expense overview
- **Users**: Owner, Manager; Cashier locked ("Cashier accounts can’t open shop expenses and staff advances. …") **[Confirmed]** L1062–1063.
- **Components**: tabs "Overview", "All expenses", "Staff advances"; toolbar "Pay advance", "Add expense"; KPIs "Spent · Nov 2026" ("▲/▼ n% vs Oct 1–17 · {n} payments"), "Stock purchases" ("{n}% of spending · mandi & suppliers"), "Bills to pay" ("{n} bills · next due …" / "nothing due"), "Advances outstanding" ("{n} staff · recovered from salary"); "Spending vs budget · Nov 2026" with per-category bars ("{n}% of ₹X", "₹X over ₹Y", "no budget", "recovered from salary"); "Bills to pay" list with "Mark paid"; "Running advances" mini list with "Open"; "Last 3 months" stacked bars by group (Stock purchases, Staff, Rent & utilities, Running costs); "Recent expenses" (6) with "See all" **[Confirmed]** L368–404, L1069–1108.
- **Business rules**: entries combine manual expenses with payroll rows derived from Staff Payments (Salary, Advance, Bonus; Recovery excluded) — "Salaries and advances come in automatically from Employees & salary." **[Confirmed]** S404–409, L408. "Today" is fixed 2026-11-17.

### F40 Add or edit expense with bill photo
- **Entry point**: "Add expense"; Dashboard "Add an expense"; click a manual expense row (payroll rows open the employee drawer instead).
- **Inputs**: switch "Already paid" / "Bill to pay later"; "Category" chips — the 8 manual categories (not "Salaries & wages", "Staff advances"); "Paid to / what for" ("e.g. Vashi APMC · vegetables"); "Amount"; "Paid on" / "Bill date"; "Due date" (to-pay only, default 2026-11-24); "Paid by" / "Will pay by" Cash, UPI, Bank, Card; "Bill / reference no. (optional)"; "Note (optional)"; "Bill photo (optional)" — "Take a photo or upload the bill", "JPG or PNG · kept with this expense", then "View", "Replace", "Remove" **[Confirmed]** L550–572, L1158–1166.
- **Outputs**: new → `addExpense` (`EXP-NNNN`, `by` "Anil Shah" for owner else "Sunita Rao", status Paid/Unpaid); edit → `updateExpense`; toasts "Expense ₹X saved · {cat}" / "Bill ₹X saved · {cat}" / "Expense EXP-… updated" **[Confirmed]** L1167–1171.
- **Validation (exact)**: "Enter who was paid or what it was for." · "Enter the amount." · "Pick the date." · "Pick the due date." · "This looks like EXP-…, already saved with the same amount and date." (same payee, amount, date) · photo: "Pick a photo (JPG or PNG)" **[Confirmed]** L1157, L927.
- **Photo rule**: image files only; resized to ≤ 1,100 px longest side, JPEG quality 0.72, stored as a data URL on the expense; full-screen "Bill photo" viewer **[Confirmed]** L925–931, L672.

### F41 Bills to pay later and mark paid
- Unpaid expenses show "Due {date}" or "Overdue {date}" (due < 2026-11-17). "Mark paid" opens "Pay bill · EXP-…" with date reset to 2026-11-17; "Mark paid · ₹X" → `updateExpense(status Paid, due null)`; toast "{payee} marked paid · ₹X" **[Confirmed]** L923, L1097, L1171.

### F42 Delete expense
- Owner only, existing manual entries only (`canDel`); two-tap "Delete" → "Tap again to delete" → `deleteExpense`; toast "Expense EXP-… deleted" **[Confirmed]** L1165, L1173. Payroll rows cannot be deleted here.

### F43 Monthly budgets
- Owner sees "Edit budgets" → per-category ₹ inputs (not "Staff advances") → "Save budgets" / "Cancel" → `setBudgets` (rounded, ≥ 0, 0 = no budget); toast "Monthly budgets saved" **[Confirmed]** L1089–1092. One figure applies to every month **[Confirmed]**.

### F44 Expense list, filters and CSV export
- **Filters**: month chips "Nov 2026", "Oct 2026", "Sep 2026", "All"; category select "All categories" + 10; status chips "All", "Paid", "To pay"; search "Paid to, reference or ID" **[Confirmed]** L1111–1115.
- **Table**: "Date", "Entry", "Paid to" (+ ref/note), "Category", "Mode", "Entered by", "Amount", "Status" ("Paid" / "Payroll" / "Due …" / "Overdue …"), "Bill" (photo thumbnail, no click handler); summary "{n} entries · ₹X paid · ₹Y to pay"; empty "No expenses match these filters." **[Confirmed]** L406–412.
- **Export**: "Export CSV" downloads `veggie-point-expenses-{month}.csv` with 12 columns (Date, Entry, Paid to, Category, Mode, Reference, Note, Amount, Status, Due date, Entered by, Bill photo) for the filtered rows; toast "{n} expenses exported" **[Confirmed]** L1117–1123.

### F45 Staff advances and EMI adjustment
- KPIs "Outstanding", "Recovery in Oct 2026 salary", "Staff with an advance", "Advances given in 2026"; table "Running advances · recovered from salary": "Employee", "Given", "Recovered", "Balance", "Monthly deduction" (owner −/+ ₹500), "Next deduction"; "Advance history" ("Entry", "Employee", "Amount", "Reason", "Paid on", "Recover over", "Per month", "Paid by"); empty states "No advances running. Everyone is fully recovered." / "No advances paid yet." **[Confirmed]** L416–433, L1126–1136.
- EMI step → `setEmi(emp, emi ± 500)` clamped to 0…balance; event "Advance deduction changed · {name}"; no toast **[Confirmed]** S416.

### F46 Pay advance modal
- **Users**: Owner and Manager (no owner check) **[Confirmed]** L1138–1150.
- **Entry point**: Expenses "Pay advance"; employee drawer "Pay advance" (pre-selects the employee).
- **Inputs**: "Employee" (active staff), context "Salary ₹X · advance running ₹Y (₹Z / month)", "Amount", "Reason" ("e.g. Medical, school fees"), "Recover from salary over" 1/2/3/4/6 months with plan "₹X a month deducted from salary · net salary becomes ₹Y", "Paid by" Cash/UPI/Bank, "Reference (optional)" ("UPI ref, voucher no.").
- **Output**: "Pay advance · ₹X" → `paySalary(kind 'Advance')` → Advance Request `ADV-NNN` (status Paid), Staff Payment `SAL-NNNNN` kind Advance (month forced "Nov 2026"), `advance` += amt, `emi` += ceil(amt ÷ months); toast "Advance ₹X paid to {first} · ₹Y / month from salary" **[Confirmed]** L1150, S196–202, S398.
- **Validation (exact)**: "Pick the employee." · "Enter the amount." · "An advance can’t be more than one month’s salary (₹X)." · "Add a short reason." **[Confirmed]** L1142.

Source: L368–438, L550–586, L672; logic L921–931, L1053–1175; S143–202, S401–416.

---

## L. Cashiers & POS (page key `terminals`)

### F47 POS KPIs
- "Terminals online" ("{online} of {N}", "{n} billing now"), "Cashier accounts" (active count, "{n} on duty · {m} disabled"), "Counter sales today" (Σ non-voided bills, "{n} bills across all counters"), "Bill edits today" ("₹X refunded to customers") **[Confirmed]** L1270–1272. Bills are not date-filtered (all stored bills) **[Confirmed]**.
- **Users**: Owner, Manager; Cashier locked **[Confirmed]** L1190.

### F48 Live terminals control
- **Tab**: "Live terminals" with "Add terminal".
- **Card** per terminal: name, `POS-NN`, location, status chip "Billing" / "Idle" / "Offline" / "Locked"; signed-in cashier (initials, name, `CSH-id · since {time}`) with "Sign out", or "No cashier signed in"; "Bills", "Sales", "Last bill"; "Assigned cashier" select ("— No cashier —" + active cashiers, "(on Counter 2)" when busy elsewhere); device text; "Bills"; lock button "Lock" / "Unlock" **[Confirmed]** L334–342, L1273–1278.
- **Actions → store** **[Confirmed]**:
  - "Sign out" → `posSignOut(id, 'admin')`; event "{short} signed out of {Counter} by admin"; toast "{short} signed out of {Counter}".
  - Assign → `updateTerminal(id, {cashier, online: true})` (removes that cashier from other terminals, sets `since`) or `{cashier: null}`; toast "{short} assigned to {Counter}" / "{Counter} cleared".
  - "Lock"/"Unlock" → `updateTerminal(id, {locked})`; toast "{Counter} locked · cashier signed out" / "{Counter} unlocked".
  - "Bills" → Billing history filtered to that counter.
- **Business rules**: status priority Locked > Offline (`online` false) > Billing (cashier set) > Idle. Locking does not clear `terminal.cashier` in the store; POS ends the session itself (POS L275) **[Confirmed]**. `online` is never set back to false by any code **[Confirmed]**.

### F49 Live counter activity
- Panel "Live counter activity" / "Live": last 8 events of types `sale`, `edit`, `pos`; empty "Bills, edits and sign-ins from every counter appear here as they happen." **[Confirmed]** L343, L1279–1280.

### F50 Cashier accounts
- **Tab**: "Cashiers" with "Create cashier"; table "Cashier" (name, "CSH-id · PIN ••••"), "Role", "Employee", "Counter now", "Bills", "Sales", "Avg bill", "Edits · refunds", "Active" toggle; "Reset PIN" **[Confirmed]** L346–353, L1281–1285.
- **Actions**: name cell → Billing history filtered to that cashier; "Reset PIN" → random 4-digit PIN, `updateCashier(id, {pin})`, toast "New PIN for {short}: {pin}" (lock icon); Active toggle → `updateCashier(id, {active})`, disabling also clears the cashier from every terminal; toasts "{short} disabled · signed out of all counters" / "{short} enabled" **[Confirmed]**.
- **Business rules**: "Edits · refunds" counts edits on bills the cashier billed, not edits they made **[Confirmed]** L1265. Reset PIN does not check uniqueness and does not end a running POS session **[Confirmed]** (POS checks PIN only at sign-in/approval).

### F51 Billing history and edit audit
- **Tab**: "Billing history"; filters "Cashier" ("All cashiers" + "{short} · CSH-id"), "Counter" ("All counters" + names), status "Any status", "Completed", "Edited", "Voided"; strip "Bills", "Sales", "Cash (net)", "UPI (net)", "Udhaar", "Edits · refunds"; table "Bill", "Time", "Cashier", "Counter", "Items", "Payment", "Amount", "Status"; edit log line per edited bill: "Rev {n} · {time} · {short}: removed Tomato 1.5 kg … · ₹308 → ₹248 · refund ₹60 UPI · VP-R-2627-000044 · approved by … · {reason}"; empty "No bills for this filter." **[Confirmed]** L355–364, L1287–1299.
- **Actions**: row → Invoices with that bill selected **[Confirmed]** L1298.
- **Dependencies**: POS `bills[].log` (S375).

### F52 Create cashier
- Modal "Create cashier" — "Gets the next ID: CSH-NNN. Every bill and edit is logged to it."; "Link to employee" chips ("Not on staff list" + active employees without a login, "{first} · EMP-id"); "Name"; "4-digit PIN" (pre-filled random); "Role" chips "Cashier", "Manager · can approve edits" (auto Manager when the linked employee is a Store manager); "Assign to counter (optional)" ("Not now" + unlocked counters, "· replaces {short}") **[Confirmed]** L596–604, L1301–1309.
- **Output**: `addCashier` → `CSH-NNN`; optional `updateTerminal(term, {cashier, online: true})`; switches to "Cashiers" tab; toast "Cashier CSH-005 created · PIN 4821" **[Confirmed]** L1310.
- **Validation (exact)**: "Enter a name or link an employee." · "PIN must be 4 digits." · "An active cashier with this name already exists." · "Pick a different PIN. Another cashier uses it." (active cashiers only; owner PIN not checked) **[Confirmed]** L1305.

### F53 Add POS terminal
- Modal "Add POS terminal" — "Gets the next ID: POS-NN. Open the POS on the new device and pick this counter to pair it."; "Counter name" (default "Counter {N+1}"), "Location in shop" ("e.g. Near the billing exit"), "Device" ("e.g. Android tablet · 58 mm printer") **[Confirmed]** L606–611, L1313–1317.
- **Output**: `addTerminal` → `POS-NN` (sample next POS-04), defaults location "Not set", device "Not paired yet", offline, unlocked; toast "{name} added · POS-04" **[Confirmed]** L1318, S389.
- **Validation (exact)**: "Name the counter." · "A counter with this name already exists." **[Confirmed]** L1316. No delete/rename UI.

Source: L327–366, L596–611; logic L1263–1320; S383–390; POS L264–276.

---

## M. Staff & roles (page key `staff`)

### F54 Role preview and lock screen
- **Purpose**: "View the panel as" "Owner" / "Manager" / "Cashier" — a prototype switch that changes `state.role`; note "Sees everything" / "Cost & profit hidden, shown as a lock"; toast "Viewing as {role}[ · cost and profit hidden]" **[Confirmed]** L294, L898–900.
- **Lock screen**: on Employees & salary, Cashiers & POS and Expenses & advances, the Cashier role sees "No access for this role" with "Cashier accounts can’t open {employee and salary records | cashier and terminal management | shop expenses and staff advances}. Switch the role in Staff & roles to preview Owner or Manager." **[Confirmed]** L303–305, L1062, L1190–1191.
- **Users**: anyone can switch — the page itself is not role-checked **[Confirmed]**.

### F55 Staff cards
- Four hard-coded cards: "Anil Shah" Owner "Online now"; "Sunita" Manager "12 min ago"; "Ramesh" "Cashier · Counter 1" "Billing now"; "Pooja" Cashier "Yesterday"; each with mobile and "PIN ••••" **[Confirmed]** L295, L901. Not read from `employees`/`cashiers`.

### F56 Permission matrix
- Display-only table "Permission" × "Owner", "Manager", "Cashier" with 12 rows; the data has a fourth column that is sliced off **[Confirmed]** L903. Full matrix and contradictions in [roles-permissions.md](roles-permissions.md#in-app-staff--roles-matrix).

### F57 Add staff
- **Status**: **Placeholder in v3**. "Add staff" → toast "Demo only" **[Confirmed]** L294, L1416. Staff are actually added via [F38](#f38-add-employee-with-optional-pos-login) and [F52](#f52-create-cashier).

Source: L292–305; logic L898–903, L1062, L1189–1192.

---

## N. Settings

### F58 Shop profile and UPI ID
- **Status**: **Placeholder in v3** (display only). Inputs "Shop name" (Veggie Point), "Phone" (+91 98200 12345), "Address on bills" (Shop 4, Green Market Road, Andheri West, Mumbai 400053) and "UPI ID shown on QR" (veggiepoint@okaxis) have values but no change handler or save **[Confirmed]** L443, L448. "Test QR for ₹1. Scan it with your phone to check the ID." shows a generated pattern, not a real UPI QR **[Confirmed]** L909, S493–499.

### F59 GST mode
- Segmented "Not registered" / "Regular GST" → `setGst('none'|'regular')`; toasts "Bills now print as “Tax Invoice”" / "Bills now print as “Bill”"; preview with "GSTIN 27ABCDE1234F1Z5"; note "Regular GST: GSTIN, HSN codes and tax split print on every invoice. GST summary report turns on." / "Not registered: bills print as “Bill” with no tax lines. Switch any time when you register." **[Confirmed]** L444, L905–907.
- **Business rules**: affects the Admin Invoices preview title only; no tax lines are computed; POS v3 does not read `settings.gst` **[Confirmed]** (POS integration notes). No event is written.

### F60 Invoice series
- "Invoice series" shows next numbers: "Counter bills" `VP-C-2627-000213`, "Credit notes" `VP-R-2627-0000{cn}` (string concatenation — correct only while `cn` has two digits), "Udhaar receipts" `VP-P-2627-000019`, "Offline bills (Counter 1)" `VP-OFF-C1-0001` (fixed text) **[Confirmed]** L908.

### F61 Setup wizard
- **Status**: **Placeholder in v3** (choices not saved). "Run setup wizard" ("Six short steps: shop, GST, UPI, products, staff and printer.") opens 6 steps — "Your shop details", "Are you GST registered?", "How do customers pay?", "Add your products" ("Start with 24 common items" / "Import from Excel" / "Add one by one"), "Who bills at the counter?", "Connect the bill printer" ("80 mm printer found · USB", "58 mm Bluetooth printer", "No printer yet · Share bills on WhatsApp instead"); "Back", "Continue"/"Finish setup", "Skip for now"; done screen "You're ready to bill!" with "Go to dashboard" (closes only) **[Confirmed]** L623–637, L911–918.

Source: L439–453, L623–637; logic L905–918.
