# 04 — Admin Backend Specification

> **Status:** Approved baseline for v1 (review copy) · **Owner:** Admin Backend team · **Applies to:** `apps/admin-api` (`@vp/admin-api`), its contract package `@vp/admin-contracts`, and the Admin-owned schemas in `packages/database`
>
> **This spec is the implementation authority for apps/admin-api.** It implements [02 System Architecture](02_SYSTEM_ARCHITECTURE.md), [13 API Contract Strategy](13_API_CONTRACT_STRATEGY.md), [14 Database Architecture](14_DATABASE_ARCHITECTURE.md) and [07 Workspace Architecture](07_PNPM_WORKSPACE_ARCHITECTURE.md); it refines them and never contradicts them. Where this document found a gap or a conflict in those documents it does **not** silently deviate: the item is listed in [Appendix Z](#appendix-z--proposed-changes-to-foundation-documents) and the behaviour the build uses until the foundation document is updated is stated there. Business requirements come only from the product documentation in [`docs/admin`](../admin/README.md), [`docs/pos`](../pos/README.md) and [`admin-pos-integration.md`](../admin-pos-integration.md).

**Evidence tags** (same meaning as in 02):

| Tag | Meaning |
|---|---|
| **[Confirmed]** | Established by the product documentation (which cites the v3 designs). Exact UI strings quoted from those documents are in "double quotes". |
| **[Inferred]** | Strongly implied by the product documentation. |
| **[Decision]** | Production design choice made in SPEC_TECHNICAL (here or in 02/13/14 and the ADRs in [decisions/](decisions/README.md)). |
| **[Open]** | Needs a product decision. Global items use the ids `OD-nn` of the [Open decisions register](01_PROJECT_OVERVIEW.md#6-open-decisions-register); items discovered here use `AB-OQ-n` ([Open decisions affecting this app](#open-decisions-affecting-this-app)). The build implements the stated default until answered. |
| **Placeholder in v3** | The design shows the control but it only toasts / writes nothing. No endpoint is built unless an OD default says so. |

Feature ids `F1`–`F61` refer to the [Admin feature catalogue](../admin/features.md#feature-index); workflow ids `W1`–`W33` to [admin/workflows.md](../admin/workflows.md); QA cases `E1`–`E18` to [admin/open-questions.md](../admin/open-questions.md#edge-cases-for-qa).

---

## Contents

- [A. Backend overview](#a-backend-overview)
- [Ownership & Responsibility Boundaries](#ownership--responsibility-boundaries)
- [B. Backend architecture](#b-backend-architecture)
- [C. API design](#c-api-design)
  - [C.0 Conventions, error registry and endpoint summary](#c0-conventions-error-registry-and-endpoint-summary)
  - [C.1 Auth & shell](#c1-auth--shell) · [C.2 Dashboard](#c2-dashboard) · [C.3 Prices & stock](#c3-prices--stock) · [C.4 Products](#c4-products) · [C.5 Stock & wastage](#c5-stock--wastage) · [C.6 Customers](#c6-customers) · [C.7 Invoices](#c7-invoices-bills) · [C.8 Payments & day close](#c8-payments--day-close) · [C.9 Reports](#c9-reports) · [C.10 Employees](#c10-employees) · [C.11 Payroll & advances](#c11-payroll--advances) · [C.12 Expenses & budgets](#c12-expenses--budgets) · [C.13 Cashiers & POS](#c13-cashiers--pos) · [C.14 Staff & roles](#c14-staff--roles) · [C.15 Settings](#c15-settings) · [C.16 Activity & events](#c16-activity--real-time-events) · [C.17 Health](#c17-health)
- [D. Database usage](#d-database-usage)
- [E. Security](#e-security)
- [F. Backend quality](#f-backend-quality)
- [G. Infrastructure integration](#g-infrastructure-integration)
- [Definition of Done for Admin Backend features](#definition-of-done-for-admin-backend-features)
- [How to Work with AI Coding Agents](#how-to-work-with-ai-coding-agents)
- [Open decisions affecting this app](#open-decisions-affecting-this-app)
- [Appendix Z — Proposed changes to foundation documents](#appendix-z--proposed-changes-to-foundation-documents)

---

## A. Backend overview

### A.1 Business responsibilities

The Admin Backend is the server-side authority for the Veggie Point back office used by the Owner and the Manager (02 §2, §6.1). It is responsible for:

| # | Responsibility | Product source |
|---|---|---|
| R1 | Authenticating back-office users (mobile + PIN), sessions, sign-out | [app shell](../admin/pages/app-shell-and-login.md), 02 §6.1 |
| R2 | Enforcing Owner/Manager permissions server-side, including omitting cost/profit/salary fields for the Manager | [roles-permissions](../admin/roles-permissions.md), 02 §7.1 |
| R3 | Catalogue: products, daily cost entry → automatic selling price, margins, availability of loose items, product create/archive (OD-19) | [prices](../admin/pages/prices.md), [products](../admin/pages/products.md) |
| R4 | Stock: receive, wastage, count & correct, mismatch handling | [stock](../admin/pages/stock.md) |
| R5 | Customers directory, udhaar ledger, udhaar payment receipts `VP-P-{FY}-NNNNNN` | [customers](../admin/pages/customers.md) |
| R6 | Read-only views of POS counter bills, revisions, credit notes; reprint audit | [invoices](../admin/pages/invoices.md), [cashiers & POS](../admin/pages/cashiers-and-pos-terminals.md) |
| R7 | Payment-mode totals, expected cash and persisted day close / reopen | [payments](../admin/pages/payments.md) |
| R8 | Dashboard KPIs and the three built reports (Daily sales, Payment modes, Wastage) derived from stored data by business date | [dashboard](../admin/pages/dashboard.md), [reports](../admin/pages/reports.md) |
| R9 | Employees, payroll (salary/bonus/advance), automatic advance recovery, pay periods | [employees & salary](../admin/pages/employees-and-salary.md) |
| R10 | Expenses, bills to pay later, budgets, bill photos, CSV export, staff advances | [expenses](../admin/pages/expenses.md) |
| R11 | POS administration: terminals, cashier logins and PINs, lock / sign-out / assign, device pairing codes (OD-06) | [cashiers & POS](../admin/pages/cashiers-and-pos-terminals.md) |
| R12 | Back-office user administration (OD-05) and settings (GST mode, shop profile, UPI ID, POS edit limit, owner approval PIN — OD-16, OD-36) | [staff & roles](../admin/pages/staff-and-roles.md), [settings](../admin/pages/settings.md) |
| R13 | Emitting every Admin-originated change into the transactional outbox and streaming all relevant events to Admin browsers over SSE; activity feed/bell queries | 02 §5 |
| R14 | Housekeeping jobs (event retention, idempotency keys, sessions, orphan files) | 14 §4.1 |

### A.2 API boundary

- Base path **`/api/admin/v1`** (13 §3), served same-origin behind nginx at `admin.<domain>` (02 §3). Health endpoints `/healthz` and `/readyz` are at the process root and are not proxied publicly ([C.17](#c17-health)).
- JSON over HTTPS; one SSE stream `GET /api/admin/v1/events/stream`; one multipart upload route (`POST /expense-photos`); one CSV download (`GET /expenses/export.csv`).
- Callers: **only** the Admin Frontend (`apps/admin-web`) and humans using `.http` files in development. No other service calls this API; the POS Backend never calls it (ADR-001).

### A.3 Modules

| Module (folder) | Owns endpoints for | Main tables written ([14](14_DATABASE_ARCHITECTURE.md)) |
|---|---|---|
| `auth` | login, logout, me | `platform.admin_sessions`, `platform.admin_users` (failed attempts) |
| `dashboard` | KPIs, attention, top products, sales by hour, money flow | — (read only) |
| `prices` | prices grid, daily cost preview/save, availability toggle | `catalog.products`, `catalog.price_history` |
| `products` | categories, products CRUD-lite, archive, bulk margins | `catalog.products`, `catalog.price_history`, `inventory.stock_*` (initial stock / form stock edit) |
| `stock` | overview, receive, wastage, mismatches, count & correct | `inventory.stock_levels`, `stock_movements`, `wastage_entries`, `stock_counts` |
| `customers` | directory, ledger, bills, udhaar receipts | `customers.customers` (`udhaar_due_paise` only), `customers.udhaar_ledger`, `finance.udhaar_receipts` |
| `invoices` | bills list/detail (also Billing history), reprint audit | `platform.audit_log` only |
| `day-close` | payment summary, UPI list, day close, reopen | `finance.day_closes` |
| `reports` | Daily sales, Payment modes, Wastage | — |
| `employees` | employee register, add (+ POS login), edit/deactivate | `staff.employees`, `staff.cashiers`, `staff.terminals` (cascade) |
| `payroll` | salary/bonus/advance payments, advances, EMI, pay periods | `staff.staff_payments`, `staff.advances`, `staff.employees.advance_emi_paise`, `staff.pay_periods` |
| `expenses` | expenses, budgets, categories, photos, CSV, overview | `finance.expenses`, `finance.expense_budgets`, `platform.files` |
| `pos-admin` | terminals, cashiers, pairing codes | `staff.terminals`, `staff.cashiers`, `staff.terminal_pairing_codes` |
| `staff` | admin users, staff overview, permission matrix | `platform.admin_users`, `platform.admin_sessions` (revoke) |
| `settings` | settings read/update, owner approval PIN | `platform.store_settings` |
| `activity` | activity feed / bell query | — |
| `events` | SSE stream | — |
| `health` | liveness / readiness | — |

Cross-cutting (in `src/shared`): permission map, outbox repository, audit repository, number-series allocator, PIN service, file storage, PG error mapping, clock.

```mermaid
flowchart LR
    subgraph AdminAPI["apps/admin-api"]
        R["Fastify routes<br/>(per module)"] --> S["Services<br/>(business rules, transactions)"]
        S --> RP["Repositories<br/>(Kysely)"]
        S --> SH["shared: outbox, audit,<br/>number series, PIN, files"]
        J["Jobs<br/>(retention, cleanup)"] --> RP
        SSE["events module<br/>SseHub"] 
        L["OutboxListener<br/>LISTEN vp_events"] --> SSE
    end
    FE["Admin Frontend"] -->|"HTTPS JSON"| R
    FE -->|"SSE"| SSE
    RP -->|"role vp_admin_app"| PG[("PostgreSQL<br/>platform · catalog · inventory<br/>staff · finance · customers<br/>(read: sales views)")]
    SH --> PG
    PG -.->|"NOTIFY vp_events"| L
    S --> FS[("FILES_DIR<br/>expense photos")]
    POSBE["POS Backend"] -->|"own role vp_pos_app"| PG
    S -.->|"5xx only"| GT["GlitchTip vp-admin-api"]
```

### A.4 Relationships

| With | Relationship | Rules |
|---|---|---|
| **Admin Frontend** | Sole client. Contract = `@vp/admin-contracts` (Zod) + `@vp/api-core` (envelope, pagination, events). | Server is authoritative for every amount, permission and validation; FE previews use the same `@vp/domain` functions (02 §9 F4). Events are invalidation hints (13 §7). |
| **PostgreSQL** | Connects as `vp_admin_app` (14 §2.2) through `@vp/database` `createDb()`; pool max 10 + 1 dedicated LISTEN connection (14 §9). | Writes only Admin-owned tables and the shared-write columns granted in 14 §2.3; reads POS data only through the objects in 13 §8. |
| **POS Backend** | **Indirect only** — shared database + outbox (ADR-001, ADR-002). | Admin changes control fields (`staff.terminals.locked`, `session_epoch`, `device_epoch`, `assigned_cashier_id`, `staff.cashiers.active`, `pin_hash`, `store_settings.*`) and emits events; the POS Backend reacts (02 §6.3). Admin never calls POS HTTP, never writes `sales.*`. |
| **GlitchTip** | `@sentry/node` initialised by `@vp/server-core` `initGlitchTip()` with project `vp-admin-api`. | Only 5xx/unexpected errors (02 §13). |

---

## Ownership & Responsibility Boundaries

### What the Admin Backend owns

| Area | Owned items |
|---|---|
| Code | `apps/admin-api/**`; `packages/admin-contracts/**` (with Admin FE as co-reviewer, 07 §12.4) |
| Schemas & migrations | `platform`, `catalog`, `inventory`, `staff`, `finance`, `customers` (14 §2.1). `inventory` and `customers` migrations also need POS Backend review because POS writes them (07 §12.4). |
| Data (sole writer) | Settings, number series rows `VP-P`, `EMP`, `SAL`, `ADV`, `EXP`, `CSH`, `POS`; admin users/sessions; audit log (Admin actions); files; Admin idempotency keys; categories, products, price history; stock receipts/wastage/counts; employees, payments, advances, pay periods; cashiers (identity, PIN hash, role, active); terminals (name, location, device label, printer width, lock, assignment, epochs); pairing codes (create); expenses, expense categories, budgets, day closes, udhaar receipts; udhaar ledger `payment` rows; `customers.udhaar_due_paise` |
| Business rules | Price-from-cost and margins, big-change detection (via `@vp/domain`), stock adjustments, udhaar receipt cap, day-close expected cash, pay status / recovery / advance limits (via `@vp/domain`), expense duplicate rule, cashier PIN uniqueness incl. owner approval PIN, Admin RBAC and field omission |
| Activity | Admin-originated outbox events and their activity sentences; the bell/feed query over all events |

### What it consumes

| Source | Objects / columns relied on (contract per 13 §8) | Used by |
|---|---|---|
| POS-owned `sales.bills` | `id, bill_no, terminal_id, cashier_id, customer_id, customer_name_snapshot, customer_mobile, rev, status, subtotal_paise, round_off_paise, total_paise, business_date, created_at, edited_at` | invoices, dashboard, reports, customers (lifetime spend, bill history), cashier stats |
| `sales.bill_current_lines` (view) | `bill_id, line_no, product_id, product_name_snapshot, product_name_hi_snapshot, unit_snapshot, unit_price_paise, qty_milli, amount_paise` | invoice detail, item counts, top products |
| `sales.bill_payments` | `bill_id, rev, direction, mode, amount_paise, business_date, created_at` | invoice payments, net per mode, UPI list, split-bill count |
| `sales.bill_edits`, `sales.bill_edit_lines`, `sales.credit_notes` | as defined in 14 §4.7 (`bill_id, from_rev, to_rev, edited_by_cashier_id, terminal_id, approval_reason, approved_by_cashier_id, approved_by_owner, approver_name_snapshot, reason, from_total_paise, to_total_paise, delta_paise, settlement_mode, created_at`; `edit_id, product_id, change_milli`; `cn_no, bill_id, edit_id, amount_paise, mode, created_at`) | invoice revisions, billing-history log line, "Bill edits today" |
| `sales.daily_mode_totals` (view) | `business_date, terminal_id, mode, sale_paise, refund_paise, collect_paise, net_paise, bill_count, void_count` | payment KPIs, expected cash, payment split, Payment modes report |
| `sales.terminal_live_status` (view) | `terminal_id, cashier_id, session_started_at, device_last_seen_at, is_online, bills_today, sales_today_paise, last_bill_at` | Live terminals, cashier "Counter now", staff overview |
| POS-written columns in Admin tables | `inventory.stock_levels.on_hand_milli / mismatch / mismatch_since`, `inventory.stock_movements` (types `sale`, `bill_edit`), `customers.customers` rows/`visits`/`last_seen_at`/placeholder `name`, `staff.terminal_pairing_codes.consumed_at` | stock pages, customers, pairing state |
| Events from POS (`platform.app_events`) | `bill.completed`, `bill.edited`, `bill.customer_set`, `customer.updated`, `stock.changed`, `terminal_session.changed`, `terminal.heartbeat_lost` | SSE fan-out to Admin FE, activity feed |
| Shared packages | `@vp/domain`, `@vp/api-core`, `@vp/admin-contracts`, `@vp/database`, `@vp/server-core` (07 §4) | everywhere |

### What it exposes

| Exposed | Detail |
|---|---|
| HTTP API | The [endpoint catalogue](#c0-conventions-error-registry-and-endpoint-summary) under `/api/admin/v1` |
| SSE | `GET /api/admin/v1/events/stream` ([C.16](#c16-activity--real-time-events)) |
| Outbox events emitted (02 §5.2) | `product.updated`, `stock.changed` (Admin-originated), `cashier.updated`, `terminal.updated`, `settings.updated`, `customer.updated` (udhaar receipt), `expense.changed`, `staff.changed`, `day_close.changed` (new — [Z-5](#appendix-z--proposed-changes-to-foundation-documents)) |
| Control fields read by POS BE | `staff.terminals.locked / session_epoch / device_epoch / assigned_cashier_id`, `staff.cashiers.active / pin_hash / credential_version`, `platform.store_settings.edit_limit_paise / owner_approval_pin_hash / owner_approver_name / gst_mode`, `staff.terminal_pairing_codes.code_hash / expires_at` |
| CLI | `pnpm --filter @vp/admin-api cli create-owner …`, `cli reset-owner-pin …` (14 §8, 02 §6.1); dev-only `cli pairing-code --terminal POS-01` (prints a fresh pairing code using the same service as endpoint #75; refuses when `NODE_ENV=production`) so POS developers can pair before the Admin UI exists |

### What the Admin Backend must never implement

| Never | Why / who owns it |
|---|---|
| Creating, editing, voiding bills; credit notes; refunds; bill numbering `VP-C` / `VP-R` | POS BE (ADR-001). Admin Invoices "Return"/"Cancel" are not implemented (OD-33). |
| Writing any `sales.*` table or view | Grants forbid it (14 §2.3) |
| POS cashier sign-in, POS session cookies, ending a POS session directly, PIN verification for POS sign-in or bill-edit approval, PIN lockout at the counter | POS BE (02 §6.2–6.4). Admin only changes control fields. |
| Device token issuance, consuming pairing codes, heartbeats, online/offline sweeping | POS BE |
| WhatsApp sending of any kind (Invoices "WhatsApp", day-close "summary sent to owner") | Excluded (ADR-010, 02 §14) |
| PDF invoices, Excel export/import, the five unbuilt reports, global search, setup wizard persistence | Placeholders (OD-35, F4, F33, F61) |
| GST tax computation, discounts, online-store fields, offline bill numbering | Out of scope (OD-14, OD-32, 02 §14) |
| Display formatting for the UI (`₹1,234.50`, `DD-MM-YYYY`, "9:12 AM", "1.250 kg", relative time, chip labels) | Frontend via `@vp/domain` formatters (02 §9 F1). Exception: stored activity sentences and exact error messages, which the server composes with the same `@vp/domain` formatters. |
| Receipt rendering / printing, UPI QR rendering | Frontend (`@vp/receipt`, OD-15) |
| Writing `customers.customers.visits`, `last_seen_at`, `name`, `name_is_placeholder` | POS-written columns |
| Counter credit sales / udhaar limit enforcement | OD-07 (no counter credit in v1) |

### Belongs to other teams

| Item | Owner |
|---|---|
| UI, client-side validation display, TanStack Query keys, event→query invalidation table, "Viewing as" preview | Admin Frontend ([03](03_ADMIN_FRONTEND_SPEC.md)) |
| `sales` schema, its views (`bill_current_lines`, `daily_mode_totals`, `terminal_live_status`), POS reactions to Admin control fields | POS Backend ([06](06_POS_BACKEND_SPEC.md)) |
| `@vp/domain`, `@vp/api-core`, `@vp/server-core`, `@vp/database` infrastructure (Admin BE contributes via PR, tech lead approves) | Tech lead (07 §4) |
| nginx, Docker, backups, restore drills, CI pipeline | Tech lead / infra ([12](12_DEVELOPMENT_WORKFLOW.md)) |

### Contracts that must be agreed before implementation

| # | Contract | Agreed with | Blocking |
|---|---|---|---|
| K1 | Zod schemas + fixtures in `@vp/admin-contracts` for each endpoint in §C (13 §1) | Admin FE | each endpoint |
| K2 | Error codes added to `@vp/api-core/errors.ts` ([C.0.3](#c03-error-code-registry-admin)) | Tech lead | all |
| K3 | Event payload schemas for Admin-emitted events ([C.16.3](#c163-events-emitted-by-the-admin-backend)) incl. new `day_close.changed` in `@vp/api-core/events.ts` | Tech lead, Admin FE, POS BE | SSE, every command |
| K4 | Column lists of POS-owned objects (13 §8) incl. the **meaning** of `daily_mode_totals.business_date` (= money-movement date of `bill_payments`) and `terminal_live_status.bills_today/sales_today_paise` (= today's business date, non-voided) — [Z-21](#appendix-z--proposed-changes-to-foundation-documents) | POS BE | dashboard, day close, terminals |
| K5 | POS reactions to Admin control fields (02 §6.3) incl. sign-out also clearing `assigned_cashier_id`, unpair via `device_epoch`, and **no activity text** on `terminal_session.changed` when the session was ended by an Admin action (Admin writes the sentence) | POS BE | pos-admin module |
| K6 | Pairing code format and hash: 8 chars from alphabet `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, displayed `XXXX-XXXX`, stored `code_hash = sha256(utf8(uppercase code without dash))` | POS BE | pairing |
| K7 | `@vp/domain` functions used here: `priceFromCost`, `isBigCostChange`, `payStatus`, `advanceInstalmentPaise`, `fyCode`, `businessDate`, `formatInr`, `formatQty`, `formatPayMonth`, `normaliseMobile`, `LOW_STOCK_MILLI = 3000` | Tech lead, POS BE | prices, payroll, stock |
| K8 | Column lists of Admin views `finance.expense_book` and `staff.employee_balances` ([Z-4](#appendix-z--proposed-changes-to-foundation-documents)) | DB owner | expenses, payroll |
| K9 | Constraint names relied on by PG error mapping ([Z-6](#appendix-z--proposed-changes-to-foundation-documents)) | DB owner | error mapping |

---

## B. Backend architecture

### B.1 Folder structure

```text
apps/admin-api/
├── package.json                 # @vp/admin-api; scripts dev/build/start/test/typecheck/lint/cli
├── tsconfig.json                # extends @vp/tsconfig/node.json, "@/*": ["./src/*"]
├── tsup.config.ts               # entry src/main.ts + src/cli/index.ts; noExternal [/^@vp\//]
├── vitest.config.ts             # projects: unit (no DB) and integration (DB: *.int.test.ts, test/integration/)
├── .env.example
├── src/
│   ├── main.ts                  # loadEnv → createContainer → buildApp → listen → startJobs; SIGTERM drain
│   ├── app.ts                   # buildApp(container): FastifyInstance (plugin order B.2)
│   ├── container.ts             # createContainer(env): plain factory wiring (B.4)
│   ├── config/env.ts            # EnvSchema (Zod) + loadEnv
│   ├── plugins/
│   │   ├── csrf.ts              # X-VP-Client + Origin check on mutating methods
│   │   ├── auth.ts              # vp_admin_sid → req.actor (or 401)
│   │   ├── rbac.ts              # route config.permission → 403
│   │   ├── idempotency.ts       # @vp/server-core idempotency bound to platform.idempotency_keys
│   │   ├── if-match.ts          # requires/parses If-Match where route config.ifMatch = true
│   │   ├── rate-limit.ts        # @fastify/rate-limit config per route
│   │   ├── request-log.ts       # one log line per request: route pattern, status, ms, actor, role (F.6)
│   │   └── sse.ts               # SseHub + OutboxListener lifecycle (onReady/preClose)
│   ├── shared/
│   │   ├── permissions.ts       # PERMISSIONS, ROLE_PERMISSIONS, can(), assertCan()
│   │   ├── actor.ts             # AdminActor type
│   │   ├── errors.ts            # Admin AppError subclasses + factory per code (C.0.3)
│   │   ├── pg-error-map.ts      # SQLSTATE + constraint name → AppError
│   │   ├── pg-errors.ts         # uniqueViolation(error) → constraint name, for check-then-insert races
│   │   ├── transaction.ts       # inTransaction(db, work): one retry after a deadlock (B.6)
│   │   ├── clock.ts             # Clock { now(): Date } (system / fixed for tests)
│   │   ├── pin.ts               # hash, verify, needsRehash, verifyDummy: the only module calling argon2 (E.6)
│   │   ├── pin-registry.ts      # advisory lock 7101 + "is this PIN an active cashier's?" (02 §6.4, E.6)
│   │   ├── mask.ts              # maskMobile: XXXXX + last 5 (E.11)
│   │   ├── version.ts           # updated_at ↔ version number ↔ ETag
│   │   ├── activity-text.ts     # every stored activity sentence (single place)
│   │   ├── csv.ts               # RFC 4180 writer with formula-injection guard
│   │   ├── file-store.ts        # FILES_DIR read/write/unlink, magic-byte sniffing
│   │   └── repositories/
│   │       ├── outbox.repository.ts         # insertEvent(trx, AppEventInput)
│   │       ├── audit.repository.ts          # insertAudit(trx, AuditInput)
│   │       ├── number-series.repository.ts  # allocate(trx, key, fyCode?) → code
│   │       ├── pin-registry.repository.ts   # lock 7101, active cashier PIN hashes
│   │       ├── idempotency.repository.ts    # IdempotencyStore over platform.idempotency_keys
│   │       └── files.repository.ts
│   ├── modules/
│   │   ├── auth/            auth.routes.ts auth.service.ts auth.repository.ts auth.mapper.ts auth.int.test.ts
│   │   ├── dashboard/       dashboard.routes.ts dashboard.service.ts dashboard.repository.ts dashboard.int.test.ts
│   │   ├── prices/          prices.routes.ts prices.service.ts prices.repository.ts prices.mapper.ts prices.int.test.ts
│   │   ├── products/        products.routes.ts products.service.ts products.repository.ts products.mapper.ts products.int.test.ts
│   │   ├── stock/           stock.routes.ts stock.service.ts stock.repository.ts stock.mapper.ts stock.int.test.ts
│   │   ├── customers/       customers.routes.ts customers.service.ts customers.repository.ts customers.mapper.ts customers.int.test.ts
│   │   ├── invoices/        invoices.routes.ts invoices.service.ts invoices.repository.ts invoices.mapper.ts invoices.int.test.ts
│   │   ├── day-close/       day-close.routes.ts day-close.service.ts day-close.repository.ts day-close.int.test.ts
│   │   ├── reports/         reports.routes.ts reports.service.ts reports.repository.ts reports.int.test.ts
│   │   ├── employees/       employees.routes.ts employees.service.ts employees.repository.ts employees.mapper.ts employees.int.test.ts
│   │   ├── payroll/         payroll.routes.ts payroll.service.ts payroll.repository.ts payroll.mapper.ts payroll.int.test.ts
│   │   ├── expenses/        expenses.routes.ts expenses.service.ts expenses.repository.ts expenses.mapper.ts
│   │   │                    expenses.csv.ts expense-photos.routes.ts budgets.routes.ts expenses.int.test.ts
│   │   ├── pos-admin/       terminals.routes.ts cashiers.routes.ts pos-admin.service.ts pos-admin.repository.ts
│   │   │                    pos-admin.mapper.ts pos-admin.int.test.ts
│   │   ├── staff/           staff.routes.ts staff.service.ts staff.repository.ts staff.int.test.ts
│   │   ├── settings/        settings.routes.ts settings.service.ts settings.repository.ts settings.int.test.ts
│   │   ├── activity/        activity.routes.ts activity.service.ts activity.repository.ts activity.int.test.ts
│   │   ├── events/          events.routes.ts events.int.test.ts
│   │   └── health/          health.routes.ts
│   ├── jobs/
│   │   ├── scheduler.ts                 # runEvery(name, ms, lockKey, fn)
│   │   ├── event-retention.job.ts
│   │   ├── idempotency-cleanup.job.ts
│   │   ├── session-cleanup.job.ts
│   │   └── orphan-files.job.ts
│   └── cli/
│       ├── index.ts                     # entry (dist/cli.js): env → container → run.ts
│       ├── run.ts                       # dispatch: create-owner | reset-owner-pin | pairing-code (dev only)
│       ├── prompt.ts                    # hidden PIN prompts (raw terminal) or one PIN per piped line
│       ├── inputs.ts                    # name / mobile / PIN rules shared with the contracts
│       ├── create-owner.ts
│       └── reset-owner-pin.ts
├── test/
│   ├── helpers/  test-db.ts  build-test-app.ts  factories.ts  login.ts  fixed-clock.ts
│   ├── integration/  money-flows.test.ts  pos-control.test.ts  rbac-matrix.test.ts  field-omission.test.ts
│   └── contract/  routes.contract.test.ts  events.contract.test.ts   # responses: every route serialises through its contract schema
└── requests/  auth.http prices.http stock.http customers.http payroll.http expenses.http pos-admin.http …
```

Rules: a module imports another module only through its service factory passed in by the container (never its repository); `shared/` never imports from `modules/`. Enforced by dependency-cruiser rule `admin-api-module-boundaries` (added to `.dependency-cruiser.cjs` by the first PR).

**As built**: the rules are `admin-api-module-boundaries` (a module reaches another only through its `*.service.ts`) and `admin-api-shared-not-modules`. `pnpm lint:deps` checks admin-api in a run of its own with `--ts-config apps/admin-api/tsconfig.json`, so `@/` imports resolve (the shared run cannot resolve one app's alias).

### B.2 Fastify bootstrap and plugin order

```ts
// src/app.ts
export async function buildApp(c: Container): Promise<FastifyInstance> {
  const app = Fastify({
    loggerInstance: c.logger,                 // createLogger() from @vp/server-core (redaction, B.10)
    genReqId: requestIdFromHeader,            // @vp/server-core: X-Request-Id or uuid v4
    trustProxy: true,                         // only nginx can reach the container
    bodyLimit: 64 * 1024,                     // 13 §3 (multipart route overrides)
  }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(requestIdPlugin);        // 1. echo X-Request-Id on every response   (@vp/server-core)
  await app.register(glitchTipPlugin, { dsn: c.env.GLITCHTIP_DSN, release: c.env.RELEASE }); // 2. error capture hook
  await app.register(healthRoutes, c);        //    /healthz, /readyz — no auth, no CSRF, no rate limit
  await app.register(async (api) => {         // everything under /api/admin/v1
    await api.register(fastifyCookie);        // 3. cookie parsing (no signing; token is opaque)
    await api.register(csrfPlugin, c);        // 4. X-VP-Client + Origin on POST/PUT/PATCH/DELETE
    await api.register(authPlugin, c);        // 5. session → req.actor (onRequest)
    await api.register(rateLimitPlugin);      // 6. default + per-route limits, keyed by user or IP (E.8)
    await api.register(rbacPlugin);           // 7. config.permission check (preValidation)
    await api.register(ifMatchPlugin);        // 8. config.ifMatch → req.ifMatchVersion
    await api.register(idempotencyPlugin, c); // 9. config.idempotency → replay / store
    registerRoutes(api, c);                   // 10. routes: SSE + each module's register…Routes (B.3)
  }, { prefix: '/api/admin/v1' });
  app.setErrorHandler(errorHandler(c));       // 11. AppError/Zod/PG → envelope (@vp/server-core + Admin map)
  app.setNotFoundHandler(notFoundHandler);    //     404 NOT_FOUND envelope
  return app;
}
```

Order rationale: request id first so every log line and envelope has it; GlitchTip before anything that can throw; cookie before auth; CSRF before auth so cross-site posts are rejected without a DB lookup; the rate limit is a route-level `onRequest` hook, so it runs after the session lookup (it keys by user, E.8) and before RBAC, validation and the handler — refused requests count too, and login brute force is throttled before any Argon2 work; RBAC needs the actor and runs at `preValidation`, so a caller without access gets `401`/`403`, never a `400` (02 §8); If-Match and idempotency need the authenticated actor (idempotency keys are scoped by actor id). Health routes sit outside the API scope.

### B.3 Module anatomy

Worked example: receive udhaar payment, `POST /customers/{id}/udhaar-receipts` ([C.6 #30](#c6-customers)).

**Route** — declares method, path, schemas, permission, idempotency; calls one service method (02 §8.1).

```ts
// src/modules/customers/customers.routes.ts
import { receiveUdhaarPayment } from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { CustomersService } from './customers.service';

export function registerCustomersRoutes(app: ApiInstance, service: CustomersService): void {
  app.post(routePath(receiveUdhaarPayment), {           // '/customers/:id/udhaar-receipts'
    schema: {
      params: receiveUdhaarPayment.request.params,      // { id: z.coerce.number().int().positive() }
      body: receiveUdhaarPayment.request.body,          // { amountPaise: Paise.positive() }
      response: { 201: receiveUdhaarPayment.response[201] },
    },
    config: { permission: receiveUdhaarPayment.auth, idempotency: true }, // 'customers:receive_payment'
  }, async (req, reply) => {
    const result = await service.receiveUdhaarPayment(requireActor(req.actor), req.params.id, req.body.amountPaise);
    return reply.code(201).header('Location', `/api/admin/v1/customers/${req.params.id}/ledger`).send(result);
  });
}
```

A module exports a plain `register<Module>Routes(app, service)` function, called from `src/routes.ts` inside the API scope (B.2) — not a Fastify plugin: an `async` plugin that never awaits fails the `require-await` lint rule, and inside a callback plugin the `onRoute` permission assertion (E.5) becomes an uncaught exception instead of a start-up error. Method, path, schemas and `config.permission` come from the contract descriptor; `routePath()` strips `ADMIN_API_PREFIX` and turns `{id}` into `:id`.

**Service** — business rules, transaction, events, audit; no HTTP knowledge.

```ts
// src/modules/customers/customers.service.ts
import { businessDate, fyCode, formatInr } from '@vp/domain';
import { BusinessRuleError, NotFoundError } from '@/shared/errors';
import { activity } from '@/shared/activity-text';

export function createCustomersService(d: {
  db: Kysely<DB>; repo: CustomersRepository; series: NumberSeriesRepository;
  outbox: OutboxRepository; audit: AuditRepository; clock: Clock;
}) {
  return {
    async receiveUdhaarPayment(actor: AdminActor, customerId: number, requestedPaise: number) {
      const today = businessDate(d.clock.now());
      return d.db.transaction().execute(async (trx) => {
        const code = await d.series.allocate(trx, 'VP-P', fyCode(today));     // lock order: series first (14 §6)
        const customer = await d.repo.lockById(trx, customerId);              // SELECT … FOR UPDATE
        if (!customer) throw new NotFoundError('Customer not found.');
        const amount = Math.min(requestedPaise, customer.udhaarDuePaise);     // cap at due [Confirmed E6]
        if (amount <= 0) throw new BusinessRuleError('UDHAAR_AMOUNT_INVALID', 'Enter an amount');
        const ledgerId = await d.repo.insertLedger(trx, {
          customerId, entryType: 'payment', amountPaise: -amount, businessDate: today,
          description: `Payment received ${code}`, actorType: 'admin_user', actorId: actor.userId,
        });
        await d.repo.insertReceipt(trx, { code, customerId, amountPaise: amount, mode: 'cash',
          businessDate: today, receivedByUserId: actor.userId, ledgerEntryId: ledgerId });
        const dueAfter = await d.repo.decrementDue(trx, customerId, amount);  // CHECK ≥ 0 protects
        await d.outbox.insertEvent(trx, {
          type: 'customer.updated', entity: { type: 'customer', id: String(customerId) },
          actor, activityType: 'sale', text: activity.udhaarReceived(formatInr(amount)),
          payload: { customerId, change: 'udhaar_payment', receiptCode: code },
        });
        await d.audit.insertAudit(trx, { actor, action: 'customer.udhaar_payment',
          entity: { type: 'customer', id: String(customerId) },
          before: { udhaarDuePaise: customer.udhaarDuePaise }, after: { udhaarDuePaise: dueAfter, receipt: code } });
        return { receipt: { code, amountPaise: amount, businessDate: today, mode: 'cash' as const },
                 customer: { id: customerId, udhaarDuePaise: dueAfter } };
      });
    },
  };
}
export type CustomersService = ReturnType<typeof createCustomersService>;
```

**Repository** — Kysely only; receives `trx`; maps rows; never opens transactions.

```ts
// src/modules/customers/customers.repository.ts
export function createCustomersRepository() {
  return {
    lockById: (trx: Transaction<DB>, id: number) =>
      trx.selectFrom('customers.customers')
        .select(['id', 'name', 'udhaar_due_paise as udhaarDuePaise'])
        .where('id', '=', id).forUpdate().executeTakeFirst(),
    decrementDue: async (trx: Transaction<DB>, id: number, amount: number) =>
      (await trx.updateTable('customers.customers')
        .set((eb) => ({ udhaar_due_paise: eb('udhaar_due_paise', '-', amount) }))
        .where('id', '=', id).returning('udhaar_due_paise').executeTakeFirstOrThrow()).udhaar_due_paise,
    // insertLedger, insertReceipt …
  };
}
```

**Test** — integration via `inject()` against real PostgreSQL 17 (F.2).

```ts
// src/modules/customers/customers.int.test.ts
describe('POST /customers/:id/udhaar-receipts', () => {
  it('caps the amount at the due (E6) and allocates VP-P', async () => {
    const { app, db } = await buildTestApp({ clock: fixedClock('2026-11-17T08:00:00Z') });
    const khan = await factories.customer(db, { udhaarDuePaise: 120_000 });
    const res = await app.inject({ method: 'POST', url: `/api/admin/v1/customers/${khan.id}/udhaar-receipts`,
      headers: await loginAs(app, 'manager', { idempotencyKey: randomUUID() }), payload: { amountPaise: 500_000 } });
    expect(res.statusCode).toBe(201);
    const body = receiveUdhaarPayment.response[201].parse(res.json());
    expect(body.receipt).toMatchObject({ amountPaise: 120_000, code: 'VP-P-2627-000001' });
    expect(body.customer.udhaarDuePaise).toBe(0);
    expect(await lastEvent(db)).toMatchObject({ type: 'customer.updated', text: 'Udhaar payment ₹1,200 received' });
  });
});
```

Additional per-module file: `<m>.mapper.ts` converts rows to response DTOs **and applies field omission** (`toProductDto(row, actor)` includes `costPaise`/`marginPct` only when `can(actor, 'finance:view_cost_profit')`). Mappers are the only place omission happens; F.2 has a test per mapper.

### B.4 Dependency wiring

No DI container. `src/container.ts` builds everything once with plain factories (decided):

```ts
export function createContainer(env: Env) {
  const logger = createLogger({ level: env.LOG_LEVEL, app: 'admin-api' });
  const db = createDb(env.DATABASE_URL, { max: 10 });
  const clock = systemClock;
  const outbox = createOutboxRepository();
  const audit = createAuditRepository();
  const series = createNumberSeriesRepository();
  const pins = createPinService({ argon: argon2Params });
  const files = createFileStore({ root: env.FILES_DIR });
  const customers = createCustomersService({ db, repo: createCustomersRepository(), series, outbox, audit, clock });
  const payroll = createPayrollService({ db, repo: createPayrollRepository(), series, outbox, audit, clock });
  const posAdmin = createPosAdminService({ db, repo: createPosAdminRepository(), series, outbox, audit, clock, pins });
  const employees = createEmployeesService({ db, repo: createEmployeesRepository(), series, outbox, audit, clock, pins, posAdmin });
  // … one line per service
  return { env, logger, db, clock, customers, payroll, posAdmin, employees, /* … every service */ jobs: [...] };
}
export type Container = ReturnType<typeof createContainer>;
```

`src/routes.ts` hands each service to its module's `register…Routes` (B.3). Tests build the same container with overrides: the test database (`openTestDb`, F.2) and `fixedClock`.

### B.5 Validation

| Layer | Rule |
|---|---|
| Transport | `fastify-type-provider-zod` validates `params`, `querystring`, `body`, `headers` with the schemas exported by `@vp/admin-contracts`. Response schemas are attached for serialisation (strips unknown keys — a second guard against leaking omitted fields). |
| Messages | Contract schemas carry the **exact product copy** as Zod messages, and object fields are declared in the **design's validation order**, so the first issue equals the "first failing rule" the design shows. The error handler maps `ZodError` → `400 VALIDATION_FAILED`, `message` = first issue message, `details.fieldErrors` = all issues keyed by dotted path. |
| Business | Rules needing data (uniqueness, caps, state) are in services and throw typed `AppError`s with the exact copy. |
| Database | CHECK/UNIQUE constraints (14) are the last line; violations are mapped (B.6) — reaching one is a bug unless listed as a race. |
| Strings | All free text is `.trim()`ed; max lengths: names 80, payee 120, reference 80, note 300, address 300, designation 60, reason 120. Control characters (U+0000–U+001F except none) rejected. |

### B.6 Error handling

`@vp/server-core` provides `AppError(code, httpStatus, message, details?)` and subclasses; Admin adds no new classes, only code factories in `shared/errors.ts`:

| Class (server-core) | HTTP | Used for |
|---|---|---|
| `ValidationError` | 400 | `VALIDATION_FAILED` raised by services for cross-field rules (same envelope as Zod) |
| `UnauthenticatedError` | 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| `ForbiddenError` | 403 | `FORBIDDEN` |
| `NotFoundError` | 404 | `NOT_FOUND` |
| `ConflictError` | 409 | duplicates, state conflicts, `IDEMPOTENCY_KEY_REUSED` |
| `BusyError` | 503 | `BUSY_RETRY` (lock timeout, deadlock retry exhausted, races on a CHECK) — 13 §3, §5.1 |
| `PreconditionFailedError` | 412 | `PRECONDITION_FAILED` (stale `If-Match`) |
| `BusinessRuleError` | 422 | rule violations with product copy |
| `LockedError` | 423 | `LOCKED` (login lockout) |
| `PayloadError` | 413 / 415 | `FILE_TOO_LARGE`, `FILE_TYPE_NOT_ALLOWED` |

**PostgreSQL error mapping** (`shared/pg-error-map.ts`, applied in the error handler to `pg` `DatabaseError`):

| SQLSTATE | Constraint (names per [Z-6](#appendix-z--proposed-changes-to-foundation-documents)) | Mapped to |
|---|---|---|
| `23505` unique | `employees_mobile_key` | `409 DUPLICATE_EMPLOYEE_MOBILE` (message by route context, C.10) |
| `23505` | `cashiers_active_name_uidx` | `409 DUPLICATE_CASHIER_NAME` |
| `23505` | `terminals_name_lower_uidx` | `409 DUPLICATE_TERMINAL_NAME` |
| `23505` | `day_closes_business_date_key` | `409 DAY_ALREADY_CLOSED` |
| `23505` | `admin_users_mobile_key` | `409 DUPLICATE_ADMIN_MOBILE` |
| `23505` | `pay_periods_pkey` | `409 PAY_PERIOD_EXISTS` |
| `23505` | `idempotency_keys_pkey` | handled inside the idempotency plugin (concurrent same key → wait 200 ms and replay) |
| `23514` check | `products_price_lte_mrp_chk` | `422 PRICE_ABOVE_MRP` (only reachable in a race; services pre-check) |
| `23514` | `customers_udhaar_due_nonneg_chk` | `503 BUSY_RETRY` (race on due) |
| `23503` FK | any | `422 VALIDATION_FAILED` with `details.fieldErrors` for the FK column if known, else `500` |
| `55P03` lock_not_available, `40P01` deadlock (after one internal retry) | — | `503 BUSY_RETRY` "Someone else is saving this. Try again." [Decision] |
| `57014` statement timeout | — | `500 INTERNAL` (logged `error`, sent to GlitchTip) |
| anything else | — | `500 INTERNAL` "Something went wrong. Try again." |

5xx never expose SQL, table names or stack traces (02 §8.2).

**As built** [Decision]: `registerErrorHandling(app, { mapError })` passes the request, so the employee-mobile copy follows the form (POST add, PATCH edit). A broken foreign key answers **400** `VALIDATION_FAILED` (as the `ValidationError` row and the C.0.3 registry say; the 422 in the table above is read as a slip) with "Refresh and try again." on the field the constraint name `<table>_<column>_fkey` gives, else 500. `products_price_lte_mrp_chk` answers `PRICE_ABOVE_MRP` "Price goes above the MRP. Lower the margin." (the database error does not name the MRP; services check first under the row lock). Services check for a taken value first; when two requests race for it, the map gives the loser the same message, so services do not catch unique violations themselves. Every service transaction goes through `shared/transaction.ts` `inTransaction`, which retries a deadlock once; a 503 `BUSY_RETRY` is logged at warn and not sent to GlitchTip (F.6).

### B.7 Configuration and environment

`src/config/env.ts` (validated by `loadEnv` from `@vp/server-core`; process exits listing problems):

| Variable | Zod rule | Notes |
|---|---|---|
| `NODE_ENV` | `enum(['development','test','production'])` | |
| `PORT` | `coerce.number().int()` default `4001` | |
| `DATABASE_URL` | `string().url()` | role `vp_admin_app` |
| `SESSION_PEPPER` | `string().min(44)` (base64 of ≥ 32 bytes) | HMAC key for session token hashes |
| `FILES_DIR` | `string()` absolute path | `/var/lib/veggiepoint/files` in production; must exist and be writable at boot (checked) |
| `GLITCHTIP_DSN` | `string().url().optional()` | absent → GlitchTip disabled (dev/test) |
| `RELEASE` | `string()` default `'dev'` | git SHA / tag |
| `LOG_LEVEL` | `enum(['fatal','error','warn','info','debug','trace'])` default `info` | |
| `PUBLIC_ORIGIN` | `string().url()` | `https://admin.<domain>`; used by the Origin check |

No other variables in v1 (07 §10.1). Feature constants (limits, TTLs) live in code (`src/config/constants.ts`).

**As built** [Decision]: in production a missing `FILES_DIR` stops the start (making it would hide a forgotten volume); in development it is made. A folder that cannot be written to stops the start everywhere.

### B.8 Background jobs

In-process scheduler (`jobs/scheduler.ts`): `setInterval` per job, each run wrapped in `pg_try_advisory_lock(<key>)` on a pooled connection so that, if two containers ever run during a rolling restart, only one executes; lock released in `finally`. Jobs never run inside request transactions, log `info` with counts, and report exceptions to GlitchTip.

| Job | Every | Advisory key | Action | Prerequisite |
|---|---|---|---|---|
| `event-retention` | 1 h (acts once per day after 03:00 IST) | 7_001 | `DELETE FROM platform.app_events WHERE created_at < now() - interval '30 days'` in batches of 5 000 | [Z-1](#appendix-z--proposed-changes-to-foundation-documents) DELETE grant |
| `idempotency-cleanup` | 1 h | 7_002 | `DELETE FROM platform.idempotency_keys WHERE created_at < now() - interval '48 hours'` | grant exists (14 §2.3) |
| `session-cleanup` | 1 h | 7_003 | delete sessions with `revoked_at` or `expires_at` older than 7 days | [Z-2](#appendix-z--proposed-changes-to-foundation-documents); until merged the job only logs the count |
| `orphan-files` | 6 h | 7_004 | for `platform.files` rows older than 24 h not referenced by any `finance.expenses.photo_file_id` (incl. soft-deleted rows): unlink the file, delete the row | [Z-3](#appendix-z--proposed-changes-to-foundation-documents); until merged, disabled |

No job changes business data (no automatic pay-period rollover — OD-25; no automatic day close).

**As built** [Decision]: all four jobs run: the migrations already grant the DELETEs of Z-1, Z-2 and Z-3. Cutoffs come from the app clock. `event-retention` acts once per business day, on the first hourly run after 03:00 IST (the business date three hours earlier is today's); hours it skips log nothing. `orphan-files` deletes the row first, and only while no expense uses it, then the file, so a photo attached at that moment is never lost. `main.ts` starts the scheduler after `listen`; on shutdown it stops together with the requests, waiting for runs in progress (G).

### B.9 SSE stream

Uses `SseHub` and `OutboxListener` from `@vp/server-core` (expected interface below; if server-core's final API differs, server-core wins and this section is updated in the same PR).

```ts
// src/plugins/sse.ts (as built)
const hub = new SseHub<AppEventRow>({
  heartbeatMs: 15_000, revalidateMs: 60_000, maxStreamsPerUser: 5, pageSize: 500,
  audience: (e) => e.type !== 'session.ended',           // Admin audience = everything except POS-private
  loadSince: (afterSeq, limit) => outbox.eventsAfter(db, afterSeq, limit), // WHERE seq > $1 ORDER BY seq LIMIT $2
  oldestSeq: () => outbox.oldestSeq(db),                 // for the resync.required decision
  latestSeq: () => outbox.latestSeq(db),                 // where a fresh stream starts
  toEnvelope: (e) => ({ seq: e.seq, type: e.type, at: e.created_at.toISOString(),
                        entity: { type: e.entity_type, id: e.entity_id }, payload: e.payload }),
  now: () => clock.now(), onError: (err) => logger.error({ err }, 'event stream failed'),
});
const listener = new OutboxListener({                     // server-core imports no pg driver:
  connect: () => connectListener({ connectionString: env.DATABASE_URL,   // @vp/database opens the
                                   applicationName: 'vp-admin-api-listen' }), // connection
  channel: 'vp_events', retryMs: 5_000,
  onNotify: () => void hub.pump(),                        // NOTIFY is a wake-up only; hub reads rows by seq
  onError: …,                                            // lost: error + GlitchTip, once; retries: warn (F.6)
});
app.addHook('onReady', async () => { hub.start(); await listener.start(); });
// preClose, not onClose: Fastify waits for open responses first, and a stream never ends by itself
app.addHook('preClose', async () => { hub.closeAll(); await listener.stop(); });
```

Route `GET /events/stream` (authenticated, any role): sets `Content-Type: text/event-stream`, `Cache-Control: no-store`, `X-Accel-Buffering: no`; registers the client with `Last-Event-ID` (header or `?lastEventId=`). Replay: if `lastEventId < oldestSeq − 1` → send one `resync.required` and continue live; else replay `seq > lastEventId` in pages of 500. Max 5 concurrent streams per admin user (oldest closed). Every 60 s the hub re-validates each client's session (revoked/expired → close stream; the client's next request gets 401). Events are not filtered by role: Admin event payloads never contain cost, margin, salary or PIN data (rule enforced by `events-match-schemas.test.ts`).

Events streamed to Admin: `product.updated`, `stock.changed`, `cashier.updated`, `terminal.updated`, `settings.updated`, `bill.completed`, `bill.edited`, `bill.customer_set`, `customer.updated`, `terminal_session.changed`, `terminal.heartbeat_lost`, `terminal.heartbeat_restored`, `terminal_device.paired`, `expense.changed`, `staff.changed`, `day_close.changed`, `resync.required`, and any future type except `session.ended` (clients ignore unknown types, 13 §7). Admin-emitted payloads: [C.16.3](#c163-events-emitted-by-the-admin-backend).

**As built** [Decision]: the route hands each stream to the hub with `connect({ userId, lastEventId, write, end, isValid })`. The minute's session check is `auth.isSessionLive`, which does not count as activity, so an open tab does not keep an idle session alive (E.2). A `Last-Event-ID` ahead of the newest event (a reset database) also gets `resync.required`, sent as `{ seq: <newest>, type: 'resync.required', entity: { type: 'stream', id: '' }, payload: {} }`; a malformed one starts a fresh stream; the header wins over `?lastEventId=`. The stream's headers are sent at once, so the browser knows it is open before the first event. Tests run without the LISTEN connection (`createContainer(env, { listen: false })`) and pump the hub themselves. Streams follow events by sequence, and a save takes its number before it commits, so a later number can be seen first. The hub holds back what comes after a missing number until it arrives, or for at most 2 s, after which the number is taken to belong to a save that rolled back (review PR #1 F-03; `gapWaitMs` of `SseHub`). In a completely empty event table (a new install, or 30 days without any event) the first event waits those 2 s once, because the numbers before it look like a gap.

### B.10 Logging

`createLogger()` from `@vp/server-core` (pino JSON to stdout). Admin adds redaction paths: `req.headers.cookie`, `req.headers.authorization`, `res.headers["set-cookie"]`, `*.pin`, `*.newPin`, `*.currentPin`, `*.pinHash`, `*.pairingCode`, `*.code` **only** on pairing routes (by route-level child logger), `*.mobile` (masked `XXXXX` + last 5). Request/response bodies are never logged. Levels: F.6.

**As built** [Decision]: the shared paths are `redaction()` in `@vp/server-core` (a draft for the tech lead), on the line itself and one level down; mobile numbers are hidden unless the app asks for their last 5 digits, as the Admin does (`mobileEnd`; the POS hides them, 06 §F.4); the pairing route adds `*.code` with a route-level child logger. `test/integration/secrets-in-logs.test.ts` checks every endpoint that makes or takes a secret.

### B.11 File uploads (expense bill photos)

| Aspect | Rule |
|---|---|
| Route | `POST /expense-photos` (multipart/form-data, single field `photo`), registered in its own plugin scope with `@fastify/multipart` `{ limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } }` |
| Accepted | JPEG or PNG only, verified by **magic bytes** (`FF D8 FF` / `89 50 4E 47 0D 0A 1A 0A`), not by the client mime type. The client already resizes to ≤ 1 100 px JPEG q 0.72 [Confirmed `readPhoto`]; the server does **not** resize or re-encode. |
| Rejections | non-image → `415 FILE_TYPE_NOT_ALLOWED` "Pick a photo (JPG or PNG)" [Confirmed copy]; > 5 MB → `413 FILE_TOO_LARGE` "This photo is too big. Pick one under 5 MB." [Decision] |
| Storage | stream to `${FILES_DIR}/tmp/<uuid>`, compute SHA-256 while streaming, `fsync`, then `rename` to `${FILES_DIR}/expense-photos/YYYY/MM/<uuid>.<jpg|png>`; insert `platform.files` (`storage_key` relative path, `mime_type`, `size_bytes`, `sha256`, `created_by_user_id`). If the insert fails the file is unlinked. File IO is never inside a DB transaction (14 §6). |
| Linking | the returned `fileId` is attached by `POST/PATCH /expenses` (`photoFileId`); the service checks the file exists and was created by the same user or is already attached to that expense. |
| Serving | `GET /expense-photos/{fileId}` streams the file with the stored `Content-Type`, `Content-Disposition: inline`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=3600`, `ETag` = hex SHA-256. Authorization in [E.10](#e10-file-access-control). Path traversal impossible: the path is built only from the DB `storage_key` (UUID-based), never from user input. |

---

## C. API design

### C.0 Conventions, error registry and endpoint summary

#### C.0.1 Conventions used in this catalogue

| Topic | Rule (from 13 unless marked) |
|---|---|
| Paths | Listed **without** the `/api/admin/v1` prefix. Identifiers: public codes (`EMP-003`, `CSH-001`, `POS-01`, `EXP-0039`, `VP-C-2627-000213`), numeric ids for products, customers, admin users, uuid for files. |
| Units | Money `…Paise` (integer paise), quantities `…Milli` (integer milli-units: 1.250 kg = 1250, 3 pieces = 3000), percentages whole integers (`marginPct`), instants ISO UTC (`…At`), business dates `YYYY-MM-DD` (`…Date`/`…On`), months `YYYY-MM-01` (`payMonth`). |
| Today | `businessDate(clock.now())` in Asia/Kolkata, midnight cut-off (02 F9, OD-10). |
| Wire enums | lowercase snake (`free_sample`, `wrong_change`); repositories map to the stored labels of 14 (e.g. `free_sample` ↔ `'Free sample'`). |
| Omitted fields | A field marked **‡** is **omitted** (key absent) unless the actor has `finance:view_cost_profit` (Owner). Contract schemas mark them `.optional()` (13 §2.3). |
| Versions | Mutable resources expose `version` (= `updated_at` epoch ms) and `ETag: "<version>"`. Endpoints marked **If-Match** require `If-Match: "<version>"`; missing → `400 VALIDATION_FAILED` (`fieldErrors["headers.if-match"]` = "Refresh and try again." [Decision]); stale → `412 PRECONDITION_FAILED` "Updated elsewhere. Showing the latest." with `details.current` = the current resource. |
| Idempotency | Endpoints marked **Idem** require `Idempotency-Key: <uuid v4>` (13 §6): replay with the same key + same body hash returns the stored status/body; same key + different body → `409 IDEMPOTENCY_KEY_REUSED`. Stored in `platform.idempotency_keys` for 48 h, scope = route id, `actor_id` = admin user id. |
| Lists | Cursor lists: `?limit` (default 50, max 200) & `?cursor` → `{ items, nextCursor }`; bounded lists → `{ items }`. Aggregates in `summary` (13 §4). Sort keys listed per endpoint; others → `400`. |
| Mutations | All `POST/PUT/PATCH/DELETE` require `X-VP-Client: admin-web@<ver>` (E.4). All authenticated responses `Cache-Control: no-store`. |
| Events | "Events" rows list the outbox rows inserted **in the same transaction**: `type` · activity type · activity text (`null` = no bell row). Texts come from `shared/activity-text.ts`; `{qty}` uses `formatQty`, `₹X` uses `formatInr` from `@vp/domain`. |
| Audit | "Audit" rows name the `platform.audit_log.action` written in the same transaction (E.9). |
| Validation copy | Exact product strings are quoted; strings marked [Decision] are new copy for cases the design never shows (the FE may display `message` directly). |

#### C.0.2 Permission keys

Exactly the keys of 02 §7.1, held in `src/shared/permissions.ts`. Two pseudo-keys: `public` (no session) and `authenticated` (any active admin user; used for reads that have no dedicated key — [Z-13](#appendix-z--proposed-changes-to-foundation-documents)).

```ts
export const ROLE_PERMISSIONS = {
  owner: new Set<Permission>(ALL_PERMISSIONS),
  manager: new Set<Permission>([
    'dashboard:view', 'prices:enter_daily_cost', 'prices:toggle_availability', 'products:edit_details',
    'stock:adjust', 'customers:view', 'customers:receive_payment', 'invoices:view', 'invoices:reprint',
    'day_close:approve', 'reports:view', 'employees:view', 'advances:pay',
    'expenses:view', 'expenses:write', 'expenses:export', 'pos_admin:manage',
  ]),
} as const satisfies Record<AdminRole, ReadonlySet<Permission>>;
// Owner-only: finance:view_cost_profit, products:edit_pricing, day_close:reopen, employees:manage,
// payroll:pay, advances:change_emi, expenses:delete, budgets:edit, staff:manage, settings:edit
```

#### C.0.3 Error code registry (Admin)

Generic codes of 13 §5.1 apply (`VALIDATION_FAILED`, `UNAUTHENTICATED`, `FORBIDDEN` "You don't have access to this.", `NOT_FOUND`, `PRECONDITION_FAILED`, `RATE_LIMITED`, `LOCKED`, `INTERNAL`). Business codes returned by this API (to be registered in `@vp/api-core/errors.ts` — K2; ★ = new code, see [Z-12](#appendix-z--proposed-changes-to-foundation-documents)):

| Code | HTTP | `message` | Source |
|---|---|---|---|
| `INVALID_CREDENTIALS` ★ | 401 | "Wrong mobile number or PIN. Try again." | [Decision] (design has no failure path) |
| `LOCKED` | 423 | "Too many tries. Wait 15 minutes and try again." (`details.until`) | [Decision] 02 §6.1 |
| `IDEMPOTENCY_KEY_REUSED` | 409 | "This request was already sent with different details." | 13 §6, copy [Decision] |
| `BUSY_RETRY` | 503 | "Someone else is saving this. Try again." (Admin message; the code is the shared generic one in 13 §5.1) | [Decision] |
| `PRICE_ABOVE_MRP` | 422 | "Price goes above MRP ₹X. Lower the margin." (`details.productId`) | [Confirmed] |
| `MRP_BELOW_PRICE` ★ | 422 | "MRP can't be below the selling price ₹X." | [Decision] AB-OQ-6 |
| `PRODUCT_TRACKED` ★ | 422 | "This item's stock is counted. Use Stock & wastage." | [Decision] |
| `PRODUCT_NOT_TRACKED` ★ | 422 | "Turn on stock tracking for this item first." | [Decision] |
| `PRODUCT_HAS_STOCK` ★ | 422 | "Bring the stock to 0 before changing the unit." (#17: a counted product's unit changes only at zero stock, review PR #1 F-21) | [Decision, owner to approve the wording] |
| `PRODUCT_ARCHIVED` ★ | 409 | "This product was removed from the list." | [Decision] |
| `UDHAAR_AMOUNT_INVALID` ★ | 422 | "Enter an amount" | [Confirmed] |
| `DAY_ALREADY_CLOSED` ★ | 409 | "This day is already closed." | [Decision] |
| `DAY_NOT_CLOSED` ★ | 409 | "This day is not closed." | [Decision] |
| `DAY_CLOSE_REASON_REQUIRED` ★ | 422 | "Reason for the difference (required)" | [Confirmed label] |
| `SALARY_ALREADY_PAID` ★ | 422 | "{Mon YYYY} salary is already fully paid. Use Advance or Bonus." | [Confirmed] |
| `SALARY_EXCEEDS_REMAINING` | 422 | "Only ₹X of {Mon YYYY} salary is left. Pay the extra as Bonus." | [Confirmed] |
| `ADVANCE_EXCEEDS_SALARY` | 422 | "An advance can’t be more than one month’s salary (₹X)." (Manager: without " (₹X)" — AB-OQ-14) | [Confirmed] |
| `EMPLOYEE_INACTIVE` ★ | 422 | "This employee is inactive." | [Decision] AB-OQ-22 |
| `NO_OPEN_PAY_PERIOD` ★ | 409 | "Open the next pay month first." | [Decision] OD-25 |
| `PAY_PERIOD_EXISTS` ★ | 409 | "This pay month is already open." | [Decision] |
| `EMI_OUT_OF_RANGE` ★ | 422 | "The monthly deduction can’t be more than the advance balance." | [Decision] |
| `DUPLICATE_EMPLOYEE_MOBILE` | 409 | add: "This mobile number is already on the staff list." · edit: "This mobile number belongs to another employee." | [Confirmed] |
| `EMPLOYEE_ALREADY_HAS_LOGIN` ★ | 409 | "This employee already has a POS login." | [Decision] |
| `DUPLICATE_CASHIER_NAME` | 409 | "An active cashier with this name already exists." | [Confirmed] |
| `DUPLICATE_CASHIER_PIN` | 409 | "Pick a different PIN. Another cashier uses it." | [Confirmed] |
| `CASHIER_PIN_CONFLICT` ★ | 409 | "Another cashier now uses this PIN. Reset the PIN to enable this cashier." | [Decision] AB-OQ-19 |
| `DUPLICATE_TERMINAL_NAME` | 409 | "A counter with this name already exists." | [Confirmed] |
| `ASSIGN_TERMINAL_LOCKED` ★ | 422 | "This counter is locked. Unlock it first." | [Decision] |
| `POSSIBLE_DUPLICATE_EXPENSE` | 409 | "This looks like {EXP-id}, already saved with the same amount and date." (`details.duplicateOf`) | [Confirmed] |
| `PAYROLL_ENTRY_READ_ONLY` ★ | 409 | "Salaries and advances come in automatically from Employees & salary." | [Confirmed copy] |
| `EXPENSE_ALREADY_PAID` ★ | 409 | "This bill is already paid." | [Decision] |
| `FILE_TYPE_NOT_ALLOWED` ★ | 415 | "Pick a photo (JPG or PNG)" | [Confirmed] |
| `FILE_TOO_LARGE` ★ | 413 | "This photo is too big. Pick one under 5 MB." | [Decision] |
| `WRONG_PIN` | 422 | "Wrong PIN. Try again." | [Confirmed] (owner re-confirmation, C.15) |
| `DUPLICATE_ADMIN_MOBILE` ★ | 409 | "This mobile number already has a back-office login." | [Decision] |
| `CANNOT_DEACTIVATE_OWNER` ★ | 422 | "The owner account can’t be deactivated." | [Decision] |

#### C.0.4 Endpoint summary

Prefix `/api/admin/v1` omitted. "Feat." = product feature id.

| # | Method | Path | Permission | Purpose | Feat. |
|---|---|---|---|---|---|
| **Auth & shell** |||||
| 1 | POST | `/auth/login` | public | Sign in with mobile + PIN | F1 |
| 2 | POST | `/auth/logout` | public (session optional) | Sign out (revoke session) | [Decision] 02 §6.1 |
| 3 | GET | `/auth/me` | authenticated | Current user, role, permissions | F1, F2 |
| **Dashboard** |||||
| 4 | GET | `/dashboard/summary` | `dashboard:view` | Stat cards, strip, quick actions, payment split, expenses by category | F6–F9 |
| 5 | GET | `/dashboard/attention` | `dashboard:view` | "Needs attention" rows | F10 |
| 6 | GET | `/dashboard/top-products` | `dashboard:view` | "Top products today" | F9 |
| 7 | GET | `/dashboard/sales-by-hour` | `dashboard:view` | "Sales by hour · today" | F9 |
| 8 | GET | `/dashboard/money-flow` | `dashboard:view` | "Money in vs money out" | F9 |
| **Prices & stock** |||||
| 9 | GET | `/prices` | `prices:enter_daily_cost` | Cost grid + "{done} of {N} updated today" | F11 |
| 10 | POST | `/prices/daily-costs/preview` | `prices:enter_daily_cost` | Server-computed review rows | F11 |
| 11 | POST | `/prices/daily-costs` | `prices:enter_daily_cost` | Save today's costs → new prices | F11 |
| 12 | PUT | `/products/{id}/availability` | `prices:toggle_availability` | "In stock" / "Out" for loose items | F12 |
| **Products** |||||
| 13 | GET | `/categories` | authenticated | The 7 categories | F11, F13 |
| 14 | GET | `/products` | authenticated | Catalogue list + chip counts | F13 |
| 15 | GET | `/products/{id}` | authenticated | Product form data | F14 |
| 16 | POST | `/products` | `products:edit_pricing` | Create product (OD-19) | F15 |
| 17 | PATCH | `/products/{id}` | `products:edit_details` (+ pricing / stock keys per field) | Edit product | F14 |
| 18 | POST | `/products/{id}/archive` | `products:edit_pricing` | Archive product (OD-19) | F16 |
| 19 | POST | `/products/margin-updates` | `products:edit_pricing` | "Update margins" save | F18 |
| **Stock & wastage** |||||
| 20 | GET | `/stock/overview` | authenticated | KPI cards + tracked items | F19 |
| 21 | POST | `/stock/receipts` | `stock:adjust` | "Add stock" | F20 |
| 22 | POST | `/stock/wastage` | `stock:adjust` | "Save wastage" | F21 |
| 23 | GET | `/stock/wastage` | authenticated | "Today's wastage" log | F21 |
| 24 | GET | `/stock/mismatches` | authenticated | Mismatches tab | F22 |
| 25 | POST | `/stock/counts` | `stock:adjust` | "Count & correct" | F22 |
| **Customers** |||||
| 26 | GET | `/customers` | `customers:view` | Directory + counts + outstanding | F23 |
| 27 | GET | `/customers/{id}` | `customers:view` | Drawer header and stats | F24 |
| 28 | GET | `/customers/{id}/ledger` | `customers:view` | Udhaar ledger with running balance | F24 |
| 29 | GET | `/customers/{id}/bills` | `customers:view` | Drawer "Bill history" | F24 |
| 30 | POST | `/customers/{id}/udhaar-receipts` | `customers:receive_payment` | "Receive payment" | F25 |
| **Invoices / Billing history** |||||
| 31 | GET | `/bills` | `invoices:view` | Bill list (Invoices + Billing history) | F26, F51 |
| 32 | GET | `/bills/{billNo}` | `invoices:view` | Bill, lines, revisions, payments, credit notes | F26 |
| 33 | POST | `/bills/{billNo}/reprints` | `invoices:reprint` | Record a reprint (DUPLICATE) | F27 |
| **Payments & day close** |||||
| 34 | GET | `/payments/summary` | `day_close:approve` | Cash / UPI / Total collected / Udhaar given | F29 |
| 35 | GET | `/payments/upi-receipts` | `day_close:approve` | "UPI received today" list | F31 |
| 36 | GET | `/day-closes/{date}` | `day_close:approve` | Expected cash components + close record | F30 |
| 37 | POST | `/day-closes` | `day_close:approve` | "Approve day close" | F30 |
| 38 | POST | `/day-closes/{date}/reopen` | `day_close:reopen` | "Reopen · owner only" | F30 |
| **Reports** |||||
| 39 | GET | `/reports/daily-sales` | `reports:view` | Daily sales report | F32 |
| 40 | GET | `/reports/payment-modes` | `reports:view` | Payment modes report | F32 |
| 41 | GET | `/reports/wastage` | `reports:view` | Wastage report | F32 |
| **Employees** |||||
| 42 | GET | `/employees` | `employees:view` | Register + KPIs + pay status | F34 |
| 43 | GET | `/employees/{code}` | `employees:view` | Drawer: stats, salary card, details, history | F35 |
| 44 | POST | `/employees` | `employees:manage` | "Add employee" (+ POS login, PIN once) | F38 |
| 45 | PATCH | `/employees/{code}` | `employees:manage` | "Edit details" incl. deactivate | F37 |
| **Payroll & advances** |||||
| 46 | POST | `/employees/{code}/payments` | `payroll:pay` (salary, bonus) · `advances:pay` (advance) | Drawer pay form | F36 |
| 47 | PUT | `/employees/{code}/advance-emi` | `advances:change_emi` | EMI −/+ | F45 |
| 48 | GET | `/pay-periods` | `employees:view` | Pay months | [Decision] OD-25 |
| 49 | POST | `/pay-periods` | `payroll:pay` | Open the next pay month | [Decision] OD-25 |
| 50 | POST | `/advances` | `advances:pay` | "Pay advance" modal | F46 |
| 51 | GET | `/advances` | `expenses:view` | "Advance history" | F45 |
| 52 | GET | `/advances/running` | `expenses:view` | Staff advances KPIs + running list | F45 |
| 53 | GET | `/advances/employee-options` | `advances:pay` | Employee select + context line | F46 |
| **Expenses & budgets** |||||
| 54 | GET | `/expense-categories` | `expenses:view` | 10 categories | F39 |
| 55 | GET | `/expenses/overview` | `expenses:view` | Overview tab | F39, F43 |
| 56 | GET | `/expenses` | `expenses:view` | All expenses (manual + payroll) | F44 |
| 57 | GET | `/expenses/export.csv` | `expenses:export` | CSV of the filtered rows | F44 |
| 58 | GET | `/expenses/duplicates` | `expenses:write` | Duplicate pre-check | F40 |
| 59 | GET | `/expenses/{code}` | `expenses:view` | Expense form data | F40 |
| 60 | POST | `/expenses` | `expenses:write` | "Save expense" / "Save bill" | F40, F41 |
| 61 | PATCH | `/expenses/{code}` | `expenses:write` | "Save changes" | F40 |
| 62 | POST | `/expenses/{code}/mark-paid` | `expenses:write` | "Mark paid · ₹X" | F41 |
| 63 | DELETE | `/expenses/{code}` | `expenses:delete` | Owner delete (soft) | F42 |
| 64 | POST | `/expense-photos` | `expenses:write` | Upload bill photo | F40 |
| 65 | GET | `/expense-photos/{fileId}` | `expenses:view` | View bill photo | F40 |
| 66 | GET | `/expense-budgets` | `expenses:view` | Budgets | F43 |
| 67 | PUT | `/expense-budgets` | `budgets:edit` | "Save budgets" | F43 |
| **Cashiers & POS** |||||
| 68 | GET | `/terminals` | `pos_admin:manage` | Live terminals + POS KPIs | F47, F48 |
| 69 | POST | `/terminals` | `pos_admin:manage` | "Add POS terminal" | F53 |
| 70 | PATCH | `/terminals/{code}` | `pos_admin:manage` | Edit name / location / device / printer width (OD-12) | [Decision] |
| 71 | PUT | `/terminals/{code}/assigned-cashier` | `pos_admin:manage` | "Assigned cashier" select | F48 |
| 72 | POST | `/terminals/{code}/lock` | `pos_admin:manage` | "Lock" | F48 |
| 73 | POST | `/terminals/{code}/unlock` | `pos_admin:manage` | "Unlock" | F48 |
| 74 | POST | `/terminals/{code}/sign-out` | `pos_admin:manage` | "Sign out" | F48 |
| 75 | POST | `/terminals/{code}/pairing-codes` | `pos_admin:manage` | "Pair device" code (OD-06) | [Decision] |
| 76 | POST | `/terminals/{code}/unpair` | `pos_admin:manage` | Unpair device (OD-06) | [Decision] |
| 77 | GET | `/cashiers` | `pos_admin:manage` | Cashiers tab + KPIs | F50 |
| 78 | POST | `/cashiers` | `pos_admin:manage` | "Create cashier" | F52 |
| 79 | POST | `/cashiers/{code}/enable` | `pos_admin:manage` | Active toggle on | F50 |
| 80 | POST | `/cashiers/{code}/disable` | `pos_admin:manage` | Active toggle off | F50 |
| 81 | POST | `/cashiers/{code}/pin-reset` | `pos_admin:manage` | "Reset PIN" (PIN once) | F50 |
| **Staff & roles** |||||
| 82 | GET | `/staff/overview` | `staff:manage` | Staff cards | F55 |
| 83 | GET | `/permissions/matrix` | `staff:manage` | Enforced permission matrix | F56 |
| 84 | POST | `/admin-users` | `staff:manage` | Create Manager login (OD-05) | F57 |
| 85 | POST | `/admin-users/{id}/pin-reset` | `staff:manage` | Reset Manager PIN (OD-05) | [Decision] |
| 86 | POST | `/admin-users/{id}/deactivate` | `staff:manage` | Deactivate Manager (OD-05) | [Decision] |
| **Settings** |||||
| 87 | GET | `/settings` | authenticated | Settings, series, receipt header | F58–F60 |
| 88 | PATCH | `/settings` | `settings:edit` | GST mode, GSTIN, shop profile, UPI ID, edit limit | F58, F59 |
| 89 | PUT | `/settings/owner-approval-pin` | `settings:edit` | Change owner approval PIN (OD-36) | [Decision] |
| **Activity & events** |||||
| 90 | GET | `/activity` | `authenticated` | Bell "Activity" / "Live counter activity" | F3, F49 |
| 91 | GET | `/events/stream` | authenticated | SSE | F5 |
| **Health (process root, not proxied)** |||||
| 92 | GET | `/healthz` | public | Liveness | — |
| 93 | GET | `/readyz` | public | Readiness (DB) | — |

**Not built in v1** (Placeholder in v3 or excluded): global search (F4), product photos (F17), Invoices PDF / WhatsApp / Return / Cancel (F28; OD-33; ADR-010), Excel export and the five unbuilt reports (F33; OD-35), "Add staff" beyond the OD-05 minimum (F57), setup wizard persistence (F61), UPI tick persistence (AB-OQ-23), advance request/approval workflow (02 §14), customer create/edit/merge/delete [Confirmed absent], category management (OD-17), cashier/terminal deletion [Confirmed absent].

---

### C.1 Auth & shell

#### 1. `POST /auth/login`
| | |
|---|---|
| Purpose | "Sign in to the back office" — "Owner and manager accounts only." [Confirmed]; credential check [Decision] 02 §6.1 |
| Auth | `public`; rate limit 20/min per IP (02 §6.1); CSRF header still required |
| Body | `{ mobile: string, pin: string }` — `mobile` normalised with `normaliseMobile` (digits only, last 10) and must match `^[6-9]\d{9}$` → else "Enter a 10-digit mobile number."; `pin` must match `^\d{6}$` (OD-03 default) → else "Enter your 6-digit PIN." [Decision] |
| Response 200 | `{ user: { id, name, role: 'owner'\|'manager', mobile }, permissions: Permission[], session: { expiresAt, idleTimeoutSeconds: 43200 } }` + `Set-Cookie: vp_admin_sid=<token>; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=604800` |
| Errors | `400 VALIDATION_FAILED`; `401 INVALID_CREDENTIALS` (unknown mobile, inactive user and wrong PIN give an identical response and comparable timing); `423 LOCKED` with `details.until`; `429 RATE_LIMITED` |
| Behaviour | Sequence in [E.1](#e1-admin-login-flow). Success resets `failed_attempts`, inserts `platform.admin_sessions`. Cashiers have no admin login (OD-02). |
| Audit | `auth.login_succeeded` / `auth.login_failed` (entity `admin_user`, id or `unknown`; never the PIN) / `auth.locked` |
| Events | none |

#### 2. `POST /auth/logout`
Revokes the current session (`revoked_at = now()`) and clears the cookie (`Max-Age=0`). `204`. Idempotent: an already revoked or expired session still returns `204`, so the route is `public` (an `authenticated` route would answer `401` first); CSRF header still required. Audit `auth.logout` (only when a session was revoked). The design has no sign-out control [Confirmed absent]; adding it is required (02 §6.1).

#### 3. `GET /auth/me`
`200 { user, permissions, session }` (same shape as login) — drives the sidebar footer (name + role label) and FE control hiding. `401 UNAUTHENTICATED` without a valid session. Authenticated requests slide `last_seen_at` at most once per 60 s (E.2).

---

### C.2 Dashboard

Source: [dashboard.md](../admin/pages/dashboard.md). Every figure is **derived from stored rows by business date** (02 F8); none of the prototype's hard-coded data (`HIST`, `hourly`, the top-5 list, the 44 / 56 % split, `2026-11-20`) exists in production.

**Ranges** [Confirmed shape; real dates per OD-37]: `today` → today; `last_7_days` → today−6 … today; `this_month` → 1st … today. **Comparison** [Confirmed]: Today vs yesterday; Last 7 days vs today−13 … today−7; This month: **sales has no comparison**, expenses compare with day 1 … min(D, last day) of the previous month (D = today's day of month). **Delta** [Confirmed] = `round((current − previous) / previous × 100)`, `null` when previous is 0.

#### 4. `GET /dashboard/summary`
Query `range` = `today` \| `last_7_days` \| `this_month` (default `today`). Response 200:

```ts
{
  range, from: BusinessDate, to: BusinessDate, businessDate: BusinessDate,
  sales: { valuePaise, bills, deltaPct: number | null, compare: 'yesterday' | 'last_week' | null },
  expensesPaid: { valuePaise, payments, deltaPct: number | null, compareFrom, compareTo },
  netCashPaise,                                   // sales − expenses paid (may be negative)
  udhaarReceivedPaise,                            // shown separately (OD-31)
  estGrossProfit‡: { valuePaise, gpPct },
  strip: {
    averageBillPaise: number | null, udhaarOutstandingPaise, billsToPayPaise,
    salaryStillToPayPaise‡, staffAdvancesPaise, stockValueAtCostPaise‡,
    wastageTodayPaise, customersWithUdhaar,
  },
  quickActions: { costsUpdatedToday, productsTotal, lowStockCount },
  paymentSplit: { cashPaise, upiPaise, udhaarPaise, collectedPaise },
  expensesByCategory: Array<{ categoryId, name, color, paidPaise, sharePct }>,   // top 6, paid desc
}
```

| Field | Formula ([Confirmed] in the dashboard doc unless marked) |
|---|---|
| `sales.valuePaise` | Σ `sales.bills.total_paise` with `business_date` in range (voided bills total 0) — **billed value** of counter bills (OD-31 default; removes the prototype's udhaar double count) |
| `sales.bills` | count of bills in range with `status <> 'voided'` (sub-text "{bills} bills & orders") |
| `expensesPaid` | Σ / count of `finance.expense_book` rows with `status = 'paid'` and `paid_on` in range — manual + payroll (salary, bonus, advance), **recoveries excluded** |
| `netCashPaise` | `sales.valuePaise − expensesPaid.valuePaise` |
| `estGrossProfit` ‡ | `gpPct = 1 − Σcost_paise / Σprice_paise` over non-archived products (unweighted catalogue average — AB-OQ-16); `valuePaise = round(sales × (Σprice − Σcost) / Σprice)` |
| `averageBillPaise` | `round(sales / bills)`, `null` when bills = 0 |
| `udhaarOutstandingPaise` | Σ `customers.udhaar_due_paise` |
| `billsToPayPaise` | Σ unpaid, non-deleted expenses, all dates |
| `salaryStillToPayPaise` ‡ | Σ `payStatus(e).leftPaise` over active employees, current pay period |
| `staffAdvancesPaise` | Σ advance balances (`staff.employee_balances`) — not masked [Confirmed] |
| `stockValueAtCostPaise` ‡ | `round(Σ max(0, on_hand_milli) × cost_paise / 1000)`, tracked non-archived products |
| `wastageTodayPaise` | Σ `wastage_entries.cost_paise` with `business_date = today` ([Decision]; prototype summed every entry — AB-OQ-28) |
| `customersWithUdhaar` | count of customers with `udhaar_due_paise > 0` |
| `costsUpdatedToday` / `productsTotal` | "{done} of {N} updated today" — updated-today rule in [C.3](#c3-prices--stock) |
| `lowStockCount` | tracked, non-archived, `on_hand_milli ≤ 3000` (includes ≤ 0) [Confirmed quick-action rule] |
| `paymentSplit` | `sales.daily_mode_totals` over the range: cash = Σ `net_paise` (mode `cash`), upi = Σ `net_paise` (mode `upi`), udhaar = Σ `sale_paise` (mode `credit`, 0 in v1 per OD-07), collected = cash + upi + udhaar [Confirmed "Collected" includes credit]; udhaar receipts excluded (OD-31) |
| `expensesByCategory` | top 6 categories by paid amount in range, `sharePct = round(paid / expensesPaid × 100)`; empty → FE "No expenses paid in this period." |

‡ fields are absent for the Manager; the FE shows "₹ ••••" and "owner only" [Confirmed].

#### 5. `GET /dashboard/attention`
`200 { items: AttentionItem[] }` in this fixed order, each only when its condition holds [Confirmed order]:

| `kind` | Fields | Condition |
|---|---|---|
| `costs_not_entered` | `count` | `productsTotal − costsUpdatedToday > 0` |
| `bills_due_this_week` | `count`, `amountPaise`, `payees: string[]` | unpaid expenses with `due_on ≤` end of the current week (Sunday, IST), overdue included (AB-OQ-10) |
| `salary_still_to_pay` | `amountPaise`, `dueOn` | Owner only (omitted for Manager [Confirmed]); left > 0; `dueOn` = current `pay_periods.due_on` |
| `stock_mismatches` | `count`, `productNames` | products with `mismatch = true` |
| `running_low` | `count`, `items: [{ productId, name, unit, onHandMilli }]` | tracked, `0 < on_hand_milli ≤ 3000` [Confirmed attention rule] |
| `day_not_closed` | `businessDate` | no `finance.day_closes` row with `status = 'closed'` for today (AB-OQ-11) |

The FE composes the sentences ("{n} bill(s) due this week · ₹X", "{name} sold below zero", "Count notes and coins after 9 PM").

#### 6. `GET /dashboard/top-products`
Query `date` (default today, ≤ today). `200 { items: [{ rank, productId, name, unit, qtyMilli, amountPaise }] }` — top 5 by Σ `amount_paise` of **current** lines of non-voided bills with that `business_date`, ties by product id (AB-OQ-9; design hard-coded five rows, ranking [Unknown]).

#### 7. `GET /dashboard/sales-by-hour`
Query `date` (default today). `200 { slots: [{ hour: 7..20, salesPaise }] }` — 14 slots "7 AM" … "8 PM" [Confirmed]; Σ current `total_paise` of non-voided bills by IST hour of `created_at`; bills before 07:00 count in slot 7, after 20:59 in slot 20 (AB-OQ-17). Fixes the prototype "1 PM" bucket (02 F8).

#### 8. `GET /dashboard/money-flow`
Query `range` (as #4). Window [Confirmed]: today−6 … today for `today` and `last_7_days`; 1st … today for `this_month`. `200 { days: [{ date, salesPaise, expensesPaidPaise, inRange }], totals: { moneyInPaise, moneyOutPaise, leftOverPaise } }` — totals cover the **whole window** [Confirmed behaviour]; per-day figures use the #4 formulas.

**As built** [Decision, where the sources are silent]: #5 is built from the price, expense, staff and stock services; the other dashboard endpoints wait for the POS bills. The week ends on Sunday (IST). The salary row reads the staff list's total, which the Manager does not get, so it never appears for them.

---

### C.3 Prices & stock

Source: [prices.md](../admin/pages/prices.md). Formulas live in `@vp/domain/pricing` and are used by the FE preview and this service alike:

| Rule | Formula | Source |
|---|---|---|
| Selling price | `price = max(1, round(cost × (1 + margin/100)))` rupees ⇒ `pricePaise = 100 × max(1, ⌊(costPaise × (100 + marginPct) + 5000) / 10000⌋)` (exact integer half-up) | [Confirmed] `priceFrom()`; nearest rupee per OD-30 |
| Counts as an edit | cost non-empty, > 0 and ≠ current cost; others ignored silently | [Confirmed] E1 |
| Big change | `|new − old| / old > 50 %` ⇔ `2 × |newCostPaise − oldCostPaise| > oldCostPaise`; warning only | [Confirmed] E3 |
| Minimum price | ₹1 | [Confirmed] E2 |
| Missing margin | `round((price / cost − 1) × 100)` — used only by seed/import; `margin_pct` is NOT NULL in production | [Confirmed] `margins()` |
| Updated today (OD-24 per business date) | product counts iff `price_changed_at` falls on today's business date **or** a `catalog.price_history` row with `source = 'daily_cost'` exists for today | [Decision] replaces the never-resetting `priceAt` |

#### 9. `GET /prices`
| | |
|---|---|
| Query | `categoryId` (optional); `q` = case-insensitive substring of `name || ' ' || name_hi` (not Devanagari) [Confirmed] |
| Response 200 | `{ items: PriceRow[], summary: { updatedToday, total } }` — bounded (non-archived, ≤ 500), ordered by category `sort_order`, then id |
| `PriceRow` | `{ productId, name, nameHi, nameDev, unit, categoryId, icon, pricePaise, costPaise‡, marginPct‡, trackStock, onHandMilli: number \| null, available, updatedToday, priceChangedAt, version }` |
| Notes | "Last cost" and "Margin" are omitted for the Manager ([Decision] 02 §7.1 C3, overriding the prototype). The Manager's review modal therefore uses #10. |

#### 10. `POST /prices/daily-costs/preview`
| | |
|---|---|
| Purpose | Review-modal rows computed by the server (needed because the Manager cannot see margins) |
| Body | `{ items: [{ productId: int, costPaise: int 1..10_000_000 }] }`, 1–500 items, unique `productId` |
| Response 200 | `{ items: [{ productId, counted, oldCostPaise‡, newCostPaise‡, oldPricePaise, newPricePaise, priceChanges, bigChange, mrpExceeded }], summary: { costsEntered, pricesChange, bigChanges } }` |
| Behaviour | Read only. `counted = false` when the cost equals the current cost (E1). `mrpExceeded` flags rows that #11 would reject. |
| Errors | `400`; `404` unknown or archived product |

#### 11. `POST /prices/daily-costs` — "Save & update prices" (W2)
| | |
|---|---|
| Body | same as #10 |
| Response 200 | `{ saved: [{ productId, costPaise‡, pricePaise, priceChanged }], skipped: number[], summary: { saved, pricesChanged } }` (FE toast "{n} cost(s) saved · new prices live on the POS") |
| Validation | `costPaise` integer > 0 → else "Enter today's cost." [Decision] (the FE already drops blank/0/negative as in the design); ≤ ₹1,00,000 per unit [Decision sanity cap] |
| Errors | `400`; `404`; `409 PRODUCT_ARCHIVED`; `422 PRICE_ABOVE_MRP` with `details.productId` — whole batch rejected (AB-OQ-5: forced by the 14 CHECK `price ≤ mrp`) |
| Idempotency | not required (re-saving equal costs is a no-op by rule E1) |
| Transaction | 1. `SELECT … FROM catalog.products WHERE id = ANY($1) ORDER BY id FOR UPDATE`. 2. Per product: skip if equal (E1); `newPrice = priceFromCost(costPaise, margin_pct)` (current margin is kept [Confirmed]); MRP check. 3. `UPDATE catalog.products SET cost_paise, price_paise, price_changed_at = CASE WHEN price changed THEN now() ELSE price_changed_at END, updated_by_user_id`. 4. Insert `catalog.price_history` (`business_date` today, cost, price, margin, `source 'daily_cost'`). 5. Outbox. 6. Audit. COMMIT. Nothing saved → `200` with empty `saved`, no event. |
| Events | `product.updated` · `price` · "Today's cost entered for {n} item(s) · prices updated" [Confirmed] · `{ productIds, fields: ['cost', 'price'] }` |
| Audit | `prices.daily_cost` (after = `[{ productId, costPaise, pricePaise }]`) |
| Effect | POS refreshes prices on the event; lines already in a cart keep their captured price (02 F5) — "Bills already made keep their price." [Confirmed] |

#### 12. `PUT /products/{id}/availability`
| | |
|---|---|
| Body | `{ available: boolean }` |
| Response 200 | `{ productId, available, version }` |
| Rules | only `track_stock = false` → else `422 PRODUCT_TRACKED`; archived → `409 PRODUCT_ARCHIVED`; same value → `200`, no event; not role-limited beyond the key (both roles) |
| Transaction | lock product → update `available` → outbox → audit `product.availability` |
| Events | `product.updated` · activity `null` (prototype writes none [Confirmed]) · `{ productIds: [id], fields: ['availability'] }` — POS shows the tile "OUT" and disables it |

**As built** [Decision, where the sources are silent]: #9's `summary` covers every listed product, whatever the filters. #10 answers 404 for unknown or removed products; #11 answers 409 `PRODUCT_ARCHIVED` for removed ones. The activity line counts items ("1 item", "2 items"), and a cost that does not move the price still saves and is counted; `price_changed_at` moves only with the price. #12 writes no activity line.

---

### C.4 Products

Source: [products.md](../admin/pages/products.md).

**ProductDto** (#14–#17): `{ id, name, nameHi, nameDev, categoryId, unit: 'kg'|'g'|'piece'|'bunch'|'dozen'|'packet', pricePaise, costPaise‡, marginPct‡, earnPerUnitPaise‡ (price − cost), mrpPaise: number | null, trackStock, onHandMilli: number | null, available, favourite, mismatch, icon, priceChangedAt, version }`.

#### 13. `GET /categories`
`200 { items: [{ id, name, icon, sortOrder }] }` — the 7 seeded categories [Confirmed]; no management (OD-17).

#### 14. `GET /products`
| | |
|---|---|
| Query | `filter` = `all` \| `out_of_stock` \| `not_tracked` (default `all`); `q` (as #9) |
| Response 200 | `{ items: ProductDto[], counts: { all, outOfStock, notTracked } }` (bounded, non-archived; counts ignore `q`) |
| Rules | "Out of stock" = tracked and `on_hand_milli ≤ 0`, **or** untracked and `available = false`; "Not tracked" = `track_stock = false` [Confirmed] |

#### 15. `GET /products/{id}`
`200 ProductDto` with `ETag`; `404` when unknown or archived.

#### 16. `POST /products` — create (OD-19 default)
| | |
|---|---|
| Permission | `products:edit_pricing` — cost and margin are mandatory at creation, so creation is Owner-only ([Decision]; [Z-13](#appendix-z--proposed-changes-to-foundation-documents)) |
| Body | `{ name: 1..80, nameHi?: ≤ 80, categoryId, unit, costPaise: int > 0, marginPct: int 0..1000, mrpPaise?: int > 0 \| null, trackStock: boolean, onHandMilli?: int ≥ 0 (tracked only, default 0), favourite?: boolean }` — form defaults (Vegetables, kg, margin 40, tracking on) are FE defaults [Confirmed] |
| Validation (order) | "Add a name." · "Add today's cost." · "Set the margin." · "Price goes above MRP ₹{mrp}. Lower the margin." [Confirmed] |
| Response 201 | `ProductDto`, `Location: /api/admin/v1/products/{id}` |
| Transaction | insert `catalog.products` (`price_paise = priceFromCost`, `price_changed_at = now()`, created/updated by) → trigger creates `stock_levels` (14 §5.1) → when `onHandMilli > 0`: movement `receive` (note "Opening stock") + level update → `price_history` (`product_edit`) → outbox → audit `product.create` |
| Events | `product.updated` · `price` · "{name} added" [Decision] · `{ productIds: [id], fields: ['created'] }`; `stock.changed` (no activity) when opening stock > 0 |
| Not supported | Devanagari name (`nameDev` = `''`, AB-OQ-7), photos (F17), online fields (02 §14) |

#### 17. `PATCH /products/{id}` — "Save product"
| | |
|---|---|
| Headers | **If-Match** |
| Body (all optional) | Details (`products:edit_details`): `name`, `nameHi`, `categoryId`, `unit`, `mrpPaise` (int > 0 \| null), `trackStock`, `favourite` (OD-18). Pricing (`products:edit_pricing`): `costPaise`, `marginPct`. Stock (`stock:adjust`): `onHandMilli` (integer, tracked products only). Any field whose permission the actor lacks → `403 FORBIDDEN` for the whole request [Decision]. |
| Validation (order) | "Add a name." · Owner pricing: "Add today's cost." · "Set the margin." · "Price goes above MRP ₹{mrp}. Lower the margin." [Confirmed] · Manager setting MRP below the current price → `422 MRP_BELOW_PRICE` (AB-OQ-6; the design skips MRP checks for non-owners but the 14 CHECK forbids saving it) |
| Price rule [Confirmed] | if neither `costPaise` nor `marginPct` changes value → **keep the current price** (no re-rounding); otherwise `priceFromCost(cost, margin)`; `price_changed_at = now()` only when the price changes |
| Stock rule | a changed `onHandMilli` is recorded, not overwritten silently (fixes [Confirmed] edge case): `delta = new − current` under row lock, movement `count_correction` with `ref_type 'product_form'`; mismatch flag **not** cleared [Confirmed]; turning tracking off keeps the stored number [Confirmed] |
| Response 200 | `ProductDto` (FE toast "Saved · selling at ₹{price}") |
| Errors | `400`, `403`, `404`, `409 PRODUCT_ARCHIVED`, `412`, `422 PRICE_ABOVE_MRP`, `422 MRP_BELOW_PRICE` |
| Transaction | lock product → version check (412) → validate → update → `price_history` (`product_edit`) when cost/margin/price changed → stock movement + `UPDATE stock_levels SET on_hand_milli = on_hand_milli + $delta` when stock changed → outbox → audit `product.update` (changed fields before/after) |
| Events | `product.updated` · `price` · "{name} updated" [Confirmed] · `{ productIds: [id], fields }`; `stock.changed` (no activity) when stock changed |

#### 18. `POST /products/{id}/archive`
Owner (`products:edit_pricing`; [Decision] OD-19). Sets `archived_at = now()`; archived products disappear from all Admin lists and from POS (POS reads only `archived_at IS NULL` — K4/06); bills keep their snapshots. Already archived → `200` no-op. Response `200 { id, archivedAt }`. Event `product.updated` · `price` · "{name} removed" [Decision] · `{ productIds: [id], fields: ['archived'] }`. Audit `product.archive`. No unarchive in v1. The design's "Delete product" control maps here.

#### 19. `POST /products/margin-updates` — "Save margins"
| | |
|---|---|
| Body | `{ items: [{ productId, marginPct: int 0..1000 }] }`, 1–500 unique ids — only changed products; the FE enforces "Fill a margin for every product" across all categories before sending [Confirmed E4] |
| Validation | any missing / negative / non-integer → `400` "Fill a margin for every product" [Confirmed] |
| Response 200 | `{ changed, items: [{ productId, marginPct, pricePaise, priceChanged }] }` (FE toast "Margins saved for {n} products · prices updated") |
| Transaction | lock products by id → for each with a different margin: `priceFromCost(cost_paise, marginPct)`, MRP check (`422 PRICE_ABOVE_MRP`, whole batch, AB-OQ-5) → update margin + price (+ `price_changed_at` only if the price changed [Confirmed]) → `price_history` (`margin_update`) → outbox → audit `prices.margin_update` |
| Events | `product.updated` · `price` · "Margins updated for {n} product(s)" [Confirmed] · `{ productIds, fields: ['margin', 'price'] }`; none when `changed = 0` |

**As built** [Decision, where the sources are silent]: a product's `icon` is its own, else its category's; lists are in catalogue order (category, then id). #14's chip counts cover every listed product and ignore `q`. #16: "Pick a category." for a category id that does not exist; opening stock is ignored for an untracked product; the cap on a unit cost is #11's ₹1,00,000. #17: after a cost or margin change, a price above MRP is `PRICE_ABOVE_MRP`; an MRP below an unchanged price is `MRP_BELOW_PRICE`, for every role; `onHandMilli` on an untracked product is `PRODUCT_NOT_TRACKED`; the audit row holds only the changed columns; a save that changes nothing writes nothing. #18 answers the same `archivedAt` each time. #19 lists every requested product, each id once (400 "Refresh and try again." otherwise), and checks every price against its MRP before writing anything.

---

### C.5 Stock & wastage

Source: [stock.md](../admin/pages/stock.md). Only tracked products have stock; changes are deltas (02 F7); Admin adjustments never set `mismatch`; only count & correct clears it (AB-OQ-3).

#### 20. `GET /stock/overview`
```ts
{
  kpis: {
    stockValueAtCostPaise‡, trackedCount,
    runningLow: { count, names: string[] },       // tracked, on_hand_milli ≤ 3000, incl. ≤ 0 [Confirmed]
    wastageToday: { costPaise, entries },         // business_date = today [Decision, AB-OQ-28]
    mismatchCount,
  },
  items: [{ productId, name, nameHi, unit, icon, onHandMilli, mismatch }],   // tracked, catalogue order
}
```
"Stock value at cost" is omitted for the Manager ([Decision] 02 §7.1, overriding the prototype). Level bars are FE presentation.

#### 21. `POST /stock/receipts` — "Add to stock"
| | |
|---|---|
| Headers | **Idem** |
| Body | `{ productId, qtyMilli: int 1..10_000_000 }` — zero/blank never reach the server (design ignores them); ≤ 0 → `400` "Enter the quantity received." [Decision] (fixes the [Confirmed] negative no-guard) |
| Rules | tracked products only → else `422 PRODUCT_NOT_TRACKED`; archived → `409 PRODUCT_ARCHIVED` |
| Response 201 | `{ movementId, product: { id, onHandMilli, mismatch } }` (FE toast "{name} +{qty} added") |
| Transaction | `SELECT … FROM inventory.stock_levels WHERE product_id = $1 FOR UPDATE` → insert movement (`receive`, `delta_milli = qty`) → `UPDATE … SET on_hand_milli = on_hand_milli + $qty` → outbox → audit `stock.receive` |
| Events | `stock.changed` · `stock` · "Stock added: {name} +{qty}" [Confirmed] · `{ productIds: [id], reason: 'receive' }` |
| Not captured | supplier, cost, reference [Confirmed absent] |

#### 22. `POST /stock/wastage` — "Save wastage"
| | |
|---|---|
| Headers | **Idem** |
| Body | `{ productId, qtyMilli: int ≥ 1, reason: 'spoiled'\|'damaged'\|'free_sample'\|'count_correction'\|'self_use' }` — any product, tracked or not [Confirmed]; quantity in the product unit (kg for `g` items) |
| Validation | positive quantity → else "Enter the quantity." [Decision] (14 CHECK > 0; fixes negative wastage) |
| Response 201 | `{ wastageId, costPaise, product: { id, onHandMilli } }` (FE toast "Wastage saved · {name}") |
| Rules | `cost_paise = roundHalfUp(cost_paise × qty_milli / 1000)` at the product's **current** cost [Confirmed]; no maximum; may drive stock negative **without** a mismatch [Confirmed] |
| Transaction | lock stock level → movement (`wastage`, `delta = −qty`) → level update (all products, AB-OQ-4) → insert `wastage_entries` (`business_date` today, `movement_id`) → outbox → audit `stock.wastage` |
| Events | `stock.changed` · `stock` · "Wastage: {name} {qty} · {reason label}" [Confirmed] · `{ productIds: [id], reason: 'wastage' }` |

#### 23. `GET /stock/wastage`
Query `date` (default today); cursor list, `-createdAt`. `200 { items: [{ id, productId, productName, unit, qtyMilli, reason, costPaise, createdAt, createdBy: { id, name } }], summary: { totalCostPaise, entries }, nextCursor }` — "Today's wastage" / "{₹} at cost" [Confirmed], filtered by business date ([Decision]; prototype listed every entry). Cost visible to the Manager (AB-OQ-12). No edit/delete [Confirmed absent].

#### 24. `GET /stock/mismatches`
`200 { items: [{ productId, name, unit, onHandMilli, mismatchSince: BusinessDate | null }] }` — the note "Counter sold more than stock on {date}. Count the shelf and correct." uses `mismatchSince` (fixes the hard-coded date [Confirmed]). Empty → FE "All counts match".

#### 25. `POST /stock/counts` — "Count & correct"
| | |
|---|---|
| Headers | **Idem** |
| Body | `{ productId, countedMilli: int ≥ 0 }` — missing or negative → "Enter the counted quantity" [Confirmed copy; negative rejected per 14 CHECK] |
| Rules | tracked products only (`422 PRODUCT_NOT_TRACKED`); allowed whether or not flagged; `delta = counted − on_hand` computed **under the row lock** (13 §6) |
| Response 201 | `{ countId, previousMilli, countedMilli, deltaMilli, product: { id, onHandMilli, mismatch: false } }` (FE toast "{name} corrected to {qty}") |
| Transaction | lock stock level → movement (`count_correction`) when delta ≠ 0 → `UPDATE stock_levels SET on_hand_milli = $counted, mismatch = false, mismatch_since = NULL` → insert `stock_counts` (`previous_milli`, `movement_id` or NULL, `cleared_mismatch` = previous flag) → outbox → audit `stock.count` |
| Events | `stock.changed` · `stock` · "{name} counted & corrected" [Confirmed] · `{ productIds: [id], reason: 'count_correction' }` |

**As built** [Decision, where the sources are silent]: the stock value counts negative stock as none (stock.md KPI). `mismatchCount` and #24 list every flagged product still listed. Quantities are capped at 10 000 units. #22 moves the stored level of untracked products too (AB-OQ-4) but answers `onHandMilli: null` for them; reasons are stored as the design's labels and sent as codes. #23's cursor is the last entry's id. The activity lines write quantities as plain numbers ("+5", "1.5"), as the prototype.

---

### C.6 Customers

Source: [customers.md](../admin/pages/customers.md). Customers are created by the POS (and import, OD-28); Admin never creates, edits, merges or deletes them [Confirmed absent].

**CustomerRow**: `{ id, name, mobile, pincode, tags: ('counter'|'udhaar'|'weekly'|'online')[], visits, lifetimeSpendPaise, lastSeenAt, udhaarDuePaise, udhaarLimitPaise: number | null }`. `lifetimeSpendPaise` = Σ `sales.bills.total_paise` with this `customer_id` (OD-27 default; voided bills contribute 0).

#### 26. `GET /customers`
| | |
|---|---|
| Query | `q`: with ≥ 3 digits → substring of the normalised 10-digit mobile (fixes [Confirmed] B18), otherwise case-insensitive substring of `name`; `filter` = `all` \| `udhaar` (tag "Udhaar" [Confirmed rule]; AB-OQ-8); cursor list; `sort` = `-lastSeenAt` (default) \| `-udhaarDue` \| `name` |
| Response 200 | `{ items: CustomerRow[], summary: { allCount, udhaarCount, udhaarOutstandingPaise }, nextCursor }` — "Udhaar outstanding ₹{Σ due of all customers}" [Confirmed] |

#### 27. `GET /customers/{id}`
`200 { ...CustomerRow, stats: { lifetimeSpendPaise, udhaarDuePaise, visits, averageBillPaise }, hasLedger }` — `averageBillPaise = round(spend / max(1, visits))` ([Confirmed] formula with online orders = 0); `hasLedger` = at least one ledger row (the Udhaar section shows only then [Confirmed]).

#### 28. `GET /customers/{id}/ledger`
`200 { items: [{ id, businessDate, entryType: 'opening_balance'|'credit_bill'|'bill_edit'|'payment', description, amountPaise, runningBalancePaise, billNo: string | null, receiptCode: string | null }], limitPaise: number | null, duePaise }` — chronological; running balance = `SUM(amount_paise) OVER (ORDER BY created_at, id)`; at most the newest 1 000 rows are returned (balances computed over the full history).

#### 29. `GET /customers/{id}/bills`
Cursor list, `-createdAt`. `200 { items: [{ billNo, createdAt, totalPaise, status, modes: ('cash'|'upi'|'credit')[] }], nextCursor }` — real bills by `customer_id` instead of the hard-coded sample list ([Inferred] from OD-27).

#### 30. `POST /customers/{id}/udhaar-receipts` — "Confirm payment · ₹X"
| | |
|---|---|
| Headers | **Idem** |
| Body | `{ amountPaise: int > 0 }` — missing, 0 or negative → "Enter an amount" [Confirmed copy; negative rejected, fixes G12] |
| Rules | amount = `min(requested, current due)` — overpayment silently capped [Confirmed E6]; capped amount 0 (due ₹0) → `422 UDHAAR_AMOUNT_INVALID` "Enter an amount" [Confirmed]; mode always `cash` [Confirmed]; limit not enforced (OD-07) |
| Response 201 | `{ receipt: { code, amountPaise, businessDate, mode: 'cash' }, customer: { id, udhaarDuePaise } }` (FE toast "₹{a} received · receipt VP-P-2627-NNNNNN") |
| Transaction | allocate `VP-P` for `fyCode(today)` (`FOR UPDATE` on `number_series`; FY row created `ON CONFLICT DO NOTHING` on first use — OD-11 reset) → `SELECT customer FOR UPDATE` → cap → insert `udhaar_ledger` (`payment`, −amount, "Payment received {code}" [Confirmed text]) → insert `finance.udhaar_receipts` → `UPDATE customers SET udhaar_due_paise = udhaar_due_paise − amount` → outbox → audit `customer.udhaar_payment`. Lock order per [Z-8](#appendix-z--proposed-changes-to-foundation-documents); code in [B.3](#b3-module-anatomy). |
| Events | `customer.updated` · `sale` · "Udhaar payment ₹{a} received" [Confirmed] · `{ customerId, change: 'udhaar_payment', receiptCode }` |
| Effect on totals | Included in Payments "Cash" ("counter sales + udhaar received" [Confirmed]) and in expected cash; **not** in Dashboard "Sales" (OD-31) |

**As built** [Decision, where the sources are silent]: #30 is built; #26–#29 wait for the POS bills. The year's `VP-P` row is made on first use with six digits (OD-11). The ledger row keeps `receipt_id` empty (the app may not update the ledger); the receipt points at the ledger row by `ledger_entry_id`.

---

### C.7 Invoices (bills)

Source: [invoices.md](../admin/pages/invoices.md), Billing history in [cashiers-and-pos-terminals.md](../admin/pages/cashiers-and-pos-terminals.md#billing-history-tab). Read-only over POS-owned data (13 §8). Amounts are the **stored** POS values (`sales.bills.total_paise`, line `amount_paise`) — Admin never recomputes bill totals (fixes [Confirmed] B1/B13 recompute drift). Receipt rendering is done by the FE with `@vp/receipt` from #32 + `GET /settings`.

**BillRow**: `{ billNo, createdAt, businessDate, status: 'completed'|'edited'|'voided', rev, terminal: { code, name }, cashier: { code, shortName }, customerName, customerMobile: string | null, itemCount, payments: { cashNetPaise, upiNetPaise, creditNetPaise }, totalPaise, edits?: EditLog[] }` — `itemCount` = number of current lines (the receipt's "Items {n}" counts lines [Confirmed]); net per mode = Σ `sale` + `collect` − `refund` per mode over all revisions (may be negative after a cross-mode refund; the FE decides display — fixes [Confirmed] B12 by giving it the real numbers).

**EditLog** (one per `sales.bill_edits` row, ascending): `{ toRev, at, editor: { code, shortName }, terminalCode, removed: [{ productName, unit, qtyMilli }], added: [{ productName, unit, qtyMilli }], fromTotalPaise, toTotalPaise, deltaPaise, settlementMode: 'cash'|'upi'|'credit'|null, creditNoteNo: string | null, approverName: string | null, reason }` — exactly what the Billing-history line "Rev {rev} · {time} · {editor}: removed … · ₹{from} → ₹{to} · refund ₹X {mode} · {CN} · approved by {name} · {reason}" needs [Confirmed]. `removed`/`added` come from `bill_edit_lines.change_milli` (< 0 / > 0) joined to the line snapshots.

#### 31. `GET /bills`
| | |
|---|---|
| Query | `q` (case-insensitive substring of `bill_no` or `customer_name_snapshot`; ≥ 3 digits also matches `customer_mobile`); `status` (repeatable: `completed`, `edited`, `voided`); `terminal` (`POS-NN`); `cashier` (`CSH-NNN`); `from`, `to` (business dates, inclusive); `include=edits`; cursor; `sort` = `-createdAt` (only) |
| Chip mapping [Confirmed] | Invoices "All" and "Counter" → no status filter (no online invoices in v1); "Edited" → `status=edited` (voided not included). Billing history: "Any status"/"Completed"/"Edited"/"Voided" → `status`; "Cashier", "Counter" chips → `cashier`, `terminal`. The Admin FE passes `from=to=today` for Billing history ("today" figures [Inferred]; prototype had one day of bills). |
| Response 200 | `{ items: BillRow[], summary, nextCursor }` |
| `summary` (over the whole filter, not the page) | `{ bills (status ≠ voided), salesPaise (Σ total, non-voided), cashNetPaise, upiNetPaise, udhaarPaise (credit net), editCount (incl. voided bills), refundedPaise (Σ refund-direction payments) }` — Billing-history strip "Bills", "Sales", "Cash (net)", "UPI (net)", "Udhaar", "Edits · refunds" [Confirmed] |
| Performance | keyset on `(created_at DESC, id DESC)`; summary query uses the same predicates; date-filtered queries hit `bills(business_date, terminal_id)` / `(business_date, cashier_id)` (14 §4.7) |

#### 32. `GET /bills/{billNo}`
`200 { bill: BillRow (with edits), lines: [{ lineNo, productId, productName, productNameHi: string | null, unit, unitPricePaise, qtyMilli, amountPaise }], subtotalPaise, roundOffPaise, totalPaise, firstTotalPaise (from_total of the first edit — "WAS ₹X"), latestCreditNoteNo, payments: [{ rev, direction, mode, amountPaise, businessDate, createdAt }], creditNotes: [{ cnNo, amountPaise, mode, createdAt }], cashier: { code, shortName, name }, terminal: { code, name }, reprintCount }`. `404` for unknown bill. The FE builds the revision line "REVISED BILL · REV {rev} · WAS ₹{first from} · CN {cn}" / "VOIDED · …" [Confirmed] and the "DUPLICATE" watermark when `reprintCount > 0`.

#### 33. `POST /bills/{billNo}/reprints`
| | |
|---|---|
| Purpose | "Reprint" — persist the reprint so "DUPLICATE" survives reload and is audited ([Decision]; prototype kept it in screen state, production rule [Unknown]) |
| Body | none |
| Response 201 | `{ billNo, reprintCount }` (FE toast "Reprinted · marked DUPLICATE" and prints through the browser — printing is FE) |
| Behaviour | verify the bill exists → insert `platform.audit_log` `bill.reprint` (entity `bill`/`billNo`). `reprintCount` = count of `bill.reprint` audit rows for the bill. Rate limit 30/min per user. No outbox event, no POS effect. |

Not implemented: "PDF", "WhatsApp", "Return", "Cancel" (Placeholders; OD-33, OD-35, ADR-010). Online invoices `VP-O-…` do not exist in v1.

---

### C.8 Payments & day close

Source: [payments.md](../admin/pages/payments.md). One close per shop per business date; opening float entered at close (OD-26 defaults). Nothing here is sent anywhere ("summary sent to owner" has no channel — WhatsApp excluded; [Confirmed] toast text only).

**Expected cash** (14 §4.5 formula, matching the design caption "Opening ₹2,000 + cash sales − refunds" [Inferred] extended with collects and udhaar receipts):

```text
expectedCash(date) = openingFloat
                   + Σ daily_mode_totals.sale_paise    (mode 'cash', business_date = date, all terminals)
                   + Σ daily_mode_totals.collect_paise (mode 'cash', …)
                   − Σ daily_mode_totals.refund_paise  (mode 'cash', …)
                   + Σ finance.udhaar_receipts.amount_paise (mode 'cash', business_date = date)
counted   = Σ denomination × count × 100      denominations ₹500, 200, 100, 50, 20, 10 (notes, ≥ 10), 5, 2, 1 (coins) [Confirmed]
difference = counted − expected                → "Perfect close · counted matches expected" / "Short ₹X" / "Excess ₹X" [Confirmed]
```

`daily_mode_totals` aggregates `bill_payments` by their own `business_date` (money-movement date; K4), so a refund today on yesterday's bill lowers today's expected cash.

#### 34. `GET /payments/summary`
Query `date` (default today). `200 { businessDate, cashPaise, upiPaise, totalCollectedPaise, udhaarGivenPaise, udhaarCashReceivedPaise, upiId }` — "Cash" = cash net (sale + collect − refund) + udhaar cash receipts ("counter sales + udhaar received" [Confirmed]); "UPI" = upi net; "Total collected" = cash + UPI ("cash + UPI today"); "Udhaar given" = credit `sale_paise` (0 in v1, OD-07); `upiId` from settings (KPI sub-text [Confirmed]). Fixes the dateless running totals [Confirmed G8].

#### 35. `GET /payments/upi-receipts`
Query `date` (default today). `200 { items: [{ billNo, at, amountPaise, direction: 'sale'|'collect' }], summary: { count, totalPaise } }` — UPI `bill_payments` of that business date, newest first (bounded; ≤ 1 000). Replaces the six hard-coded refs [Confirmed]; the bill number is the reference because POS captures no UPI reference [Inferred]. Ticks ("{n} of {N} matched with the bank app") stay client state, not persisted, not required for closing [Confirmed] (AB-OQ-23).

#### 36. `GET /day-closes/{date}`
`200 { businessDate, status: 'open'|'closed'|'reopened', expected: { cashSalesPaise, cashCollectsPaise, cashRefundsPaise, udhaarCashReceiptsPaise, expectedExcludingFloatPaise }, suggestedOpeningFloatPaise, close: DayClose | null, version | null }` where `DayClose = { openingFloatPaise, expectedCashPaise, countedCashPaise, denominations: Record<'500'|'200'|'100'|'50'|'20'|'10'|'5'|'2'|'1', number>, differencePaise, differenceReason: 'wrong_change'|'petty_expense'|'counting_error'|'other'|null, upiTotalPaise, approvedBy: { id, name }, approvedAt, reopenedBy: { id, name } | null, reopenedAt, reopenReason }`. `suggestedOpeningFloatPaise` = the opening float of the latest earlier close, else 200 000 (₹2,000 from the design caption [Inferred]). `date` must be ≤ today (`400` otherwise). The FE adds the typed float to `expectedExcludingFloatPaise` for the live preview; the server recomputes on #37.

#### 37. `POST /day-closes` — "Approve day close"
| | |
|---|---|
| Headers | **Idem** |
| Body | `{ businessDate, openingFloatPaise: int 0..10_000_000, denominations: { "500": int 0..100000, … all nine keys }, differenceReason?: 'wrong_change'\|'petty_expense'\|'counting_error'\|'other' }` — counts are integers ≥ 0 (the UI clamps `max(0, v\|0)` [Confirmed]) |
| Validation | `businessDate` ≤ today; reason required when difference ≠ 0 → `422 DAY_CLOSE_REASON_REQUIRED` "Reason for the difference (required)" (the design disables the button instead [Confirmed]); "Other" has no free text [Confirmed] |
| Response 201 | `DayClose` + `status: 'closed'` (FE banner "Perfect close · {DD-MM-YYYY}" / "Day closed · {DD-MM-YYYY}", sub-text "Expected ₹X · counted ₹Y · short/excess ₹Z (reason) · approved by {name}" — approver is the real user, fixing the hard-coded "Anil Shah" [Confirmed]) |
| Errors | `400`; `409 DAY_ALREADY_CLOSED` (row exists with `status = 'closed'`, also from the unique-violation race); `422 DAY_CLOSE_REASON_REQUIRED` |
| Transaction | `SELECT … FROM finance.day_closes WHERE business_date = $1 FOR UPDATE` → `closed` → 409 → compute expected components (queries above), counted, difference, `upi_total_paise` snapshot (upi net) → `reopened` row: `UPDATE` all count/approval fields, `status = 'closed'` (reopen fields kept for history) · no row: `INSERT` → outbox → audit `day_close.approve` (before/after) |
| Events | `day_close.changed` · activity `null` · `{ businessDate, status: 'closed' }` ([Z-5](#appendix-z--proposed-changes-to-foundation-documents) new type) |
| After close | Counts are frozen (fixes the [Confirmed] live-recomputing banner). Sales continuing after the close do not change the stored figures; they appear in the next `GET` as `expected` vs stored `expectedCashPaise`. |

```mermaid
flowchart TD
    A["GET /day-closes/{date}<br/>expected components + status"] --> B{"status"}
    B -- "closed" --> X["Banner from stored close<br/>Reopen visible to owner"]
    B -- "open / reopened" --> C["FE: count denominations,<br/>enter opening float"]
    C --> D["FE preview: counted vs<br/>float + expectedExcludingFloat"]
    D --> E{"difference = 0?"}
    E -- "no" --> F["Pick reason chip<br/>(required)"]
    E -- "yes" --> G["POST /day-closes<br/>Idempotency-Key"]
    F --> G
    G --> H["Server: lock row, recompute expected,<br/>counted, difference"]
    H --> I{"reason ok and<br/>not already closed?"}
    I -- "no" --> J["409 DAY_ALREADY_CLOSED /<br/>422 DAY_CLOSE_REASON_REQUIRED"]
    I -- "yes" --> K["INSERT or UPDATE day_closes status closed<br/>+ outbox day_close.changed + audit"]
    K --> X
    X -- "Owner: POST reopen" --> L["status reopened<br/>+ day_close.changed"]
    L --> C
```

#### 38. `POST /day-closes/{date}/reopen` — "Reopen · owner only"
| | |
|---|---|
| Permission | `day_close:reopen` (Owner; [Decision] from the label and matrix "Approve day close · Manager: reopen" — 02 §7.1) |
| Body | `{ reason?: string ≤ 120 }` (design has no reason input; column is nullable) |
| Response 200 | `{ businessDate, status: 'reopened', reopenedBy, reopenedAt }` |
| Errors | `404` no row; `409 DAY_NOT_CLOSED` when status ≠ `closed` |
| Transaction | lock row → `status = 'reopened'`, `reopened_by_user_id`, `reopened_at`, `reopen_reason` → outbox `day_close.changed` (`status: 'reopened'`) → audit `day_close.reopen`. The chosen reason chip is not kept across reopen (fixes [Confirmed] sticky chip). |

**As built** [Decision, where the sources are silent]: #38 is built; counting and closing a day (#34–#37) wait for the POS payments. An empty `reason` is stored as none.

---

### C.9 Reports

Source: [reports.md](../admin/pages/reports.md). Only the three built reports exist (OD-35); range chips are functional (OD-37). Every report takes `from`, `to` (business dates, inclusive; `from ≤ to ≤ today`; span ≤ 92 days → else `400` "Pick a shorter period." [Decision]). The FE maps "Today" → today…today, "Last 7 days" → today−6…today (default [Confirmed]), "This month" → 1st…today. Days with no data are returned with zeros so the chart has one bar per day. "Export Excel" is not built (OD-35).

#### 39. `GET /reports/daily-sales`
`200 { days: [{ date, bills, salesPaise, averageBillPaise: number | null }], totals: { bills, salesPaise, averageBillPaise }, bestDay: { date, salesPaise } | null, previousPeriod: { salesPaise, deltaPct: number | null } }` — per day: `bills` = non-voided bills, `salesPaise` = Σ `total_paise` by `business_date` (same definition as Dashboard "Sales", OD-31); `averageBill = round(sales / bills)`; `bestDay` = max sales (computed — replaces hard-coded "Sun 15"); `previousPeriod` = the same-length period immediately before (replaces hard-coded "▲ 6% vs previous week"). KPI labels "Sales · 7 days", "Bills", "Average bill", "Best day" [Confirmed] are FE text.

#### 40. `GET /reports/payment-modes`
`200 { days: [{ date, cashPaise, upiPaise, upiSharePct: number | null }], totals: { cashPaise, upiPaise, cashSharePct, upiSharePct, udhaarGivenPaise, splitBills } }` — cash/upi = Σ `net_paise` from `sales.daily_mode_totals` per day; shares = `round(x / (cash + upi) × 100)` with udhaar excluded [Confirmed]; `udhaarGivenPaise` = Σ credit `sale_paise` over the range; `splitBills` = count of bills in range whose rev-1 `sale` payments include both `cash` and `upi` (replaces hard-coded "41"). The fixed sub-text "growing" is FE copy.

#### 41. `GET /reports/wastage`
`200 { days: [{ date, costPaise }], totals: { costPaise, entries, pctOfSales: number | null }, topItem: { productId, name, unit, qtyMilli, mainReason } | null, topReason: { reason, sharePct } | null, products: [{ productId, name, unit, qtyMilli, mainReason, costPaise }] }` — from `inventory.wastage_entries` by `business_date`; `pctOfSales = round1(cost / sales × 100)` using #39 sales (one decimal, e.g. "1.3% of sales"); `topItem` = product with the highest cost, `mainReason` = reason with the highest cost for that product; `topReason.sharePct` = reason cost ÷ total cost; `products` sorted by cost desc. All replace the hard-coded rows [Confirmed]. Wastage cost is visible to the Manager (AB-OQ-12).

---

### C.10 Employees

Source: [employees-and-salary.md](../admin/pages/employees-and-salary.md). Manager: page allowed, **every amount omitted** (‡ here also covers salary figures — 02 §7.1 "salary totals"), no add/edit/pay [Confirmed]. Cashier role does not exist in Admin (OD-02).

**Pay status** — `@vp/domain/payroll.payStatus` implements the store's `empPay` verbatim in paise [Confirmed]:

```text
input: grossPaise (monthly_salary_paise), active, salaryPaid = Σ salary payments in period,
       recoveryBooked = Σ recovery payments in period, emiPaise, advanceBalancePaise
planned   = recoveryBooked > 0 ? 0 : (active && salaryPaid < gross ? min(emi, advanceBalance, gross − salaryPaid) : 0)
recovery  = recoveryBooked > 0 ? recoveryBooked : planned
due       = gross − recovery                       // "Net payable"
left      = max(0, due − salaryPaid)               // "₹X left" / "Still to pay"
status    = !active ? 'inactive' : salaryPaid ≥ due ? 'paid' : salaryPaid > 0 ? 'partial' : 'pending'
```
Advance and Bonus never count towards `salaryPaid`. No pro-rating, leaves are display-only [Confirmed]. Current period = latest `staff.pay_periods` row with `closed_at IS NULL` (OD-25). Advance balance = `staff.employee_balances` (Σ advance − Σ recovery, 14 §4.4). QA anchor E8: Pooja EMP-003, gross ₹13,000, salary paid ₹8,000, EMI ₹1,000, balance ₹2,000 → recovery ₹1,000 planned, due ₹12,000, left ₹4,000, `partial`.

**EmployeeRow**: `{ code, name, designation, shiftText, joinedOn, monthlySalaryPaise‡, mobile, status: 'active'|'inactive', pay: { status, leftPaise‡, lastSalaryPaidOn: BusinessDate | null }, posLogin: { cashierCode, role: 'cashier'|'manager', active } | null, version }`.

**As built** [Decision, review PR #1 F-20, decided 2026-12-04; owner to confirm]: making an employee inactive (#45) also switches off their linked back-office login and ends its sessions, in the same transaction (audit `admin_user.deactivate`); the owner's login never. Re-activating the employee does not switch it back on.

**As built** [Decision, where the sources are silent]: `lastSalaryPaidOn` is the latest salary payment of the current pay month (03 shows it as "Paid on {date}" in that month's column). #42's `summary` counts everyone; `q` and `payStatus` narrow `items` only. #43 `salaryPaymentsCount` counts every salary payment on file (product doc), `salaryCard` is `null` only before any pay month exists, and a stale #45 returns the #43 detail in `details.current`. #44's 10/min limit (E.8) covers every add, since the limit runs before the body is read. A choice the design never shows (no role chip on add) → "Role is required."; text over its length limit → "Use at most {n} characters.". A #45 body equal to what is stored writes nothing (no event, no audit), as #88.

#### 42. `GET /employees`
| | |
|---|---|
| Query | `q` (case-insensitive substring over name, designation, code, mobile digits [Confirmed fields]); `payStatus` = `paid` \| `partial` \| `pending` (inactive employees only under "All" [Confirmed]) — the FE may filter locally; the list is bounded |
| Response 200 | `{ items: EmployeeRow[], summary: { activeCount, inactiveCount, withPosLogin (active cashiers linked), monthlyPayrollPaise‡ (Σ salary of active), paidCount, stillToPayPaise‡ (Σ left > 0 of active), stillToPayCount, chipCounts: { all, paid, partial, pending }, payPeriod: { month, dueOn } \| null, nextEmployeeCode } }` (`nextEmployeeCode`, e.g. "EMP-007", is a preview from `platform.number_series` — not allocated) — KPI cards "Active staff", "Monthly payroll", "Paid · {Mon YYYY}", "Still to pay" [Confirmed]; order = code ascending [Confirmed store order] |

#### 43. `GET /employees/{code}`
`200 { ...EmployeeRow, details: { email, address, emergencyContact, idProofMasked, salaryAccountMasked‡, paysCashOnly, weeklyOff, leavesThisMonth }, stats: { salaryPaidThisYearPaise‡ (Σ salary payments with pay_month in the current calendar year), salaryPaymentsCount, advanceBalancePaise‡, advanceEmiPaise‡ }, salaryCard: { payMonth, dueOn, grossPaise‡, recoveryPaise‡, recoveryBooked, duePaise‡, paidPaise‡, leftPaise‡, status }, payments: [{ code, kind: 'salary'|'advance'|'recovery'|'bonus', payMonth, amountPaise‡, paidOn, mode: 'cash'|'upi'|'bank'|'deducted', reference, note }] }` — history newest first, all months [Confirmed]; "Salary account" shown as "••••" to the Manager [Confirmed]. `404` unknown code.

#### 44. `POST /employees` — "Add employee" (W20)
| | |
|---|---|
| Body | `{ name: 1..80, mobile: string, joinedOn: BusinessDate, monthlySalaryPaise: int > 0, shiftText?: ≤ 40 (default '9 AM – 6 PM'), designation: 'cashier'\|'store_manager'\|'delivery_rider'\|'packer_helper'\|'cleaner', createPosLogin: boolean }` — chips map to the stored labels "Cashier", "Store manager", "Delivery rider", "Packer & helper", "Cleaner" [Confirmed] |
| Validation (order) [Confirmed] | "Enter the full name." · "Enter a 10-digit mobile number." (last 10 digits of the input, `^[6-9]\d{9}$`) · "This mobile number is already on the staff list." (`409 DUPLICATE_EMPLOYEE_MOBILE`) · "Enter the monthly salary." · "Pick the joining date." |
| Response 201 | `{ employee: EmployeeRow, posLogin: { cashierCode, role, pin } \| null }` — **`pin` is returned only in this response** (never retrievable again); `Cache-Control: no-store`. FE toast "{name} added · {EMP-id}" + " · POS {CSH-id} · PIN {PIN}" [Confirmed]. |
| POS login rule | Created only when `createPosLogin` and designation is `cashier` or `store_manager` (role `manager` for Store manager [Confirmed]); PIN generated server-side (E.6) and unique vs active cashiers **and** the owner approval PIN (fixes [Confirmed] no clash check, G15); cashier name = employee name, `short_name` = first word, `mobile` = normalised employee mobile (fixes raw-mobile [Confirmed] B10); not assigned to a counter [Confirmed] |
| Errors | `400`; `409 DUPLICATE_EMPLOYEE_MOBILE`; `409 DUPLICATE_CASHIER_NAME` when an active cashier already has this name (whole request rolled back — [Decision], the DB partial unique index forbids it) |
| Transaction | `pg_advisory_xact_lock(7101)` (PIN serialisation, only when a login is created) → allocate `EMP` (and `CSH`) → insert `staff.employees` (defaults: email/address/emergency `''`, ID proof and salary account "Not added", weekly off "Sunday", status active [Confirmed]) → [login] generate PIN, verify uniqueness, Argon2id hash, insert `staff.cashiers` → outbox → audit `employee.create` (+ `cashier.create`, no PIN) |
| Events | `staff.changed` · `staff` · "{name} added to staff" [Confirmed] · `{ employeeCode, change: 'employee_created' }`; [login] `cashier.updated` · `pos` · "Cashier {name} created" [Confirmed] · `{ cashierCode, change: 'created' }` — the POS sign-in list shows the new cashier |

#### 45. `PATCH /employees/{code}` — "Save changes" (incl. deactivate)
| | |
|---|---|
| Headers | **If-Match** |
| Body (optional fields) | `designation: string 1..60` (free text on edit [Confirmed]), `monthlySalaryPaise: int > 0`, `mobile`, `email ≤ 120`, `shiftText ≤ 40`, `weeklyOff ≤ 20`, `address ≤ 300`, `emergencyContact ≤ 120`, `idProofMasked ≤ 40`, `salaryAccountMasked ≤ 40`, `status: 'active'\|'inactive'`. Name and joining date are not editable [Confirmed]. |
| Validation (order) [Confirmed] | "Role is required." · "Enter a monthly salary." · "This mobile number belongs to another employee." (`409 DUPLICATE_EMPLOYEE_MOBILE`, last-10-digit comparison); format "Enter a 10-digit mobile number." also on edit (fixes [Confirmed] B10); masked fields containing 6 or more consecutive digits → "Enter only the last 4 digits, e.g. HDFC •••• 2207." [Decision] (14: full numbers are never stored) |
| Derived | `pays_cash_only = (salaryAccountMasked.trim().toLowerCase() === 'cash only')` [Decision] — drives the "Cash" default pay mode [Confirmed] |
| Deactivate cascade [Confirmed] | status → `inactive` with an **active** linked cashier: `cashiers.active = false` and that cashier cleared from every `terminals.assigned_cashier_id`; the POS ends its session ("You were signed out from the back office", 02 §6.3). Re-activating the employee does **not** re-enable the cashier [Confirmed E14]. |
| Response 200 | `{ employee: EmployeeRow, cashierDisabled: boolean }` (FE toast "{first name} updated" + " · new salary ₹X" [Confirmed]) |
| Transaction | lock employee → version check → validate → update → [cascade] lock cashier, update, `UPDATE staff.terminals SET assigned_cashier_id = NULL WHERE assigned_cashier_id = $c` → outbox → audit `employee.update` (+ `cashier.disable`) |
| Events | `staff.changed` · `staff` · "{name} updated" [Confirmed]; [cascade] `cashier.updated` · `pos` · "Cashier {CSH-id} updated" [Confirmed] · `{ cashierCode, change: 'disabled' }` and `terminal.updated` (no activity) per cleared terminal |

---

### C.11 Payroll & advances

Sources: [employees-and-salary.md](../admin/pages/employees-and-salary.md#recording-a-payment-paysalary), [expenses.md](../admin/pages/expenses.md#staff-advances-tab). Payments are append-only `staff.staff_payments` rows coded `SAL-NNNNN`; advances `ADV-NNN`. `paid_on` = today; `pay_month` = current pay period for every kind (AB-OQ-1; the prototype forced advances to "Nov 2026").

**Advance instalment** [Confirmed, whole-rupee ceiling]: `per = ⌈amountPaise / (months × 100)⌉ × 100` (₹2,500 over 3 months → ₹834 + ₹834 + ₹832). **Months left** = `⌈balance / emi⌉`. **Default reference** [Confirmed]: "Cash voucher" (cash) or "{UPI|Bank} transfer".

#### 46. `POST /employees/{code}/payments` — drawer pay form (W17, W18)
| | |
|---|---|
| Permission | `kind` `salary`/`bonus` → `payroll:pay`; `advance` → `advances:pay` (checked in the service after parsing) |
| Headers | **Idem** |
| Body | `{ kind: 'salary'\|'advance'\|'bonus', amountPaise: int > 0, mode: 'cash'\|'upi'\|'bank', reference?: ≤ 80, recoveryMonths?: 1\|2\|3\|4\|6 (advance only, default 1 [Confirmed drawer default]) }` |
| Validation (order) [Confirmed] | "Enter an amount." · salary with nothing left → `422 SALARY_ALREADY_PAID` "{Mon YYYY} salary is already fully paid. Use Advance or Bonus." · salary above left → `422 SALARY_EXCEEDS_REMAINING` "Only ₹{left} of {Mon YYYY} salary is left. Pay the extra as Bonus." · advance above one month's salary → `422 ADVANCE_EXCEEDS_SALARY` (per advance, existing balance not added [Confirmed]) · bonus: no upper limit |
| Other errors | `404`; `409 NO_OPEN_PAY_PERIOD`; `422 EMPLOYEE_INACTIVE` (AB-OQ-22) |
| Response 201 | `{ payments: StaffPayment[] (recovery first when booked), advance: { code, perMonthPaise } \| null, salaryCard }` (FE toast "{Salary\|Advance\|Bonus} ₹{amt} paid to {first name}" [Confirmed]) |
| Advance from the drawer | reason stored as "Advance" (store default — the drawer has no Reason field [Confirmed]) |

Transaction (14 §6 "Pay salary", made explicit):

```mermaid
sequenceDiagram
    participant FE as Admin FE
    participant API as payroll.service
    participant DB as PostgreSQL
    FE->>API: POST /employees/EMP-003/payments {kind, amountPaise, mode} + Idempotency-Key
    API->>DB: BEGIN; lock number_series rows (ADV if advance, then SAL) FOR UPDATE
    API->>DB: SELECT employee FOR UPDATE (must be active); current pay period
    API->>DB: sums for period (salary, recovery); balance (employee_balances); emi
    API->>API: payStatus() via @vp/domain; validate caps
    alt kind = salary and no recovery booked this period and min(emi, balance) > 0
        API->>DB: INSERT recovery (SAL code, mode deducted, ref "Advance recovery", note "Advance balance ₹{balance after}")
        API->>DB: if balance after = 0 then UPDATE employees SET advance_emi_paise = 0
    end
    alt salary or bonus
        API->>DB: INSERT salary|bonus payment (SAL code); salary note "Part payment · ₹{left after} balance" when left after > 0
    else advance
        API->>DB: INSERT staff.advances (ADV code, status paid, reason, recovery_months, requested_on = decided_on = today)
        API->>DB: INSERT advance payment (SAL code, advance_id, note "ADV-NNN · recover ₹{per} × {n} month(s)")
        API->>DB: UPDATE advances SET staff_payment_id; UPDATE employees SET advance_emi_paise += per
    end
    API->>DB: INSERT app_events staff.changed; INSERT audit_log payroll.payment; COMMIT
    API-->>FE: 201 {payments, advance, salaryCard}
```

Rules carried verbatim [Confirmed]: the recovery is booked on the **first salary payment of the period** and equals `min(emi, balance)` even if the salary payment is smaller (product question A18 — default unchanged); EMI resets to 0 when the balance reaches 0; Bonus books no recovery. Events: `staff.changed` · `staff` · "Salary ₹X paid · {name}" / "Advance ₹X paid · {name}" [Confirmed] / "Bonus ₹X paid · {name}" ([Decision] — the prototype wrote "Salary" for bonuses, product question A19) · `{ employeeCode, change: 'payment' | 'advance' }`. Payroll rows appear in the expense book automatically (view).

#### 47. `PUT /employees/{code}/advance-emi` — EMI −/+
| | |
|---|---|
| Body | `{ advanceEmiPaise: int ≥ 0 }` — the FE sends current ± 50 000 (₹500 step [Confirmed]) |
| Validation | `0 ≤ value ≤ advance balance` → else `422 EMI_OUT_OF_RANGE` (store clamps silently [Confirmed]; the API rejects so the FE clamps before sending) |
| Response 200 | `{ advanceEmiPaise, monthsLeft: number \| null }` |
| Transaction | lock employee → validate vs balance → update → outbox → audit `advance.emi_change` |
| Events | `staff.changed` · `staff` · "Advance deduction changed · {name}" [Confirmed] · `{ employeeCode, change: 'emi' }` |

#### 48. `GET /pay-periods`
`200 { items: [{ month, dueOn, closedAt, isCurrent }] }` newest first.

#### 49. `POST /pay-periods` — open the next pay month ([Decision] OD-25 default: the owner opens the next period)
| | |
|---|---|
| Body | `{ dueOn?: BusinessDate }` — default the 5th of the month after the new period's month (prototype "Oct 2026" due "05-11-2026" [Confirmed]) |
| Rules | new `month` = latest period's month + 1 (first period = current calendar month); all earlier open periods get `closed_at = now()` — payments always go to the current period; unpaid balances of the closed month are not carried over (AB-OQ-2) |
| As built [Decision, review PR #1 F-19, decided 2026-12-04] | The body also carries `month`, the month the screen expects: one already open → `409 PAY_PERIOD_EXISTS`, so a second click opens nothing; a month that has not started (later than today's month) → `400` "This pay month has not started yet." on `month`; any other month → `400` "Refresh and try again."; `dueOn` before the month's first day → `400` "The due date can’t be before the pay month starts." |
| As built [Decision, review PR #1 F-01, decided 2026-12-04; owner to confirm] | Closing the month books every planned recovery no salary payment booked (the deduction took all the salary left to pay, so no salary could be paid): kind `recovery`, mode `deducted`, reference "Advance recovery", note "Advance balance ₹X", `pay_month` = the closing month; the EMI becomes 0 when the balance reaches 0; one `staff.changed` (`payment`, no bell line) and one `payroll.payment` audit row per employee. The `empPay` formula is unchanged |
| Response 201 | `{ month, dueOn, closedAt: null, isCurrent: true }`; `409 PAY_PERIOD_EXISTS` on race |
| Events | `staff.changed` · `staff` · "Pay month {Mon YYYY} opened" [Decision] · `{ change: 'pay_period_opened', month }`; audit `pay_period.open` |

#### 50. `POST /advances` — "Pay advance" modal (W18)
| | |
|---|---|
| Headers | **Idem** |
| Body | `{ employeeCode?: string, amountPaise?: int, reason?: string ≤ 120, recoveryMonths: 1\|2\|3\|4\|6 (FE default 2 [Confirmed]), mode: 'cash'\|'upi'\|'bank', reference?: ≤ 80 }` |
| Validation (order) [Confirmed] | "Pick the employee." · "Enter the amount." · "An advance can’t be more than one month’s salary (₹{salary})." · "Add a short reason." |
| Response 201 | `{ advance: { code, amountPaise, reason, recoveryMonths, perMonthPaise }, payment: { code }, employee: { code, advanceBalancePaise, advanceEmiPaise } }` (FE toast "Advance ₹{amount} paid to {first name} · ₹{per} / month from salary" [Confirmed]) |
| Behaviour | identical to #46 `kind = advance` with the given reason (same service function `payAdvance`) |

#### 51. `GET /advances` — "Advance history"
Cursor list, `-decidedOn`. `200 { items: [{ code, employee: { code, name }, amountPaise, reason, paidOn, recoveryMonths, perMonthPaise, mode, reference }], nextCursor }` — status `paid` only (v1 creates only paid advances [Confirmed]). Empty → FE "No advances paid yet."

#### 52. `GET /advances/running`
`200 { kpis: { outstandingPaise, recoveryThisPeriodPaise (Σ payStatus.recovery over all employees), staffWithAdvance, givenThisYearPaise (Σ advance payments with paid_on in the current calendar year) }, payPeriod: { month }, items: [{ employee: { code, name }, givenPaise, recoveredPaise, balancePaise, emiPaise, monthsLeft: number | null, nextDeduction: { kind: 'booked'|'planned'|'next_month'|'not_set', amountPaise?: number } }] }` — rows for employees with balance > 0; `nextDeduction` mirrors the four texts [Confirmed]: booked → "₹X deducted from {Mon} salary"; planned → "₹X from {Mon} salary"; EMI set but nothing planned → "From next month’s salary"; no EMI → "Set a monthly deduction". Amounts are visible to the Manager on this Expenses tab [Confirmed design] (AB-OQ-13).

#### 53. `GET /advances/employee-options`
`200 { items: [{ code, name, designation, paysCashOnly, advanceBalancePaise, advanceEmiPaise, monthlySalaryPaise‡ }] }` — active employees for the modal select "{name} · {role}" and context line "Salary ₹X · advance running ₹Y (₹Z / month)" [Confirmed]; the salary is omitted for the Manager (02 §7.1; the FE renders "Salary ₹ ••••"; AB-OQ-14).

**As built** [Decision, where the sources are silent]: #46's contract needs only a session; the service checks `payroll:pay` or `advances:pay` by `kind` before any work. The recovery is booked by the salary payment that finds none booked in the pay month and equals `payStatus`'s planned recovery, which is exactly `min(emi, balance)` whenever salary is left to pay (the cap checks run first). For the Manager (an advance from the drawer), #46's `payments` and `salaryCard` leave out the ‡ figures, as #43 does. Every payment writes the audit row `payroll.payment`; an advance (#46 or #50) also writes `advance.create` for its ADV record (E.9). `Idempotency-Key` missing or not a UUID v4 → `400 VALIDATION_FAILED` "Refresh and try again." on `headers.idempotency-key` (as If-Match); the answer to a key is saved inside the command's own transaction, so a payment that committed can always be replayed, even when the server stops right after (review PR #1 F-04; `shared/idempotency-scope.ts`); a retry that arrives while the first request is still running waits 200 ms and replays it (B.6); if the first is still running then, `409 IDEMPOTENCY_KEY_REUSED` "This request is still being saved. Try again in a moment." with `details.inProgress: true` (the shared plugin's answer, 06 §D.4); 5xx answers are not stored. #47: "Enter the monthly deduction." when the value is missing or not a whole number ≥ 0; a value equal to the stored one writes nothing (no event, no audit), as #88. #49: "Pick the due date." for a malformed `dueOn`; the event's entity is `pay_period` with the month as id. #51's cursor is opaque (the last row's `decided_on` and id); one the API did not issue → `400 VALIDATION_FAILED` "Refresh and try again." on `cursor`. #52: `payPeriod` is `null` before any pay month exists; an inactive employee with a balance has no planned recovery, so their row shows "From next month’s salary" or "Set a monthly deduction". #53 lists active employees in code order.

---

### C.12 Expenses & budgets

Source: [expenses.md](../admin/pages/expenses.md). Manual expenses are `finance.expenses` (`EXP-NNNN`); payroll rows (salary, bonus, advance — never recovery) come from the view `finance.expense_book` and are read-only here [Confirmed]. Columns of the view: [Z-4](#appendix-z--proposed-changes-to-foundation-documents).

**Dates** [Decision, mirroring the prototype's single `date` field]: a paid expense has `paid_on` (= "Paid on"); an unpaid bill has `expense_date` (= "Bill date") and `due_on`. Created as paid → `expense_date = paid_on = date`. "Mark paid" keeps `expense_date` (bill date) and sets `paid_on`. The list's **entry date** = `paid_on` for paid rows, `expense_date` for unpaid rows (month chips match on it, "incl. bill date for unpaid bills" [Confirmed]). "Spent" and budgets use `paid_on`. "Overdue" = unpaid and `due_on < today` — computed, never stored [Confirmed].

**ExpenseRow**: `{ code, source: 'manual'|'payroll', date, payee, categoryId, mode: 'cash'|'upi'|'bank'|'card', reference, note, enteredBy: { id, name } | null (payroll → null, FE shows "Payroll"), amountPaise, status: 'paid'|'unpaid', dueOn: BusinessDate | null, overdue, hasPhoto, photoFileId: string | null, employeeCode: string | null }` (`photoFileId` drives the 36 px list thumbnail via the authorized file GET). Payroll payee text "{employee name} · {Mon YYYY} salary" / "· bonus" / "· advance" [Confirmed] comes from the view.

#### 54. `GET /expense-categories`
`200 { items: [{ id, name, groupName, color, isPayroll, isRecoverable, sortOrder }] }` — the 10 seeded categories and groups [Confirmed]; payroll ("auto") categories are not selectable in the form [Confirmed] (FE filters on `isPayroll`).

#### 55. `GET /expenses/overview`
Query `month` = `YYYY-MM` (default current month). Response 200:

```ts
{
  month,
  kpis: {
    spentPaise, payments, deltaPct: number | null,   // vs previous month days 1..D (D = today's day if current month, else month end) [Confirmed "vs Oct 1–17"]
    stockPurchasesPaise, stockPurchasesSharePct,     // paid "Mandi & suppliers" ÷ spent
    billsToPay: { totalPaise, count, nextDueOn: BusinessDate | null },   // all unpaid, any month
    advancesOutstanding: { totalPaise, staffCount },
  },
  budget: {
    spentInBudgetedPaise, totalBudgetPaise, usedPct,                     // "₹X of ₹Y budget used · n%"
    rows: [{ categoryId, name, color, spentPaise, budgetPaise,
             status: 'recovered_from_salary' | 'no_budget' | 'over' | 'within', overPaise?: number, pct?: number }],  // sorted spent desc
  },
  billsToPay: [{ code, payee, categoryId, amountPaise, dueOn, overdue }],   // due asc
  runningAdvances: [{ employeeCode, name, balancePaise, emiPaise, monthsLeft: number | null }],
  lastThreeMonths: [{ month, totalPaise, byGroup: { stockPurchases, staff, rentUtilities, runningCosts } }],  // paid, by group [Confirmed]
  recent: ExpenseRow[],                                                     // newest 6 paid entries
}
```
Budget row status [Confirmed]: Staff advances → `recovered_from_salary`; budget 0 → `no_budget`; spent > budget → `over` (`overPaise`); else `within` (`pct = round(spent / budget × 100)`). Salaries & wages compares payroll rows with its budget [Confirmed]. Advances visible to the Manager (AB-OQ-13).

#### 56. `GET /expenses`
| | |
|---|---|
| Query | `month` = `YYYY-MM` \| `all` (default current month); `categoryId`; `status` = `paid` \| `unpaid`; `q` (case-insensitive substring over payee, category name, code, reference, note [Confirmed fields]); cursor; `sort` = `-date` (then `-code`) only [Confirmed order] |
| Response 200 | `{ items: ExpenseRow[], summary: { count, paidPaise, unpaidPaise }, nextCursor }` — "{n} entries · ₹X paid · ₹Y to pay" [Confirmed] |

#### 57. `GET /expenses/export.csv` — "Export CSV"
Same filters as #56, no pagination. `200 text/csv; charset=utf-8` (UTF-8 BOM), `Content-Disposition: attachment; filename="veggie-point-expenses-{YYYY-MM|all}.csv"` [Confirmed name], `X-Total-Count: n` (FE toast "{n} expenses exported"). Header row exactly: `Date,Entry,Paid to,Category,Mode,Reference,Note,Amount,Status,Due date,Entered by,Bill photo` [Confirmed]. Formats [Confirmed]: dates `DD-MM-YYYY`; Amount plain rupees (`9800` or `9800.50`); Status "Paid"/"To pay"; Mode "Cash"/"UPI"/"Bank"/"Card"; Entered by user name or "Payroll"; Bill photo "Yes"/"No"; RFC 4180 quoting (quote when `"`, `,` or newline; `"` doubled). Security [Decision]: a cell starting with `=`, `+`, `-`, `@`, TAB or CR is prefixed with `'` (formula injection). Empty filter → header only [Confirmed]. Server-side generation is a [Decision] (the prototype built it in the browser) so the full filtered set is exported regardless of pagination. Rate limit 10/min.

#### 58. `GET /expenses/duplicates`
Query `payee`, `amountPaise`, `date`, `excludeCode?`. `200 { duplicateOf: string | null }` — rule [Confirmed]: another non-deleted **manual** expense with the same payee (trimmed, case-insensitive), same amount and same entry date. Optional pre-check [Decision]; #60/#61/#62 enforce the same rule.

#### 59. `GET /expenses/{code}`
Manual: `200 { ...ExpenseRow, expenseDate, paidOn, photo: { fileId, mimeType, sizeBytes } | null, version }`. `SAL-…` code: `200` payroll row (read-only, `source: 'payroll'`, `employeeCode`) — the FE opens the employee drawer instead [Confirmed]. `404` unknown or deleted.

#### 60. `POST /expenses` — "Save expense · ₹X" / "Save bill · ₹X"
| | |
|---|---|
| Headers | **Idem** |
| Body | `{ status: 'paid'\|'unpaid', categoryId, payee: ≤ 120, amountPaise: int, date: BusinessDate, dueOn?: BusinessDate, mode: 'cash'\|'upi'\|'bank'\|'card', reference?: ≤ 80, note?: ≤ 300, photoFileId?: uuid, confirmDuplicate?: boolean }` |
| Validation (order) [Confirmed] | "Enter who was paid or what it was for." · "Enter the amount." (> 0; ≤ ₹1,00,00,000 sanity cap [Decision]) · "Pick the date." · "Pick the due date." (unpaid) · then [Decision] "The due date can’t be before the bill date." (14 CHECK; fixes gap A22) · payroll category → `400` `fieldErrors.categoryId` "Salaries and advances come in automatically from Employees & salary." · duplicate → `409 POSSIBLE_DUPLICATE_EXPENSE` "This looks like {EXP-id}, already saved with the same amount and date." unless `confirmDuplicate` (the v1 FE never sends it — the design blocks; [Z-9](#appendix-z--proposed-changes-to-foundation-documents)) · photo not found / not owned → `400` `fieldErrors.photoFileId` "Pick the photo again." [Decision]. Future dates allowed, no amount upper limit in design [Confirmed]. |
| Response 201 | `ExpenseRow` + `version`, `Location` (FE toast "Expense ₹X saved · {category}" / "Bill ₹X saved · {category}" [Confirmed]) |
| Transaction | allocate `EXP` → duplicate query (index `(lower(payee), amount_paise, expense_date)`) → insert (`entered_by_user_id` = actor — replaces hard-coded "Anil Shah"/"Sunita Rao" [Confirmed]) → outbox → audit `expense.create` |
| Events | `expense.changed` · `expense` · "Expense ₹X · {category}" [Confirmed] · `{ expenseCode, change: 'created' }` |

#### 61. `PATCH /expenses/{code}` — "Save changes"
**If-Match**. Body: any field of #60 (`photoFileId: null` removes the photo — "Remove" [Confirmed]). Same validation; duplicate check excludes the expense itself. Date rules: on a paid expense `date` sets `paid_on` (and `expense_date` too when they were equal); switching paid → unpaid requires `dueOn`, clears `paid_on`, `date` sets `expense_date`; switching unpaid → paid sets `paid_on = date ?? expense_date` (the bill date stays the paid-on date when switched in the form [Confirmed]). `SAL-…` → `409 PAYROLL_ENTRY_READ_ONLY`. `200 ExpenseRow`. Event `expense.changed` · `expense` · "Expense {id} updated" [Confirmed] · `{ expenseCode, change: 'updated' }`. Audit `expense.update`.

#### 62. `POST /expenses/{code}/mark-paid` — "Mark paid · ₹{amount}"
| | |
|---|---|
| Headers | **If-Match** and **Idem** (money leaves the shop) |
| Body | `{ paidOn: BusinessDate (FE default today [Confirmed]), mode, reference?, note?, amountPaise?, payee?, categoryId?, photoFileId? }` — the pay-mode form may still edit fields [Confirmed] |
| Rules | expense must be unpaid → else `409 EXPENSE_ALREADY_PAID`; sets `status = 'paid'`, `paid_on`, `due_on = NULL`; `expense_date` (bill date) kept; validation as #61 |
| Response 200 | `ExpenseRow` (FE toast "{payee} marked paid · ₹X" [Confirmed]) |
| Events | `expense.changed` · `expense` · "Expense {id} updated" [Confirmed store event] · `{ expenseCode, change: 'paid' }`; audit `expense.mark_paid` |

#### 63. `DELETE /expenses/{code}`
Owner (`expenses:delete`), **If-Match**. Soft delete: `deleted_at = now()`, `deleted_by_user_id` (14 §1; financial history is never hard-deleted, 02 F12). `204`. `SAL-…` → `409 PAYROLL_ENTRY_READ_ONLY`; already deleted → `404`. The two-tap confirmation is FE [Confirmed]. Event `expense.changed` · `expense` · "Expense {id} deleted" [Confirmed]. Audit `expense.delete` (before = full row).

#### 64. `POST /expense-photos`
Multipart, field `photo`, rules in [B.11](#b11-file-uploads-expense-bill-photos). `201 { fileId, mimeType, sizeBytes }`. Errors `413 FILE_TOO_LARGE`, `415 FILE_TYPE_NOT_ALLOWED` "Pick a photo (JPG or PNG)" [Confirmed]. Rate limit 30/min per user. No event; audit not required (the expense save audits the link).

#### 65. `GET /expense-photos/{fileId}`
Streams the photo ([B.11](#b11-file-uploads-expense-bill-photos)); authorization [E.10](#e10-file-access-control). `404` when not found or not visible to the actor.

#### 66. `GET /expense-budgets`
`200 { items: [{ categoryId, monthlyBudgetPaise }], version }` — one figure per category for every month [Confirmed]; 0 = "no budget".

#### 67. `PUT /expense-budgets` — "Save budgets"
| | |
|---|---|
| Permission | `budgets:edit` (Owner [Confirmed]) |
| Body | `{ items: [{ categoryId, monthlyBudgetPaise: int ≥ 0 }] }` — merge: only listed categories change [Confirmed `setBudgets` merge]; the FE sends `max(0, round(rupees))` with blank → 0 [Confirmed] |
| Validation | recoverable category (Staff advances) → `400` "Staff advances are recovered from salary and have no budget." [Decision] (no input is shown for it [Confirmed]) |
| Response 200 | same as #66 (FE toast "Monthly budgets saved" [Confirmed]) |
| Events | `expense.changed` · `expense` · "Expense budgets updated" [Confirmed] · `{ expenseCode: null, change: 'budgets' }`; audit `budgets.update` |

**As built** [Decision, where the sources are silent]: a category id the form may not use → `400` `fieldErrors.categoryId` "Pick a category."; amounts in budgets keep #60's ₹1,00,00,000 cap with "Enter a budget of ₹0 or more.". The duplicate rule compares **entry dates** ("Paid on" for paid rows, the bill date for unpaid ones), the prototype's single `date`. #55: "Stock purchases" sums the categories of the group *Stock purchases* (only Mandi & suppliers in the design); for a month other than the current one the comparison window is the whole month before (D = month end, clamped); `deltaPct` is `null` when that window has no spending, `stockPurchasesSharePct` and `usedPct` are 0 when there is nothing to divide by, and percentages round half away from zero; `nextDueOn` is the earliest due date of all unpaid bills, overdue ones included; `recent` is the newest 6 paid entries of any month. #56: `limit` 1–200 (default 50); the cursor is opaque (the last row's entry date and code), and one the API did not issue → `400` "Refresh and try again." on `cursor`; codes order by byte (`EXP-…` < `SAL-…`). #57 ends lines with CRLF and names the file after the current month when no `month` is sent. #59: a payroll row has `version: null` and no `ETag`. #60–#62 answer `SavedExpense` (the row and `version`) with an `ETag`. #61: a body equal to what is stored writes nothing (no event, no audit), as #88; paid → unpaid keeps the bill date unless `date` is sent; a paid expense has no due date. #63's audit `before` holds the stored fields, the code and `enteredByUserId`. #66: `version` = the latest budget change (0 before any). #67: an unknown category or one listed twice → `400` "Refresh and try again."; unchanged figures write nothing; the event and audit entity is `expense` / `budgets` (C.16.3). #64: no `photo` file, any other field, or a request that is not a multipart form → `400` "Pick a photo (JPG or PNG)" on `photo`; an empty file is not a photo (`415`); the new file's id is also its name on disk; `@fastify/multipart` 10.1.9 is pinned as a draft for the tech lead's approval (11 §3). #65: a file row whose bytes are missing on disk → `404`.

---

### C.13 Cashiers & POS

Source: [cashiers-and-pos-terminals.md](../admin/pages/cashiers-and-pos-terminals.md); session mechanics 02 §4.3, §6.2–6.3. Admin writes only `staff.*` control fields; the POS Backend ends sessions. Manager has every control here [Confirmed C8].

**Terminal status** (derived): `locked` → "Locked"; else no valid device seen within 60 s (`terminal_live_status.is_online = false`) → "Offline"; else an open POS session → "Billing"; else "Idle" [Confirmed precedence; heartbeat-based per 02 §4.3]. Production differences from the prototype, all [Decision] from 02 §4.3: assigning a cashier no longer shows "Billing" until that cashier signs in on the device (E13 second half); after "Unlock" the card shows "Idle" because the session really ended (E12); "Offline" really means no heartbeat.

**PIN rules** (E.6): cashier PINs are exactly 4 digits [Confirmed]; unique among active cashiers **and** different from the owner approval PIN (02 §6.4, fixes G15/E11); stored as Argon2id; returned to the client only in the create/reset response.

#### 68. `GET /terminals`
`200 { items: TerminalRow[], summary }` (bounded, ordered by code). `TerminalRow = { code, name, location, deviceLabel, printerWidthMm: 58 | 80, locked, status: 'billing'|'idle'|'offline'|'locked', isOnline, paired (a valid device exists — from `device_last_seen_at` not null), deviceLastSeenAt, assignedCashier: { code, shortName, name } | null, signedIn: { cashierCode, shortName, name, since } | null, billsToday, salesTodayPaise, lastBillAt, hasActivePairingCode, version }` — tiles "Bills", "Sales", "Last bill"; "{CSH-id} · since {h:mm AM}" [Confirmed]. `summary = { terminalsTotal, onlineUnlocked, billingNow, counterSalesTodayPaise, billsToday, billEditsToday, refundedTodayPaise, nextTerminalCode }` (`nextTerminalCode` e.g. "POS-04" — preview only, not allocated) — KPI cards "Terminals online" "{online} of {all}" / "{n} billing now"; "Counter sales today" / "{n} bills across all counters"; "Bill edits today" / "₹X refunded to customers" [Confirmed], all for today's business date (fixes the undated prototype sums). Sources: `staff.terminals` + `sales.terminal_live_status`; edits = `sales.bill_edits` created today (IST); refunds = Σ `refund_paise` from `sales.daily_mode_totals` today.

> All `terminal.updated` payloads in #69–#76 are abbreviated to their `changes`; per [13 §7.1](13_API_CONTRACT_STRATEGY.md#71-canonical-event-payloads) every payload also carries the terminal's current `assignedCashierCode` and `locked`.

#### 69. `POST /terminals` — "Add POS terminal"
| | |
|---|---|
| Body | `{ name: 1..40, location?: ≤ 80, deviceLabel?: ≤ 80 }` (FE prefill "Counter {n+1}" [Confirmed]) |
| Validation [Confirmed] | "Name the counter." · "A counter with this name already exists." (case-insensitive, `409 DUPLICATE_TERMINAL_NAME`, E15) |
| Response 201 | `TerminalRow` (FE toast "{name} added · {POS-id}" [Confirmed]) |
| Transaction | allocate `POS` → insert (`location` default "Not set", `device_label` default "Not paired yet" [Confirmed], `printer_width_mm` 80 (OD-12)) → outbox → audit `terminal.create` |
| Events | `terminal.updated` · `pos` · "Terminal {name} added" [Confirmed] · `{ terminalCode, changes: ['created'] }` — appears on the POS counter list; "Offline" until a device is paired (OD-06) |

#### 70. `PATCH /terminals/{code}`
**If-Match**. Body `{ name?, location?, deviceLabel?, printerWidthMm?: 58 | 80 }` (no edit form in the design; needed for OD-12 printer width "editable on terminal" and to fix typos — [Decision]). Same name validation. `200 TerminalRow`. Event `terminal.updated` · `pos` · "{Counter} updated" [Confirmed text] · `{ terminalCode, changes: ['details'] }`. Audit `terminal.update`.

#### 71. `PUT /terminals/{code}/assigned-cashier` — "Assigned cashier" select
| | |
|---|---|
| Body | `{ cashierCode: string \| null }` (`null` = "— No cashier —") |
| Validation | cashier exists and is active → else `400` "Pick an active cashier." [Decision]; locked terminals may be assigned [Confirmed — no check] |
| Behaviour (assign) | 1. lock terminals involved (`FOR UPDATE`, ascending id). 2. For every **other** terminal currently assigned to this cashier: set `assigned_cashier_id = NULL`. Independently, for every **other** terminal where `sales.terminal_live_status.cashier_id` shows this cashier signed in (assigned or not): `session_epoch += 1` so that session ends [Confirmed E13: "Her Counter 2 session ends"]. 3. Set this terminal's `assigned_cashier_id`. A different cashier signed in on this terminal is signed out by the POS rule "session cashier ≠ assigned" (02 §6.3). Assigning does **not** sign anyone in [Confirmed]. |
| Behaviour (clear) | `assigned_cashier_id = NULL` and `session_epoch += 1` — design: clearing behaves "Same as Sign out (session ends)" [Confirmed] |
| Response 200 | `TerminalRow` (FE toasts "{short} assigned to {Counter}" / "{Counter} cleared" [Confirmed]) |
| Events | `terminal.updated` · `pos` · "{Counter} updated" [Confirmed] · `{ terminalCode, changes: ['assigned_cashier'] (clear: ['assigned_cashier', 'session_epoch']) }`; other changed terminals: `terminal.updated` without activity. Audit `terminal.assign`. |

#### 72. `POST /terminals/{code}/lock` · 73. `POST /terminals/{code}/unlock`
Set `locked = true/false`; the assignment is unchanged [Confirmed]. Already in that state → `200` no event. Lock → POS ends the session with "Counter locked from the back office" and refuses sign-in with "This counter is locked by the owner" [Confirmed] (POS-side). `200 TerminalRow` (FE toasts "{Counter} locked · cashier signed out" / "{Counter} unlocked" [Confirmed]). Event `terminal.updated` · `pos` · "{Counter} updated" [Confirmed] · `{ terminalCode, changes: ['locked'] }`. Audit `terminal.lock` / `terminal.unlock`.

#### 74. `POST /terminals/{code}/sign-out` — "Sign out"
`session_epoch += 1` and `assigned_cashier_id = NULL` (the prototype sets the terminal's cashier to null [Confirmed]). POS ends the session with "You were signed out from the back office" [Confirmed]. Works with no open session (only increments the epoch). `200 TerminalRow` (FE toast "{short} signed out of {Counter}" [Confirmed]). Event `terminal.updated` · `pos` · "{short} signed out of {Counter} by admin" [Confirmed] when a session was open (short name from `terminal_live_status`), else activity `null` · `{ terminalCode, changes: ['session_epoch'] }`. The POS's own `terminal_session.changed` for this end carries no activity text (K5) so the feed shows one line. Audit `terminal.sign_out`.

#### 75. `POST /terminals/{code}/pairing-codes` — "Pair device" (OD-06)
| | |
|---|---|
| Purpose | One-time code typed on the counter's POS pairing screen (02 §6.2) |
| Body | none |
| Response 201 | `{ code: 'K7QM-3XTP', expiresAt }` — **shown once**, `Cache-Control: no-store`, never logged |
| Rules | 8 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` via `crypto.randomInt`; store `code_hash = sha256(code without dash)` (K6), `expires_at = now() + 15 min`; existing unconsumed codes of this terminal get `expires_at = now()` first (one live code per terminal); pairing does not change `device_epoch`; when a device redeems the code, POS BE revokes the terminal's earlier devices (one device per terminal — 06 PB-OQ-1); unpair revokes all |
| Rate limit | 10/min per user |
| Events | `terminal.updated` · activity `null` · `{ terminalCode, changes: ['pairing_code'] }`; audit `terminal.pairing_code` (no code) |

#### 76. `POST /terminals/{code}/unpair`
`device_epoch += 1` (all devices paired with the old epoch become invalid; POS ends their sessions with reason `device_revoked` and shows the pairing screen) and live pairing codes expire. `200 TerminalRow`. Event `terminal.updated` · `pos` · "{Counter} updated" [Confirmed text] · `{ terminalCode, changes: ['device_epoch'] }`. Audit `terminal.unpair`.

#### 77. `GET /cashiers`
`200 { items: CashierRow[], summary: { active, onDuty, disabled, nextCashierCode } }` (`nextCashierCode` e.g. "CSH-005" — preview only, not allocated) — "Cashier accounts" / "{n} on duty · {m} disabled" [Confirmed]. `CashierRow = { code, name, shortName, role: 'cashier'|'manager', active, employee: { code } | null, counterNow: { terminalCode, terminalName } | null (open session), assignedTerminal: { code, name } | null, today: { bills, salesPaise, averageBillPaise: number | null, edits, refundedPaise } }` — includes disabled cashiers (history filters list them [Confirmed]); "PIN ••••" is static FE text (PINs are never returned). `today.edits`/`refundedPaise` count edits on bills **billed by** this cashier [Confirmed design rule; AB-OQ-18].

#### 78. `POST /cashiers` — "Create cashier"
| | |
|---|---|
| Body | `{ employeeCode?: string \| null, name?: string ≤ 80, pin?: string, role: 'cashier'\|'manager', terminalCode?: string \| null }` — the FE prefills a random PIN generated with `crypto.getRandomValues` and shows it in clear (editable [Confirmed]); omitted `pin` → server generates |
| Validation (order) [Confirmed] | "Enter a name or link an employee." · "PIN must be 4 digits." · "An active cashier with this name already exists." (`409 DUPLICATE_CASHIER_NAME`, case-insensitive) · "Pick a different PIN. Another cashier uses it." (`409 DUPLICATE_CASHIER_PIN` — also when equal to the owner approval PIN; the response never says which) |
| Other rules | linked employee must be active and have no login → `422 EMPLOYEE_INACTIVE` / `409 EMPLOYEE_ALREADY_HAS_LOGIN`; name defaults to the employee's full name; `short_name` = first word [Confirmed]; `terminalCode` must be unlocked → `422 ASSIGN_TERMINAL_LOCKED` (the design lists only unlocked terminals [Confirmed]); assignment then follows #71 (a replaced cashier's session on that counter ends [Confirmed]) |
| Response 201 | `{ cashier: CashierRow, pin }` — PIN returned once (FE toast "Cashier {CSH-id} created · PIN {PIN}" [Confirmed]) |
| Transaction | `pg_advisory_xact_lock(7101)` → allocate `CSH` → name check → PIN uniqueness (verify candidate against active cashier hashes + owner approval hash) → Argon2id hash → insert (`credential_version` 1, `active`, `created_by_user_id`, `mobile` from employee) → [assign] → outbox → audit `cashier.create` |
| Events | `cashier.updated` · `pos` · "Cashier {name} created" [Confirmed] · `{ cashierCode, change: 'created' }`; [assign] `terminal.updated` · `pos` · "{Counter} updated" |

#### 79. `POST /cashiers/{code}/enable` · 80. `POST /cashiers/{code}/disable` — Active toggle
| | |
|---|---|
| Disable | `active = false`; cleared from every terminal assignment [Confirmed]; POS ends any session ("You were signed out from the back office"), hides the cashier on sign-in, and a disabled Manager's PIN stops approving edits [Confirmed] — all POS-side by reading `active`. FE toast "{short} disabled · signed out of all counters". |
| Enable | `active = true`. Checks: linked employee active (`422 EMPLOYEE_INACTIVE`); name unique among active (`409 DUPLICATE_CASHIER_NAME`); PIN still unique among active cashiers and vs the owner approval PIN — else `409 CASHIER_PIN_CONFLICT` (AB-OQ-19). FE toast "{short} enabled". |
| Common | No confirmation [Confirmed]. Same state → `200` no event. `200 CashierRow`. Transaction (enable under advisory lock 7101): lock cashier → checks → update → [disable] clear terminals → outbox → audit `cashier.enable` / `cashier.disable`. |
| Events | `cashier.updated` · `pos` · "Cashier {CSH-id} updated" [Confirmed] · `{ cashierCode, change: 'enabled' | 'disabled' }`; cleared terminals emit `terminal.updated` (no activity) |

#### 81. `POST /cashiers/{code}/pin-reset` — "Reset PIN"
| | |
|---|---|
| Body | none |
| Response 200 | `{ cashierCode, pin }` — new random 4-digit PIN, returned once, `no-store` (FE shows it in a dialog; the design's 2.5 s toast "New PIN for {short}: {PIN}" [Confirmed] is a UX gap for 03) |
| Rules | PIN unique vs active cashiers + owner approval PIN (fixes [Confirmed] missing check); `pin_hash` replaced; `credential_version += 1`; the running POS session is **not** ended (OD-08 default) [Confirmed]; works for disabled cashiers too |
| Rate limit | 10/min per user |
| Transaction | advisory lock 7101 → lock cashier → generate until unique (≤ 20 attempts, else `500`) → hash → update → outbox → audit `cashier.reset_pin` (no PIN, no hash) |
| Events | `cashier.updated` · `pos` · "Cashier {CSH-id} updated" [Confirmed] · `{ cashierCode, change: 'pin_reset' }` |

**As built** [Decision, review PR #1 F-14]: a `201` carries `Location` when what it made can be read on its own: #16 product, #30 the customer's ledger (#28, as B.3 shows), #44 employee, #60 expense, #64 photo. The others make nothing with its own address (a movement, a payment, a code or a PIN shown once), so they have none.

**As built** [Decision, where the sources are silent]: #75 and #81 are built, because they need no POS data; the other endpoints answer with counter or cashier rows that show bills or live counters, so they come with the POS tables. Making a new pairing code ends the counter's earlier codes at once. #81 never ends the cashier's open session.

---

### C.14 Staff & roles

Source: [staff-and-roles.md](../admin/pages/staff-and-roles.md). The page is Owner-only (`staff:manage`, matrix "Staff & settings" [Confirmed]; 02 §7.1). The "View the panel as" switch is a client-only preview (02 §7.1) — no endpoint. "Add staff" is a Placeholder in v3; OD-05 default builds a minimal Manager-login admin: create, reset PIN, deactivate.

#### 82. `GET /staff/overview` — staff cards
`200 { backOffice: [{ id, name, role: 'owner'|'manager', mobile, active, employeeCode: string | null, lastSeenAt: string | null }], counter: [{ cashierCode, name, role: 'cashier'|'manager', active, billing: { terminalCode, terminalName, since } | null }] }` — replaces the four hard-coded cards [Confirmed] with real data ([Inferred] mapping): back-office `lastSeenAt` = latest non-revoked session `last_seen_at`; counter staff = active cashiers with "Billing now · {Counter}" from `terminal_live_status`. Card status wording is FE.

#### 83. `GET /permissions/matrix`
`200 { roles: ['owner', 'manager'], permissions: [{ key, owner: boolean, manager: boolean }] }` — generated from `ROLE_PERMISSIONS` (single source of truth), so the matrix shown to the owner is the **enforced** one. The design's display rows (incl. POS rows "Bill at the counter", discounts) are FE copy, not this endpoint (03).

#### 84. `POST /admin-users` — create Manager login (OD-05)
| | |
|---|---|
| Body | `{ name: 1..80, mobile: string, employeeCode?: string }` |
| Validation [Decision] | "Enter the full name." · "Enter a 10-digit mobile number." · `409 DUPLICATE_ADMIN_MOBILE` · linked employee must be active (`422 EMPLOYEE_INACTIVE`) and not linked to another admin user (`409 EMPLOYEE_ALREADY_HAS_LOGIN`, message here "This employee already has a back-office login.") |
| Response 201 | `{ user: { id, name, role: 'manager', mobile, active, employeeCode }, pin }` — 6-digit PIN (OD-03) generated server-side, returned once |
| Rules | role is always `manager` (one active owner, created by CLI — 14 §8); no outbox event (no other screen shows admin users); audit `admin_user.create` (`after`: name, role, employeeCode — no mobile, no PIN). An unknown `employeeCode` → `404 NOT_FOUND` [Decision]. Rate limit 10/min (E.8). |

#### 85. `POST /admin-users/{id}/pin-reset`
Manager accounts only (owner's own PIN: CLI `reset-owner-pin`, 02 §6.1) → owner target `400` "Use the server command to reset the owner PIN." [Decision]. Generates a new 6-digit PIN, `failed_attempts = 0`, `locked_until = NULL`, **revokes all sessions** of that user. `200 { id, pin }` (once). Rate limit 10/min. Audit `admin_user.reset_pin`. A deactivated Manager can be given a new PIN too; the login stays off [Decision]. Unknown id → `404`.

#### 86. `POST /admin-users/{id}/deactivate`
`active = false`, revoke all sessions (the next request of that browser gets `401`). Owner → `422 CANNOT_DEACTIVATE_OWNER`. Already inactive → `200` (nothing written). `200 { id, active: false }`. Audit `admin_user.deactivate`. Reactivation is not in the OD-05 default. Unknown id → `404`.

---

### C.15 Settings

Source: [settings.md](../admin/pages/settings.md). Editing is Owner-only (`settings:edit`, [Decision] 02 §7.1 C7). Shop profile and UPI ID become editable (OD-16); POS edit limit and owner approval PIN get controls (OD-36). The setup wizard is not persisted (F61 Placeholder). GST changes only the bill title / GSTIN line (OD-14).

#### 87. `GET /settings`
`200 { shopName, shopPhone, shopAddress, gstMode: 'none'|'regular', gstin: string | null, upiId, editLimitPaise, ownerApprovalPinSet: true, numberSeries: [{ key: 'VP-C'|'VP-R'|'VP-P', fyCode, nextCode }], version }` — readable by both roles because every receipt preview needs the header ("BILL"/"TAX INVOICE", GSTIN, shop lines, UPI footer [Confirmed]); never returns PIN hashes. `nextCode` = `{key}-{fy}-{next_value padded 6}` for the current FY (1 when the FY row does not exist yet), e.g. "VP-C-2627-000213" [Confirmed "Invoice series"; credit notes padded to 6, fixing [Confirmed] B14]. "Offline bills (Counter 1) VP-OFF-C1-0001" stays fixed FE text [Confirmed]. `ETag`.

#### 88. `PATCH /settings`
| | |
|---|---|
| Headers | **If-Match** |
| Body (optional) | `shopName: 1..60`, `shopPhone: ^[0-9 +-]{6,20}$`, `shopAddress: 1..300`, `gstMode`, `gstin: ^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$ \| null`, `upiId: ^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$`, `editLimitPaise: int 0..10_000_000` |
| Validation [Decision] | "Enter the shop name." · "Enter a valid phone number." · "Enter the address printed on bills." · "Enter a valid GSTIN." · `gstMode = 'regular'` without a stored or supplied GSTIN → "Enter the GSTIN." (14 CHECK; the design has no GSTIN field — AB-OQ-15) · "Enter a valid UPI ID, e.g. veggiepoint@okaxis." · "Enter an amount between ₹0 and ₹1,00,000." |
| Response 200 | settings DTO + `ETag` (FE toast "Bills now print as “Tax Invoice”" / "Bills now print as “Bill”" on GST change [Confirmed]). Sent values equal to the stored ones are ignored; when nothing changes, nothing is written (same `version`, no event, no audit) [Decision] |
| Transaction | lock singleton → version check → GSTIN rule → update the changed fields (`updated_by_user_id`) → outbox → audit `settings.update` (before/after of the changed fields) |
| Events | `settings.updated` · activity `null` (prototype writes none for GST [Confirmed]) · `{ fields }` with the C.16.3 names (`editLimitPaise` → `editLimit`) — POS reads `edit_limit_paise` and `gst_mode` at the next use |

#### 89. `PUT /settings/owner-approval-pin` (OD-36)
| | |
|---|---|
| Body | `{ currentPin: string (the owner's 6-digit back-office PIN, re-confirmation), newPin: string }` |
| Validation | `currentPin` 6 digits → "Enter your 6-digit PIN." (03 §C.17 [Confirmed copy]); `newPin` 4 digits → "PIN must be 4 digits." [Confirmed copy reused]; must differ from every active cashier PIN → `409 DUPLICATE_CASHIER_PIN` "Pick a different PIN. Another cashier uses it." (02 §6.4) |
| Errors | `422 WRONG_PIN` "Wrong PIN. Try again." when `currentPin` does not verify (counts as a failed login attempt towards the owner lockout, E.3); `423 LOCKED` while the owner's sign-in is locked, also when this try locks it (as sign-in; 03 §C.17); `429 RATE_LIMITED` past 5/min (E.8) |
| Response | `204` |
| Transaction | Before it (Argon2 work stays out where it can, 14 §6): verify current PIN (a wrong one is recorded as a failed sign-in in its own transaction; the right one clears the count) → hash the new PIN. Then: advisory lock 7101 → uniqueness vs active cashiers (Argon2 verifies under the lock, E.6) → lock store_settings → update `owner_approval_pin_hash` → outbox → audit `settings.owner_pin_change` (no PIN) |
| Events | `settings.updated` · `null` · `{ fields: ['ownerApprovalPin'] }` — POS verifies approvals against the new hash immediately |

UPI test QR: the FE renders `upi://pay?pa={upiId}&pn={shopName}&am=1.00&cu=INR` (OD-15) — no endpoint.

---

### C.16 Activity & real-time events

#### 90. `GET /activity`
Query `types` (comma list of `sale,edit,pos,price,stock,staff,expense`; default all), `limit` (default 12, max 50), `cursor` (seq). `200 { items: [{ seq, activityType, text, at, entity: { type, id }, terminalCode: string | null }], nextCursor }` — rows of `platform.app_events` with `activity_type IS NOT NULL`, newest first (index `(activity_type, seq DESC)`). Bell "Activity": 12 newest, all types [Confirmed]; "Live counter activity": `types=sale,edit,pos&limit=8` [Confirmed]. Unseen dot and relative times are FE state/formatting [Confirmed screen state]. Retention 30 days (B.8). Empty → FE "No activity yet today." / "Bills, edits and sign-ins from every counter appear here as they happen." [Confirmed].

#### 91. `GET /events/stream`
SSE per 13 §7 and [B.9](#b9-sse-stream). Authenticated (cookie); any role. `Last-Event-ID` resume; `resync.required` on gaps older than retention; `: ping` every 15 s.

#### C.16.3 Events emitted by the Admin Backend

Payload schemas go into `@vp/api-core/events.ts` (K3). Payloads carry ids and change kinds only — **never** cost, margin, salary, PINs or pairing codes.

| Event type | Payload | Emitted by endpoints | Activity type |
|---|---|---|---|
| `product.updated` | `{ productIds: number[], fields: ('cost'|'price'|'margin'|'details'|'availability'|'stock_tracking'|'favourite'|'created'|'archived')[] }` | 11, 12, 16, 17, 18, 19 | `price` (12: none) |
| `stock.changed` | `{ productIds: number[], reason: 'receive'|'wastage'|'count_correction'|'product_form'|'opening' }` | 16, 17, 21, 22, 25 | `stock` (16/17: none) |
| `customer.updated` | `{ customerId: number, change: 'udhaar_payment', receiptCode: string }` (canonical union in 13 §7.1) | 30 | `sale` |
| `cashier.updated` | `{ cashierCode: string, change: 'created'|'enabled'|'disabled'|'pin_reset' }` | 44, 45, 78, 79, 80, 81 | `pos` |
| `terminal.updated` | `{ terminalCode: string, changes: ('created'|'details'|'assigned_cashier'|'locked'|'session_epoch'|'device_epoch'|'pairing_code')[], assignedCashierCode: string | null, locked: boolean }` — canonical schema in [13 §7.1](13_API_CONTRACT_STRATEGY.md#71-canonical-event-payloads); `assignedCashierCode` and `locked` always carry the terminal's current values | 45, 69–76, 78, 80 | `pos` or none |
| `settings.updated` | `{ fields: ('shopName'|'shopPhone'|'shopAddress'|'gstMode'|'gstin'|'upiId'|'editLimit'|'ownerApprovalPin')[] }` | 88, 89 | none |
| `expense.changed` | `{ expenseCode: string \| null, change: 'created'|'updated'|'paid'|'deleted'|'budgets' }` | 60–63, 67 | `expense` |
| `staff.changed` | `{ employeeCode?: string, change: 'employee_created'|'employee_updated'|'payment'|'advance'|'emi'|'pay_period_opened', month?: string }` | 44, 45, 46, 47, 49, 50 | `staff` |
| `day_close.changed` ★ | `{ businessDate: string, status: 'closed'|'reopened' }` | 37, 38 | none |

`entity_type`/`entity_id`: `product`/id (first id for batches), `customer`/id, `cashier`/code, `terminal`/code, `settings`/`1`, `expense`/code or `budgets`, `employee`/code, `day_close`/date. `actor_type = 'admin_user'`, `actor_id` = user id, `source_app = 'admin'`.

**As built** [Decision]: #90's `cursor` and `nextCursor` are the last item's `seq` as text; an unknown type in `types` → `400`; `terminalCode` comes from `staff.terminals`. The activity module has a small service between its routes and repository, like every module.

---

### C.17 Health

`GET /healthz` → `200 { status: 'ok', release }` (process alive; no DB). `GET /readyz` → `200 { status: 'ready' }` when `SELECT 1` succeeds within 1 s **and** the LISTEN connection is connected; else `503 { status: 'not_ready', reason }`. Both at the process root (not under `/api/admin`), not proxied by nginx, no auth, excluded from rate limiting and request logging at `info`.

**As built** [Decision]: `reason` names the first check that failed: `database`, `migrations` (G) or `events` (the LISTEN connection).

---

## D. Database usage

All DDL, grants and constraints are defined in [14](14_DATABASE_ARCHITECTURE.md); this section only states how the Admin Backend uses them. Kysely types come from `@vp/database` (`src/generated/db.ts`).

### D.1 Tables owned and how the Admin Backend writes them

| Table (14 §4) | Written by module(s) | Write pattern |
|---|---|---|
| `platform.store_settings` | settings | single-row `UPDATE` under `FOR UPDATE` |
| `platform.number_series` (rows `VP-P`, `EMP`, `SAL`, `ADV`, `EXP`, `CSH`, `POS`) | shared allocator | `SELECT … FOR UPDATE` → `UPDATE next_value = next_value + 1` in the business transaction; FY rows `INSERT … ON CONFLICT DO NOTHING` |
| `platform.app_events` | shared outbox (every command) | `INSERT` only, same transaction |
| `platform.admin_users`, `platform.admin_sessions` | auth, staff | insert/update; sessions revoked by `UPDATE revoked_at` |
| `platform.audit_log` | shared audit | `INSERT` only |
| `platform.files` | expenses | `INSERT` after the file is on disk |
| `platform.idempotency_keys` | idempotency plugin | insert/update/delete (cleanup) |
| `catalog.categories` | — (seed only) | — |
| `catalog.products`, `catalog.price_history` | prices, products | `UPDATE` under row locks; history `INSERT` only |
| `inventory.stock_levels` | stock, products | `UPDATE … SET on_hand_milli = on_hand_milli + $delta` under `FOR UPDATE` (count: absolute under lock) |
| `inventory.stock_movements`, `wastage_entries`, `stock_counts` | stock, products | `INSERT` only |
| `staff.employees` | employees, payroll (`advance_emi_paise`) | `UPDATE` under `FOR UPDATE` |
| `staff.staff_payments`, `staff.advances` | payroll | `INSERT` (advance: one `UPDATE` to link `staff_payment_id`) |
| `staff.pay_periods` | payroll | `INSERT`; `UPDATE closed_at` |
| `staff.cashiers`, `staff.terminals`, `staff.terminal_pairing_codes` | pos-admin, employees | insert/update; never delete |
| `finance.expenses`, `finance.expense_budgets` | expenses | insert/update; soft delete |
| `finance.expense_categories` | — (seed only) | — |
| `finance.day_closes` | day-close | insert or update of the date's row |
| `finance.udhaar_receipts` | customers | `INSERT` only |
| `customers.customers` | customers | **only** `udhaar_due_paise` (+ `updated_at` trigger) |
| `customers.udhaar_ledger` | customers | `INSERT` (`payment` rows) only |

Admin-owned views read: `staff.employee_balances`, `finance.expense_book` (columns: [Z-4](#appendix-z--proposed-changes-to-foundation-documents)).

### D.2 POS-owned objects read

Exactly the columns listed in [Ownership › What it consumes](#what-it-consumes) (13 §8). Admin never selects `sales.terminal_devices`, `sales.terminal_sessions` (beyond what `terminal_live_status` exposes), `sales.idempotency_keys` or `sales.bills.txn`. Any new need is a 13 §10 contract change with the POS team.

### D.3 Key queries (sketches; parameters `$n`, all through Kysely — raw `sql` template only for these aggregate statements, never with interpolated input)

```sql
-- Dashboard sales (C.2 #4) — range
SELECT count(*) FILTER (WHERE status <> 'voided') AS bills,
       coalesce(sum(total_paise), 0)               AS sales_paise
FROM sales.bills WHERE business_date BETWEEN $1 AND $2;

-- Expenses paid (manual + payroll, no recoveries) — range
SELECT coalesce(sum(amount_paise), 0) AS paid_paise, count(*) AS payments
FROM finance.expense_book WHERE status = 'paid' AND paid_on BETWEEN $1 AND $2;

-- Payment split / payment-mode KPIs / expected cash components
SELECT mode, sum(sale_paise) sale, sum(refund_paise) refund, sum(collect_paise) collect, sum(net_paise) net
FROM sales.daily_mode_totals WHERE business_date BETWEEN $1 AND $2 GROUP BY mode;
SELECT coalesce(sum(amount_paise), 0) FROM finance.udhaar_receipts
WHERE business_date = $1 AND mode = 'cash';

-- Stock value at cost (Owner)
SELECT round(sum(greatest(sl.on_hand_milli, 0)::numeric * p.cost_paise) / 1000) AS value_paise
FROM catalog.products p JOIN inventory.stock_levels sl ON sl.product_id = p.id
WHERE p.track_stock AND p.archived_at IS NULL;

-- Updated today (OD-24)
SELECT count(*) FILTER (WHERE (p.price_changed_at AT TIME ZONE 'Asia/Kolkata')::date = $1
         OR EXISTS (SELECT 1 FROM catalog.price_history h
                    WHERE h.product_id = p.id AND h.business_date = $1 AND h.source = 'daily_cost')) AS done,
       count(*) AS total
FROM catalog.products p WHERE p.archived_at IS NULL;

-- Top products (AB-OQ-9)
SELECT l.product_id, max(l.product_name_snapshot) AS name, max(l.unit_snapshot) AS unit,
       sum(l.qty_milli) AS qty_milli, sum(l.amount_paise) AS amount_paise
FROM sales.bill_current_lines l JOIN sales.bills b ON b.id = l.bill_id
WHERE b.business_date = $1 AND b.status <> 'voided'
GROUP BY l.product_id ORDER BY amount_paise DESC, l.product_id LIMIT 5;

-- Sales by hour
SELECT least(greatest(extract(hour FROM b.created_at AT TIME ZONE 'Asia/Kolkata')::int, 7), 20) AS hour,
       sum(b.total_paise) AS sales_paise
FROM sales.bills b WHERE b.business_date = $1 AND b.status <> 'voided' GROUP BY 1;

-- Pay status inputs for the current period (C.10)
SELECT e.id, e.code, e.monthly_salary_paise, e.status, e.advance_emi_paise,
       coalesce(eb.balance_paise, 0)                                        AS advance_balance_paise,
       coalesce(sum(p.amount_paise) FILTER (WHERE p.kind = 'salary'), 0)    AS salary_paid_paise,
       coalesce(sum(p.amount_paise) FILTER (WHERE p.kind = 'recovery'), 0)  AS recovery_booked_paise,
       max(p.paid_on) FILTER (WHERE p.kind = 'salary')                      AS last_salary_paid_on
FROM staff.employees e
LEFT JOIN staff.employee_balances eb ON eb.employee_id = e.id
LEFT JOIN staff.staff_payments p ON p.employee_id = e.id AND p.pay_month = $1
GROUP BY e.id, eb.balance_paise ORDER BY e.code;

-- Daily sales report with zero days
SELECT d::date AS date, count(b.id) FILTER (WHERE b.status <> 'voided') AS bills,
       coalesce(sum(b.total_paise), 0) AS sales_paise
FROM generate_series($1::date, $2::date, interval '1 day') d
LEFT JOIN sales.bills b ON b.business_date = d::date
GROUP BY d ORDER BY d;

-- Net per mode for a page of bills (Invoices / Billing history)
SELECT bill_id, mode,
       sum(CASE WHEN direction = 'refund' THEN -amount_paise ELSE amount_paise END) AS net_paise
FROM sales.bill_payments WHERE bill_id = ANY($1) GROUP BY bill_id, mode;

-- Customer lifetime spend (page of customers)
SELECT c.id, coalesce(s.spend, 0) AS lifetime_spend_paise
FROM customers.customers c
LEFT JOIN LATERAL (SELECT sum(total_paise) AS spend FROM sales.bills WHERE customer_id = c.id) s ON true
WHERE c.id = ANY($1);
```

Every Kysely query builder call uses bound parameters; raw `sql` fragments are allowed only as literal templates with `${value}` bindings (never `sql.raw`, never `sql.ref`/`sql.id` with user input) — E.7.

### D.4 Transactions per command

All commands run in `db.transaction().execute(trx => …)` at READ COMMITTED (14 §6) and insert outbox + audit rows in the same transaction. No network IO, no file IO, no GlitchTip calls inside a transaction.

| Command (endpoint) | Locks taken, in order | Writes |
|---|---|---|
| Daily costs (#11), margins (#19) | products `FOR UPDATE` ordered by id | products, price_history, outbox, audit |
| Product create (#16) | — (identity) ; stock level after insert | products, (trigger) stock_levels, movement, price_history, outbox, audit |
| Product edit (#17) | product `FOR UPDATE` → stock_level `FOR UPDATE` | products, price_history, movement, stock_levels, outbox, audit |
| Availability (#12), archive (#18) | product `FOR UPDATE` | products, outbox, audit |
| Stock receive / wastage / count (#21, #22, #25) | stock_level `FOR UPDATE` | movement, stock_levels, wastage_entries / stock_counts, outbox, audit |
| Udhaar receipt (#30) | number_series `VP-P` → customer `FOR UPDATE` | ledger, receipt, customers.udhaar_due_paise, outbox, audit |
| Day close (#37) / reopen (#38) | day_closes row `FOR UPDATE` (or unique-insert race → 409) | day_closes, outbox, audit |
| Employee create (#44) | advisory 7101 (if login) → number_series `CSH`, `EMP` (key order) | employees, cashiers, outbox, audit |
| Employee edit (#45) | employee → cashier → terminals (asc id) `FOR UPDATE` | employees, cashiers, terminals, outbox, audit |
| Payment / advance (#46, #50) | number_series `ADV`, `SAL` (key order) → employee `FOR UPDATE` | staff_payments, advances, employees.advance_emi_paise, outbox, audit |
| EMI (#47) | employee `FOR UPDATE` | employees, outbox, audit |
| Pay period (#49) | `pay_periods` latest row `FOR UPDATE` | pay_periods, outbox, audit |
| Expense create/edit/mark-paid/delete (#60–#63) | number_series `EXP` (create) → expense `FOR UPDATE` (others) | expenses, outbox, audit |
| Budgets (#67) | budgets rows `FOR UPDATE` by category id | expense_budgets, outbox, audit |
| Terminal commands (#69–#76) | number_series `POS` (create) → terminals `FOR UPDATE` ascending id | terminals, pairing_codes, outbox, audit |
| Cashier create/enable/reset (#78, #79, #81) | advisory 7101 → number_series `CSH` (create) → cashier → terminals (asc) | cashiers, terminals, outbox, audit |
| Cashier disable (#80) | cashier → terminals (asc) | cashiers, terminals, outbox, audit |
| Settings (#88, #89) | advisory 7101 (#89) → store_settings `FOR UPDATE` | store_settings, outbox, audit |

### D.5 Locking and lock order

Global order from 14 §6 (**number_series → bills → stock_levels (ascending product_id) → customers**) extended for Admin-only tables: `advisory 7101 (PIN changes)` → `number_series` (ascending key) → `catalog.products` (ascending id) → `inventory.stock_levels` (ascending product id) → `customers.customers` → `staff.employees` → `staff.cashiers` → `staff.terminals` (ascending id) → `finance.*` rows. Admin never locks `sales.*`. The POS Backend never locks Admin-owned rows except `number_series` (its own `VP-C`/`VP-R` rows) and `stock_levels`/`customers` in the shared global order; its sign-in reads `staff.terminals` without locking (14 §6), so it cannot deadlock with Admin's single-direction order. `lock_timeout = 3s` (14 §2.2) surfaces as `503 BUSY_RETRY`. Optimistic concurrency between back-office users: `If-Match` (13 §6).

### D.6 Migration ownership and conventions (Admin schemas)

| Rule | Detail |
|---|---|
| Location | `packages/database/migrations/YYYYMMDDHHmm_<schema>_<desc>.ts` (14 §7) — `<schema>` ∈ `platform`, `catalog`, `inventory`, `staff`, `finance`, `customers` for this team |
| PR | branch `db/<schema>/<desc>`, migration-only, reviewed by DB owner; `inventory`/`customers` also by POS BE (07 §12.4); 14 updated in the same PR |
| Content | `up()`/`down()` with `sql` templates; grants for new objects in the same migration; `CREATE INDEX CONCURRENTLY` with `transaction: false` for large tables |
| Safety | expand → migrate → contract across releases; views read by POS (none today) or by Admin from POS keep their columns |
| Codegen | after migrating: `pnpm db:codegen`; commit `src/generated/db.ts`; CI fails on diff |
| Constraint names | follow [Z-6](#appendix-z--proposed-changes-to-foundation-documents) so `pg-error-map.ts` stays valid; a renamed constraint must update the map in the same PR |

### D.7 Seed data responsibilities

| Seed | Admin BE provides (in `packages/database/seeds/…`) |
|---|---|
| **required** (all environments, idempotent) | 7 categories with icons and sort order [Confirmed]; 10 expense categories with group, colour, `is_payroll`, `is_recoverable` and default budgets (Mandi & suppliers ₹90,000; Salaries & wages ₹86,000; Staff advances none; Rent ₹35,000; Electricity & water ₹7,000; Transport & fuel ₹5,000; Packaging & bags ₹2,500; Repairs & maintenance ₹3,000; Phone & internet ₹1,500; Tea, snacks & misc ₹1,500 [Confirmed]) in paise; number-series rows `EMP` (pad 3), `SAL` (5), `ADV` (3), `EXP` (4), `CSH` (3), `POS` (2) with `next_value 1`, `owner_app 'admin'`; `store_settings` row (`shop_name 'Veggie Point'`, empty phone/address/UPI, `gst_mode 'none'`, `edit_limit_paise 50000`, `owner_approval_pin_hash` = Argon2id of 32 random bytes — unusable until `create-owner`; `owner_approver_name 'Owner'`); the current month as the first pay period (due the 5th of next month) |
| **demo** (dev, CI E2E, staging; refuses when `NODE_ENV=production`) | prototype sample data (14 §8) incl. demo admin users: Owner "Anil Shah" `9820012345` PIN `123456`, Manager "Sunita Rao" `9820022331` PIN `654321`; owner approval PIN `1234` [Confirmed sample]; cashiers CSH-001…004 with PINs 1111/2222/3333/4444 [Confirmed sample]; all hashed |
| **bootstrap** | CLI `create-owner --name … --mobile …` reads the owner PIN and the owner approval PIN from stdin (no echo, asked twice), refuses if an active owner exists, writes both hashes and an audit row; `reset-owner-pin --mobile …` sets a new PIN and revokes the owner's sessions. As built [Decision]: name and mobile follow #84's rules and copy, checked before any PIN is asked; the approval PIN must differ from every active cashier PIN (E.6, under lock 7101); create-owner also sets `owner_approver_name` (E.6); `reset-owner-pin` without `--mobile` resets the one active owner (02 §6.1, 12 §9) and, like #85, clears `failed_attempts` and `locked_until`; audit `admin_user.create` / `admin_user.reset_pin` with `actor_type 'system'`; no outbox event (as #84). Piped input gives one PIN per line. |
| **import** | OD-28 — not specified until the format is known |

**As built** [Decision]: the categories' names, order, groups, flags and budgets are the design's. **Temporary, until `ui-refrence/vp-store-v2.js` (S5–6, S143–154) is at hand:** the 7 icons (names from the design's icon list; the FE falls back to `packet`) and the 10 colours (from the design's palette). They are in `seeds/required/categories.ts`. No app can edit a category, so the seed renews an existing row's icon or colour; budgets and everything else are left alone. `test/integration/fresh-install.test.ts` checks that the owner of a new shop can add a product and an expense and pay a salary.

### D.8 Query performance notes

- Volume (14 §9): ≤ 500 bills/day; every query above is index-backed except the ones that need the indexes requested in [Z-16](#appendix-z--proposed-changes-to-foundation-documents) (`sales.bills(customer_id)`, `sales.bill_edits(bill_id)` and `(created_at)`, `staff.staff_payments(pay_month)`, `finance.expenses(paid_on)` partial, `finance.udhaar_receipts(business_date)`, `inventory.wastage_entries(business_date)`).
- Dashboard summary runs ≤ 8 independent queries with `Promise.all` on separate pool connections (≤ 5 in parallel); no caching in v1 (data must be live; SSE invalidates).
- Bounded lists (products, employees, terminals, cashiers) are single queries with joins — no N+1: mappers receive pre-joined rows; bill lists fetch payments/edits for the whole page with `= ANY($ids)`.
- Customers lifetime spend uses the `LATERAL` sum per page (≤ 200 rows).
- `statement_timeout = 10s` (14 §2.2); any statement > 500 ms appears in the PostgreSQL slow log (14 §9) and is a bug to fix.

**As built** [Decision, review PR #1 F-12]: the expense-book lists filter the `finance.expense_book` view, whose date is a CASE over a UNION, so their date filters do not use the indexes. At 14 §9 volumes that is fine: a year of data (11 000 expenses) answers "all months" in 13 ms and a search in 34 ms (measured 2026-12-03). Push the predicates into each UNION branch if it ever shows in the slow log.

---

## E. Security

### E.1 Admin login flow

```mermaid
sequenceDiagram
    participant B as Browser (admin-web)
    participant N as nginx (TLS)
    participant A as admin-api
    participant DB as PostgreSQL
    B->>N: POST /api/admin/v1/auth/login {mobile, pin} + X-VP-Client
    N->>A: proxy (X-Forwarded-For)
    A->>A: rate limit 20/min per IP · CSRF header + Origin check · Zod
    A->>DB: SELECT id, pin_hash, active, failed_attempts, locked_until FROM platform.admin_users WHERE mobile = $1
    alt no user or inactive
        A->>A: argon2.verify(DUMMY_HASH, pin) — equal timing
        A-->>B: 401 INVALID_CREDENTIALS
    else locked_until > now()
        A-->>B: 423 LOCKED {until}
    else
        A->>A: argon2.verify(pin_hash, pin)
        alt wrong PIN
            A->>DB: UPDATE failed_attempts + 1 (at 5: locked_until = now() + 15 min, failed_attempts = 0) · audit auth.login_failed
            A-->>B: 401 INVALID_CREDENTIALS (or 423 when this attempt locked the account)
        else correct
            A->>A: token = randomBytes(32).base64url · tokenHash = HMAC-SHA256(SESSION_PEPPER, token)
            A->>DB: UPDATE failed_attempts = 0, locked_until = NULL · INSERT admin_sessions (token_hash, last_seen_at = now(), expires_at = now() + 7 d, ip, user_agent) · audit auth.login_succeeded
            A-->>B: 200 {user, permissions, session} + Set-Cookie vp_admin_sid
        end
    end
    Note over B,A: Later requests: cookie → HMAC → one indexed lookup joined to admin_users (active) with revoked_at IS NULL, expires_at > now(), last_seen_at > now() − 12 h
```

If Argon2 parameters change, a successful login re-hashes the PIN (`argon2.needsRehash`).

### E.2 Session cookie

`vp_admin_sid` — opaque 256-bit random token, `HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=604800` (02 §6.1). Only the HMAC is stored ([Z-15](#appendix-z--proposed-changes-to-foundation-documents)). Idle timeout 12 h, absolute 7 days (OD-04 default): `last_seen_at` slides at most once per 60 s; `expires_at` never extends. Invalid/expired/revoked → `401 UNAUTHENTICATED` and the cookie is cleared. Revocation: logout, Manager PIN reset, Manager deactivation, owner `reset-owner-pin`. No JWT (02 §6.1).

### E.3 Lockout

Per admin user: 5 failed PIN checks (login or owner re-confirmation in #89) within 15 minutes → `locked_until = now() + 15 min`. Window: on a failure, if `last_failed_at` is older than 15 min, reset `failed_attempts` to 1, else increment; set `last_failed_at = now()`. Success resets both. Per IP: 20 login attempts/min (E.8).

### E.4 CSRF

Same-origin `SameSite=Strict` cookie **plus** on every `POST/PUT/PATCH/DELETE`: header `X-VP-Client` must start with `admin-web@` and, when an `Origin` header is present, it must equal `PUBLIC_ORIGIN`; else `403 FORBIDDEN`. No CORS headers are ever sent (02 §3).

### E.5 RBAC middleware and field-level omission

- Every route declares `config.permission` (a key of 02 §7.1, `authenticated` or `public`). The `rbac` hook runs at `preValidation` (after the session lookup, before Zod validation — 02 §8) and throws `401` without an actor and `403 FORBIDDEN` when `!actor.permissions.has(permission)`. A route without `config.permission` fails app start (`onRoute` hook asserts) — no route can be accidentally public.
- `req.actor = { userId, name, role, permissions: ReadonlySet<Permission>, sessionId, requestId }`, built from `ROLE_PERMISSIONS[role]` (C.0.2) at session lookup; role changes take effect on the next request.
- Services re-check permission where it depends on input (#46 by `kind`, #17 by field) with `assertCan(actor, key)`.
- **Field omission**: only in `*.mapper.ts`, keyed on `can(actor, 'finance:view_cost_profit')`; response schemas strip unknown keys as a second guard. Omitted for the Manager: product `costPaise`, `marginPct`, `earnPerUnitPaise`; preview `oldCostPaise`/`newCostPaise`; stock and dashboard `stockValueAtCostPaise`; dashboard `estGrossProfit`, `salaryStillToPayPaise`, the `salary_still_to_pay` attention row; every employee amount (salary, payroll totals, paid/left/due/gross/recovery, salary paid this year, advance balance/EMI on the Employees endpoints, payment amounts, salary account); advance-options `monthlySalaryPaise`; the amount inside `ADVANCE_EXCEEDS_SALARY` messages.
- The "Viewing as" preview never reaches the server (02 §7.1).

**As built** [Decision, review PR #1 F-15]: wastage cost is ‡ too (#20 `wastageToday.costPaise`, #22 `costPaise`, #23 `costPaise` and `summary.totalCostPaise`).

**As built** [Decision]: a payment `note` is a sentence with amounts in it ("Part payment · ₹4,000 balance", "Advance balance ₹802", "ADV-002 · recover ₹1,000 × 2 months"). On the Employees endpoints (#43, #46) the Manager gets the words, with every amount shown as "₹ ••••" (AB-OQ-29). The bell's `staff` lines (#90) are treated the same (AB-OQ-30); the stored text and the owner's view keep the amounts. The sweep test (F.3 I4) compares the owner's and the Manager's answers key by key on every endpoint, so a new leak fails it.

### E.6 PINs

| Rule | Detail |
|---|---|
| Generation | `crypto.randomInt(0, 10 ** n)` zero-padded (cashier n = 4, admin n = 6, owner approval PIN chosen by the owner, 4 digits). Never `Math.random`. |
| Hashing | Argon2id via `argon2`: `memoryCost 19456` KiB, `timeCost 2`, `parallelism 1` (OWASP minimum); `pin.ts` is the only module calling `argon2`. |
| Owner approver name | `platform.store_settings.owner_approver_name` is kept equal to the active Owner's `admin_users.name`: set by the `create-owner` CLI and updated in the same transaction whenever the Owner's name changes. POS stores it as the approver snapshot "{name} (owner)" ([Confirmed] "Anil Shah (owner)"). |
| Cashier uniqueness | Inside the transaction under `pg_advisory_xact_lock(7101)`: verify the candidate against every **active** cashier's `pin_hash` (excluding the cashier itself) and against `owner_approval_pin_hash`; any match → `DUPLICATE_CASHIER_PIN` (client-chosen PIN) or regenerate (server-generated, ≤ 20 tries). ≤ 21 Argon2 verifications run in parallel on the libuv pool (~250 ms). |
| Owner approval PIN | must not equal any active cashier PIN (same check reversed, #89) |
| Display once | PINs appear only in the 201/200 body of #44, #78, #81, #84, #85; `Cache-Control: no-store`; never in logs (redaction), audit rows, events, GlitchTip (`beforeSend` scrubs `pin`), or `platform.idempotency_keys` (no PIN-returning endpoint is marked **Idem**, so no response containing a PIN is ever stored). |
| No retrieval | there is no endpoint that returns an existing PIN or hash |

### E.7 Input validation and SQL injection prevention

Zod at the edge for every parameter (B.5), `bodyLimit` 64 KB, multipart only on #64. All SQL through Kysely builders with bound parameters; raw `sql` only as tagged templates with bound `${}` values; `sql.raw`, `sql.ref`, `sql.id`, `sql.lit` with request data are forbidden (ESLint `no-restricted-syntax` rule on `sql.raw` in `apps/admin-api/src/modules/**`). Sort keys and filters map through allow-lists to column references. `LIKE`/`ILIKE` patterns escape `%`, `_`, `\` before binding.

### E.8 Rate limiting

`@fastify/rate-limit`, in-memory store (single instance), key = user id when authenticated else client IP (`trustProxy`). Registered in the API scope as a route-level `onRequest` hook (B.2): after the session lookup, before RBAC, validation and the handler, so refused requests count too. `/healthz` and `/readyz` are not limited.

| Scope | Limit |
|---|---|
| Default (per user / IP) | 300 requests/min |
| `POST /auth/login` | 20/min per IP (+ lockout E.3) |
| PIN-returning or PIN-changing (#44 with login, #78, #81, #84, #85) | 10/min per user |
| `PUT /settings/owner-approval-pin` | 5/min per user |
| `POST /terminals/{code}/pairing-codes` | 10/min per user |
| `POST /expense-photos` | 30/min per user |
| `GET /expenses/export.csv` | 10/min per user |
| `POST /bills/{billNo}/reprints` | 30/min per user |
| `GET /events/stream` connects | 10/min per user (max 5 open) |

Exceeded → `429 RATE_LIMITED` with `Retry-After`.

### E.9 Audit log

`platform.audit_log` row in the same transaction for: `auth.login_succeeded`, `auth.login_failed`, `auth.locked`, `auth.logout`; `prices.daily_cost`, `prices.margin_update`, `product.create`, `product.update`, `product.availability`, `product.archive`; `stock.receive`, `stock.wastage`, `stock.count`; `customer.udhaar_payment`; `bill.reprint`; `day_close.approve`, `day_close.reopen`; `employee.create`, `employee.update`; `payroll.payment`, `advance.create`, `advance.emi_change`, `pay_period.open`; `expense.create`, `expense.update`, `expense.mark_paid`, `expense.delete`, `budgets.update`; `terminal.create`, `terminal.update`, `terminal.assign`, `terminal.lock`, `terminal.unlock`, `terminal.sign_out`, `terminal.pairing_code`, `terminal.unpair`; `cashier.create`, `cashier.enable`, `cashier.disable`, `cashier.reset_pin`; `admin_user.create`, `admin_user.reset_pin`, `admin_user.deactivate`; `settings.update`, `settings.owner_pin_change`. `before`/`after` hold changed business fields only — never PINs, hashes, tokens, pairing codes or full mobile numbers of customers. `request_id` = the request id. No audit read endpoint in v1 (support reads via `vp_readonly`).

### E.10 File access control

`GET /expense-photos/{fileId}` requires `expenses:view` and that the file is (a) referenced by a non-deleted or soft-deleted expense, or (b) unattached and created by the requesting user (preview before save). Otherwise `404` (not `403`, to avoid probing). Files live outside any static root; nginx never serves `FILES_DIR`. Uploaded bytes are served with their sniffed type and `nosniff`; SVG/HTML can never be stored (magic-byte allow-list).

### E.11 Secrets and sensitive data

- Secrets (`DATABASE_URL`, `SESSION_PEPPER`, `GLITCHTIP_DSN`) only from `/etc/veggiepoint/admin-api.env` (mode 600); never logged, never in responses or the frontend (07 §10).
- Employees' `id_proof_masked` and `salary_account_masked` accept masked text only (≥ 6 consecutive digits rejected, #45); full numbers are never stored (14 §4.4).
- Mobile numbers are masked in logs (`XXXXX` + last 5) and scrubbed by GlitchTip `beforeSend` (02 §13).
- Pairing codes and PINs: shown once, hashed at rest.
- Error responses never echo SQL, table names, stack traces or other users' data (02 §8.2).

---

## F. Backend quality

### F.1 Strict TypeScript rules applied

`@vp/tsconfig/node.json` (07 §7): `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `useUnknownInCatchVariables`, `verbatimModuleSyntax`. Additionally in this app: no `any` (ESLint `@typescript-eslint/no-explicit-any` error), no non-null `!` on DB results (use `executeTakeFirstOrThrow` or explicit checks), money and quantity are branded `Paise`/`QtyMilli` types from `@vp/api-core` in service signatures, all `switch` on enums exhaustive (`satisfies never`), `// @ts-ignore` forbidden (07 §7). Services return plain DTOs typed from `z.infer` of the contract schemas, so a contract change breaks compilation.

### F.2 Testing plan by layer

| Layer | Tool | What | DB |
|---|---|---|---|
| Domain (`@vp/domain`, owned by tech lead) | Vitest | `priceFromCost`, `isBigCostChange`, `payStatus`, `advanceInstalmentPaise`, `fyCode`, `businessDate` — 100 % coverage (07 §4) | no |
| Service rules without IO | Vitest (unit project) | pure helpers in services (e.g. expected-cash arithmetic, date-rule resolution for expenses, attention ordering) | no |
| Module API tests | Vitest + Fastify `inject()` (integration project) | each endpoint: happy path, every validation message, permissions per role, field omission, events + audit rows written, idempotency replay, `If-Match` | real PostgreSQL 17; each test in a transaction rolled back (`test-db.ts` wraps the container's `db` in a savepoint), or `TRUNCATE … RESTART IDENTITY CASCADE` for concurrency tests |
| Cross-module flows | `test/integration/*.test.ts` | money flows, POS control fields, RBAC matrix, field omission sweep | real DB (truncation) |
| Contract | `test/contract/*.test.ts` (13 §11) | every route in `@vp/admin-contracts` registered with the same method/path/schemas; every tested response parses its schema; error bodies parse `ErrorEnvelope`; emitted outbox payloads parse `@vp/api-core/events` | — |
| Concurrency | integration with two connections | races listed in F.3 | real DB |

Local: `pnpm db:up && pnpm db:migrate && pnpm --filter @vp/admin-api test`. CI: PostgreSQL 17 service container (07 §11 `api` job). Time is injected (`fixedClock`) — tests never depend on wall clock; IST boundary tests use instants `…T18:29:59Z` / `…T18:30:00Z`.

**As built** [Decision]: `test/integration/` holds the checks over every endpoint (who may call it: `rbac-matrix`; what the Manager never gets: `field-omission`), `readiness`, and `races`. Race tests commit on several connections, so they run in a scratch database of their own (`test/helpers/scratch-db.ts`): created on the local or CI server, migrated, seeded and dropped. Nothing is truncated, so a developer's data stays. Creating it needs the server's superuser (`ADMIN_API_TEST_SUPERUSER_URL`, default the local Docker one; only localhost is accepted).

### F.3 Critical test cases (must exist before a module is "done")

| # | Case | Expected |
|---|---|---|
| E1 | daily cost equal to current cost | skipped, not saved, no history row |
| E2 | cost ₹0.40 (40 paise), margin 40 % | `pricePaise = 100` (₹1 minimum) |
| E3 | +60 % cost change | preview `bigChange = true`; save allowed |
| E4 | margin update with a negative/missing margin | `400` "Fill a margin for every product" |
| E5 | owner edit with price above MRP | `422 PRICE_ABOVE_MRP` "Price goes above MRP ₹X. Lower the margin." |
| E6 | receive ₹5,000 on ₹1,200 due | receipt ₹1,200, due 0, `VP-P` allocated |
| E7 | salary above left | `422 SALARY_EXCEEDS_REMAINING` with "Only ₹X of {Mon YYYY} salary is left. Pay the extra as Bonus." |
| E8 | Pooja EMP-003 period status | `partial`, due ₹12,000, left ₹4,000; paying ₹4,000 books recovery ₹1,000 first (only if not yet booked), then status `paid` |
| E9 | advance ₹15,000 for salary ₹15,000 / ₹15,001 | allowed / `422 ADVANCE_EXCEEDS_SALARY` "(₹15,000)"; Manager message without amount |
| E10 | create cashier with PIN of an active cashier (2222) | `409 DUPLICATE_CASHIER_PIN` |
| E11 | create cashier with PIN equal to the owner approval PIN (1234) | **rejected** `409 DUPLICATE_CASHIER_PIN` — intentional deviation from the design (G15, 02 §6.4) |
| E12 | lock then unlock Counter 1 | `locked` toggles, `assigned_cashier_id` unchanged, events emitted; status after unlock = `idle` (no session) — deviation per 02 §4.3 |
| E13 | assign Pooja (signed in on Counter 2) to Counter 3 | Counter 2 assignment cleared **and** its `session_epoch` +1; Counter 3 assigned; Counter 3 status stays `idle` until she signs in |
| E14 | deactivate employee Ramesh | CSH-001 `active = false`, removed from terminals, events; reactivating employee leaves CSH-001 disabled |
| E15 | add terminal "counter 2" | `409 DUPLICATE_TERMINAL_NAME` |
| E16 | expense same payee/amount/date as EXP-0021 | `409 POSSIBLE_DUPLICATE_EXPENSE` "This looks like EXP-0021, …"; same on PATCH of another expense; not when editing EXP-0021 itself |
| E17 | Manager on Prices saves costs; cashier credentials cannot log in | `200` (permission `prices:enter_daily_cost`); cashiers have no admin user (OD-02) → `401` |
| E18 | day close counted ₹20,500 vs expected ₹20,530 without reason | `422 DAY_CLOSE_REASON_REQUIRED`; with reason → `201`, difference −3000 paise |
| I1 | outbox atomicity | a command whose transaction fails writes no `app_events` row |
| I2 | idempotency | same key + body → identical replay (status + body), no second ledger row; same key + other body → `409 IDEMPOTENCY_KEY_REUSED` |
| I3 | If-Match | stale version → `412` with `details.current`; missing → `400` |
| I4 | field omission sweep | every ‡ field absent (key not present, not `null`) for the Manager on every endpoint listed in E.5 |
| I5 | RBAC matrix | every route × {owner, manager, no session} returns the expected 2xx/403/401 (table-driven from C.0.4) |
| I6 | concurrent udhaar receipts on the same customer | due never negative; total received ≤ initial due; receipt numbers gapless |
| I7 | concurrent cashier creates with the same PIN | exactly one succeeds |
| I8 | number series under 20 parallel expense creates | 20 distinct consecutive `EXP-` codes |
| I9 | day close double submit (different keys) | one `201`, one `409 DAY_ALREADY_CLOSED` |
| I10 | business date boundary | a receipt at `18:29:59Z` belongs to day D, at `18:30:00Z` to D+1 (IST midnight) |
| I11 | stock | receive never clears mismatch; count clears it; wastage on untracked product records movement; count computes delta under lock while a parallel POS-style decrement runs |
| I12 | sessions | idle > 12 h → 401; absolute > 7 d → 401; logout revokes; Manager PIN reset revokes; 5 wrong PINs → 423 |
| I13 | SSE | replay after `Last-Event-ID`; gap older than retention → `resync.required`; `session.ended` never streamed; heartbeats every 15 s |
| I14 | uploads | PNG renamed `.jpg` accepted as PNG; text file with `image/jpeg` mime → `415`; 5 MB + 1 byte → `413`; photo of another user's draft → `404` |
| I15 | CSV | header exact; `=SUM(A1)` payee exported as `'=SUM(A1)`; quotes doubled; filters respected |
| I16 | pairing code | 8 chars from the alphabet; `code_hash = sha256(code)` matches the shared fixture used by the POS contract test (K6); previous code expired |
| I17 | dashboard comparisons | Today vs yesterday; This month sales `deltaPct = null`; expenses vs previous month same days; voided bills excluded from bill count |

### F.4 Coverage targets and contract tests

- Services and mappers of `prices`, `products`, `stock`, `customers`, `day-close`, `payroll`, `employees`, `expenses`, `pos-admin`: **≥ 90 % lines, ≥ 85 % branches** (money / stock / payroll / PIN logic).
- All other modules ≥ 80 % lines; every route exercised by at least one API test (contract binding test fails otherwise).
- Coverage via `vitest --coverage` (v8) per module glob; CI fails below threshold.
- Contract tests per 13 §11 run in the `api` job; fixture validity runs in `packages/admin-contracts`.

**As built** [Decision]: the thresholds are in `apps/admin-api/vitest.config.ts`, one per module. They are checked on every test run in CI (`CI` is set) and locally with `pnpm --filter @vp/admin-api test:coverage`.

### F.5 Performance considerations

Targets on the 14 §9 volume (single SM-L2 VPS): p95 ≤ 150 ms for reads, ≤ 300 ms for `/dashboard/summary` and reports (≤ 92 days), ≤ 300 ms for commands, ≤ 1.5 s for PIN-creating commands (Argon2). Pool max 10; long work (CSV of `all`) streams rows with a cursor (`pg` query stream through Kysely `.stream()`), never buffering more than 1 000 rows. SSE clients cost one in-memory entry each; replay reads ≤ 500 rows per page.

**As built** [Decision]: the CSV export reads the book page by page (1 000 rows, by date and code) while it is sent, which needs no cursor package (`pg-cursor` would be a new dependency).

### F.6 Observability

| Level | Logged |
|---|---|
| `error` | 5xx, unexpected exceptions, job failures, LISTEN connection loss (also to GlitchTip) |
| `warn` | 503 `BUSY_RETRY`, lockouts, rate-limit hits, requests > 1 s, SSE replay > 2 000 events, orphan-file unlink failures |
| `info` | one line per request (method, route pattern, status, ms, requestId, actorId, role), 4xx business errors (code only, no stack — 02 §8.2), job summaries, startup config summary (no secrets) |
| `debug` | SQL timings in development only |

GlitchTip (`vp-admin-api`, `@sentry/node` via `initGlitchTip`): only 5xx/unexpected; tags `app=admin-api`, `release`, `route` (pattern), `request_id`, `actor_id`, `actor_role`; no user names, mobiles, PINs, cookies, bodies; performance tracing off (02 §13).

**As built** [Decision]: an idle database connection that breaks (a database restart) is logged at `error` and replaced; without that handling the process would stop. The actor tags come from `registerErrorHandling({ actorOf })`, the replay warning from `SseHub`'s `onReplay` (both in `@vp/server-core`, a draft for the tech lead).

---

## G. Infrastructure integration

| Item | Admin Backend requirement |
|---|---|
| Container | built from `infra/docker/Dockerfile.api` with `ARG APP=admin-api`: `tsup` bundle → `node:24-alpine`, runs `node dist/main.js` as user `node`; `restart: unless-stopped` (02 §12) |
| Env | `/etc/veggiepoint/admin-api.env` via `env_file` (B.7) |
| Volume | host `/var/lib/veggiepoint/files` mounted at the same path, `FILES_DIR` points to it; writable by `node` |
| Health | Docker `HEALTHCHECK` `wget -qO- http://127.0.0.1:4001/healthz`; deploy waits for `/readyz` |
| Migrations | run by the one-off migrator container **before** the new admin-api starts (14 §7); the app never runs migrations itself and refuses to start if the latest migration in the bundle is not applied (`kysely_migration` check in `/readyz` and at boot) |
| Migrations, as built [Decision] | The app roles may not read `public` (provisioning), so the check reads the view `platform.applied_migrations` (14 §4.1) and looks for `LATEST_MIGRATION` of `@vp/database`. Not applied: the app exits and names the command to run. Database not reachable at boot: a warning, and `/readyz` stays 503 until it answers |
| GlitchTip | `GLITCHTIP_DSN`, `RELEASE` = image tag |
| Client address, as built [Decision, review PR #1 F-08] | admin-api trusts one proxy hop only (`trustProxy` accepts the hop next to it), so the client's address is the one nginx adds. nginx must pass it: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` (or `$remote_addr`). An address the client sends itself is never used for rate limits or session records. Sign-in is limited per IP even with a session cookie (E.8, F-09) |
| nginx | `admin.<domain>`: `location /api/admin/ { proxy_pass http://admin-api:4001; }`; `client_max_body_size 6m` (photo upload); for `/api/admin/v1/events/stream`: `proxy_buffering off; proxy_read_timeout 1h;` (02 §12) |
| Shutdown | `SIGTERM` → stop accepting, close SSE streams, stop jobs and LISTEN, finish in-flight requests (10 s), close the pool |
| Shutdown, as built [Decision] | `src/shutdown.ts`: requests and jobs stop together, then the pool closes; after 10 s the process exits with code 1 |
| Backups | not owned by the app (02 §12); note [Z-17](#appendix-z--proposed-changes-to-foundation-documents): `FILES_DIR` must be in the backup scope |

---

## Definition of Done for Admin Backend features

A feature (endpoint or group) is done when **all** are true:

1. Contract merged first: Zod schemas + fixtures in `@vp/admin-contracts`, reviewed by Admin FE (13 §1); new error codes / event payloads merged in `@vp/api-core`.
2. Route registered with exactly the contract's method/path/schemas; `config.permission` set to the key in [C.0.4](#c04-endpoint-summary); `idempotency`/`ifMatch` flags as specified.
3. Every validation message in the endpoint's section is returned verbatim (one API test per message).
4. Business behaviour follows the numbered steps of the section; formulas use `@vp/domain` (no local re-implementation).
5. State change + outbox event (type, activity text, payload schema) + audit row are written in **one** transaction; tests assert all three.
6. Field omission verified for the Manager for every ‡ field touched.
7. Tests: API tests for success, each error code, each role; the relevant F.3 cases; coverage thresholds met (F.4).
8. `pnpm --filter @vp/admin-api typecheck`, `pnpm --filter @vp/admin-api lint`, `pnpm --filter @vp/admin-api test`, `pnpm lint:deps` and the contract tests pass; `pnpm verify` green in CI.
9. Any migration: `db/<schema>/…` PR merged with 14 updated, codegen committed, grants test green.
10. Logs/GlitchTip hygiene checked: no PIN, token, pairing code or full mobile in logs (test with a redaction assertion for PIN endpoints).
11. `.http` request example added under `apps/admin-api/requests/`.
12. Open questions discovered during implementation are added to [Open decisions affecting this app](#open-decisions-affecting-this-app) (never silently guessed); the PR links the spec section implemented (07 §12.3).

---

## How to Work with AI Coding Agents

This section tells an AI coding agent (and the human driving it) how to implement Admin Backend work from this spec. General rules are in [10 AI Implementation Guidelines](10_AI_IMPLEMENTATION_GUIDELINES.md) and [11 Engineering Standards](11_ENGINEERING_STANDARDS.md); skill installation is in [09 Claude Code Skills Guide](09_CLAUDE_CODE_SKILLS_GUIDE.md).

### What to give the agent

| Always | When relevant |
|---|---|
| This spec — the **section of the endpoint(s)** (C.x) plus A, Ownership, B, E.5–E.7 | [14](14_DATABASE_ARCHITECTURE.md) tables used (§4) and §6 transactions; [13](13_API_CONTRACT_STRATEGY.md) §3–§6 for HTTP rules; [02](02_SYSTEM_ARCHITECTURE.md) §5 (events), §6 (auth), §7.1 (permissions), §9 (money rules) |
| The product page doc linked in that section (e.g. [stock.md](../admin/pages/stock.md)) for exact copy | [07](07_PNPM_WORKSPACE_ARCHITECTURE.md) §3.1, §4, §5 when touching packages; `packages/admin-contracts/src/<module>.ts` and its fixtures |
| `CLAUDE.md` at the repo root (points to SPEC_TECHNICAL) | [admin/open-questions.md](../admin/open-questions.md) for E-cases; the OD/AB-OQ rows of this spec that apply |

### Skills to activate for this role

| Skill | Use |
|---|---|
| **superpowers** (shared) | `brainstorming` only to clarify a task against the spec (never to redesign), then `writing-plans` → `test-driven-development` (write the API test with the exact messages first) → `verification-before-completion` (run the commands below and paste results). For bugs: `systematic-debugging` before any fix. |
| **typescript-lsp** | type-aware navigation and diagnostics across `@vp/*` packages |
| **ponytail** at `lite` | keeps changes small and scoped |
| Built-in **`/code-review`** | before opening the PR — essential for this role |
| Built-in **`/security-review`** | mandatory for auth, PIN, session, RBAC, upload, CSV and pairing changes — essential for this role |
| graphify | later, once the codebase is large enough to need a code graph (09) |

### How to phrase a task

```text
Feature: <F-id / endpoint #> — <name>
Spec: docs/SPEC_TECHNICAL/04_ADMIN_BACKEND_SPEC.md §<C.x #n> (+ 14 §<n>, 13 §<n>)
Acceptance criteria: <copy the endpoint's Validation / Errors / Events / Transaction rows and the F.3 cases>
Files you may touch: apps/admin-api/src/modules/<module>/**, apps/admin-api/test/**, apps/admin-api/requests/<module>.http
Files you must not touch: everything else (contracts and migrations are separate PRs)
Done when: Definition of Done items 2–8, 10, 11 hold
```

### Preventing unrelated modifications

| Allowed | Only via a separate PR | Forbidden |
|---|---|---|
| `apps/admin-api/**` | `packages/admin-contracts/**` (contract PR `contract/admin-api/<desc>`, reviewed by Admin FE); `packages/database/migrations/*_{platform,catalog,inventory,staff,finance,customers}_*` (db PR `db/<schema>/<desc>`, DB owner review, 14 updated); `packages/domain`, `packages/api-core`, `packages/server-core` (tech-lead PR) | `apps/pos-*`, `apps/admin-web`, `packages/pos-contracts`, any `*_sales_*` migration or `sales` schema object, `infra/**`, `docs/**` (except adding AB-OQ rows when told to) |

Agents must not: invent endpoints, fields, error codes or messages not in this spec; change formulas; move logic into another layer than B.3 shows; add dependencies other than those named in this spec without asking; edit generated files (`src/generated/db.ts`) by hand; weaken a test to make it pass.

### Validation commands

```bash
pnpm db:up && pnpm db:migrate                 # local PostgreSQL 17 + migrations
pnpm --filter @vp/admin-api typecheck
pnpm --filter @vp/admin-api lint
pnpm --filter @vp/admin-api test               # unit + integration + contract
pnpm --filter @vp/admin-contracts test         # fixtures parse (when contracts changed)
pnpm lint:deps                                 # dependency boundaries
pnpm db:codegen && git diff --exit-code packages/database/src/generated   # when a migration changed
pnpm verify                                    # what CI runs
```

### Review checklist (human reviewer of an agent PR)

- [ ] Only allowed paths changed; contract/migration changes came in their own merged PRs.
- [ ] Route `config.permission` matches C.0.4; `idempotency` / `ifMatch` flags match the section.
- [ ] Every validation message is the exact string from the section; tests assert them.
- [ ] Transaction contains state change + outbox + audit; lock order follows D.5; no IO inside the transaction.
- [ ] Formulas come from `@vp/domain`; no float arithmetic on money; units are paise / milli.
- [ ] Manager responses omit every ‡ field (test present).
- [ ] No PIN, token, pairing code or full mobile in logs, audit, events or GlitchTip.
- [ ] No `sql.raw` with input; filters and sorts go through allow-lists.
- [ ] F.3 cases relevant to the module exist and pass; coverage threshold met.
- [ ] Any new question is an AB-OQ row with a default, not a silent choice.

### Prompt templates

**1. Implement an endpoint**

```text
You are implementing part of apps/admin-api for Veggie Point.
The PRIMARY IMPLEMENTATION AUTHORITY is docs/SPEC_TECHNICAL/04_ADMIN_BACKEND_SPEC.md.
Do not redesign the architecture, do not invent business logic, fields, error codes or messages,
and do not touch any other app or package.

Task: implement endpoint #<n> <METHOD> <path> exactly as specified in §<C.x>.
Read first: 04 §A, §B (B.2–B.6), §<C.x>, §D.4–D.5, §E.5–E.7; 14 §<tables>; 13 §3–§6;
the product page doc linked in §<C.x>. The Zod contract already exists in
packages/admin-contracts/src/<module>.ts — use it, do not change it.

Process (superpowers): writing-plans → test-driven-development → verification-before-completion.
1. Write API tests (Fastify inject, real PostgreSQL) for: success, every validation message (exact text),
   every error code, owner vs manager permissions and ‡ field omission, outbox event + audit row,
   idempotency / If-Match behaviour, and F.3 cases <list>.
2. Implement route → service → repository (+ mapper) following §B.3. Formulas only from @vp/domain.
3. One transaction per command: state + outbox + audit; lock order per §D.5.
Allowed files: apps/admin-api/src/modules/<module>/**, apps/admin-api/test/**, apps/admin-api/requests/<module>.http.
Finish by running: pnpm --filter @vp/admin-api typecheck, lint, test; pnpm lint:deps — and paste the output.
If the spec is ambiguous or contradicts 02/13/14, STOP and report the question; do not guess.
```

**2. Write a migration**

```text
You are writing a database migration for Veggie Point. The authorities are
docs/SPEC_TECHNICAL/14_DATABASE_ARCHITECTURE.md (schema) and
04_ADMIN_BACKEND_SPEC.md §D.6 (conventions) / Appendix Z item <Z-n> (the approved change).
Do not redesign tables, do not touch the sales schema or any POS-owned object, do not edit app code.

Task: create packages/database/migrations/<YYYYMMDDHHmm>_<schema>_<desc>.ts implementing <change>.
Rules: up() and down() with sql`` templates; grants for new objects in the same migration (14 §2.3);
constraint names per 04 Appendix Z-6; CREATE INDEX CONCURRENTLY with transaction: false for large tables;
expand-only (no DROP/RENAME of columns still used).
Also update 14 §<section> in the same PR (describe the exact text change).
Run: pnpm db:migrate, pnpm db:codegen (commit src/generated/db.ts), pnpm --filter @vp/database test
(grants + constraints tests) and paste the output.
Allowed files: the new migration, packages/database/src/generated/db.ts, packages/database/test/**,
docs/SPEC_TECHNICAL/14_DATABASE_ARCHITECTURE.md.
```

**3. Fix a bug**

```text
You are fixing a bug in apps/admin-api for Veggie Point.
The PRIMARY IMPLEMENTATION AUTHORITY is docs/SPEC_TECHNICAL/04_ADMIN_BACKEND_SPEC.md;
expected behaviour is whatever §<C.x> / §<section> states. Do not redesign, do not change business
rules beyond the spec, do not touch other apps or packages.

Bug: <observed behaviour, request, response, requestId / GlitchTip link>.
Expected per spec: <quote the spec row>.

Process: superpowers systematic-debugging first (reproduce with a failing API test that encodes the
spec's expected behaviour), then the minimal fix, then verification-before-completion.
Allowed files: apps/admin-api/src/modules/<module>/**, apps/admin-api/src/shared/** (only if the root
cause is there), apps/admin-api/test/**.
If the spec itself is wrong or silent, STOP and report — propose an AB-OQ entry instead of guessing.
Finish by running pnpm --filter @vp/admin-api typecheck, lint, test and paste the output;
run /code-review (and /security-review if auth, PIN, session, upload or CSV code changed).
```

---

## Open decisions affecting this app

### Global open decisions ([01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register))

| OD | Question | Default implemented here | Endpoints affected |
|---|---|---|---|
| OD-01 | Admin role gating where the in-app matrix contradicts enforced logic; "Viewing as" | 02 §7.1 table; preview is FE-only | all permission checks; #9, #20 (cost omission), #42–#53 |
| OD-02 | Cashier login to Admin | No | #1 |
| OD-03 | Admin PIN length | 6 digits | #1, #84, #85, CLI |
| OD-04 | Session timeouts | 12 h idle / 7 d absolute | #1–#3, all |
| OD-05 | Manager-account management UI | Owner-only minimal: create Manager, reset PIN, deactivate | #82–#86 |
| OD-06 | Terminal device pairing | Built | #75, #76, #68 (`paired`) |
| OD-07 | Counter credit and limit enforcement | No counter credit; limit displayed only | #4 (udhaar split = 0), #30, #34, #40 |
| OD-08 | Reset PIN ends POS session | No | #81 |
| OD-10 | Business-day cut-off | Midnight IST | every date computation |
| OD-11 | FY reset of number series | Reset per FY | #30 (`VP-P`), #87 |
| OD-12 | Printer width per terminal | 80 mm default, editable on the terminal record | #69, #70 |
| OD-14 | GST computation | Not computed; title/GSTIN only | #87, #88 |
| OD-15 | UPI QR payload | `upi://pay` intent built by FE | #87 (`upiId`) |
| OD-16 | Shop profile & UPI ID editing | Owner-only Settings fields | #88 |
| OD-17 | Category management | None; fixed 7 | #13 |
| OD-18 | Favourite flag control | Toggle on product form | #16, #17 |
| OD-19 | Product create / archive | Built; owner-only (pricing fields mandatory) | #16, #18 |
| OD-20 | Domain | — | `PUBLIC_ORIGIN`, cookie host |
| OD-21 | Off-VPS backup destination | — (infra) | FILES_DIR backup ([Z-17](#appendix-z--proposed-changes-to-foundation-documents)) |
| OD-23 | SM-L2 resources | Pool 10, Argon2 19 MiB | B.4, E.6 |
| OD-24 | "Updated today" per business date | Per day (C.3 rule) | #4, #5, #9 |
| OD-25 | Pay-period rollover | Owner opens the next period | #48, #49, #42, #46 |
| OD-26 | Day close per shop vs counter; opening float | Per shop; float entered at close | #36–#38 |
| OD-27 | Lifetime spend includes counter bills | Yes, computed | #26, #27 |
| OD-28 | Data import format | Not specified | seeds (import) |
| OD-29 | Code hosting / CI | GitHub Actions assumed | F.4 |
| OD-30 | Price rounding | Nearest rupee | #10, #11, #16, #17, #19 |
| OD-31 | Dashboard "Sales" billed vs collected | Billed value by business date; udhaar receipts separate | #4, #8, #39 |
| OD-32 | Discounts | Out of scope | — |
| OD-33 | Admin Invoices Return/Cancel | Not implemented | #31–#33 |
| OD-34 | "₹ amount" line exactness | Admin shows stored `qty_milli`/`amount_paise` | #32 |
| OD-35 | Reports placeholders, Excel/PDF | Only 3 reports; CSV for expenses | #39–#41, #57 |
| OD-36 | UI for POS edit limit & owner approval PIN | Owner-only Settings fields | #88, #89 |
| OD-37 | Range chips functional | Yes, real date ranges | #4, #8, #39–#41 |

OD-09, OD-13 and OD-22 do not affect this app (POS rules, Android scale, release window).

### Questions discovered while writing this spec (AB-OQ)

| ID | Question | Default implemented | Endpoints |
|---|---|---|---|
| AB-OQ-1 | Which pay month do Advance and Bonus payments belong to? (prototype forced advances to "Nov 2026") | The current open pay period | #46, #50 |
| AB-OQ-2 | When the next pay month is opened, is the previous one closed, and do unpaid balances carry over? | Previous closed; no carry-over (visible only in history) | #49, #42 |
| AB-OQ-3 | Does "Add stock" clear a mismatch? (design notes say the prototype code does; page docs and 14 say only Count & correct) | No | #21 |
| AB-OQ-4 | Wastage on an untracked product: change the stored stock number? | Yes (movement + level, keeps the ledger invariant) | #22 |
| AB-OQ-5 | Daily cost / margin saves that push a price above MRP (no check in the design, but the DB forbids it) | Reject the whole batch with `PRICE_ABOVE_MRP` naming the product | #11, #19 |
| AB-OQ-6 | Manager editing MRP below the current price (not validated in the design) | Reject with `MRP_BELOW_PRICE` | #17 |
| AB-OQ-7 | Devanagari name for new products (not editable in v3) | Not exposed; empty for created products | #16, #17 |
| AB-OQ-8 | Customers "Udhaar" filter: tag or due > 0? | Tag "Udhaar" (as designed) | #26 |
| AB-OQ-9 | "Top products today" ranking | By amount, counter bills of the business date, top 5 | #6 |
| AB-OQ-10 | "Bills due this week" window | Due on or before the coming Sunday (IST), overdue included | #5 |
| AB-OQ-11 | Should "Day not closed yet" disappear after the day is closed? | Yes | #5 |
| AB-OQ-12 | May the Manager see wastage at cost? | **No** (decided 2026-12-04, review PR #1 F-15: cost ÷ quantity gives the hidden unit cost; rule C3 of roles-permissions.md). The #10 preview stays: the Manager types today's cost. Owner to confirm | #20, #22, #23, #41 |
| AB-OQ-13 | Manager sees payroll amounts in the expense book and advance amounts on Expenses while Employees masks them | Yes on Expenses endpoints (as designed) | #51, #52, #55, #56 |
| AB-OQ-14 | The advance-cap message reveals the salary to the Manager | Message without the amount for the Manager; salary omitted from options | #46, #50, #53 |
| AB-OQ-15 | GSTIN entry: the DB requires it for Regular GST but the design has no field | `PATCH /settings` requires a GSTIN to switch to Regular; FE adds an owner-only field | #88 |
| AB-OQ-16 | Est. gross profit: catalogue average vs cost of goods sold | Catalogue average (as designed) | #4 |
| AB-OQ-17 | Sales outside 7 AM–8 PM in "Sales by hour" | Counted in the first/last slot | #7 |
| AB-OQ-18 | Cashier "Edits · refunds": edits on bills the cashier billed vs edits the cashier made | Bills billed by the cashier (as designed) | #77 |
| AB-OQ-19 | Enabling a cashier whose PIN now matches another active cashier or the owner approval PIN | Reject with `CASHIER_PIN_CONFLICT`; reset PIN first | #79 |
| AB-OQ-20 | Recovery booked in full on the first salary payment even if that payment is smaller (product A18) | Kept as designed | #46 |
| AB-OQ-21 | Activity text for a bonus (prototype says "Salary ₹X paid") | "Bonus ₹X paid · {name}" | #46 |
| AB-OQ-22 | Payments to inactive employees (drawer "Pay advance" still shows for them) | Rejected for every kind (`EMPLOYEE_INACTIVE`) | #46, #50 |
| AB-OQ-23 | Persist UPI "matched with the bank app" ticks? | Not persisted (as designed) | #35 |
| AB-OQ-24 | Admin "Sign out" also clears the assignment, and clearing an assignment also signs out (mirrors prototype `cashier = null`) | Yes | #71, #74 |
| AB-OQ-25 | Billing history "today" scope | FE passes today's date; Invoices unfiltered | #31 |
| AB-OQ-26 | Product create/archive permission (no key in 02) | Owner (`products:edit_pricing`) | #16, #18 |
| AB-OQ-27 | Duplicate expense: block or warn? (design blocks; 14 says warn) | Block unless `confirmDuplicate`, which the v1 FE never sends | #60–#62 |
| AB-OQ-28 | "Wastage today" scope (prototype summed all entries) | Today's business date | #4, #20, #23 |
| AB-OQ-29 | Payment notes carry salary and advance amounts; the design shows them to the Manager too | Words kept, amounts as "₹ ••••" for the Manager | #43, #46 |
| AB-OQ-30 | The bell line "Salary ₹X paid · {name}" reaches the Manager | Words kept, amounts as "₹ ••••" for the Manager on every `staff` line (decided 2026-12-02; the design shows them). The expense book still shows them (AB-OQ-13) | #90 |

### Not specifiable for lack of product information

Excel import format (OD-28); the five unbuilt reports' contents; what physical printer an Admin "Reprint" reaches (FE concern); the "summary sent to owner" channel; UPI references for reconciliation; product photos; GST tax rules; the meaning of the hidden fourth matrix column.

---

## Appendix Z — Proposed changes to foundation documents

**Status (2026-11-28): all items accepted by the tech lead and applied to 02, 13 and 14.** Z-7 was resolved as proposed here (`device_label` stays Admin-maintained free text; paired/online state comes from `sales.terminal_live_status`). Z-16's POS-owned indexes were added to 14 §4.7. The "Interim behaviour" column is kept for history only — implement the foundation documents as now written; the retention/cleanup jobs are enabled.

| # | Document | Finding / proposal | Interim behaviour |
|---|---|---|---|
| Z-1 | 14 §2.3, §4.1 | 14 says the Admin BE deletes `platform.app_events` older than 30 days, but `vp_admin_app` has only S I on that table; the retention sentence ("except none") is garbled. Proposal: grant `DELETE` on `platform.app_events` to `vp_admin_app`; reword to "deletes rows older than 30 days; nothing older is shown". | `event-retention` job disabled until the grant exists |
| Z-2 | 14 §2.3 | `platform.admin_sessions` has no `DELETE` grant; expired/revoked rows accumulate. Proposal: grant `DELETE` (or accept growth). | `session-cleanup` logs counts only |
| Z-3 | 14 §2.3 | `platform.files` has no `DELETE` grant; orphan uploads cannot be cleaned. Proposal: grant `DELETE` to `vp_admin_app`. | `orphan-files` job disabled |
| Z-4 | 14 §5.2 | Views `finance.expense_book` and `staff.employee_balances` have no column contract. Proposal — `expense_book`: `code, source ('manual'\|'payroll'), entry_date, expense_date, paid_on, due_on, category_id, payee, amount_paise, mode, reference, note, status, entered_by_user_id, entered_by_name, photo_file_id, employee_id, employee_code, staff_payment_kind, created_at` (manual: `deleted_at IS NULL`; payroll: staff payments of kind salary/bonus/advance, payee "{name} · {Mon YYYY} salary\|bonus\|advance", status `paid`); `employee_balances`: `employee_id, advance_given_paise, advance_recovered_paise, balance_paise`. | Admin BE writes these views in its first `finance`/`staff` migration PR exactly as proposed |
| Z-5 | 02 §5.2, 13 §7 | No event exists for day close, so other Admin screens cannot refresh "Day not closed yet". Proposal: add `day_close.changed` (Admin BE → Admin audience, no activity type). | Emitted (additive per 13 §10) once the payload schema is merged in `@vp/api-core` |
| Z-6 | 14 §1 | Constraint names are not specified; the PG error map depends on them. Proposal: name them `employees_mobile_key`, `cashiers_active_name_uidx`, `terminals_name_lower_uidx`, `terminals_assigned_cashier_uidx`, `day_closes_business_date_key`, `admin_users_mobile_key`, `admin_users_one_owner_uidx`, `pay_periods_pkey`, `products_price_lte_mrp_chk`, `customers_udhaar_due_nonneg_chk`, `expenses_due_required_chk`, `store_settings_gstin_required_chk`. | Migrations authored by Admin use these names |
| Z-7 | 14 §4.4 | `staff.terminals.device_label` is "updated from pairing", but POS has no UPDATE grant on `staff.terminals`. Proposal: `device_label` stays Admin-maintained free text; paired state comes from `sales.terminal_live_status.device_last_seen_at`. | As proposed (#68 `paired`) |
| Z-8 | 14 §6 | The "Receive udhaar payment" recipe locks the customer before allocating `VP-P`, contradicting the stated global order (number_series first). Proposal: reorder the recipe; add the Admin extension of the lock order and advisory lock 7101 (PIN changes) from D.5. | Admin follows the global order (series → customer) |
| Z-9 | 14 §4.5 | "duplicates are warned, not blocked [Confirmed]" — the product docs show the duplicate message as a blocking validation. Proposal: tag it [Decision] and reference 13 `confirmDuplicate` (AB-OQ-27). | Block unless `confirmDuplicate` |
| Z-10 | 14 §4.3 | `wastage_entries.movement_id` NOT NULL forces a stock movement even for untracked products. Proposal: allow NULL when the product is untracked (if AB-OQ-4 is answered "no"). | Movement + level update for all products |
| Z-11 | 14 §4.1 | Lockout "5 failed PINs in 15 min" needs `admin_users.last_failed_at timestamptz NULL`. | Counts consecutive failures |
| Z-12 | 13 §5.2 / `@vp/api-core` | Register the ★ codes of C.0.3: `INVALID_CREDENTIALS`, `BUSY_RETRY`, `MRP_BELOW_PRICE`, `PRODUCT_TRACKED`, `PRODUCT_NOT_TRACKED`, `PRODUCT_ARCHIVED`, `UDHAAR_AMOUNT_INVALID`, `DAY_ALREADY_CLOSED`, `DAY_NOT_CLOSED`, `DAY_CLOSE_REASON_REQUIRED`, `SALARY_ALREADY_PAID`, `EMPLOYEE_INACTIVE`, `NO_OPEN_PAY_PERIOD`, `PAY_PERIOD_EXISTS`, `EMI_OUT_OF_RANGE`, `EMPLOYEE_ALREADY_HAS_LOGIN`, `CASHIER_PIN_CONFLICT`, `ASSIGN_TERMINAL_LOCKED`, `PAYROLL_ENTRY_READ_ONLY`, `EXPENSE_ALREADY_PAID`, `FILE_TYPE_NOT_ALLOWED`, `FILE_TOO_LARGE`, `DUPLICATE_ADMIN_MOBILE`, `CANNOT_DEACTIVATE_OWNER`. | Added via a tech-lead PR before the endpoints using them |
| Z-13 | 02 §7.1 | Some actions have no permission key: reads without a page key (categories, products, stock reads, settings read, SSE), product create/archive, pay-period open, Manager login admin. Proposal: document `authenticated` for those reads, `products:edit_pricing` for create/archive (AB-OQ-26), `payroll:pay` for pay periods, `staff:manage` for admin users. | As proposed |
| Z-14 | 13 §6 | Idempotency list should include `POST /expenses/{code}/mark-paid`; `If-Match` list should include `DELETE /expenses/{code}` and `PATCH /settings` (already listed) — clarify. | As specified in C.12 |
| Z-15 | 14 §4.1 | `admin_sessions.token_hash` is described as SHA-256 of the token; this spec uses HMAC-SHA256 keyed with `SESSION_PEPPER` (07 §10.1 provides it). Proposal: reword. | HMAC-SHA256 |
| Z-16 | 14 §4.4–4.7 | Missing indexes for Admin queries: POS-owned `sales.bills(customer_id)`, `sales.bill_edits(bill_id)`, `sales.bill_edits(created_at)` (request to POS BE); Admin-owned `staff.staff_payments(pay_month)`, `finance.expenses(paid_on) WHERE status = 'paid' AND deleted_at IS NULL`, `finance.udhaar_receipts(business_date)`, `inventory.wastage_entries(business_date)`. | Admin adds its own indexes in its first migrations once 14 is updated; POS indexes requested |
| Z-17 | 02 §12, 14 §9 | Backups cover only `pg_dump`; expense photos in `/var/lib/veggiepoint/files` would be lost. Proposal: include `FILES_DIR` in the nightly backup and the off-VPS copy (OD-21). | Infra decision |
| Z-18 | 14 §4.2 | "Updated today" rule should be stated precisely: `price_changed_at` on today's business date **or** a `daily_cost` history row today (C.3), and `price_changed_at` is set only when the price changes. | As specified |
| Z-19 | 14 §4.4 | State that `pay_month` of advance and bonus payments is the current open period (AB-OQ-1) and that `pays_cash_only` is derived from the salary-account text "Cash only". | As specified |
| Z-20 | 02 §6.3 | The table does not cover two confirmed effects: (a) moving a cashier's assignment to another counter ends that cashier's session on the previous counter (E13) — Admin bumps the previous terminal's `session_epoch` when the cashier is signed in there; (b) clearing an assignment ends the session — Admin bumps `session_epoch`. Proposal: add both rows. | As specified in #71 |
| Z-21 | 13 §8 | Clarify view semantics relied on by Admin: `sales.daily_mode_totals.business_date` = `bill_payments.business_date` (money-movement date); `terminal_live_status.bills_today` / `sales_today_paise` = today's business date, non-voided; `is_online` = valid device seen within 60 s; `device_last_seen_at` NULL when no valid device. Also POS must hide `catalog.products.archived_at IS NOT NULL`. | Admin assumes these semantics (K4) |

