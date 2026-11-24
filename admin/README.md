# Veggie Point Admin Panel v3 — Documentation

This is the product documentation for the **Admin Panel v3**, the back office of Veggie Point (a neighbourhood vegetable and grocery shop in Andheri, Mumbai). It is written from the Admin v3 design (`ui-refrence/Admin v3.dc.html`) and the shared prototype store (`ui-refrence/vp-store-v2.js`), with POS v3 (`ui-refrence/POS v3.dc.html`) consulted for how POS consumes Admin data. It is meant to let a developer, designer or QA engineer rebuild and test Admin behaviour without opening the design. Statements are tagged **[Confirmed]**, **[Inferred]**, **[Proposed]** or **[Unknown]**; prototype-only mechanics (fake sign-in, fixed dates, `localStorage` sync, hard-coded samples) are labelled as such.

## Application overview

- 13 sidebar pages from "Dashboard" to "Settings"; no Orders or Online Store page in v3 **[Confirmed]**.
- Core loop: the owner types each morning's purchase cost, the selling price follows the product margin and goes live on every POS counter; Admin then watches sales, stock, udhaar, expenses and payroll, and administers POS counters and cashier PINs.
- Roles: Owner ("Anil Shah"), Manager ("Sunita Rao"), Cashier — switched in the prototype by "View the panel as" on Staff & roles.
- Entity IDs shared with POS: Counter Bill `VP-C-2627-NNNNNN`, Credit Note `VP-R-2627-NNNNNN`, Udhaar Payment Receipt `VP-P-2627-NNNNNN`, Employee `EMP-NNN`, Staff Payment `SAL-NNNNN`, Advance Request `ADV-NNN`, Expense `EXP-NNNN`, Cashier `CSH-NNN`, Terminal `POS-NN` ("Counter N").

Read [overview.md](overview.md) first.

## Documentation structure

| File | Contents |
|---|---|
| [README.md](README.md) | This index |
| [overview.md](overview.md) | Purpose, business problems, users, responsibilities, relation to POS and the online store, product structure |
| [features.md](features.md) | 61 features grouped by sidebar page, placeholders marked |
| [functionality.md](functionality.md) | Shared UI patterns, per-component interaction catalogue, QA checklist |
| [data-model.md](data-model.md) | Entities and field tables, enums, lifecycles, relationships, ownership, proposed structure |
| [workflows.md](workflows.md) | 33 business workflows with flowcharts |
| [user-flows.md](user-flows.md) | Owner, Manager and Cashier (preview) journeys |
| [roles-permissions.md](roles-permissions.md) | Enforced permission matrix, in-app matrix, contradictions with logic and POS |
| [integrations.md](integrations.md) | UPI, WhatsApp, printing, PDF, CSV/Excel, bank refs, GST, photo upload, POS data link |
| [open-questions.md](open-questions.md) | Edge cases and open questions (business, technical, integration, UX) |
| [diagrams/admin-diagrams.md](diagrams/admin-diagrams.md) | Navigation map, workflow sequences, ER diagram, salary and advance logic |
| [pages/README.md](pages/README.md) | Page index with role visibility per page |

Page documents (one per page plus the app shell):

| Page doc | Covers |
|---|---|
| [pages/app-shell-and-login.md](pages/app-shell-and-login.md) | Sign-in, sidebar, header, bell, toasts, live sync, render merge order |
| [pages/dashboard.md](pages/dashboard.md) | Dashboard |
| [pages/prices.md](pages/prices.md) | Prices & stock |
| [pages/products.md](pages/products.md) | Products, product form, margin editor |
| [pages/stock.md](pages/stock.md) | Stock & wastage |
| [pages/customers.md](pages/customers.md) | Customers, udhaar |
| [pages/invoices.md](pages/invoices.md) | Invoices |
| [pages/payments.md](pages/payments.md) | Payments & day close |
| [pages/reports.md](pages/reports.md) | Reports |
| [pages/employees-and-salary.md](pages/employees-and-salary.md) | Employees & salary |
| [pages/expenses.md](pages/expenses.md) | Expenses & advances |
| [pages/cashiers-and-pos-terminals.md](pages/cashiers-and-pos-terminals.md) | Cashiers & POS |
| [pages/staff-and-roles.md](pages/staff-and-roles.md) | Staff & roles |
| [pages/settings.md](pages/settings.md) | Settings, setup wizard |

Cross-application documents:
- [../README.md](../README.md) — documentation home for Admin, POS and their integration.
- [../admin-pos-integration.md](../admin-pos-integration.md) — how Admin and POS exchange data.
- [../pos/README.md](../pos/README.md) — POS v3 documentation.

## Page index (sidebar order)

| # | Exact label | Internal page key | Purpose | Cashier preview | Page doc |
|---|---|---|---|---|---|
| — | "Sign in to the back office" + shell | — | Sign-in, navigation, bell, search placeholder | — | [app-shell-and-login.md](pages/app-shell-and-login.md) |
| 1 | Dashboard | `dashboard` | Sales, expenses, net cash, profit estimate, to-dos | Masked | [dashboard.md](pages/dashboard.md) |
| 2 | Prices & stock | `prices` | Daily cost entry → prices; loose-item availability | Usable | [prices.md](pages/prices.md) |
| 3 | Products | `products` | Catalogue, product form, margins | Masked | [products.md](pages/products.md) |
| 4 | Stock & wastage | `stock` | Stock levels, add stock, wastage, mismatches | Usable | [stock.md](pages/stock.md) |
| 5 | Customers | `customers` | Directory, udhaar ledger, receive payment | Usable | [customers.md](pages/customers.md) |
| 6 | Invoices | `invoices` | Bill list, receipt preview, reprint | Usable | [invoices.md](pages/invoices.md) |
| 7 | Payments & day close | `payments` | Mode totals, cash count, day close, UPI matching | Usable | [payments.md](pages/payments.md) |
| 8 | Reports | `reports` | Report hub, 3 built reports | Usable | [reports.md](pages/reports.md) |
| 9 | Employees & salary | `employees` | Staff, salary status, payments, add/edit | Locked | [employees-and-salary.md](pages/employees-and-salary.md) |
| 10 | Expenses & advances | `expenses` | Expenses, bills to pay, budgets, advances, CSV | Locked | [expenses.md](pages/expenses.md) |
| 11 | Cashiers & POS | `terminals` | Terminals, cashier logins, billing history | Locked | [cashiers-and-pos-terminals.md](pages/cashiers-and-pos-terminals.md) |
| 12 | Staff & roles | `staff` | Role preview, staff cards, permission matrix | Usable | [staff-and-roles.md](pages/staff-and-roles.md) |
| 13 | Settings | `settings` | Shop profile (display), GST, series, UPI test QR, wizard | Usable | [settings.md](pages/settings.md) |

## Feature index

| Sidebar area | Features (see [features.md](features.md)) |
|---|---|
| App shell | [F1 Sign-in](features.md#f1-back-office-sign-in) · [F2 Navigation](features.md#f2-sidebar-navigation) · [F3 Activity bell](features.md#f3-activity-bell) · [F4 Global search (placeholder)](features.md#f4-global-search) · [F5 Live sync](features.md#f5-live-sync-and-kpi-count-up) |
| Dashboard | [F6 Range and headline cards](features.md#f6-range-selector-and-headline-cards) · [F7 Quick actions](features.md#f7-quick-actions) · [F8 KPI strip](features.md#f8-kpi-strip-drill-down) · [F9 Charts](features.md#f9-dashboard-charts) · [F10 Needs attention](features.md#f10-needs-attention-list) |
| Prices & stock | [F11 Daily cost entry](features.md#f11-daily-cost-entry-and-auto-price) · [F12 Availability toggle](features.md#f12-loose-item-availability-toggle) |
| Products | [F13 List](features.md#f13-product-catalogue-list) · [F14 Edit product](features.md#f14-edit-product) · [F15 Add product (placeholder)](features.md#f15-add-product) · [F16 Delete (placeholder)](features.md#f16-delete-product) · [F17 Photos (placeholder)](features.md#f17-product-photos) · [F18 Margin editor](features.md#f18-margin-editor) |
| Stock & wastage | [F19 Overview](features.md#f19-stock-overview) · [F20 Add stock](features.md#f20-add-stock) · [F21 Wastage](features.md#f21-record-wastage) · [F22 Mismatches](features.md#f22-mismatch-count-and-correct) |
| Customers | [F23 Directory](features.md#f23-customer-directory) · [F24 Drawer and ledger](features.md#f24-customer-drawer-and-udhaar-ledger) · [F25 Receive udhaar](features.md#f25-receive-udhaar-payment) |
| Invoices | [F26 Lookup and preview](features.md#f26-bill-lookup-and-receipt-preview) · [F27 Reprint](features.md#f27-reprint-as-duplicate) · [F28 PDF/WhatsApp/Return/Cancel (placeholder)](features.md#f28-pdf-whatsapp-return-cancel) |
| Payments & day close | [F29 Mode KPIs](features.md#f29-payment-mode-kpis) · [F30 Day close](features.md#f30-cash-count-and-day-close) · [F31 UPI matching](features.md#f31-upi-matching-checklist) |
| Reports | [F32 Hub and built reports](features.md#f32-report-hub-and-built-reports) · [F33 Unbuilt reports and Excel (placeholder)](features.md#f33-unbuilt-reports-and-export-excel) |
| Employees & salary | [F34 Register](features.md#f34-employee-register-and-payroll-status) · [F35 Drawer](features.md#f35-employee-drawer) · [F36 Pay](features.md#f36-pay-salary-advance-or-bonus) · [F37 Edit/deactivate](features.md#f37-edit-employee-and-deactivate) · [F38 Add employee](features.md#f38-add-employee-with-optional-pos-login) |
| Expenses & advances | [F39 Overview](features.md#f39-expense-overview) · [F40 Add/edit](features.md#f40-add-or-edit-expense-with-bill-photo) · [F41 Bills to pay](features.md#f41-bills-to-pay-later-and-mark-paid) · [F42 Delete](features.md#f42-delete-expense) · [F43 Budgets](features.md#f43-monthly-budgets) · [F44 List and CSV](features.md#f44-expense-list-filters-and-csv-export) · [F45 Staff advances](features.md#f45-staff-advances-and-emi-adjustment) · [F46 Pay advance](features.md#f46-pay-advance-modal) |
| Cashiers & POS | [F47 KPIs](features.md#f47-pos-kpis) · [F48 Live terminals](features.md#f48-live-terminals-control) · [F49 Activity](features.md#f49-live-counter-activity) · [F50 Cashier accounts](features.md#f50-cashier-accounts) · [F51 Billing history](features.md#f51-billing-history-and-edit-audit) · [F52 Create cashier](features.md#f52-create-cashier) · [F53 Add terminal](features.md#f53-add-pos-terminal) |
| Staff & roles | [F54 Role preview and lock](features.md#f54-role-preview-and-lock-screen) · [F55 Staff cards](features.md#f55-staff-cards) · [F56 Matrix](features.md#f56-permission-matrix) · [F57 Add staff (placeholder)](features.md#f57-add-staff) |
| Settings | [F58 Profile and UPI (placeholder)](features.md#f58-shop-profile-and-upi-id) · [F59 GST mode](features.md#f59-gst-mode) · [F60 Invoice series](features.md#f60-invoice-series) · [F61 Setup wizard (placeholder)](features.md#f61-setup-wizard) |

## Related diagrams

| Diagram | Location |
|---|---|
| Navigation map | [diagrams/admin-diagrams.md](diagrams/admin-diagrams.md#1-navigation-map) |
| Daily cost to live POS price (sequence) | [diagrams/admin-diagrams.md](diagrams/admin-diagrams.md#2-daily-cost-to-live-pos-price) |
| POS control from Admin (sequence) | [diagrams/admin-diagrams.md](diagrams/admin-diagrams.md#3-pos-control-from-admin-cashiers-and-pos) |
| Salary and advance logic | [diagrams/admin-diagrams.md](diagrams/admin-diagrams.md#4-salary-and-advance-logic) |
| Entity relationships (overview) | [diagrams/admin-diagrams.md](diagrams/admin-diagrams.md#5-entity-relationships) |
| Expense entry and payment (state) | [diagrams/admin-diagrams.md](diagrams/admin-diagrams.md#6-expense-entry-and-payment) |
| Day close (state) | [diagrams/admin-diagrams.md](diagrams/admin-diagrams.md#7-day-close-screen-state-only) |
| Product structure | [overview.md](overview.md#product-structure) |
| Entity relationships with fields | [data-model.md](data-model.md#relationships) |
| Entity lifecycles (expense, advance, salary status, terminal, bill, mismatch) | [data-model.md](data-model.md#entity-lifecycles) |
| Workflow flowcharts (W2, W8, W9, W11, W12, W17, W20, W26) | [workflows.md](workflows.md) |
| Role entry flow | [user-flows.md](user-flows.md#entry-for-every-role) |

## Key facts at a glance

- Price rule: `price = max(1, round(cost × (1 + margin / 100)))`; saved costs go live on POS at once; existing bills keep their prices **[Confirmed]**.
- Owner-only (enforced): margins, product cost/margin/price, paying salaries, adding/editing employees, budgets, monthly deduction changes, deleting expenses **[Confirmed]**.
- Cashier preview is locked out of only three pages (Employees & salary, Expenses & advances, Cashiers & POS); the in-app matrix promises more restrictions than the logic enforces — see [roles-permissions.md](roles-permissions.md#contradictions) **[Confirmed]**.
- Admin controls POS sessions: "Sign out", "Lock", cashier disable and reassignment end a POS session; "Reset PIN" does not **[Confirmed]**.
- Not persisted: day close, UPI matching, reprint flags, role preview **[Confirmed]**.
- Placeholders: global search, Add/Delete product, product photos, Invoices PDF/WhatsApp/Return/Cancel, five reports, Excel export, Add staff, shop profile/UPI editing, setup wizard **[Confirmed]**.
