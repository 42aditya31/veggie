# 03 — Admin Frontend Specification

> **Status:** Approved baseline for v1 (review copy) · **Owner:** Admin Frontend team · **Applies to:** `apps/admin-web` (`@vp/admin-web`) and the Admin share of `packages/ui-tokens` (co-owned with POS FE)
>
> **This spec is the implementation authority for apps/admin-web.** It implements [02 System Architecture](02_SYSTEM_ARCHITECTURE.md), [13 API Contract Strategy](13_API_CONTRACT_STRATEGY.md), [07 Workspace Architecture](07_PNPM_WORKSPACE_ARCHITECTURE.md), [11 Engineering Standards](11_ENGINEERING_STANDARDS.md) and the ADRs in [decisions/](decisions/README.md), and consumes exactly the API defined in [04 Admin Backend Specification](04_ADMIN_BACKEND_SPEC.md). It refines those documents and never contradicts them; gaps or conflicts found while writing it are listed in [Appendix Z](#appendix-z--proposed-changes-to-foundation-documents-or-to-04) with the behaviour the build uses meanwhile. Business truth (labels, rules, messages) comes from [`documentation/admin`](../admin/README.md) and [`admin-pos-integration.md`](../admin-pos-integration.md); visual truth from `ui-refrence/Admin v3.dc.html`, `ui-refrence/Veggie Point Design System.dc.html` and `.interface-design/system.md` (v1/v2/demo files are ignored).

**Evidence tags** (same meaning as in [01 §4](01_PROJECT_OVERVIEW.md#4-requirement-classification) and 04):

| Tag | Meaning |
|---|---|
| **[Confirmed]** | Established by the product documentation (which cites the v3 design). Exact UI strings are quoted in "double quotes" and must be reproduced character for character. |
| **[Inferred]** | Strongly implied by the product documentation. |
| **[Decision]** | Production design choice made in SPEC_TECHNICAL (here, in 02/04/13/14 or an ADR). New UI copy introduced by this spec is marked [Decision] and is the exact string to ship. |
| **[Open]** | Needs a product decision. Global ids `OD-nn` ([01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register)); app-local ids `AF-OQ-n` ([Open decisions](#open-decisions-affecting-this-app)). The build implements the stated default. |
| **Placeholder in v3** | The design shows the control but it only toasts. Its v1 treatment is stated per control. |

Ids used: features `F1`–`F61` ([admin/features.md](../admin/features.md)), workflows `W1`–`W33` ([admin/workflows.md](../admin/workflows.md)), QA cases `E1`–`E18` and UX items `D1`–`D13` ([admin/open-questions.md](../admin/open-questions.md)), endpoint numbers `#1`–`#93` ([04 §C.0.4](04_ADMIN_BACKEND_SPEC.md#c04-endpoint-summary)), backend questions `AB-OQ-n` (04).

---

## Contents

- [A. Project overview](#a-project-overview)
- [Ownership & Responsibility Boundaries](#ownership--responsibility-boundaries)
- [B. Frontend architecture](#b-frontend-architecture)
  - [B.1 Folder structure](#b1-folder-structure) · [B.2 Vite](#b2-vite-configuration) · [B.3 TypeScript](#b3-typescript-configuration) · [B.4 Component architecture](#b4-component-architecture) · [B.5 Routing](#b5-routing) · [B.6 Layout & navigation](#b6-layout-and-navigation) · [B.7 State management](#b7-state-management-strategy) · [B.8 Server state & SSE](#b8-server-state-tanstack-query-and-sse) · [B.9 Forms](#b9-forms) · [B.10 API client](#b10-api-client) · [B.11 Error handling](#b11-error-handling) · [B.12 Authentication](#b12-authentication-integration) · [B.13 Authorization](#b13-authorization-integration) · [B.14 Reusable components](#b14-reusable-component-strategy)
- [C. UI/UX implementation](#c-uiux-implementation)
  - [C.1 Design system](#c1-design-system-and-tokens) · [C.2 Layout rules](#c2-layout-rules) · [C.3 Viewport](#c3-supported-viewport-and-responsive-behaviour) · [C.4 Login & shell](#c4-login-and-app-shell) · [C.5 Dashboard](#c5-dashboard) · [C.6 Prices & stock](#c6-prices--stock) · [C.7 Products](#c7-products) · [C.8 Stock & wastage](#c8-stock--wastage) · [C.9 Customers](#c9-customers) · [C.10 Invoices](#c10-invoices) · [C.11 Payments & day close](#c11-payments--day-close) · [C.12 Reports](#c12-reports) · [C.13 Employees & salary](#c13-employees--salary) · [C.14 Expenses & advances](#c14-expenses--advances) · [C.15 Cashiers & POS](#c15-cashiers--pos) · [C.16 Staff & roles](#c16-staff--roles) · [C.17 Settings](#c17-settings) · [C.18 Cross-cutting UX](#c18-cross-cutting-ux-standards)
- [D. API integration](#d-api-integration)
- [E. Frontend quality](#e-frontend-quality)
- [F. Developer workflow](#f-developer-workflow)
- [Definition of Done for Admin Frontend features](#definition-of-done-for-admin-frontend-features)
- [How to Work with AI Coding Agents](#how-to-work-with-ai-coding-agents)
- [Open decisions affecting this app](#open-decisions-affecting-this-app)
- [Appendix Z — Proposed changes to foundation documents or to 04](#appendix-z--proposed-changes-to-foundation-documents-or-to-04)

---

## A. Project overview

### A.1 Purpose

`apps/admin-web` is the browser back office of the single Veggie Point shop (Andheri, Mumbai, ₹). It is the only user interface of the Admin product: an owner/manager signs in with mobile number + PIN and runs the shop's catalogue, daily prices, stock, customers' udhaar, counter bills (read-only), day close, reports, staff payroll, expenses, POS counters and cashier logins, back-office users and settings — 13 sidebar pages plus the sign-in screen and the app shell, exactly as drawn in Admin v3 **[Confirmed]**.

It is a client-rendered React 19 single-page application built with Vite (ADR-008), served as static files by nginx at `admin.<domain>` and talking same-origin to the Admin Backend under `/api/admin/v1` (02 §3).

### A.2 Business responsibilities

| # | Responsibility (UI side) | Pages | Product source |
|---|---|---|---|
| U1 | Sign in, session check, sign-out, lockout message, return-to after expiry | Login, shell | [app shell](../admin/pages/app-shell-and-login.md), 02 §6.1 |
| U2 | Navigation (13 items), live activity bell, toasts, real-time refresh from SSE | Shell | [app shell](../admin/pages/app-shell-and-login.md) |
| U3 | Money & operations overview with live KPIs and drill-downs | Dashboard | [dashboard](../admin/pages/dashboard.md) |
| U4 | Daily cost entry with price preview, review and save; loose-item availability | Prices & stock | [prices](../admin/pages/prices.md) |
| U5 | Product catalogue, product form (create per OD-19, edit, archive), bulk margins | Products | [products](../admin/pages/products.md) |
| U6 | Receive stock, record wastage, count & correct mismatches | Stock & wastage | [stock](../admin/pages/stock.md) |
| U7 | Customer directory, udhaar ledger, receive udhaar payment | Customers | [customers](../admin/pages/customers.md) |
| U8 | Read-only counter bills with thermal preview (80/58 mm) and audited reprint | Invoices | [invoices](../admin/pages/invoices.md) |
| U9 | Payment-mode totals, cash drawer count, persisted day close / reopen, UPI tick list | Payments & day close | [payments](../admin/pages/payments.md) |
| U10 | Three built reports with functional ranges; five "next build" cards | Reports | [reports](../admin/pages/reports.md) |
| U11 | Employee register, pay salary/advance/bonus, edit/deactivate, add employee (+ POS login), open pay month | Employees & salary | [employees](../admin/pages/employees-and-salary.md) |
| U12 | Expenses, bills to pay, budgets, bill photos, CSV export, staff advances | Expenses & advances | [expenses](../admin/pages/expenses.md) |
| U13 | Live terminals, pairing codes, lock/sign-out/assign, cashier logins and PINs, billing history | Cashiers & POS | [cashiers & POS](../admin/pages/cashiers-and-pos-terminals.md) |
| U14 | Staff overview, enforced permission matrix, Manager logins (OD-05), Owner "Viewing as" preview | Staff & roles | [staff & roles](../admin/pages/staff-and-roles.md) |
| U15 | Shop profile, GST mode (+ GSTIN), UPI ID + test QR, number series, POS edit limit, owner approval PIN | Settings | [settings](../admin/pages/settings.md) |
| U16 | Explain every Admin → POS effect in the toast/confirm copy (lock, sign-out, disable, price live) | all | [integration §3](../admin-pos-integration.md#3-admin--pos-data-flow) |

### A.3 Boundaries in one paragraph

The Admin Frontend **displays and previews**; the Admin Backend **decides** (02 §7, §9 F4). Every amount shown comes from the server or from a `@vp/domain` preview function that the server re-runs; every permission is enforced by the server — the frontend only hides, masks and locks for usability. The frontend never talks to the POS Backend, never edits bills, never sends WhatsApp, and never reads the database (details in [Ownership & Responsibility Boundaries](#ownership--responsibility-boundaries)).

### A.4 Target users and roles

| Role | Who | How they reach the app | What they see |
|---|---|---|---|
| **Owner** | Shop owner (one active owner, created by CLI — 14 §8) | Mobile + 6-digit PIN (OD-03) | Everything; holds all owner-only permissions (02 §7.1); can preview the panel "as Manager" (client-only) |
| **Manager** | Store manager(s); login created by the Owner on Staff & roles (OD-05) | Mobile + 6-digit PIN | All pages except Staff & roles (lock card); Settings read-only; cost, margin, gross profit, stock value at cost and every Employees amount are **absent from API responses** and rendered as "₹ ••••" or a lock icon |
| Cashier | — | **No Admin login** (OD-02 default; "Owner and manager accounts only." [Confirmed]) | Not a user of this app. Cashiers exist only as POS logins managed on Cashiers & POS. |

The prototype's "Cashier" preview and its three Cashier lock screens are therefore not built (see [C.16](#c16-staff--roles), AF-OQ-6).

### A.5 Relationship with the Admin Backend

| Aspect | Rule |
|---|---|
| Contract | `@vp/admin-contracts` (Zod schemas, endpoint descriptors, fixtures) + `@vp/api-core` (error envelope, cursor page, SSE envelope + event payloads). The frontend uses the descriptors' paths and types as-is; it never declares its own DTO types for wire data (13 §1, §2). |
| Transport | Same-origin HTTPS, cookie session `vp_admin_sid` (HttpOnly, `Path=/api/admin`); required headers per [B.10](#b10-api-client). |
| Real time | One SSE stream `GET /api/admin/v1/events/stream`; events are invalidation hints mapped to query keys ([B.8.4](#b84-sse--query-invalidation-map)). |
| Authority | Server computes and validates; the frontend shows server `message` for business codes (13 §5.2 rule) and maps `VALIDATION_FAILED.details.fieldErrors` to form fields. |
| Cadence | Contract-first: a page is built against MSW mocks generated from the merged fixtures, then switched to the real API at the integration checkpoint (13 §1, §9). |

---

## Ownership & Responsibility Boundaries

### What the Admin Frontend owns

| Area | Owned items |
|---|---|
| Code | `apps/admin-web/**` (all source, tests, MSW handlers, Playwright suites, `.env.example`, app `CLAUDE.md`) |
| UI primitives | The Admin component set (Button, Chip, SegmentedControl, Toggle, fields, Drawer, Modal, Toast, Table, charts …) — **not shared with POS** (ADR-011) |
| Client behaviour | Routing and URL search-param conventions; TanStack Query keys, staleTimes and invalidation; the SSE event → query-key map; client-side form validation display; the "Viewing as" preview (02 §7.1); masking/lock rendering; draft cost entries; bell "seen" marker; KPI count-up and flash; CSV download handling; image resize before upload; receipt preview mapping (`BillDetail` + `Settings` → `ReceiptModel`) |
| Copy | All [Decision] UI strings introduced in this spec (confirm dialogs, PIN-once dialog, pairing dialog, Settings fields for OD-16/OD-36, sign-out) |
| Shared package share | Co-owner of `@vp/ui-tokens` with POS FE (07 §12.4); reviewer of `@vp/receipt` (owned by POS FE) and co-reviewer of `@vp/admin-contracts` |

### What it consumes

| Source | What | Rules |
|---|---|---|
| Admin Backend API ([04](04_ADMIN_BACKEND_SPEC.md)) | Endpoints #1–#91 (health #92–#93 are not called by the browser) | Paths, fields, permission keys, error codes and messages exactly as in 04; omitted (‡) fields are `undefined` for the Manager |
| `@vp/admin-contracts` | Request/response Zod schemas, descriptors, fixtures | Read-only for this team except via the contract PR process (08 §4.1) |
| `@vp/api-core` | `ErrorEnvelope`, `ERROR_CODES`, `CursorPage`, `SseEnvelope`, event payload schemas, primitives (`Paise`, `QtyMilli`, `BusinessDate`, codes) | — |
| `@vp/domain` | Formatters (`formatInr`, `formatQty`, `formatPayMonth`, dates, mobile), `priceFromCost`, `isBigCostChange`, `payStatus`, `advanceInstalmentPaise`, `businessDate`, `LOW_STOCK_MILLI` (04 K7) | Used for **display and previews only**; never as the source of a saved value |
| `@vp/ui-tokens` | `tokens.css`, `tokens.ts`, `fonts.css` (self-hosted), icon components (1.75 stroke), `Logo` (variants `color`/`mono`, `mark`, `play` preloader) | The only source of colour, type, radius, shadow, motion and z-index values |
| `@vp/receipt` | `<ThermalReceipt model paper="80" \| "58" />`, `ReceiptModel`, print CSS | Invoices preview and reprint; Settings mini GST preview uses its title/GSTIN rules |
| SSE events (02 §5.2, 04 C.16.3) | `product.updated`, `stock.changed`, `customer.updated`, `cashier.updated`, `terminal.updated`, `settings.updated`, `bill.completed`, `bill.edited`, `bill.customer_set`, `terminal_session.changed`, `terminal.heartbeat_lost`, `terminal.heartbeat_restored`, `terminal_device.paired`, `expense.changed`, `staff.changed`, `day_close.changed`, `resync.required` | Invalidation hints only; unknown types ignored (13 §7) |

### What it exposes

Nothing to other applications. It is a leaf: no package, no API, no events. (Its only "output" is HTTP calls to the Admin Backend and the printed reprint through the browser print dialog.)

### What the Admin Frontend must never implement

| Never | Why / owner |
|---|---|
| Authoritative calculations: saved prices, totals, expected cash, pay status, recovery, advance caps, stock deltas, KPIs, report figures | Admin BE (02 §9 F4). The FE may preview with `@vp/domain`; the server response replaces the preview. |
| Permission **enforcement** beyond hiding/masking/locking | Admin BE RBAC + field omission (02 §7.1, 04 E.5). A hidden control is a convenience, never a control. |
| Re-adding omitted fields, or deriving cost/margin/salary for the Manager from other numbers | Field omission is the security boundary (13 §2.3) |
| Creating, editing, voiding, returning or cancelling bills; credit notes | POS (ADR-001, OD-33). Invoices "Return"/"Cancel" are not rendered. |
| Any POS feature (billing, weighing, sign-in to a counter, approval PINs at the counter) | POS FE/BE |
| WhatsApp of any kind (Invoices "WhatsApp" tile, wizard "Share bills on WhatsApp instead", "summary sent to owner") | ADR-010 — not rendered, no code, no dependency |
| PDF invoices, Excel export/import, the five unbuilt reports, global search, setup-wizard persistence | Placeholders (OD-35, F4, F33, F61) |
| Direct database access, server packages (`@vp/database`, `@vp/server-core`, `pg`, `kysely`, `fastify`) | 07 §5.2 `no-frontend-to-server` |
| Calling the POS API (`/api/pos/**`) or importing `@vp/pos-contracts` | ADR-001, 07 §5.2 `no-cross-contracts` |
| Storing tokens, PINs or pairing codes in `localStorage`/`sessionStorage`/query cache/logs | 11 §4 Security; 04 E.6 |
| Client-generated document numbers or IDs (EMP, CSH, POS, EXP, VP-P …) | Server allocates (02 §9 F10) |
| Prototype mechanics: `localStorage` store, `BroadcastChannel` data sync, hard-coded "Anil Shah", "17-11-2026", demo hints | 01 §4 rule 3 |

### Responsibilities of other teams

| Item | Owner |
|---|---|
| Endpoints, validation, field omission, error copy, events | Admin Backend ([04](04_ADMIN_BACKEND_SPEC.md)) |
| `@vp/admin-contracts` schemas and fixtures | Admin Backend (Admin FE co-reviews every PR) |
| `@vp/domain`, `@vp/api-core` | Tech lead (+ BE leads) |
| `@vp/receipt` renderer and print CSS | POS Frontend (Admin FE reviews) |
| `@vp/ui-tokens` | Admin FE + POS FE jointly |
| POS reactions to Admin actions (session end, "OUT" tile, new prices) | POS Backend / POS Frontend |
| nginx (SSE buffering off, static hosting, CSP), CI, GlitchTip projects | Tech lead / infra |

### Contracts to agree first

| # | Contract | Agreed with | Blocks |
|---|---|---|---|
| K1 | Every endpoint schema + fixtures in `@vp/admin-contracts` (04 K1), incl. at least one **Manager** fixture (‡ fields absent) per endpoint that has ‡ fields | Admin BE | the page using it |
| K2 | Error codes in `@vp/api-core/errors.ts` (04 C.0.3) | Tech lead | error mapping table [D.4](#d4-error-mapping) |
| K3 | SSE envelope and every event payload schema (incl. `day_close.changed`, `terminal.heartbeat_restored`, `terminal_device.paired`) in `@vp/api-core/events.ts` | Tech lead, Admin BE, POS BE | [B.8.4](#b84-sse--query-invalidation-map) |
| K4 | `@vp/domain` functions listed in 04 K7 plus the display helpers in [Appendix Z](#appendix-z--proposed-changes-to-foundation-documents-or-to-04) Z-3 | Tech lead | previews, formatting |
| K5 | `@vp/ui-tokens` token names in [C.1](#c1-design-system-and-tokens) (incl. Admin control heights, z-index scale, motion tokens) | POS FE | every primitive |
| K6 | `@vp/receipt` `ReceiptModel` fields needed by Invoices (revision line, DUPLICATE, GSTIN, shop lines, UPI footer, paper 80/58) | POS FE | Invoices |
| K7 | `.interface-design/system.md` extracted from Admin v3 + DS + tokens (09 §5) | POS FE | design review of every page |

---

## B. Frontend architecture

### B.1 Folder structure

Feature folders follow [08 §2.2](08_TEAM_COLLABORATION_GUIDELINES.md#22-module-level-ownership) (one active assignee per folder). A feature exposes its public surface only through `index.ts` (ESLint `no-restricted-imports` `@/features/*/*`, dependency-cruiser `no-deep-feature-import`). Shared files (`src/app/*`, `src/shared/*`) are owned by the app lead; a feature PR may add one route line to `src/app/routes.tsx`.

```text
apps/admin-web/
├── index.html                       # <div id="app-root">, <div id="overlay-root">, no inline scripts (CSP)
├── package.json                     # @vp/admin-web, scripts in §F
├── vite.config.ts                   # §B.2
├── vitest.config.ts                 # jsdom, setupFiles test/setup.ts, coverage thresholds
├── playwright.config.ts             # projects: chromium-owner, chromium-manager
├── tsconfig.json                    # extends @vp/tsconfig/react.json (§B.3)
├── .env.example                     # VITE_API_BASE, VITE_GLITCHTIP_DSN, VITE_RELEASE, VITE_API_MOCKS
├── .env.mock                        # VITE_API_MOCKS=true (committed; no secrets)
├── CLAUDE.md                        # ≤ 15 lines: allowed paths + commands (10 §3)
├── public/
│   └── favicon.svg                  # monogram from @vp/ui-tokens Logo
├── scripts/
│   └── check-bundle.mjs             # fails CI if the shell graph > 200 KB gzip (11 §4)
├── src/
│   ├── main.tsx                     # env parse → (mock worker) → Sentry init → createRoot
│   ├── config/
│   │   └── env.ts                   # Zod parse of import.meta.env (§B.2)
│   ├── app/
│   │   ├── providers.tsx            # QueryClientProvider, ToastProvider, OverlayProvider, SseProvider
│   │   ├── query-client.ts          # defaults (§B.8.1), global onError → error policy (§B.11)
│   │   ├── routes.tsx               # createBrowserRouter route table (§B.5)
│   │   ├── RequireAuth.tsx          # session gate (GET /auth/me), returnTo handling
│   │   ├── AppShell.tsx             # sidebar + top bar + <Outlet/>
│   │   ├── RouteErrorBoundary.tsx   # errorElement for every route (Sentry capture, "Reload")
│   │   ├── NotFoundPage.tsx
│   │   └── sentry.ts                # @sentry/react init, beforeSend scrubbing (§B.11)
│   ├── shared/
│   │   ├── api/
│   │   │   ├── client.ts            # apiRequest() fetch wrapper (§B.10)
│   │   │   ├── api-error.ts         # class ApiError, isApiError(), code guards
│   │   │   ├── idempotency.ts       # useIdempotencyKey() — one key per user action
│   │   │   ├── upload.ts            # XHR multipart with progress (expense photos)
│   │   │   ├── download.ts          # blob download (CSV) + Content-Disposition filename
│   │   │   ├── sse-client.ts        # fetch-based SSE reader with Last-Event-ID + reconnect
│   │   │   ├── sse-invalidation.ts  # event type → query keys (§B.8.4), coalescing
│   │   │   └── SseProvider.tsx      # starts/stops the stream with the session; exposes status
│   │   ├── auth/                    # (thin) useMe(), useEffectivePermissions() re-exported by features/auth
│   │   ├── permissions/
│   │   │   ├── Can.tsx              # <Can permission="…" fallback={…}>
│   │   │   ├── use-can.ts           # can(key) on effective permissions
│   │   │   ├── preview-role-store.ts# Zustand: 'owner' | 'manager' preview (Owner only)
│   │   │   └── Masked.tsx           # <MaskedMoney>, <LockedValue> (‡ rendering)
│   │   ├── ui/                      # Admin primitives (§B.14), one folder per component:
│   │   │   ├── Button/ Button.tsx Button.module.css Button.test.tsx
│   │   │   ├── IconButton/  Chip/  ChipGroup/  SegmentedControl/  Toggle/  Stepper/
│   │   │   ├── TextField/  MoneyField/  QtyField/  PinBoxes/  DateField/  Select/  SearchPill/
│   │   │   ├── StatusChip/  Avatar/  Card/  StatCard/  StatBox/  MiniStatTile/  DeltaPill/
│   │   │   ├── Drawer/  Modal/  ConfirmDialog/  PinOnceDialog/  Popover/  Lightbox/
│   │   │   ├── Toast/  (ToastProvider.tsx, useToast.ts, Toast.module.css)
│   │   │   ├── Table/  (DataTable.tsx, VirtualTable.tsx, TableStates.tsx)
│   │   │   ├── EmptyState/  Notice/  Spinner/  Skeleton/  TopProgress/  LockCard/  ErrorState/
│   │   │   ├── StickySaveBar/  FlashValue/  CountUp/
│   │   │   └── charts/ BarChart.tsx PairedBarChart.tsx StackedBarChart.tsx DonutChart.tsx
│   │   │              HorizontalBar.tsx Sparkline.tsx ChartDataTable.tsx charts.module.css
│   │   ├── lib/
│   │   │   ├── format.ts            # thin re-exports of @vp/domain formatters + money/qty input parsing
│   │   │   ├── labels.ts            # wire enum → exact UI label maps (13 §3 "Enums")
│   │   │   ├── url-state.ts         # useSearchParamState() typed via Zod per page
│   │   │   ├── use-debounced-value.ts
│   │   │   ├── use-reduced-motion.ts
│   │   │   ├── image-resize.ts      # ≤ 1,100 px JPEG q 0.72 (design readPhoto)
│   │   │   ├── upi-qr.ts            # builds upi://pay intent (OD-15) for Settings test QR
│   │   │   └── dates.ts             # range → {from,to} (Today/Last 7 days/This month) via @vp/domain businessDate
│   │   └── styles/
│   │       ├── reset.css
│   │       └── global.css           # imports @vp/ui-tokens/tokens.css + fonts.css; body, focus ring, .vp-thin
│   ├── features/
│   │   ├── auth/       index.ts · routes/LoginPage.tsx · components/{LoginCard,PinBoxes usage,IntroLogo}.tsx
│   │   │               · api/{keys,queries,mutations}.ts · hooks/useSignOut.ts · model/session.ts
│   │   ├── shell/      index.ts · components/{Sidebar,NavItem,NavIndicator,UserMenu,TopBar,
│   │   │               SearchPillPlaceholder,Bell,ActivityPanel,ActivityRow,PreviewBadge}.tsx
│   │   │               · api/{keys,queries}.ts (activity) · hooks/useBellSeen.ts · model/nav-items.ts
│   │   ├── dashboard/  index.ts · routes/DashboardPage.tsx · components/{Greeting,RangeChips,QuickActions,
│   │   │               KpiCards,KpiStrip,MoneyFlowCard,PaymentSplitCard,WhereMoneyWentCard,
│   │   │               NeedsAttentionCard,TopProductsCard,SalesByHourCard}.tsx
│   │   │               · api/{keys,queries}.ts · model/{attention-text,range-label}.ts
│   │   ├── prices/     index.ts · routes/PricesPage.tsx · components/{PricesIntroCard,PricesToolbar,
│   │   │               CostGrid,CostRow,CostInput,AvailabilityToggle,PriceSaveBar,ReviewCostsModal}.tsx
│   │   │               · api/{keys,queries,mutations}.ts · model/{price-drafts-store,draft-summary}.ts
│   │   ├── products/   index.ts · routes/ProductsPage.tsx · components/{ProductsToolbar,ProductsTable,
│   │   │               ProductDrawer,ProductForm,PricingCard,TrackStockCard,PhotosCardPlaceholder,
│   │   │               MarginsDrawer,MarginsTable}.tsx · api/* · schemas/{product-form,margins-form}.ts
│   │   ├── stock/      index.ts · routes/StockPage.tsx · components/{StockKpis,StockTabs,OverviewTable,
│   │   │               AddStockModal,WastageForm,WastageLog,MismatchList,MismatchRow}.tsx · api/* · schemas/*
│   │   ├── customers/  index.ts · routes/CustomersPage.tsx · components/{CustomersToolbar,CustomersTable,
│   │   │               CustomerDrawer,UdhaarCard,LedgerTable,ReceivePaymentPanel,CustomerBills}.tsx · api/*
│   │   ├── invoices/   index.ts · routes/InvoicesPage.tsx · components/{InvoicesToolbar,BillsTable,
│   │   │               ReceiptPanel,PaperSwitch,ReprintTile}.tsx · api/* · model/{to-receipt-model,
│   │   │               payment-label}.ts · print/printReceipt.ts (hidden iframe + window.print)
│   │   ├── payments/   index.ts · routes/PaymentsPage.tsx · components/{PaymentKpis,DayClosedBanner,
│   │   │               CashDrawerCard,DenominationRow,ExpectedVsCountedCard,ReasonChips,UpiReceiptsCard,
│   │   │               ReopenDayDialog}.tsx · api/* · model/{denominations,difference}.ts
│   │   ├── reports/    index.ts · routes/{ReportsHubPage,DailySalesReportPage,PaymentModesReportPage,
│   │   │               WastageReportPage}.tsx · components/{ReportCard,ReportHeader,ReportKpis,
│   │   │               ReportChartCard,ReportTable}.tsx · api/*
│   │   ├── employees/  index.ts · routes/EmployeesPage.tsx · components/{EmployeeKpis,EmployeesToolbar,
│   │   │               EmployeesTable,EmployeeDrawer,SalaryCard,PayForm,AdvanceCard,EmployeeDetails,
│   │   │               EmployeeEditForm,PaymentHistoryTable,AddEmployeeModal,OpenPayMonthButton,
│   │   │               PayAdvanceModal}.tsx · api/* · schemas/*
│   │   │               (index.ts exports EmployeeDrawer and PayAdvanceModal for use by expenses)
│   │   ├── expenses/   index.ts · routes/ExpensesPage.tsx · components/{ExpensesTabs,ExpenseKpis,
│   │   │               BudgetCard,BudgetEditor,BillsToPayCard,RunningAdvancesMini,LastThreeMonthsCard,
│   │   │               RecentExpensesCard,ExpensesFilters,ExpensesTable,ExportCsvButton,AdvancesKpis,
│   │   │               RunningAdvancesTable,EmiStepper,AdvanceHistoryTable,ExpenseFormModal,
│   │   │               BillPhotoField,PhotoLightbox}.tsx · api/* · schemas/expense-form.ts
│   │   ├── pos-admin/  index.ts · routes/CashiersPosPage.tsx · components/{PosKpis,PosTabs,TerminalCard,
│   │   │               AssignCashierSelect,LiveActivityFeed,PairDeviceDialog,EditTerminalModal,
│   │   │               AddTerminalModal,CashiersTable,CreateCashierModal,BillingHistory,
│   │   │               HistoryFilters,HistoryStrip,HistoryTable,EditLogLine}.tsx · api/* · schemas/*
│   │   ├── staff/      index.ts · routes/StaffRolesPage.tsx · components/{ViewAsSwitch,StaffCards,
│   │   │               StaffCard,PermissionMatrix,CounterRulesTable,AddManagerModal}.tsx · api/*
│   │   │               · model/permission-labels.ts
│   │   └── settings/   index.ts · routes/SettingsPage.tsx · components/{ShopProfileCard,GstCard,
│   │                   GstMiniPreview,InvoiceSeriesCard,UpiCard,CounterRulesCard,ChangeApprovalPinModal,
│   │                   SetupCardPlaceholder}.tsx · api/* · schemas/settings-form.ts
│   └── mocks/
│       ├── browser.ts               # setupWorker(...handlers)
│       ├── db.ts                    # stateful in-memory store seeded from contract fixtures
│       ├── role.ts                  # ?mockRole=owner|manager (dev only) strips ‡ fields
│       ├── sse.ts                   # scriptable ReadableStream event sequences
│       └── handlers/{auth,dashboard,prices,products,stock,customers,invoices,payments,reports,
│                     employees,expenses,pos-admin,staff,settings,activity}.ts
├── test/
│   ├── setup.ts                     # jest-dom, MSW server, fake timers helpers, matchMedia stub
│   ├── msw-server.ts                # setupServer(...handlers)
│   ├── render.tsx                   # renderWithProviders({ route, role, permissions })
│   └── factories.ts                 # builders from contract fixtures
└── e2e/
    ├── auth.setup.ts                # signs in Owner and Manager, saves storageState
    ├── fixtures.ts                  # test clock (X-Test-Now), two-context helpers (Admin + POS)
    └── *.spec.ts                    # journeys in §E.6.4
```

Per-feature internal layering (identical in every feature):

| Folder | Contains | May import |
|---|---|---|
| `routes/` | One page component per route (default export allowed — 11 §4) + its `.module.css` | own `components/`, `hooks/`, `api/`, `@/shared/*` |
| `components/` | Feature components (container or presentational) | own `api/`, `hooks/`, `model/`, `schemas/`, `@/shared/*`, other features' `index.ts` |
| `api/keys.ts` | Query key factory | — |
| `api/queries.ts` / `api/mutations.ts` | Typed hooks wrapping `apiRequest` with the contract descriptor | `@/shared/api`, `@vp/admin-contracts` |
| `hooks/` | UI hooks (drafts, URL state, derived view state) | — |
| `model/` | Pure mappers/view-model builders (DTO → display) | `@vp/domain` |
| `schemas/` | Form Zod schemas (input-shaped, exact product messages) | `zod`, `@vp/domain` |

### B.2 Vite configuration

```ts
// apps/admin-web/vite.config.ts
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [react()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        // same-origin cookie model locally (07 §10.1); SSE streams through unbuffered
        '/api/admin': { target: 'http://localhost:4001', changeOrigin: false },
      },
    },
    preview: { port: 4173, strictPort: true,
      proxy: { '/api/admin': { target: 'http://localhost:4001', changeOrigin: false } } },
    build: {
      target: 'es2022',
      sourcemap: 'hidden',            // uploaded to GlitchTip by CI, never served
      manifest: true,                 // read by scripts/check-bundle.mjs
      cssCodeSplit: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
            if (id.includes('node_modules/react-router')) return 'router';
            if (id.includes('node_modules/@tanstack/react-query')) return 'query';
            if (id.includes('node_modules/zod')) return 'zod';
            if (id.includes('node_modules/@sentry')) return 'sentry';
            if (/node_modules\/(react-hook-form|@hookform)\//.test(id)) return 'forms';   // first form route only
            if (id.includes('node_modules/@tanstack/react-virtual')) return 'virtual';    // list routes only
            return undefined;
          },
        },
      },
    },
    define: { __DEV_MOCKS__: JSON.stringify(env.VITE_API_MOCKS === 'true') },
  };
});
```

| Concern | Rule |
|---|---|
| Dev proxy | `/api/admin` → `http://localhost:4001` (07 §10.1). The admin-api `PUBLIC_ORIGIN` in local `.env` is `http://localhost:5173` so the Origin check (04 E.4) passes. |
| Aliases | Only `@` → `src` (mirrored in `tsconfig.json` `paths`). Workspace packages resolve via pnpm (`@vp/*` export TS source — 07 §6.3). |
| Env validation | `src/config/env.ts` parses at module load; invalid → throws before render with a readable list (07 §10). |
| Mock mode | `pnpm --filter @vp/admin-web dev:mock` uses `.env.mock`; `main.tsx` dynamically imports `./mocks/browser` only when `env.VITE_API_MOCKS` is true, so MSW never enters the production bundle (guarded by `import.meta.env.PROD`). |
| Manual chunks | Vendor split for long-term caching; `forms` and `virtual` chunks load with the first route that needs them, keeping the shell budget. The **login page uses controlled inputs + Zod**, not React Hook Form, so `forms` is not in the shell graph. |
| Bundle budget | `scripts/check-bundle.mjs` sums gzip sizes of `index.html`'s entry chunk and its static imports from `dist/.vite/manifest.json`; > 200 KB fails CI (11 §4). |
| Fonts | `@vp/ui-tokens/fonts.css` self-hosts Plus Jakarta Sans 500–800, Inter 400–700, JetBrains Mono 500, Noto Sans Devanagari 400/500 (`font-display: swap`); no Google Fonts at runtime (07 §4). Caveat is not loaded by Admin. |

```ts
// apps/admin-web/src/config/env.ts
import { z } from 'zod';
const EnvSchema = z.object({
  VITE_API_BASE: z.string().regex(/^\/api\/admin\/v1$/).default('/api/admin/v1'),
  VITE_GLITCHTIP_DSN: z.string().url().optional(),
  VITE_RELEASE: z.string().min(1).default('dev'),
  VITE_API_MOCKS: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});
export const env = EnvSchema.parse(import.meta.env);
export const CLIENT_HEADER = `admin-web@${env.VITE_RELEASE}`;   // X-VP-Client (04 E.4)
```

### B.3 TypeScript configuration

```jsonc
// apps/admin-web/tsconfig.json
{
  "extends": "@vp/tsconfig/react.json",          // strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes … (07 §7)
  "compilerOptions": {
    "noEmit": true,
    "baseUrl": ".",
    "paths": { "@/*": ["./src/*"] },
    "types": ["vite/client", "vitest/globals", "@testing-library/jest-dom"]
  },
  "include": ["src", "test", "e2e", "vite.config.ts", "vitest.config.ts", "playwright.config.ts", "scripts"]
}
```

`src/vite-env.d.ts` declares `ImportMetaEnv` for the four `VITE_` variables and `declare const __DEV_MOCKS__: boolean`. CSS Modules are typed via `*.module.css` declaration (`{ readonly [k: string]: string }`). Because `exactOptionalPropertyTypes` is on, ‡ fields are read as `field?: number` and must be narrowed with `!== undefined` before use (never `!`).

### B.4 Component architecture

```text
Route page (routes/XPage.tsx)        ← reads URL state, composes sections, owns page-level overlays
  └── Feature containers (components/) ← call query/mutation hooks, map DTO → view model, handle toasts
        └── Presentational components  ← props in, events out; no hooks except local UI state
              └── Admin primitives (shared/ui) ← tokens only; no data knowledge
```

| Rule | Detail |
|---|---|
| Containers | Only containers call `useXQuery`/`useXMutation`. A presentational component never imports from `api/`. Containers are thin: data → view model (via `model/`) → presentational. |
| No fetch in components | Components never call `fetch`/`apiRequest` directly (11 §3). |
| View models | Formatting (₹, qty, dates, labels, masking) happens in `model/` mappers using `@vp/domain` and `shared/lib/labels.ts`, so presentational components receive strings and flags. |
| Size | ≤ ~200 lines per component (11 §4); one exported component per file. |
| Overlays | Drawers and modals are rendered by the page (or by the feature index that owns them, e.g. `EmployeeDrawer`) and driven by URL search params ([B.5](#b5-routing)); `PinOnceDialog`, `ConfirmDialog` and `Toast` are app-level services exposed by hooks (`usePinOnce()`, `useConfirm()`, `useToast()`). |
| Cross-feature reuse | Only through `index.ts`: `employees` exports `EmployeeDrawer`, `PayAdvanceModal`; `invoices` exports `toReceiptModel`; `shell` exports nothing to features. |

### B.5 Routing

**Router:** React Router data router via `createBrowserRouter` (ADR-008), one route per sidebar page, `lazy` route modules for code splitting. **Data loading policy [Decision]:** route `loader`s are **not** used for data. All server data goes through TanStack Query hooks inside components so that (a) SSE invalidation, retries and caching have one path, (b) drawers/tabs that change only search params do not re-run loaders, (c) Manager/Owner variants come from the same cached `me`. Routes use `lazy()` for code only; pages render skeletons while queries load.

```ts
// apps/admin-web/src/app/routes.tsx (abridged)
export const router = createBrowserRouter([
  { path: '/login', lazy: () => import('@/features/auth/routes/LoginPage').then(asRoute) },
  {
    element: <RequireAuth><AppShell /></RequireAuth>,
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', lazy: () => import('@/features/dashboard/routes/DashboardPage').then(asRoute) },
      { path: 'prices',    lazy: () => import('@/features/prices/routes/PricesPage').then(asRoute) },
      // … one entry per row of the table below, each with errorElement: <RouteErrorBoundary />
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
```

**Route table** (every URL; titles = nav labels [Confirmed]; search params validated by a per-page Zod schema in `url-state.ts` — invalid values fall back to defaults and are removed with `replace`):

| # | Path | Lazy module | Header title / nav item | Search params (default) | Overlays addressed by URL |
|---|---|---|---|---|---|
| 0 | `/login` | `auth/routes/LoginPage` | — (no shell) | `returnTo` (path+search, must start with `/` and not `//`) | — |
| — | `/` | redirect → `/dashboard` | — | — | — |
| 1 | `/dashboard` | `dashboard/routes/DashboardPage` | "Dashboard" | `range=today\|last_7_days\|this_month` (`today`) | — |
| 2 | `/prices` | `prices/routes/PricesPage` | "Prices & stock" | `cat=<categoryId>` (all), `q` | `review=1` (review modal; only valid when drafts exist) |
| 3 | `/products` | `products/routes/ProductsPage` | "Products" | `filter=all\|out_of_stock\|not_tracked` (`all`), `q` | `drawer=<id>\|new` (product form), `drawer=margins&mcat=<categoryId>` (margins drawer) |
| 4 | `/stock` | `stock/routes/StockPage` | "Stock & wastage" | `tab=overview\|wastage\|mismatches` (`overview`) | `add=<productId>` (Add stock modal) |
| 5 | `/customers` | `customers/routes/CustomersPage` | "Customers" | `filter=all\|udhaar` (`all`), `q` | `customer=<id>` (drawer) |
| 6 | `/invoices` | `invoices/routes/InvoicesPage` | "Invoices" | `type=all\|counter\|edited` (`all`), `q`, `paper=80\|58` (`80`) | `bill=<billNo>` (selected bill in the preview) |
| 7 | `/payments` | `payments/routes/PaymentsPage` | "Payments & day close" | — (today's business date) | `reopen=1` (owner reopen dialog) |
| 8 | `/reports` | `reports/routes/ReportsHubPage` | "Reports" | — | — |
| 8a | `/reports/daily-sales` | `reports/routes/DailySalesReportPage` | "Reports" | `range=today\|last_7_days\|this_month` (`last_7_days`) | — |
| 8b | `/reports/payment-modes` | `reports/routes/PaymentModesReportPage` | "Reports" | as 8a | — |
| 8c | `/reports/wastage` | `reports/routes/WastageReportPage` | "Reports" | as 8a | — |
| 9 | `/employees` | `employees/routes/EmployeesPage` | "Employees & salary" | `status=all\|paid\|partial\|pending` (`all`), `q` | `employee=<EMP-code>` (drawer), `add=1` (Add employee), `advance=new\|<EMP-code>` (Pay advance) |
| 10 | `/expenses` | `expenses/routes/ExpensesPage` | "Expenses & advances" | `tab=overview\|list\|advances` (`overview`); list: `month=YYYY-MM\|all` (current), `category=<id>`, `status=paid\|unpaid`, `q` | `expense=new\|<EXP-code>`, `pay=<EXP-code>` (pay mode), `employee=<EMP-code>` (employee drawer over this page), `advance=new` |
| 11 | `/terminals` | `pos-admin/routes/CashiersPosPage` | "Cashiers & POS" | `tab=live\|cashiers\|history` (`live`); history: `cashier=<CSH-code>`, `terminal=<POS-code>`, `status=completed\|edited\|voided` | `addTerminal=1`, `editTerminal=<POS-code>`, `pair=<POS-code>`, `createCashier=1` |
| 12 | `/staff` | `staff/routes/StaffRolesPage` | "Staff & roles" | — | `addManager=1` |
| 13 | `/settings` | `settings/routes/SettingsPage` | "Settings" | — | `approvalPin=1` (Change approval PIN modal) |
| — | `*` | `app/NotFoundPage` | — | — | — |

Search-param conventions:

| Rule | Detail |
|---|---|
| Filters/tabs | Always in the URL (shareable, back button works). Changing a filter uses `setSearchParams(…, { replace: true })`; opening a drawer/modal **pushes** a history entry so Back closes it. |
| Free text | `q` is debounced 250 ms before it reaches the URL and the query key. |
| Defaults | Default values are omitted from the URL (`/dashboard`, not `/dashboard?range=today`). |
| Navigation side effects | Leaving a page closes its overlays (they live in its URL). **Exception:** Prices cost drafts survive navigation ([B.7](#b7-state-management-strategy), D3). |
| Deep links from other pages | Built with typed helpers exported by each feature `index.ts`, e.g. `invoicesUrl({ bill })`, `stockUrl({ tab: 'mismatches' })`, `expensesUrl({ tab: 'list' })`, `employeesUrl({ employee: 'EMP-003' })`. |
| Unknown entity in URL | e.g. `?drawer=999` → the drawer shows `NotFound` state "This product was removed from the list." ([Decision], reuses `PRODUCT_ARCHIVED` copy) or the generic "Not found." for other entities, with a Close button. |

```mermaid
flowchart LR
    L["/login"] -->|"200 login"| D["/dashboard"]
    subgraph Shell["AppShell (RequireAuth)"]
      D --- P["/prices"] --- PR["/products"] --- S["/stock"] --- C["/customers"]
      C --- I["/invoices"] --- PY["/payments"] --- R["/reports"] --- E["/employees"]
      E --- X["/expenses"] --- T["/terminals"] --- ST["/staff"] --- SE["/settings"]
      R --> R1["/reports/daily-sales"]
      R --> R2["/reports/payment-modes"]
      R --> R3["/reports/wastage"]
    end
    T -.->|"history row"| I
    D -.->|"strip / attention links"| C
    D -.-> X
    D -.-> S
    X -.->|"?employee="| E
    Shell -->|"401"| L
```

### B.6 Layout and navigation

**App shell** = CSS grid `grid-template-columns: 248px minmax(0, 1fr)`, `height: 100vh`, `background: var(--bg)`, `overflow: hidden` [Confirmed ADM L48]. Main column = 64 px top bar + scrollable `<main>` (`overflow-y: auto`, `.vp-thin` scrollbar). Each page wrapper animates `vpPage` (translateY 8 px → 0 + fade, 200 ms decelerate) on route change.

**Sidebar** (`<nav aria-label="Main">`, white, right hairline):

| Element | Spec |
|---|---|
| Logo row | 64 px tall, padding `0 22px`, bottom hairline; `<Logo variant="color" size={24} tagline={false}/>` linking to `/dashboard` (aria-label "Veggie Point — Dashboard") |
| Overline | "Menu" rendered uppercase via CSS (`600 11px/1.3`, tracking .06em, `--ink-3`), padding `0 12px 8px` |
| List | padding `16px 12px`, gap 4, `overflow-y: auto` |
| Item | `NavLink` 44 px tall, gap 12, padding `0 12px 0 16px`, margin-left 8, radius 999, icon 20 px, `500 14px` (`--ink-2`); hover `--surface-2` (150 ms); active `--leaf-50` bg, `--primary` fg, weight 600, `aria-current="page"` |
| Sliding indicator | One absolutely positioned 3×44 bar, radius `0 3px 3px 0`, `--primary`, `transform: translateY(index × 46px)`, `transition: transform 180ms var(--ease-standard)`; hidden (opacity 0) when the route is not a nav page (e.g. 404); no transition under reduced motion |
| Badge | Not rendered (only wired for `orders`, absent in v3 [Confirmed]) |
| Footer user row | padding 16, top hairline; 36 px Avatar (initials of `me.user.name`, `--leaf-100`/`--primary`, `700 13px` Jakarta), name `600 14px`, role label `500 12px --ink-3` = "Owner" / "Manager"; when the Owner previews: "Owner · viewing as Manager" [Decision]. The whole row is a button (`aria-haspopup="menu"`) opening the **user menu** |

**Nav items in order** [Confirmed] (path → label → icon from `@vp/ui-tokens/icons`): `/dashboard` "Dashboard" (dashboard) · `/prices` "Prices & stock" (tag) · `/products` "Products" (packet) · `/stock` "Stock & wastage" (crate) · `/customers` "Customers" (users) · `/invoices` "Invoices" (receipt) · `/payments` "Payments & day close" (cash) · `/reports` "Reports" (chart) · `/employees` "Employees & salary" (wallet) · `/expenses` "Expenses & advances" (ledger) · `/terminals` "Cashiers & POS" (monitor) · `/staff` "Staff & roles" (user) · `/settings` "Settings" (sliders). All 13 items are shown to both roles [Confirmed: no role filtering]; a page the user may not open renders the **LockCard** ([B.13](#b13-authorization-integration)).

**User menu [Decision — D1, 02 §6.1]:** Popover (radius 20, `--shadow-float`, 220 ms `vpPage`) anchored above the footer row, `role="menu"`:

| Item | Shown when | Action |
|---|---|---|
| "Back to owner view" | Owner is previewing as Manager | Clears the preview store; toast "Viewing as Owner" [Decision, mirrors "Viewing as {role}"] |
| "Sign out" | always | `POST /auth/logout` → clear query cache, stop SSE, clear price drafts and preview role → `/login` with notice "You signed out." [Decision]. No confirmation (own session, instantly reversible by signing in). |

Keyboard: Enter/Space opens, arrow keys move, Esc closes and returns focus to the footer row.

**Top bar** (`<header>`, 64 px, white, bottom hairline, padding `0 28px`, gap 16):

| Element | Spec |
|---|---|
| Page title | `<h1>` = nav label of the current route, `700 20px/1 Jakarta`; also sets `document.title` = "{title} · Veggie Point Admin" [Decision] |
| Search pill | **Placeholder in v3 → shown disabled [Decision, D2, F4]:** same visuals (flex 1, max-width 420, 40 px, radius 999, `--surface-2`, search icon 18 px, placeholder "Search bills, products, customers", kbd chip "Ctrl K") at reduced emphasis (`--ink-4` text), `aria-disabled="true"`, `tabindex="-1"`, `title="Search comes in a later version"` [Decision]. No Ctrl K listener. |
| Spacer | flex 1 |
| Bell | 40 px round IconButton on `--surface-2`, `aria-label="Notifications"` [Confirmed], `aria-expanded`; unseen dot 9 px `--accent` with a 2 px `--surface-2` ring |

**Activity panel** (bell dropdown): absolute `right: 0; top: 48px; width: 340px; max-height: 380px`, radius 20, `--shadow-float`, `vpPage` 200 ms; title "Activity" [Confirmed]; rows from `GET /activity?limit=12` (all types) — icon by `activityType` (`sale` receipt, `price` tag, `expense` ledger, `staff` wallet, `pos` monitor, `edit`/`stock` info [Confirmed]), text `400 13px/1.4 --ink-2`, relative time `500 12px --ink-4`. Empty: "No activity yet today." [Confirmed]. Opening the panel marks everything seen (stores the newest `seq`). **[Decision]** The panel closes on outside click, Esc, or route change (prototype did not close on outside click). The unseen dot shows when the newest `seq` in the activity query > the stored seen `seq` (`localStorage` key `vp-admin:bell-seen:{userId}` — a UI preference allowed by 11 §4).

### B.7 State management strategy

| State | Where it lives | Why |
|---|---|---|
| Server data (everything from the API) | TanStack Query cache only (11 §4) | Caching, invalidation by SSE, retries |
| Session (`me`: user, role, permissions, session expiry) | Query `['auth','me']` (staleTime ∞) | One source; refetched after 403 and on sign-in |
| Filters, tabs, selected rows, open drawers/modals | URL search params ([B.5](#b5-routing)) | Shareable, Back works, survives reload |
| Form state | React Hook Form inside the form component | Local, discarded on close |
| Prices cost drafts `{ [productId]: string }` | **Zustand** `usePriceDraftsStore` (`features/prices/model/price-drafts-store.ts`) | Cross-page: drafts must survive "Edit margins" → Products and back (D3, prototype keeps them) — the only cross-page data besides preview role. Memory only (not persisted); cleared on save, "Discard" and sign-out. A `beforeunload` prompt is registered while drafts exist [Decision]. |
| "Viewing as" preview role | **Zustand** `usePreviewRoleStore` (`shared/permissions`) — `'owner' \| 'manager'` | Cross-page (02 §7.1, ADR-008 example); memory only, resets on reload (as prototype) |
| Overlay services (toast queue, confirm, PIN-once) | React context in `providers.tsx` | App-wide UI services, not data |
| Bell seen marker | `localStorage` (`vp-admin:bell-seen:{userId}`) | Per-user UI preference |
| SSE connection status, last event id | `SseProvider` context + module variable | Drives the "● Live" indicator and polling fallback |
| Day-close denomination counts, UPI ticks, receive-payment amount, budget edit values | Component state | Page-local and not persisted (UPI ticks per AB-OQ-23) |
| PINs and pairing codes returned by the API | Component state of the dialog only; mutation `gcTime: 0`; never in the query cache, URL, storage or logs | 04 E.6 |

Derived values (counts, totals of the drawer, difference, chip counts from `summary`) are computed during render, never stored.

### B.8 Server state (TanStack Query) and SSE

#### B.8.1 Query client defaults

```ts
// apps/admin-web/src/app/query-client.ts
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      retry: (count, err) => isRetryable(err) && count < 2,          // GET only, never 4xx (§B.10)
      retryDelay: (attempt) => [500, 1500][attempt] ?? 1500 + Math.random() * 250,
      placeholderData: keepPreviousData,                              // filters/search keep rows visible
      throwOnError: false,
    },
    mutations: { retry: false },
  },
  queryCache: new QueryCache({ onError: handleGlobalQueryError }),    // 401 → login, etc. (§B.11)
  mutationCache: new MutationCache({ onError: handleGlobalMutationError }),
});
```

#### B.8.2 Query key factories and staleTime

Every feature exports a key factory from `api/keys.ts`; keys are arrays starting with a resource prefix so that prefix invalidation works. Filters objects contain only defined values (stable keys).

```ts
// apps/admin-web/src/features/products/api/keys.ts
export const productKeys = {
  all: ['products'] as const,
  lists: () => [...productKeys.all, 'list'] as const,
  list: (f: { filter: ProductFilter; q?: string }) => [...productKeys.lists(), f] as const,
  detail: (id: number) => [...productKeys.all, 'detail', id] as const,
};
```

| Prefix / key | Endpoint(s) | staleTime | Notes |
|---|---|---|---|
| `['auth','me']` | #3 | ∞ | refetch after 403, sign-in |
| `['dashboard','summary',range]` | #4 | 30 s | SSE-driven; refetch on focus |
| `['dashboard','attention']` | #5 | 30 s | |
| `['dashboard','top-products',date]` / `['dashboard','sales-by-hour',date]` | #6 / #7 | 30 s | `date` = today's business date |
| `['dashboard','money-flow',range]` | #8 | 60 s | |
| `['prices','list',{categoryId,q}]` | #9 | 60 s | |
| `['prices','preview',draftsHash]` | #10 | 0 (always fresh) | Manager live preview + review modal |
| `['categories']` | #13 | ∞ | fixed 7 (OD-17) |
| `['products','list',f]` / `['products','detail',id]` | #14 / #15 | 60 s | |
| `['stock','overview']` / `['stock','wastage',date]` / `['stock','mismatches']` | #20 / #23 / #24 | 30 s | |
| `['customers','list',f]` / `['customers','detail',id]` / `['customers','ledger',id]` / `['customers','bills',id]` | #26–#29 | 30 s | `list`, `bills` are infinite |
| `['bills','list',f]` / `['bills','detail',billNo]` | #31 / #32 | 30 s / 5 min | infinite list; detail invalidated by `bill.edited` |
| `['payments','summary',date]` / `['payments','upi',date]` | #34 / #35 | 30 s | |
| `['day-close',date]` | #36 | 30 s | |
| `['reports',kind,{from,to}]` | #39–#41 | 60 s | |
| `['employees','list',f]` / `['employees','detail',code]` | #42 / #43 | 30 s | |
| `['pay-periods']` | #48 | 5 min | |
| `['advances','history']` / `['advances','running']` / `['advances','options']` | #51 / #52 / #53 | 30 s | history infinite |
| `['expense-categories']` | #54 | ∞ | |
| `['expenses','overview',month]` / `['expenses','list',f]` / `['expenses','detail',code]` | #55 / #56 / #59 | 30 s | list infinite |
| `['expense-budgets']` | #66 | 5 min | |
| `['terminals']` | #68 | 15 s | `refetchInterval: 30 s` **only while SSE is disconnected** [Decision] |
| `['cashiers']` | #77 | 15 s | same fallback polling |
| `['staff','overview']` / `['permissions','matrix']` | #82 / #83 | 30 s / ∞ | |
| `['settings']` | #87 | 5 min | ETag/`version` for If-Match |
| `['activity',{types,limit}]` | #90 | 15 s | bell (`limit 12`) and live feed (`types=sale,edit,pos&limit=8`) |

#### B.8.3 Invalidation after each mutation

Mutations update the cache with the response where the response is the full resource (`setQueryData`) and then invalidate the listed prefixes. The SSE event that the same change emits will invalidate again; the coalescer ([B.8.4](#b84-sse--query-invalidation-map)) makes that harmless.

| Mutation (endpoint) | setQueryData | Invalidate |
|---|---|---|
| login #1 / logout #2 | `['auth','me']` (login) | logout: `queryClient.clear()` |
| daily costs save #11 | — | `['prices']`, `['products']`, `['dashboard']` |
| availability #12 | patch row in `['prices','list',*]` | `['products','lists']` |
| product create #16 / patch #17 / archive #18 | `['products','detail',id]` | `['products']`, `['prices']`, `['stock']` (stock/tracking), `['dashboard']` |
| margin updates #19 | — | `['products']`, `['prices']`, `['dashboard','summary']` |
| stock receipt #21 / wastage #22 / count #25 | — | `['stock']`, `['products','lists']`, `['prices','list']`, `['dashboard']`, `['reports','wastage']` (#22) |
| udhaar receipt #30 | `['customers','detail',id]` due | `['customers']`, `['payments']`, `['day-close']`, `['dashboard','summary']` |
| reprint #33 | `['bills','detail',billNo]` `reprintCount` | — |
| day close #37 / reopen #38 | `['day-close',date]` | `['dashboard','attention']` |
| employee add #44 / patch #45 | `['employees','detail',code]` | `['employees']`, `['cashiers']`, `['terminals']`, `['staff','overview']`, `['advances','options']` |
| payment #46 / advance #50 / EMI #47 | — | `['employees']`, `['advances']`, `['expenses']`, `['dashboard']` |
| open pay month #49 | — | `['pay-periods']`, `['employees']`, `['advances']`, `['dashboard']` |
| expense create #60 / patch #61 / mark paid #62 / delete #63 | `['expenses','detail',code]` (not delete) | `['expenses']`, `['dashboard']` |
| budgets #67 | `['expense-budgets']` | `['expenses','overview']` |
| terminal create #69 / patch #70 / assign #71 / lock #72 / unlock #73 / sign-out #74 / unpair #76 | patch row in `['terminals']` | `['terminals']`, `['cashiers']`, `['staff','overview']`, `['activity']` |
| pairing code #75 | — (code kept in dialog state) | `['terminals']` |
| cashier create #78 / enable #79 / disable #80 / PIN reset #81 | patch row in `['cashiers']` | `['cashiers']`, `['terminals']`, `['employees','lists']`, `['staff','overview']` |
| admin user create #84 / PIN reset #85 / deactivate #86 | — | `['staff','overview']` |
| settings #88 / approval PIN #89 | `['settings']` (#88) | `['payments','summary']` (UPI id) |

#### B.8.4 SSE → query invalidation map

The SSE client ([B.10.6](#b106-sse-client)) parses each message with `SseEnvelope` from `@vp/api-core`, ignores unknown types (13 §7), and calls `invalidateForEvent(envelope)`. Invalidations are **coalesced**: keys requested within a 300 ms window are deduplicated and invalidated once (a burst of counter bills triggers one refetch per key) [Decision]. Only **active** queries refetch; inactive ones are marked stale.

| Event (payload) | Invalidate (prefixes) | Extra UI behaviour |
|---|---|---|
| `product.updated` `{productIds, fields}` | `['prices','list']`, `['products','lists']`, `['products','detail',id]` for each id, `['dashboard','summary']`, `['dashboard','attention']`; if `fields` ∩ {`stock_tracking`,`created`,`archived`} → `['stock']` | If the open product drawer's id is in `productIds` and the form is dirty → Notice "Updated elsewhere. Showing the latest." on next save (412 path) — no silent overwrite |
| `stock.changed` `{productIds, reason}` | `['stock']`, `['products','lists']`, `['prices','list']`, `['dashboard','summary']`, `['dashboard','attention']`; `reason='wastage'` → `['reports','wastage']` | |
| `customer.updated` `{customerId, change}` | `['customers','lists']`, `['customers','detail',customerId]`, `['customers','ledger',customerId]`, `['customers','bills',customerId]`, `['dashboard','summary']`; `change='udhaar_payment'` → `['payments']`, `['day-close']` | |
| `cashier.updated` `{cashierCode, change}` | `['cashiers']`, `['terminals']`, `['staff','overview']`, `['employees','lists']` | |
| `terminal.updated` `{terminalCode, changes[], assignedCashierCode, locked}` | `['terminals']`, `['cashiers']`, `['staff','overview']` | |
| `terminal_session.changed` | `['terminals']`, `['cashiers']`, `['staff','overview']` | |
| `terminal.heartbeat_lost` / `terminal.heartbeat_restored` `{terminalCode}` | `['terminals']` | Card status flips Offline / back |
| `terminal_device.paired` `{terminalCode, …}` | `['terminals']` | If the Pair device dialog for that terminal is open → success state ([C.15](#c15-cashiers--pos)) |
| `settings.updated` `{fields}` | `['settings']`; `upiId` ∈ fields → `['payments','summary']` | |
| `bill.completed` / `bill.edited` | `['dashboard']`, `['bills','list']`, `['terminals']`, `['cashiers']`, `['payments']`, `['day-close']`, `['reports']`, `['customers','lists']`; `bill.edited` also `['bills','detail',entity.id]` | Dashboard "Sales" KPI counts up and flashes when its value changes ([C.5](#c5-dashboard)) |
| `bill.customer_set` | `['bills','list']`, `['bills','detail',entity.id]`, `['customers','lists']` | |
| `expense.changed` `{expenseCode, change}` | `['expenses']`, `['dashboard']`; `change='budgets'` → `['expense-budgets']` | |
| `staff.changed` `{employeeCode?, change}` | `['employees']`, `['advances']`, `['expenses']`, `['dashboard']`; `change='pay_period_opened'` → `['pay-periods']` | |
| `day_close.changed` `{businessDate, status}` | `['day-close',businessDate]`, `['dashboard','attention']` | |
| `resync.required` | `queryClient.invalidateQueries()` (everything active) | — |
| every event (cheap; covers every activity row) | `['activity']` | Bell unseen dot recomputed |

```mermaid
flowchart LR
    ABE["Admin BE SseHub"] -->|"id: seq / event: type / data: envelope"| C["sse-client.ts<br/>(fetch stream, Last-Event-ID)"]
    C -->|"SseEnvelope.parse"| M{"known type?"}
    M -- "no" --> IG["ignore (13 §7)"]
    M -- "resync.required" --> ALL["invalidateQueries() all"]
    M -- "yes" --> MAP["sse-invalidation.ts<br/>type → key prefixes"]
    MAP --> CO["coalesce 300 ms"]
    CO --> QC["queryClient.invalidateQueries(prefix)"]
    QC -->|"active queries refetch"| API["GET /api/admin/v1/…"]
    API --> UI["components re-render<br/>(count-up / flash on KPI change)"]
    C -->|"status"| ST["SseProvider: live / reconnecting"]
    ST -->|"disconnected"| POLL["terminals + cashiers poll 30 s"]
```

### B.9 Forms

| Rule | Detail |
|---|---|
| Library | React Hook Form + `@hookform/resolvers/zod` (ADR-008). Exception: the login card (controlled inputs + Zod) to keep RHF out of the shell bundle. |
| Schemas | Each form has an **input-shaped** schema in `features/<f>/schemas/` (strings for money/qty fields, as typed) whose messages are the exact product copy, declared in the **design's validation order** so the first failing rule equals the design's message. A `toRequest()` mapper converts to the contract request type (paise/milli via `@vp/domain` parsing) and the result is checked with the contract's request schema before sending. |
| Money input | `MoneyField` accepts `^\d+(\.\d{0,2})?$` (Indian grouping stripped on paste); converted with the `@vp/domain` rupee→paise parser (Appendix Z Z-3). Quantity input: kg with ≤ 3 decimals for `kg`/`g` products, integers for counted units; converted to milli-units. |
| Error display timing **[Decision — resolves D13]** | One rule for every form: errors are **not shown until the first submit attempt**; after that the form re-validates on every change (`mode: 'onSubmit'`, `reValidateMode: 'onChange'`). The **first failing rule** is shown as the form's error line (red `500 13px` with xCircle, `vpFade 150ms`) above the footer buttons — as the design does — and the field gets `aria-invalid` + `aria-describedby`. This replaces the product form's "errors immediately" behaviour (a blank "New product" form no longer opens with "Add a name."). |
| Disabled primary button | Used only where the design gates an **incomplete** step, not to show errors: "Save wastage" until a quantity is typed, "Approve day close" until difference = 0 or a reason is picked, "Save margins" until something changed and no margin is blank, "Save product" after the first submit while an error is shown (design grey `--ink-4`). Elsewhere the primary button stays enabled and submitting shows the error. |
| Server validation | On `VALIDATION_FAILED`, each `details.fieldErrors[path]` is mapped with `setError` to the field whose contract path matches (`body.` prefix stripped; e.g. `costPaise` → field `cost`, mapping table per form); the first one also becomes the form error line. Unknown paths and `headers.if-match` → toast with the message. Business codes listed per form ([D.4](#d4-error-mapping)) map to a field or the error line with the server `message`. |
| Submit | Primary button shows the loading state (width-locked spinner) while pending; double submit is impossible (disabled while pending); Idempotency-Key per [B.10.3](#b103-idempotency-key-per-user-action). |
| Dirty state | Closing a drawer/modal with unsaved changes closes without prompt (design behaviour) **except** the Product drawer, Employee edit form and Settings, which ask "Discard changes?" ([C.18.2](#c182-confirmation-policy-d4)). |
| Field labels | `500 12px/1.35 --ink-3` above the input; inputs 44 px, radius 14, `--surface-2`, 1.5 px transparent border; changed = `--leaf` border; error = `--danger` border. |

### B.10 API client

#### B.10.1 `apiRequest`

```ts
// apps/admin-web/src/shared/api/client.ts (shape; implementation detail free)
interface RequestOptions<Body> {
  params?: Record<string, string | number>;        // path params
  query?: Record<string, string | number | boolean | readonly string[] | undefined>;
  body?: Body;
  idempotencyKey?: string;                          // required by descriptors marked Idem
  ifMatch?: number;                                 // resource `version` → If-Match: "<version>"
  signal?: AbortSignal;                             // TanStack Query passes its signal
}
export async function apiRequest<D extends EndpointDescriptor>(
  descriptor: D, opts: RequestOptions<RequestBody<D>>,
): Promise<ResponseOf<D>>;
```

| Behaviour | Rule |
|---|---|
| URL | `env.VITE_API_BASE` + descriptor path with encoded params; query built with repeated keys for arrays (`status=edited&status=voided`, 13 §4); `undefined` dropped |
| Credentials | `credentials: 'same-origin'` (cookie `vp_admin_sid`); never an `Authorization` header |
| Headers | `Accept: application/json`; `X-Request-Id: crypto.randomUUID()` on **every** request; `X-VP-Client: admin-web@<VITE_RELEASE>` on every `POST/PUT/PATCH/DELETE` (04 E.4); `Content-Type: application/json` when a JSON body exists; `Idempotency-Key` when given; `If-Match: "<version>"` when given |
| Response parse | `204` → `undefined`; JSON parsed with the descriptor's response schema for that status (Zod `parse`; a mismatch is reported to GlitchTip with route + requestId and surfaces as `ApiError{ code: 'CONTRACT_MISMATCH' }` → generic error toast) |
| Errors | Non-2xx → body parsed with `ErrorEnvelope` → `throw new ApiError({ status, code, message, requestId, details })`; unparsable body → `ApiError{ code: 'INTERNAL', message: 'Something went wrong. Try again.' }`; `fetch` rejection (offline/DNS) → `ApiError{ code: 'NETWORK', message: 'No connection. Check the internet and try again.' }` [Decision copy]; `AbortError` → rethrown as-is (not an error state) |
| Never | throw raw `Response`; log bodies; include PINs in breadcrumbs |

#### B.10.2 Retry policy

| Request | Automatic retry |
|---|---|
| `GET` (queries) | Up to **2 retries** with backoff 500 ms, 1,500 ms (+0–250 ms jitter) — only for `NETWORK`, `INTERNAL`/5xx (`status ≥ 500`). **Never** on any 4xx (incl. 401, 403, 404, 409, 412, 422, 423, 429). |
| Mutations | **No automatic retry.** The error toast/inline message offers the user to try again; a manual retry of the **same action** reuses the same Idempotency-Key (§B.10.3). |
| `429 RATE_LIMITED` | No retry; toast "Too many requests. Try again in {n} s." [Decision] using `Retry-After`. |

#### B.10.3 Idempotency-Key per user action

`useIdempotencyKey()` returns `{ key, reset }`. The key is created (`crypto.randomUUID()`) when the user starts the action (first submit of a form/modal), reused for every retry of that submission (including after a network error or a 5xx), and reset **only** after success or when the request body changes (hash of the serialised body) — so a changed form is a new action, while pressing the button again after "No connection" replays safely. Used by every endpoint marked **Idem** in 04: #21, #22, #25, #30, #37, #46, #50, #60, #62. Endpoints returning PINs are never Idem (04 E.6).

#### B.10.4 If-Match from resource `version`

Mutations on resources with `version` (#17 product, #45 employee, #61/#62/#63 expense, #70 terminal, #88 settings) send `ifMatch: resource.version` taken from the **query data the form was opened with** (not the latest cache), so a concurrent change yields `412` instead of a silent overwrite. On `412 PRECONDITION_FAILED`: `setQueryData(detailKey, details.current)`, invalidate lists, toast "Updated elsewhere. Showing the latest." [Confirmed copy in 04], and reset the form to the current values (drawer stays open). Missing `If-Match` (`400`, `fieldErrors["headers.if-match"]`) is a bug → toast "Refresh and try again."

#### B.10.5 Cancellation

Queries pass TanStack Query's `signal` to `fetch`, so leaving a page or changing a filter aborts in-flight GETs. Search inputs are debounced (250 ms) and the previous request is aborted by the key change. Mutations are not aborted on unmount (the server may already have committed); their result still updates the cache.

#### B.10.6 SSE client

| Aspect | Rule |
|---|---|
| Transport | `fetch(`${VITE_API_BASE}/events/stream`, { credentials: 'same-origin', headers: { Accept: 'text/event-stream', 'Last-Event-ID': lastId } })` with a streaming text decoder and a minimal SSE parser (`id:`, `event:`, `data:`, comment lines). Native `EventSource` is not used because it hides `: ping` comments (needed for dead-stream detection) and cannot set headers on reconnect. No library. [Decision] |
| Lifecycle | Started by `SseProvider` once `me` is loaded; stopped on sign-out/401. One stream per tab (server allows 5 per user). |
| Dead stream | No bytes (event or `: ping`) for 45 s (13 §7) → abort and reconnect. |
| Reconnect | Backoff 1 s, 2 s, 5 s, 10 s, then every 30 s (+ jitter); resets after a successful message. Sends the last processed `seq` as `Last-Event-ID`; the server replays the gap or sends `resync.required`. |
| 401 | Global auth handler → login (same as any 401). |
| Status | `'live' | 'reconnecting'` exposed to the UI ("● Live" in Live counter activity) and to the polling fallback (terminals, cashiers). After a reconnect the client also invalidates `['terminals']` and `['dashboard']` [Decision] (cheap safety net). |
| Parsing | `SseEnvelope.parse`; payload validated with the per-type schema; invalid payloads are dropped and reported to GlitchTip (no PII). |

### B.11 Error handling

| Layer | Behaviour |
|---|---|
| Global query/mutation error handler | `UNAUTHENTICATED` (401) → `queryClient.clear()`, stop SSE, navigate to `/login?returnTo=<current path+search>` with notice "Your session ended. Sign in again." [Decision]. `FORBIDDEN` (403) → toast "You don't have access to this." [Confirmed 13 §5.1] (lock icon) and refetch `['auth','me']` (permissions may have changed). `PRECONDITION_FAILED` (412) → §B.10.4. `INTERNAL`/5xx/`NETWORK`/`CONTRACT_MISMATCH` on a **mutation** → error toast "Something went wrong. Try again." + details line "Ref {first 8 chars of requestId}" (stays 6 s, `role="alert"`). |
| Query errors in a view | The view shows its **ErrorState** (icon, "Couldn't load this.", "Try again" button calling `refetch`, details "Ref {requestId}") [Decision copy] instead of a toast; stale data, if present, stays visible with a Notice "Showing saved data. Couldn't refresh." [Decision]. |
| Business codes | Handled by the calling form/component per [D.4](#d4-error-mapping) (inline or toast with server `message`) and marked handled so the global handler does not toast twice (`meta: { handledCodes: [...] }` on the mutation). |
| Route error boundary | `errorElement: <RouteErrorBoundary/>` on every route: captures to GlitchTip (`@sentry/react`, tag `route`), shows a Card "Something went wrong on this page." + "Reload" (reloads the route) + "Go to Dashboard" [Decision copy]; the shell (sidebar/top bar) stays usable. |
| Chunk load failure | A failed `lazy()` import (new deploy) → boundary detects `ChunkLoadError`/`TypeError: Failed to fetch dynamically imported module` and shows "A new version is available." + "Reload" [Decision]. |
| GlitchTip | `@sentry/react` with `VITE_GLITCHTIP_DSN`, `release = VITE_RELEASE`, tracing off (ADR-012), `sendDefaultPii: false`; `beforeSend` scrubs `pin`, `newPin`, `currentPin`, `code` of pairing responses, mobile numbers (keep last 5), query strings `q`; 4xx business errors are **not** sent; 5xx/contract mismatches/boundary errors are, with `requestId` tag. |
| Never shown | Stack traces, SQL/constraint names, raw JSON, internal ids other than document codes (11 §6). |

### B.12 Authentication integration

```mermaid
sequenceDiagram
    participant U as User
    participant FE as admin-web
    participant API as admin-api
    U->>FE: open /payments (no session)
    FE->>API: GET /auth/me
    API-->>FE: 401 UNAUTHENTICATED
    FE->>FE: navigate /login?returnTo=/payments
    U->>FE: mobile + 6-digit PIN, "Sign in"
    FE->>API: POST /auth/login + X-VP-Client + X-Request-Id
    alt 200
        API-->>FE: {user, permissions, session} + Set-Cookie vp_admin_sid
        FE->>FE: setQueryData me, then intro logo 600 ms
        FE->>FE: navigate returnTo (or /dashboard), start SSE
    else 401 INVALID_CREDENTIALS
        API-->>FE: "Wrong mobile number or PIN. Try again."
        FE->>FE: clear PIN boxes, focus first box, show message
    else 423 LOCKED
        API-->>FE: "Too many tries. Wait 15 minutes and try again." {until}
        FE->>FE: show message, disable Sign in until `until`
    end
    Note over FE,API: later: any 401 → clear cache, stop SSE, /login?returnTo=…
    U->>FE: user menu → "Sign out"
    FE->>API: POST /auth/logout → 204
    FE->>FE: clear cache, drafts, preview → /login ("You signed out.")
```

| Topic | Rule |
|---|---|
| Session check | `RequireAuth` runs `useMeQuery()`; while loading shows a full-screen splash (Logo short preloader 0.5 s per brand notes; static under reduced motion); on 401 redirects to `/login?returnTo=`. `/login` with a valid session redirects to `returnTo` or `/dashboard`. |
| Cookie | HttpOnly; the app never reads it. There is no token in JS. |
| Idle / absolute expiry | Enforced by the server (12 h idle / 7 d absolute, OD-04). The client does no timers; the next request after expiry returns 401 → login with "Your session ended. Sign in again." and `returnTo` (drafts are lost — acceptable; Prices drafts are memory-only). |
| Lockout | `423 LOCKED` shows the server message under the form; the button is disabled until `details.until` (shown as "Try again after {h:mm AM}" [Decision]). `429 RATE_LIMITED` → same treatment with `Retry-After`. |
| PIN length | 6 digits (OD-03) → **6 PIN boxes** instead of the design's 4 [Decision, deviation documented]. |
| Sign out | User menu "Sign out" ([B.6](#b6-layout-and-navigation)). Revoked sessions elsewhere (Manager PIN reset/deactivation) surface as 401 on the next request or SSE revalidation (04 B.9). |
| Cashiers | No cashier login (OD-02); the copy "Owner and manager accounts only." stays. |

### B.13 Authorization integration

| Mechanism | Rule |
|---|---|
| Source | `me.permissions: Permission[]` (keys of 02 §7.1). The FE never hard-codes role → permission tables, except the preview (below), which uses the server's matrix. |
| Effective permissions | `useEffectivePermissions()` = `me.permissions` normally; when the Owner previews as Manager = the Manager column of `GET /permissions/matrix` (#83, Owner-only, fetched when the preview starts). |
| `can(key)` / `<Can>` | `can('payroll:pay')`; `<Can permission="budgets:edit" fallback={null}>…</Can>`. Used to hide owner-only buttons, hide columns of actions, and pick masked rendering. |
| Masked fields (‡) | Render rule: `canSeeCost = can('finance:view_cost_profit') && value !== undefined`. Money ‡ → **"₹ ••••"**; product cost/margin cells → **lock icon** (`lock` 14 px, `--ink-4`, `aria-label="Hidden"`) [Confirmed]; salary account → "••••". Never derive a hidden value from others. |
| Page lock | A page whose permission is missing renders `LockCard` instead of its body (shell remains): 440 px card, 56 px `--amber-50` circle with lock icon (`--amber-text`), title "No access for this role" [Confirmed], body per page ([Decision]). In v1 only **Staff & roles** locks for the Manager (`staff:manage`): body "Only the owner can manage back-office staff and roles." |
| Read-only pages | Settings for the Manager: all inputs `readOnly`, GST control and buttons disabled, Notice (info) "Only the owner can change settings." [Decision]. |
| Server stays authoritative | If a hidden action is reached anyway (stale UI, preview), the server's 403 → toast "You don't have access to this." |
| "Viewing as" preview (Owner only, 02 §7.1) | Zustand `previewRole`. While `'manager'`: effective permissions = Manager set; ‡ values present in Owner responses are **masked client-side**; owner-only controls hide; sidebar footer shows "Owner · viewing as Manager"; Staff & roles stays reachable (it is where the switch lives) and the user menu offers "Back to owner view". Actions still run with the Owner's real session (preview is visual only; documented to the owner by the role note). Reset on reload and sign-out. Never sent to the server. OD-01 may remove it. |

Permission → UI element map (complete list; owner-only = not in the Manager set):

| Permission | Gates in the UI |
|---|---|
| `dashboard:view` | Dashboard page; bell/activity, Live counter activity feed |
| `finance:view_cost_profit` ‡ | Est. gross profit, "Salary still to pay" and "Stock value at cost" tiles, salary attention row; Prices "Last cost"/"Margin" columns and review cost column; Products cost/margin; Stock "Stock value at cost"; every Employees amount; wastage cost preview line (Manager sees fallback text) |
| `prices:enter_daily_cost` | Prices page (both roles) |
| `prices:toggle_availability` | Availability toggle |
| `products:edit_details` | Product drawer details fields + "Save product" |
| `products:edit_pricing` (owner) | "Add product", product pricing fields, "Delete product", "Update margins"/"Edit margins" open the drawer (else toast "Only the owner can change margins") |
| `stock:adjust` | "Add stock", wastage form, "Count & correct", product form "In stock" field |
| `customers:view` / `customers:receive_payment` | Customers page / "Receive payment" |
| `invoices:view` / `invoices:reprint` | Invoices page, Billing history tab / "Reprint" |
| `day_close:approve` | Payments page, "Approve day close" |
| `day_close:reopen` (owner) | "Reopen · owner only" |
| `reports:view` | Reports |
| `employees:view` | Employees page |
| `employees:manage` (owner) | "Add employee", drawer "Edit" |
| `payroll:pay` (owner) | Drawer pay button/form (salary, bonus), "Open next month" |
| `advances:pay` | "Pay advance" (page header, drawer) |
| `advances:change_emi` (owner) | EMI −/+ steppers |
| `expenses:view` / `expenses:write` / `expenses:export` | Expenses page / add, edit, mark paid, photo upload / "Export CSV" |
| `expenses:delete` (owner) | "Delete" in expense form |
| `budgets:edit` (owner) | "Edit budgets" |
| `pos_admin:manage` | Cashiers & POS page and every control on it |
| `staff:manage` (owner) | Staff & roles page (else LockCard), "Add staff" |
| `settings:edit` (owner) | Settings editing (else read-only) |

### B.14 Reusable component strategy

All primitives live in `src/shared/ui`, are **Admin-owned** (not shared with POS — ADR-011), styled with CSS Modules using only `@vp/ui-tokens` variables, typed props interfaces, forward refs where focus is managed, and each has a component test covering states and keyboard. Sizes and colours below are from the design extraction (B.1–B.4, F.2) and the DS.

| Component | Variants / sizes | Key behaviour |
|---|---|---|
| `Button` | `primary` (forest), `secondary` (white + 1 px `--line-strong`), `tonal` (`--leaf-100` / `--tonal-ink`), `accent` (amber, `--forest-950` text), `ghost` (`--link`), `danger` (red bg), `danger-ghost` (red text). Heights **32 / 40 (default) / 44 (forms, drawer footers) / 48 (wizard, approve close) / 52 (login)**; pill radius; `600 14px`; optional leading icon | Pressed `scale(.97)` (80 ms); `loading` = width-locked spinner; disabled = `--ink-4` fill + white text (design), `aria-disabled` when it must stay focusable for a tooltip |
| `IconButton` | 30 / 36 / 40 round on `--surface-2` | required `aria-label` |
| `Chip` / `ChipGroup` | 32 tall pill (dashboard range chips 36); selected = `--primary` bg / white; unselected = white + `--hairline` border; optional count (opacity .6) or colour dot | `ChipGroup` single-select = `role="radiogroup"` with roving tabindex + arrow keys; filter chips multi = `aria-pressed` |
| `SegmentedControl` | 2–3 options, heights 32/36/44, fixed widths from design (Stock 420, Expenses 480, Staff 330 px) | 3 px padded `--surface-2` track, white thumb `calc((100% - 6px)/N)` animating `translateX` 180 ms standard; `role="tablist"` when it switches page sections (with `aria-controls`), `radiogroup` when it sets a value; arrow keys |
| `Toggle` | 40×24 track (on `--leaf`, off `--line-strong`), 18 px knob moving 16 px, 220 ms `cubic-bezier(.3,1.4,.5,1)` | `role="switch"`, `aria-checked`, visible label text ("In stock"/"Out") |
| `Stepper` | 30 or 36 px round −/+ around a number input (64×36) | aria-labels "Less"/"More" [Confirmed]; clamps; long-press not supported |
| `TextField` / `MoneyField` / `QtyField` / `DateField` / `Select` | 44 px, radius 14, `--surface-2`, 1.5 px border (changed `--leaf`, error `--danger`); affix `₹`, `%`, `+91`, unit; input text `500 15px`; `DateField` native `type=date` displayed per locale, value `YYYY-MM-DD`; `Select` native `<select>` styled as pill (Expenses category, wastage product, assigned cashier) | label always rendered (visually hidden when the design shows none, e.g. grid cost input: "Today's cost for {product}") |
| `PinBoxes` | N boxes 48×52 radius 14 `--surface-2`, filled = 10 px dot | single hidden `inputmode="numeric"` input driving the boxes; paste supported; shake `vpShakeA/B` on error |
| `SearchPill` | 40 px pill, white + hairline (toolbars) or `--surface-2` (top bar placeholder) | `type="search"`, debounced `onChange` |
| `StatusChip` | 22–26 px, `600 11–12px`, optional dot/icon; maps: bill (Completed/Edited/Voided), salary (Paid/Partial/Pending/Inactive), payment kind (Salary/Advance/Recovery/Bonus), expense (Paid/Due/Overdue/Payroll), terminal (Billing/Idle/Offline/Locked), customer tags (Udhaar/Weekly/Counter), invoice type (Counter/Edited/Voided) — colours per design A.2 via tokens | text always present (colour never the only signal) |
| `Avatar` | 36 / 40 / 44 / 52; tones `leaf` (`--leaf-100`/`--primary`) and `amber` (`--amber-100`/`--amber-text`) | initials helper strips "Mr. " [Confirmed] |
| `Card` | white, 1 px `--hairline`, radius 20 (tables 14), padding `18px 20px`/20 | flat (no shadow) |
| `StatCard` (KPI) | overline with 8 px colour dot, value `700 30px` (Dashboard) / `28px` (other pages) Jakarta tnum, optional `DeltaPill` (22 px, ▲/▼ + %, good/bad colours), sub caption | `CountUp` 500 ms easeOutCubic + amber `FlashValue` (600 ms) when the value changes after first render; masked value renders "₹ ••••" without animation |
| `MiniStatTile` / `StatBox` | strip tile radius 14 padding `12px 14px`, label `500 12`, value `700 18` (clickable = link); stat box `--surface-2` | — |
| `Drawer` | right side, widths **560** (customer), **640** (employee), **720** (product), **860** (margins); `--bg` body, header / scrolling body / footer; scrim `--scrim`; `vpDrawer` 280 ms decelerate in, 200 ms accelerate out | focus trap, `role="dialog"` `aria-modal`, labelled by title; Esc / scrim click / X close; returns focus to the opener; background gets `inert` |
| `Modal` | widths **420** (add stock), **480** (add terminal), **520** (pay advance), **560** (create cashier, add employee, PIN-once), **600** (expense), **680** (review costs); radius 24; padding 22–24; `vpDialog` scale .94 → 1, 220 ms; `max-width: calc(100% - 32px)` | as Drawer; `ConfirmDialog` = Modal 420 with title `600 18px` Jakarta, body `400 14px/1.5`, Cancel + confirm (danger or primary) — DS pattern |
| `PinOnceDialog` | Modal 560 ([C.18.3](#c183-pin-shown-once-dialog)) | not dismissable by scrim/Esc; only "Done" |
| `Popover` | radius 20, `--shadow-float`, `vpPage` 200 ms | outside click/Esc closes |
| `Toast` | bottom-right (right 24, bottom 24), 48 px, radius 14, `--toast` bg, `--on-toast` `500 14px`, icon 18 px `--leaf-300` (checkCircle default; info, alert, lock, xCircle); `vpToast` 220 ms | one visible at a time (new replaces old — design); 2.5 s auto-hide (error toasts 6 s); region `aria-live="polite"`, error toasts `role="alert"`; pauses on hover/focus |
| `DataTable` | grid-based table in a radius-14 card: header row `--surface-2`, overline `600 11px` uppercase `--ink-3`, `--line-strong` bottom border; rows with hairline dividers, hover `--bg`; selected row = 2–3 px `--primary` left bar + `--leaf-50` bg; money right-aligned tnum; sticky header inside the scroll container; horizontal scroll with design `min-width` (980–1100 px) | native table semantics (`role` re-applied because of `display: grid`); clickable rows use a stretched link/button in the first cell (keyboard + middle-click when it is a URL) |
| `VirtualTable` | `DataTable` + `@tanstack/react-virtual` (approval required — [E.4](#e4-performance)) for lists that can exceed 200 rows (Invoices, Billing history, Customers, All expenses, wastage log); infinite loading when within 10 rows of the end | `aria-rowcount`/`aria-rowindex`; keeps keyboard focus on the focused row while scrolling |
| `EmptyState` | DS illustrated: 96 px `--leaf-50` circle, 44 px icon `--leaf`, title `600 18`, body, optional CTA; compact variant = one line of `--ink-3` text in the table body | — |
| `Notice` | inline alert radius 14, padding `12px 14px`, icon 18; tones amber, danger, info, neutral | `role="status"` (amber/info) / `role="alert"` (danger) |
| `Spinner` | `vpSpin` 700 ms, 16/20 px | `aria-hidden`, paired with text for SR |
| `Skeleton` | `--surface-2` blocks breathing .55 ↔ 1 over 900 ms (DS) | static under reduced motion |
| `TopProgress` | 2 px leaf→amber gradient bar at the top of `<main>`, appears only after 150 ms of route loading | — |
| `LockCard` | see [B.13](#b13-authorization-integration) | — |
| `StickySaveBar` | `position: sticky; bottom: 16px; margin: 0 28px; min-height: 64px`; radius 999; `--shadow-float`; z `--z-sticky` (5) | `role="region"` `aria-label` ("Unsaved costs"); appears with `vpSlideDown` reversed |
| `FlashValue` / `CountUp` | amber flash `vpFlashA/B` 600 ms (two keyframe copies alternate to retrigger); leaf flash `vpLeaf` for saved rows (20 ms stagger) | disabled under reduced motion |
| `Lightbox` | full-screen `rgba(8,20,16,.82)` overlay (z 80), image fit, "Close" ✕ | Esc / click closes |
| Charts | `BarChart` (single), `PairedBarChart`, `StackedBarChart`, `DonutChart`, `HorizontalBar`, `Sparkline` — hand-built CSS/SVG ([C.18.5](#c185-charts)) | `role="img"` + `aria-label` summary + `ChartDataTable` (visually hidden `<table>`) |

---

## C. UI/UX implementation

### C.1 Design system and tokens

The visual source is Admin v3 + the Design System, distilled into `@vp/ui-tokens` and `.interface-design/system.md` (ADR-014). Component CSS uses **only** `var(--…)` tokens; a hex value in a `.module.css` file fails review (11 §4). `tokens.ts` provides the same values for SVG charts. Admin uses the light theme only — the dark palette exists only in the DS and is not wired in v1 (AF-OQ-2); `data-density="pos"` overrides are never applied in Admin.

**Colour tokens used by Admin** (light values):

| Token | Value | Admin use |
|---|---|---|
| `--bg` | `#F7F8F6` | App/page background, drawer body, table row hover |
| `--surface` | `#FFFFFF` | Sidebar, top bar, cards, tables, modals |
| `--surface-2` | `#F1F4F1` | Inputs, tracks, unselected segmented track, table header, icon buttons, skeleton, stat boxes |
| `--surface-3` | `#E8EDE9` | Thermal preview tray, zero-value hourly bar, skeleton highlight |
| `--hairline` | `#E6EBE7` | 1 px card borders, dividers, unselected chip border |
| `--line-strong` | `#D3DBD5` | Secondary button border, table header bottom border, toggle-off track, scrollbar thumb, report total-row border |
| `--ink` / `--ink-2` / `--ink-3` / `--ink-4` | `#111814` / `#3B4741` / `#66726B` / `#8E9892` | Primary text / secondary text / labels, overlines, captions / placeholders, disabled fill, chevrons |
| `--primary` / `--primary-hover` / `--primary-press` / `--on-primary` | `#0F3D30` / `#145040` / `#0B3127` / `#FFFFFF` | Primary buttons, selected chips, nav active text and indicator, sales bars |
| `--link` | `#1E6449` | Ghost buttons ("Discard"), links |
| `--accent` / `--accent-press` | `#F2B600` / `#D49B00` | Bell dot, "today"/current-hour bars, step highlights — **fill only, never text on white** |
| `--leaf` / `--leaf-500` / `--leaf-300` / `--leaf-100` / `--leaf-50` | `#2E7A55` / `#3A9468` / `#8CC9A6` / `#E3F1E8` / `#F1F8F3` | Toggle on, progress bars, changed-input border / focus ring, stock bar OK / toast icon, product icon, quick-card hover border / tonal buttons, avatars, success chip / selected row, nav active bg, changed row |
| `--amber-100` / `--amber-50` / `--amber-text` | `#FFF1C2` / `#FFF9E6` / `#8A6400` | Flash, cashier avatar / warning notice, Edited chip, udhaar card / the only amber text (low stock, udhaar due, warnings) |
| `--success` / `--success-bg` | `#1F6B47` / `#E3F1E8` | Success text and chips (Paid, Completed, new price) |
| `--danger` / `--danger-bg` | `#C53030` / `#FDECEC` | Errors, destructive, voided, overdue, out of stock, wastage |
| `--info` / `--info-bg` | `#2459C7` / `#EAF1FD` | POS-login tag, Bonus chip, Payroll chip, Excess banner |
| `--scrim` | `rgba(8,36,28,.40)` | Drawer/modal backdrop |
| `--toast` / `--on-toast` | `#111814` / `#FFFFFF` | Toast |
| `--tonal-ink` | `#0F3D30` | Text on `--leaf-100` tonal buttons |
| `--flash` | `#FFF1C2` | Value-change flash |
| Chart palette (`tokens.ts` `chart`) | forest `#0F3D30`, amber `#F2B600`, leaf `#3A9468`, sky `#5B8DEF`, clay `#D9825B`, plum `#8E6CC4`, muted `#C2CCC6`; payment: cash `#2E7A55`, UPI `#5B8DEF` (dots `#2459C7`), udhaar `#F2B600` | Dashboard, reports, budget bars; expense category colours come from the API (`color`), fallback `#66726B` |

Status colour maps (StatusChip) are exactly design A.2: bill Completed `--success-bg`/`--success`, Edited `--amber-50`/`--amber-text`, Voided `--danger-bg`/`--danger`; salary Paid/Partial/Pending/Inactive = success/amber/danger/`--surface-2`+`--ink-3`; payment kind Salary leaf, Advance amber, Recovery `--surface-2`/`--ink-2`, Bonus info; expense Paid success, Due amber, Overdue danger, Payroll info; terminal Billing (`--success-bg`, `--success`, dot `--leaf`), Idle (`--surface-2`, `--ink-2`, dot `--ink-4`), Offline (`--surface-2`, `--ink-3`, dot muted), Locked (`--danger-bg`, `--danger`, dot `--danger`); customer tags Udhaar amber, Weekly info, Counter `--surface-2`/`--ink-2`; delta pills good = success, bad = danger, always with ▲/▼.

**Typography** (`fonts.css`; tabular figures `font-feature-settings: 'tnum' 1, 'cv11' 1` on every number container):

| Role | Spec |
|---|---|
| Families | Plus Jakarta Sans 600/700/800 — headings, KPI and display numbers, prices, avatars' initials; Inter 400–700 — all UI and tables (`body: Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased`); JetBrains Mono 500 — bill numbers, IDs (EMP-001, CSH-001, POS-01, EXP-0012, VP-P-…), pairing codes, PINs, UPI ID, receipt preview; Noto Sans Devanagari 400/500 — Hindi names (`500 12–13px/1.3`, line-height ≥ 1.1×) |
| Header page title | `700 20px/1` Jakarta |
| Dashboard greeting | `700 28px/1.2` |
| Card titles | `700 18px/1.3` (Dashboard, Expenses overview), `700 16px/1.3` elsewhere |
| KPI value | `700 30px/1.1` Jakarta, `-0.02em` (Dashboard); `28px` on other pages; strip value `700 17–19px/1.1` |
| Overline / table header | `600 11px/1.3` Inter, `.06em`, uppercase, `--ink-3` |
| Table cell | `400 14px/1` |
| Form label / input | `500 12px/1.35 --ink-3` / `500 15px/1` |
| Button / chip / small tag | `600 14px/1` / `600 13px/1` / `600 11–12px` |
| Captions | `500 12–13px --ink-3` |
| Drawer / modal title | `700 18–20px/1.2` Jakarta |
| Udhaar big number | `800 36px` |

**Spacing** 4-pt scale `--space-1…10` = 4, 8, 12, 16, 20, 24, 32, 40, 48, 64. Page padding `24px 28px 80px` (Dashboard `28px`; Prices `24px 28px 120px` for the sticky bar); section gap 16 (Dashboard 20); KPI grid gap 16; strip gap 8; card padding `18px 20px`/20; drawer body padding `16px 20px 24px`; table row padding `0 18px`. Admin grid: 12 columns, 24 gutters, max width 1440 (Dashboard content `max-width: 1440px`).

**Radii** `--r-pill` 999 (buttons, chips, nav items, search, segmented, toggles, sticky bar) · `--r-xl` 24 (modals, login card) · `--r-lg` 20 (cards, KPI cards, dropdowns, report cards) · `--r-md` 14 (inputs, tables, stat boxes, toast, notices) · `--r-sm` 10 (40 px thumbnails, PIN keys) · `--r-xs` 6 (checkboxes, tags, kbd chips). One-offs from the design: 12 (icon tiles, margin inputs), 16 (quick-action cards), 8 (`8px 8px 0 0` report bar tops), 4 (`4px 4px 0 0` small bar tops), 3 (legend squares, nav indicator).

**Shadows** (cards are flat; only floating layers cast shadow): `--shadow-float` `0 8px 24px rgba(15,61,48,.10), 0 2px 6px rgba(15,61,48,.06)` (bell panel, popovers, sticky save bar, expense/advance dialogs) · `--shadow-dialog` `0 8px 24px rgba(15,61,48,.12)` (review/cashier/terminal/stock modals) · `--shadow-drawer` `0 8px 24px rgba(15,61,48,.10)` · `--shadow-toast` `0 8px 24px rgba(15,61,48,.18)` · `--shadow-login` `0 8px 24px rgba(15,61,48,.08)` · `--shadow-cta` `0 6px 16px rgba(15,61,48,.22)` (login button) · segmented thumb `0 1px 3px rgba(15,61,48,.12)` · toggle knob `0 1px 3px rgba(0,0,0,.18)`.

**Z-index** (`--z-*`): sticky save bar 5 · dropdown/bell/popover 30 · drawer scrim 40 / panel 41 · modal scrim 50 / panel 51 · toast 60 · (wizard 70 — not built) · lightbox 80 · login overlay 90. The PIN-once and confirm dialogs are modals (50/51); a confirm opened from a drawer stacks above it.

**Motion** (Admin: 200–280 ms decelerate; exits 20–30 % shorter with accelerate):

| Token | Value | Used for |
|---|---|---|
| `--dur-instant` | 80 ms | button press `scale(.97)` |
| `--dur-fast` | 150 ms | hover, chip, nav item background |
| `--dur-base` | 220 ms | dropdown/popover, toast in (`vpToast`), dialog (`vpDialog` scale .94→1) |
| `--dur-medium` | 280 ms | drawer (`vpDrawer` translateX 100%→0), day-closed banner `vpFlip` |
| page | 200 ms | `vpPage` translateY 8 px → 0 + fade on every page |
| `--ease-standard` | `cubic-bezier(.2,0,0,1)` | nav indicator 180 ms, segmented thumb 180 ms |
| `--ease-decelerate` | `cubic-bezier(.05,.7,.1,1)` | entering page/drawer/dialog/toast, bar grow |
| `--ease-accelerate` | `cubic-bezier(.3,0,.8,.15)` | exits |
| toggle knob | 220 ms `cubic-bezier(.3,1.4,.5,1)` | Toggle |
| bars | `vpGrowY` scaleY 0→1, 600 ms decelerate, 25–30 ms stagger; height changes `transition: height 400ms`; donut `stroke-dasharray 500ms`; horizontal bars `width 400ms` | charts |
| count-up | 500 ms easeOutCubic `1-(1-k)^3` via rAF + `vpFlashA/B` 600 ms | KPI values |
| saved rows | `vpLeaf` (`--leaf-100` → transparent), 20 ms stagger | Prices grid, wastage log |

**Reduced motion:** under `@media (prefers-reduced-motion: reduce)` all animations run at 1 ms and transitions at 120 ms (design `[data-reduce]` rule), count-up is replaced by the final value, flashes and bar growth are skipped, the login intro and splash show the static logo.

**Icons:** `@vp/ui-tokens/icons` React components (Lucide-style, `strokeWidth 1.75`, `1em`), 16–20 px in Admin; custom shop icons (crate, udhaar, upi, sack, oil, milk, cookie, carrot, apple, monitor, wallet, ledger, camera, percent, download …). Product and category icons come from the API `icon` key → icon component map in `shared/lib/labels.ts` (fallback `packet`).

**Focus:** `:focus-visible { outline: 2px solid var(--leaf-500); outline-offset: 2px; }` on every interactive element [Confirmed]; never removed.

### C.2 Layout rules

| Rule | Detail |
|---|---|
| Page frame | `<main>` padding `24px 28px 80px`; sections stacked with 16 px gap (Dashboard 20). Page content `max-width: 1440px` (left-aligned under the 248 px sidebar at wider screens). |
| Grids | KPI rows `repeat(auto-fit, minmax(230px, 1fr))` (Dashboard) or fixed `repeat(4, 1fr)` where the design fixes 4 (Stock, Payments, Cashiers & POS KPIs, Reports hub, Staff cards); quick actions `minmax(220px,1fr)`; strip `minmax(150px,1fr)`; terminal cards `minmax(340px,1fr)`; two-column blocks per page spec. |
| Tables | Inside a radius-14 card; horizontal scroll inside the card with the design `min-width` (Prices 980, Products 1100, Employees 1000, Expenses 1100, Cashiers 1080) — the page itself never scrolls horizontally at ≥ 1024 px. |
| Toolbars | `display: flex; flex-wrap: wrap; gap: 8–12px`; primary actions right-aligned. |
| Overlays | Drawers right-anchored full height (`max-width: 100%`); modals centred (`max-width: calc(100% - 32px)`, `max-height: calc(100vh - 48px)`, body scrolls). |
| Sticky elements | Top bar; table headers inside their scroll container; Prices sticky save bar; Invoices receipt column (`position: sticky; top: 24px`). |
| Copy | Sentence case exactly as the product docs (S9 — ignore Title Case findings); numbers via `@vp/domain` formatters: `₹1,25,000` (en-IN, no decimals for whole rupees, 2 decimals for costs/line amounts), `−` (U+2212) for negatives ("− ₹500"), dates `DD-MM-YYYY`, months "Oct 2026", times "9:12 AM", quantities "1.250 kg"/"250 g"/"12 pkt", mobiles "+91 98200 12345". |

### C.3 Supported viewport and responsive behaviour

| Width | Behaviour [Decision] |
|---|---|
| **1440 × 900** | Primary design and QA target; side-by-side screenshot comparison with Admin v3 happens here (11 §9). |
| **≥ 1280 px** | Fully supported: all layouts as designed; auto-fit grids reflow exactly as the design's `auto-fit` rules. |
| **1024–1279 px** | Supported (laptops): the design's own responsive mechanisms apply — auto-fit grids wrap, toolbars wrap, wide tables scroll horizontally inside their cards, the Invoices two-column layout keeps its 520 px receipt column (the bill table column narrows and scrolls), drawers keep their widths (`max-width: 100%`). No layout is changed beyond what the design's CSS already does. |
| **< 1024 px** | Not supported in v1: `body { min-width: 1024px }` so the page scrolls horizontally rather than breaking; the sidebar stays 248 px. No blocking "use a larger screen" message, so an owner can still reach a page on a phone in an emergency. |
| Height | Designed for ≥ 768 px; drawers/modals scroll internally below that. |

Reason: Admin v3 has a fixed 248 px sidebar and no breakpoints (design B.5); the DS mentions a 390 px Admin target that was never designed. Inventing a mobile navigation would be a redesign. A real mobile layout is **AF-OQ-1** (09 §5 E notes `mobile-native` only if that OD is decided). Zoom: the layout must remain usable at 200 % browser zoom on a 1440 px screen (WCAG 1.4.4) — this is satisfied by the min-width + horizontal scroll rule.

### C.4 Login and app shell

Source: [app-shell-and-login.md](../admin/pages/app-shell-and-login.md); design B.1, Login L638–650.

#### C.4.1 Sign-in screen (`/login`)

| Region | Spec |
|---|---|
| Backdrop | Full screen (z 90), `radial-gradient(120% 70% at 50% 0%, var(--leaf-100) 0%, var(--bg) 55%)` |
| Card | 400 px, radius 24, padding 32, `--shadow-login`; `<Logo variant="color" size={36} tagline />`; heading `<h1>` "Sign in to the back office" [Confirmed]; sub "Owner and manager accounts only." [Confirmed] |
| Notice slot (top of card) | "Your session ended. Sign in again." (after 401) / "You signed out." (after sign-out) — Notice info [Decision] |
| "Mobile number" [Confirmed label] | TextField with `+91` affix, `inputmode="numeric"`, `autocomplete="username"`, placeholder "98200 00000", accepts spaces/`+91`, normalised to the last 10 digits |
| "PIN" [Confirmed label] | `PinBoxes` with **6** boxes (OD-03) 48×52, `autocomplete="current-password"`, masked dots |
| Error line | Under the PIN, red `500 13px` with xCircle; `aria-live="assertive"` |
| "Sign in" | Button 52 px full width, `--shadow-cta`; loading spinner (20 px) while the request is pending (not a fixed 700 ms) |
| Footer | "Forgot PIN? Ask the owner to reset it." [Confirmed; the "Demo: tap Sign in." prefix is prototype copy and is dropped] |

Interactions:

| Action | Result |
|---|---|
| Submit (button or Enter) with invalid input | Client validation in this order: "Enter a 10-digit mobile number." · "Enter your 6-digit PIN." [Decision — identical to the server messages, 04 #1]; focus moves to the invalid field |
| `POST /auth/login` 200 | `setQueryData(['auth','me'], response)`; the card fades out and the monogram logo plays its intro (`play`, 600 ms; skipped under reduced motion); then navigate to `returnTo` or `/dashboard` |
| `401 INVALID_CREDENTIALS` | Error line = server message "Wrong mobile number or PIN. Try again."; PIN boxes cleared and shaken; focus first PIN box; mobile kept |
| `423 LOCKED` | Error line = server message "Too many tries. Wait 15 minutes and try again." + second line "Try again after {h:mm AM}" from `details.until`; Sign in disabled until then |
| `429 RATE_LIMITED` | Error line "Too many tries. Wait a minute and try again." [Decision]; button disabled for `Retry-After` |
| `400 VALIDATION_FAILED` | First field error under its field |
| Network/5xx | Error line "Something went wrong. Try again." |

Keyboard: Tab order mobile → PIN → Sign in; typing digits in the PIN fills boxes left to right; Backspace clears the last digit; paste of 6 digits fills all. No auto-submit on the 6th digit [Decision].

#### C.4.2 App shell

Specified in [B.6](#b6-layout-and-navigation) (sidebar, indicator, top bar, disabled search pill, bell + "Activity" panel, user menu with "Sign out"). Toasts: [B.14](#b14-reusable-component-strategy). Live sync: [B.8.4](#b84-sse--query-invalidation-map). Loading: splash (B.12). The prototype's "Cashier" role label and preview do not exist (OD-02).

### C.5 Dashboard

Source: [dashboard.md](../admin/pages/dashboard.md); design B.2 §1; endpoints #4–#8, #90 (not used here). Route `/dashboard?range=`.

**Purpose:** one-screen money and operations summary; launch point into the daily jobs.

**Layout** (single column, padding 28, gap 20): greeting row + range chips → 4 quick-action cards → 4 KPI StatCards → 8-tile strip → two-column block [Money in vs money out | Payment split + Where the money went] → two-column block [Needs attention | Top products today] → full-width Sales by hour.

| Region | Data | Spec |
|---|---|---|
| Greeting | `me.user.name` | "Good morning, {first name}" before 12:00 IST, "Good afternoon, {first name}" before 17:00, "Good evening, {first name}" after [Decision; design static "Good afternoon, Anil"] (`700 28px`). Sub-label from `summary.from/to/businessDate`: Today → "{Ddd}, {DD-MM-YYYY} · live" (e.g. "Tue, 17-11-2026 · live"); Last 7 days → "{Ddd D} – {Ddd D Mon YYYY}" ("Wed 11 – Tue 17 Nov 2026"); This month → "1 – {D} {Mon YYYY}" ("1 – 17 Nov 2026") [Confirmed formats] |
| Range chips | — | "Today" / "Last 7 days" / "This month" (36 px chips) → `range=today|last_7_days|this_month` (OD-37: real ranges). Changing the range refetches #4 and #8; strip, quick actions and attention are not range-dependent except "Average bill" (comes from #4) |
| Quick actions (cards radius 16, hover border `--leaf-300`, 40 px tinted icon tile radius 12, title `600 14`, sub `500 12`, chevron) | #4 `quickActions` | "Enter today's costs" (tag, leaf-100) — "{costsUpdatedToday} of {productsTotal} updated today" → `/prices` · "Add an expense" (camera, amber-50) — "With a photo of the bill" → `/expenses?expense=new` · "Close the day" (cash, info-bg) — "Count cash and approve" → `/payments` · "Stock & wastage" (crate, surface-2) — "{lowStockCount} items running low" → `/stock` [Confirmed] |
| KPI cards (StatCard, value `700 30px`, count-up + flash) | #4 | **"Sales"** (dot `--primary`): `sales.valuePaise`; DeltaPill "▲ {x}% vs yesterday" / "▼ {x}% vs last week" (`compare` → text; none when `compare` or `deltaPct` is null); up = good; sub "{bills} bills & orders" [Confirmed]. **"Expenses paid"** (dot `--accent`): `expensesPaid.valuePaise`; DeltaPill "vs yesterday" / "vs last week" / "vs {Mon D}–{D}" from `compareFrom/compareTo` (e.g. "vs Oct 1–17"); **down = good**; sub "{payments} payments". **"Net cash"** (dot leaf when ≥ 0, danger when < 0): `netCashPaise`, negative shown "− ₹X" in `--danger`; sub "sales minus expenses paid". **"Est. gross profit"** (dot sky): Owner `estGrossProfit.valuePaise`, sub "~{gpPct}% of sales, from your margins"; Manager / preview "₹ ••••", sub "owner only" [Confirmed] |
| Strip (8 MiniStatTiles, links) | #4 `strip` | "Average bill" (`averageBillPaise`, null → "—") → `/invoices` · "Udhaar outstanding" (amber when > 0) → `/customers?filter=udhaar` · "Bills to pay" (danger when > 0, success when 0) → `/expenses` · "Salary still to pay" ‡ (danger when > 0; Manager "₹ ••••") → `/employees` · "Staff advances" (amber) → `/expenses?tab=advances` · "Stock value at cost" ‡ (Manager "₹ ••••") → `/stock` · "Wastage today" (danger) → `/stock?tab=wastage` · "Customers with udhaar" (count) → `/customers?filter=udhaar` [Confirmed labels/targets] |
| Money in vs money out | #8 | Card title "Money in vs money out", legend "Sales" / "Expenses paid"; `PairedBarChart` 190 px tall, one column per `days[]`, sales bar `--primary` (out-of-range days `chart.muted`), expense bar `--accent`, each `max-width: 20px`, radius `4px 4px 0 0`, `vpGrowY`; day label "Today" for today, "Wed 11" (week window) or day number (month window); native tooltip "{Today \| 15 Nov}: sales ₹X · expenses ₹Y" [Confirmed]. Three boxes on `--surface-2`: "Money in", "Money out" (amber text), "Left over" (red with "− " when negative) from `totals` — they cover the whole window [Confirmed behaviour, 04 #8] |
| Payment split | #4 `paymentSplit` | `DonutChart` 140×140, r 52, stroke 18, track `--surface-2`, segments Cash `chart.cash`, UPI `chart.upi`, Udhaar `chart.udhaar`, 2 px gaps, rotated −90°, 500 ms transition; centre "Collected" + `collectedPaise`; legend rows "Cash", "UPI", "Udhaar": dot, amount, % of collected (0 when collected = 0) [Confirmed] |
| Where the money went | #4 `expensesByCategory` | Top 6: colour square (API `color`), name, amount, `sharePct`%, 6 px HorizontalBar scaled to the largest category; button "All expenses" → `/expenses?tab=list`; empty "No expenses paid in this period." [Confirmed] |
| Needs attention | #5 | Header "Needs attention" + "{n} items"; rows are buttons (36 px tinted icon circle, title `600 14`, sub `400 13`, chevron) composed by the FE in the server's fixed order — table below |
| Top products today | #6 (`date` = today) | Rows: rank, name, quantity (`formatQty(qtyMilli, unit)`), amount; not clickable; empty "No sales yet today." [Decision] |
| Sales by hour · today | #7 | Title "Sales by hour · today" [Confirmed]; `BarChart` 14 bars "7 AM" … "8 PM", container 180 px, bar height `max(2px, v / max × 140px)`, value label above: "{x.x}k" for ≥ ₹1,000, plain rupees below, blank for 0; the **current IST hour** slot (if within 7–20) `--accent`, other non-zero slots `--primary`, zero slots `--surface-3`; `vpGrowY` with 30 ms stagger, 400 ms height transition. The design's static sub-label "Morning peak 8–11 AM · evening peak expected 6–8 PM" is prototype sample copy and **is not rendered** [Decision — it would state unverified figures] |

**Needs attention rows** (`items[].kind` → copy; plural forms by count [Decision for singulars]):

| `kind` | Title | Sub | Link |
|---|---|---|---|
| `costs_not_entered` | "Today's cost not entered for {count} products" ("… for 1 product") | "Prices stay at yesterday’s rate until you do" | `/prices` |
| `bills_due_this_week` | "{count} bills due this week · ₹{amount}" ("1 bill due this week · ₹X") | payee names joined " · " (each payee text before its first " · ") | `/expenses` |
| `salary_still_to_pay` (Owner only — absent for Manager) | "Salary still to pay · ₹{amount}" | "Due by {DD-MM-YYYY}" (`dueOn`) | `/employees` |
| `stock_mismatches` | "{count} stock mismatches" ("1 stock mismatch") | "{name} sold below zero" joined " · " | `/stock?tab=mismatches` |
| `running_low` | "{count} items running low" ("1 item running low") | "{name} {qty}" joined " · " | `/stock` |
| `day_not_closed` | "Day not closed yet" | "Count notes and coins after 9 PM" | `/payments` |

Empty list (possible now that "Day not closed yet" disappears after closing — AB-OQ-11): compact EmptyState "Nothing needs attention right now." and header "0 items" [Decision].

**Permission variants:** Owner sees all values; Manager/preview: Est. gross profit "₹ ••••"/"owner only", strip "Salary still to pay" and "Stock value at cost" "₹ ••••", no salary attention row (server omits it).

**States:** each card owns its query → its own Skeleton (card-shaped blocks) and its own ErrorState with "Try again" (a failing chart never blanks the page). Live: SSE `bill.completed`/`bill.edited` etc. invalidate; when range = Today the "Sales" value counts up and flashes amber; a visually hidden `aria-live="polite"` region announces "Sales today ₹{X}" at most once per 30 s [Decision]. Range change keeps previous values visible (dimmed 60 %) until new data arrives.

**Keyboard:** chips radiogroup (arrow keys); quick-action cards, strip tiles and attention rows are links (Enter); charts are not interactive (tooltips via `title`, data in hidden tables).

### C.6 Prices & stock

Source: [prices.md](../admin/pages/prices.md); design B.2 §2; endpoints #9–#13, #19 (via Products). Route `/prices?cat=&q=&review=1`.

**Purpose:** the morning routine — type today's cost per product; the selling price follows the saved margin and goes live on the POS after review [Confirmed].

**Layout:** header card → toolbar → cost grid (table card, `min-width: 980px`) → sticky save bar (when drafts exist) → review modal (680 px). Page padding bottom 120 px.

| Region | Data | Spec |
|---|---|---|
| Header card | #9 `summary` | Heading "Enter today's cost. Prices update themselves."; step pills (24 px `--primary` circles with numbers) "Type today's cost", "Your margin is added", "New price goes live on the POS"; 6 px progress bar `--leaf` + text "{updatedToday} of {total} products updated today" (OD-24 per business date); secondary button "Edit margins" (percent icon) [Confirmed] |
| Toolbar | #13 | Search pill "Find a product" (server `q`: name + Hindi transliteration, not Devanagari); category chips "All" + the 7 categories from `GET /categories` in `sortOrder` ("Vegetables", "Leafy", "Fruits", "Dairy", "Staples", "Oil & Ghee", "Snacks") → `cat`; right hint "Type the cost, Enter moves down" [Confirmed] |
| Grid | #9 `items` | Columns `minmax(200px,2fr) 110px 160px 100px 140px 130px`: **"Product"** · **"Last cost"** · **"Today's cost"** · **"Margin"** · **"Selling price"** · **"Stock"**; rows ≥ 60 px |

Row content:

| Column | Owner | Manager / preview |
|---|---|---|
| Product | category/product icon; "{name} ({nameHi})" when `nameHi` (e.g. "Tomato (Tamatar)"); second line "{nameDev or nameHi} · per {unit label}" ("टमाटर · per kg"); unit labels kg→"kg", g→"kg", piece→"pc", bunch→"bunch", dozen→"dozen", packet→"pkt" [Confirmed] | same |
| Last cost | `costPaise` "₹28.00" | lock icon (field omitted — 02 §7.1 C3 [Decision]) |
| Today's cost | `MoneyField` 44 px, `₹` prefix, `700 17px` Jakarta tnum, `inputmode="decimal"`, placeholder = current cost in rupees ("28"), aria-label "Today's cost for {name}"; value = draft | same input; placeholder "Cost" [Decision — no cost leak] |
| Margin | "{marginPct}%" | lock icon |
| Selling price | current "₹40"; when the draft changes the price: new price `--success` with the old one struck through below — computed locally `priceFromCost(draftPaise, marginPct)` | same rendering, new price from the server preview (#10, debounced 400 ms after the last keystroke; while pending the old price shows with a 12 px spinner) |
| Stock | tracked: `formatQty(onHandMilli, unit)`, `--amber-text` when ≤ `LOW_STOCK_MILLI` (3,000), `--danger` when ≤ 0; untracked: `Toggle` labelled "In stock" / "Out" | same |

Interactions:

| Control | Behaviour |
|---|---|
| Today's cost input | Writes `drafts[productId]` (string) in the Zustand store. **Counts as an edit** when the value parses to > 0 and (Owner) ≠ current cost [Confirmed E1]; blank, 0 or invalid values are ignored silently (no error) [Confirmed]. Manager: counted per the preview's `counted` flag. **Enter** focuses the next visible row's cost input and selects its text; **Shift+Enter** the previous [Decision]; on the last row nothing happens [Confirmed]. Drafts survive search, category change and navigation (D3). |
| Changed row | Valid changed draft → row bg `--leaf-50`, 2 px `--primary` left bar, input border 1.5 px `--leaf` [Confirmed] |
| Big change | `isBigCostChange(old, new)` (> 50 %) — warning only, never blocks [Confirmed E3]; Manager via preview `bigChange` |
| Availability toggle | `PUT /products/{id}/availability {available}` with optimistic flip; **no toast** on success (design writes none) [Confirmed]; on error rollback + toast with the server message (`PRODUCT_TRACKED`, `PRODUCT_ARCHIVED`) |
| "Edit margins" | Owner → `/products?drawer=margins` (drafts kept); Manager → toast "Only the owner can change margins" (lock icon) [Confirmed] |
| Sticky bar (StickySaveBar, appears when ≥ 1 counted draft) | Text "{n} costs entered · {k} prices change" with exact singulars "1 cost entered" and "· 1 price changes" [Confirmed]; amber chip (alert icon) "{n} big change" / "{n} big changes" when any; ghost "Discard" (clears all drafts, no confirmation — design) and primary "Review & save" (44 px) → `?review=1` |
| Review modal | On open calls `POST /prices/daily-costs/preview` with every counted draft (server-computed rows for both roles — authoritative incl. `mrpExceeded`). Title "Review {n} costs entered · {k} prices change" (summary from the response); columns "Product", "Cost", "Selling price"; row: name, cost "₹{old}.00 → ₹{new}.00" (Owner; Manager lock icon), price "₹{old} → ₹{new}"; `bigChange` rows amber bg + "Big cost change. Check it is not a typo." [Confirmed]; `mrpExceeded` rows danger bg + "Price goes above MRP. Lower the margin in Products." [Decision] and "Save & update prices" disabled with helper "Fix the rows marked in red to save." [Decision]; list scrolls after 340 px; explainer "Prices are worked out from each product's margin and rounded to the nearest rupee. They go live on the POS straight away. Bills already made keep their price." [Decision — the design says "rounded up to the next rupee", which contradicts the implemented rule; OD-30 default nearest]; buttons "Back to edit" (closes, drafts kept) and "Save & update prices" |
| Save | `POST /prices/daily-costs` (same items). Success: modal closes, drafts for saved + skipped products removed, saved rows play `vpLeaf` with 20 ms stagger, toast "{n} costs saved · new prices live on the POS" ("1 cost saved · …") using `summary.saved` [Confirmed]; progress refreshes. `summary.saved = 0` → toast "No changes to save" [Decision], drafts cleared |
| Save errors | `422 PRICE_ABOVE_MRP` → modal stays, the row `details.productId` turns danger with the server message ("Price goes above MRP ₹X. Lower the margin."); `409 PRODUCT_ARCHIVED` → toast server message, refetch, that draft dropped; `400` → toast first message |

**States:** loading = 8 skeleton rows; empty search/category = compact EmptyState "No products match." [Decision]; error = ErrorState. Preview request failure (Manager) → selling price column keeps the current price and the bar shows "Prices are checked when you review." [Decision].

**Permission variants:** both roles use the page (`prices:enter_daily_cost`); Manager differences are listed in the row table and "Edit margins".

```mermaid
flowchart TD
    A["Type today's cost<br/>(draft in Zustand)"] --> B{"Counted?<br/>> 0 and ≠ current cost"}
    B -- "no" --> A
    B -- "yes" --> C["Row marked changed<br/>Owner: local priceFromCost<br/>Manager: debounced POST preview"]
    C --> D["Sticky bar: n costs entered · k prices change<br/>(+ big-change chip)"]
    D -->|"Discard"| X["drafts cleared"]
    D -->|"Review & save"| E["POST /prices/daily-costs/preview"]
    E --> F{"any mrpExceeded?"}
    F -- "yes" --> G["red rows, Save disabled<br/>Back to edit"]
    G --> A
    F -- "no" --> H["Save & update prices<br/>POST /prices/daily-costs"]
    H -->|"200"| I["toast: n costs saved · new prices live on the POS<br/>rows flash, drafts cleared"]
    H -->|"422 PRICE_ABOVE_MRP"| G
    I --> J["SSE product.updated → prices/products/dashboard refetch<br/>POS tiles update (other app)"]
```

### C.7 Products

Source: [products.md](../admin/pages/products.md); design B.2 §3; endpoints #13–#19. Route `/products?filter=&q=&drawer=`.

**Purpose:** product master and margins.

**Layout:** toolbar → products table (`min-width: 1100px`) → Product drawer (720) / Update margins drawer (860).

| Region | Spec |
|---|---|
| Toolbar | Search "Search products, Hindi names" (server `q`); chips with counts from `counts` (counts ignore `q`): "All", "Out of stock", "Not tracked" (count at opacity .6) → `filter`; secondary "Update margins"; primary "Add product" (+ icon) — **Owner only** (`products:edit_pricing`; OD-19 creation requires cost + margin) [Decision] |
| Table | Columns `minmax(220px,2fr) 110px 70px 90px 90px 110px 110px 20px`: **"Product"** (40 px icon tile `--surface-2` with icon `--leaf-300`; name; sub "{nameDev} · {nameHi}" only when `nameDev` is non-empty) · **"Category"** · **"Unit"** (kg/kg/pc/bunch/dozen/pkt) · **"Cost"** (Owner "₹28.00"; Manager lock icon) · **"Margin"** (chip `--leaf-100`/`--success` 24 px "{m}%"; Manager lock icon in the chip) · **"Selling price"** ("₹40") · **"Stock"** (tracked `formatQty`; untracked "Available"/"Out of stock"; `--danger` when out of stock, `--amber-text` when tracked ≤ 3) · chevron. Row ≥ 56 px, hover `--bg`, the whole row opens `?drawer={id}` [Confirmed] |
| Empty | No match: compact "No products match." [Decision] |

**Product drawer** (`?drawer={id}` edit via `GET /products/{id}`; `?drawer=new`):

| Part | Spec |
|---|---|
| Header | 44 px icon tile; title "Edit product" / "New product"; sub edit "{category} · ID {id} · changes go live on the POS", new "Fill the basics. Photos can come later." [Confirmed]; close X |
| Card "Basic info" | "Name" (required); "Local name (Hindi)" placeholder "e.g. Tamatar" (`nameHi`; Devanagari is not editable — AB-OQ-7); "Category" chips (7); "Sold by" chips "kg", "grams (per kg)", "piece", "bunch", "dozen", "packet" → `kg/g/piece/bunch/dozen/packet` [Confirmed]; **[Decision, OD-18]** Toggle "Show in POS favourites" (`favourite`) |
| Card "Photos" | **Placeholder in v3 → shown disabled** (F17): dashed drop zone with product icon, "Drop photo · 1:1 crop" / "off-white background", two empty slots, all at reduced emphasis with caption "Photos come in a later version." [Decision]; not focusable |
| Card "Pricing" — Owner | Sub "Set the margin once. Each morning you only enter the cost."; "Today's cost / {unit}" MoneyField placeholder "What you paid"; "Margin" % field; "Quick" chips "20%", "30%", "40%", "50%" (set margin); "Selling price" box (`--leaf-50`, `700 22px`) = preview or "—"; line "You earn ₹{price − cost} per {unit}." (2 decimals) or "Enter the cost and margin to see the price."; "MRP (packed items, optional)" MoneyField, border `--danger` while price > MRP [Confirmed] |
| Card "Pricing" — Manager / preview | Amber Notice with lock "Only the owner can change cost and margin."; "Selling price" box shows current price; line "Prices follow the owner’s margin on each day’s cost."; MRP field editable (`products:edit_details`) [Confirmed] |
| Card "Track stock" | Toggle "Track stock", sub "Off for loose items you never count"; when on: "In stock ({unit})" QtyField (new → `onHandMilli` opening stock, blank = 0; edit → `onHandMilli`, recorded by the server as a count correction) — shown when `can('stock:adjust')` |
| Footer | "Delete product" (danger-ghost; Owner, edit mode) → confirm ([C.18.2](#c182-confirmation-policy-d4)) → `POST /products/{id}/archive` → toast "{name} removed" [Decision] → drawer closes (OD-19: delete = archive); "Cancel"; "Save product" |

Price preview rule [Confirmed]: if editing and neither cost nor margin changed → keep the current price; else if cost > 0 and margin ≥ 0 → `priceFromCost(costPaise, marginPct)`; else current price (edit) / "—" (new).

Validation (first failing rule, shown after the first save attempt — D13 [Decision]): "Add a name." · (Owner) "Add today's cost." · "Set the margin." · "Price goes above MRP ₹{mrp}. Lower the margin." [Confirmed]. Manager: name only on the client; server `422 MRP_BELOW_PRICE` → MRP field error "MRP can't be below the selling price ₹X." (server message). Save disabled (grey) while an error is shown after the first attempt [Confirmed E5].

Save: edit → `PATCH /products/{id}` with **only dirty fields** (Manager never sends `costPaise`/`marginPct` — a forbidden field rejects the whole request, 04 #17) + `If-Match: version` → toast "Saved · selling at ₹{price}" [Confirmed] → close. New → `POST /products` (defaults: first category "Vegetables", unit "kg", margin "40", tracking on) → toast "{name} added · selling at ₹{price}" [Decision] → close. Errors: `412` → reset to latest + toast "Updated elsewhere. Showing the latest."; `409 PRODUCT_ARCHIVED` → toast + close; `422 PRICE_ABOVE_MRP` → error line. Dirty close → "Discard changes?" confirm.

**Update margins drawer** (`?drawer=margins&mcat=`; Owner only — Manager reaching the URL sees a toast "Only the owner can change margins" and the param is removed):

| Part | Spec |
|---|---|
| Header | percent icon, "Update margins", sub "Set once. When you enter today's cost, the selling price follows this margin." |
| Chips | "All products" + 7 categories → `mcat` |
| Bulk box (`--leaf-50`) | "Same margin for {all products \| category in lower case}", help "Type a margin, then apply. You can still change single items below.", "Margin" % field, button "Apply to {n} products" (n = rows in the current chip). Empty margin → toast "Type a margin first" (alert); else sets every listed row's draft → toast "Applied to {n} products · review and save" [Confirmed] |
| Table | "Product" (icon, name, sub "earns ₹{price − cost} / {unit}" or "fill the margin") · "Cost" (2 dp) · "Margin %" input (changed border `--leaf`) · "Selling price" (local preview or "—"); changed rows `--leaf-50` |
| Footer | Status "{n} products missing a margin" / "{n} products changed · prices update on save" / "No changes yet" (singular forms "1 product …"); "Cancel"; "Save margins" — styled primary only when there are changes and no blanks; pressing it with a blank margin in **any** category → toast "Fill a margin for every product" (alert) [Confirmed E4]; with no changes → closes silently [Confirmed] |
| Save | `POST /products/margin-updates` with changed items only → toast "Margins saved for {n} products · prices updated" → close. `422 PRICE_ABOVE_MRP` → that row turns danger with the server message, drawer stays open |

Data: drafts are form state (RHF field array keyed by product id) initialised from `GET /products?filter=all`.

**States:** table skeleton; drawer skeleton while `GET /products/{id}` loads; unknown/archived id → "This product was removed from the list." with Close.

### C.8 Stock & wastage

Source: [stock.md](../admin/pages/stock.md); design B.2 §4; endpoints #14 (wastage product list), #20–#25. Route `/stock?tab=&add=`.

**Layout:** 4 KPI cards (`repeat(4,1fr)`) → SegmentedControl (420 px) "Overview" / "Wastage" / "Mismatches" (label "Mismatches · {n}" when n > 0) → tab body.

| KPI (#20 `kpis`) | Value | Sub | Colour |
|---|---|---|---|
| "Stock value at cost" | Owner `stockValueAtCostPaise`; Manager "₹ ••••" (02 §7.1 [Decision]) | "{trackedCount} tracked items" | default |
| "Running low" | `runningLow.count` | names joined ", " or "Nothing low" | amber if > 0 |
| "Wastage today" | `wastageToday.costPaise` (2 dp) | "{entries} entries at cost price" | danger |
| "Count mismatches" | `mismatchCount` | "Count & correct below" / "All counts match" | amber if > 0, else success |

**Overview tab:** table "Product" (icon + "{name} ({nameHi})") · "Stock" (`formatQty`, negative shown as-is) · "Level" (6 px bar, width = on-hand ÷ 50 kg for kg/g items or ÷ 30 units otherwise, clamped 2–100 %, `--accent` when ≤ 3 else `--leaf-500`) · action tonal "Add stock" (Can `stock:adjust`) → `?add={productId}`. Only tracked products (server). Empty: "No tracked products. Turn on stock tracking in Products." [Decision].

**Add stock modal** (420): title "Add stock · {name}", sub "Now {qty}"; big QtyField (52 px, `700 20px` Jakarta) placeholder "Quantity received ({unit})"; chips "+5 {unit}", "+10 {unit}", "+25 {unit}" **set** the field (not add) [Confirmed]; "Cancel" / "Add to stock" (disabled until qty > 0 [Decision — design silently ignores 0]). Submit → `POST /stock/receipts` (Idem) → close → toast "{name} +{qty} added" (e.g. "Tomato +5 kg added") [Confirmed]. Errors: `422 PRODUCT_NOT_TRACKED` / `409 PRODUCT_ARCHIVED` → toast server message + close; `400` → field error.

**Wastage tab** (two columns `380px | 1fr`):

| Part | Spec |
|---|---|
| Form card "Record wastage" | "Product" Select (all products from #14 `filter=all`, label "{name} ({nameHi})"; default first product in catalogue order); "Quantity ({unit})" QtyField placeholder "e.g. 1.5" (kg for `g` items); "Reason" chips "Spoiled" (default), "Damaged", "Free sample", "Count correction", "Self use" → `spoiled/damaged/free_sample/count_correction/self_use`; preview line: Owner with a quantity → "≈ ₹{qty × cost} at cost · stock goes down" (local preview, 2 dp), otherwise / Manager "Cost is worked out from the cost price" [Confirmed copy; Manager variant Decision]; "Save wastage" disabled (grey) until quantity > 0 [Confirmed] |
| Save | `POST /stock/wastage` (Idem) → quantity cleared (product and reason kept), new log row flashes `vpLeaf`, toast "Wastage saved · {name}" [Confirmed]. `400` "Enter the quantity." → field error |
| Log "Today's wastage" | Header + total "{₹} at cost" (`summary.totalCostPaise`, danger); rows (#23, infinite): icon, name, qty, reason chip (danger tone, label map), cost (2 dp), time "3:42 PM"; empty "No wastage recorded today." [Decision]; no edit/delete [Confirmed absent] |

**Mismatches tab** (#24): empty state (96 px `--leaf-50` circle, 44 px check icon `--leaf`) "All counts match" / "Mismatches appear when the counter sells more than the system shows." [Confirmed]. Row per product: name; amber note "Counter sold more than stock on {DD-MM-YYYY}. Count the shelf and correct." with `mismatchSince` (fixes the hard-coded date — D7; when null "Counter sold more than stock. Count the shelf and correct." [Decision]); "System shows" `formatQty` (may be negative); "Counted now ({unit})" QtyField placeholder "Count on shelf"; primary "Count & correct". Blank → toast "Enter the counted quantity" (alert) [Confirmed]; negative not typeable. Submit → `POST /stock/counts` (Idem) → row disappears, toast "{name} corrected to {qty}" [Confirmed].

**Permission variants:** Manager — "Stock value at cost" masked; all actions allowed (`stock:adjust`); wastage costs visible (AB-OQ-12).

**States:** KPI skeletons; table skeleton; per-tab ErrorState. SSE `stock.changed` (POS sales) refreshes levels and mismatches live.

### C.9 Customers

Source: [customers.md](../admin/pages/customers.md); design B.2 §5; endpoints #26–#30. Route `/customers?filter=&q=&customer=`.

**Layout:** toolbar → virtualised table → Customer drawer (560).

| Region | Spec |
|---|---|
| Toolbar | Search "Name or mobile" (300 px; server rule: ≥ 3 digits matches the normalised mobile, else name — fixes B18); chips "All {allCount}" / "Udhaar {udhaarCount}" (count opacity .6) → `filter`; right "Udhaar outstanding ₹{udhaarOutstandingPaise}" [Confirmed] |
| Table (#26, infinite) | Columns `minmax(240px,2fr) 90px 160px 90px 110px 130px 100px`: **"Customer"** (40 px initials Avatar, "Mr. " stripped; name; mobile "+91 98111 22334") · **"Pincode"** (blank allowed) · **"Type"** (tag chips except "online": Counter, Udhaar, Weekly) · **"Visits"** · **"Lifetime"** (`lifetimeSpendPaise`, OD-27) · **"Last seen"** (relative: "just now", "{m} min ago", "{h} h {m} m ago" under 24 h, "Yesterday", else "DD-MM-YYYY" — fixes D9 [Decision]) · **"Due"** (amber `udhaarDuePaise` or "—"). Row → `?customer={id}` |
| Empty | No match: "No customers match." [Decision]; none at all: "Customers appear here when the counter adds a mobile number to a bill." [Decision] |

**Customer drawer:**

| Part | Data | Spec |
|---|---|---|
| Header | #27 | 52 px Avatar, name `700 20`, "{mobile} · {pincode}" (pincode omitted when blank), close X |
| Stat tiles | #27 `stats` | "Lifetime", "Udhaar due", "Counter visits", "Average bill" [Confirmed] |
| Udhaar card (only when `hasLedger`) | #27, #28 | `--amber-50` header with book icon "Udhaar due" and "Limit ₹{limit}" (`limitPaise` null → "No limit set" [Decision]); due `800 36px` (FlashValue after a payment); progress bar due ÷ limit on `rgba(138,100,0,.15)` track (hidden without a limit). Ledger rows: date `DD-MM-YYYY` · description (server text, e.g. "Credit bill VP-C-2627-000088", "Payment received VP-P-2627-000017") · amount "+₹850" (`--amber-text`, positive) / "−₹500" (`--success`, negative) · running balance |
| Receive payment (Can `customers:receive_payment`) | — | Button "Receive payment" → panel with ₹ MoneyField + chips "₹500", "₹1,000", "₹1,500", "Full" (= due); the button becomes "Confirm payment", then "Confirm payment · ₹{min(amount, due)}" once an amount is typed (the cap is shown before sending — E6 [Decision]); ghost "Cancel" closes the panel [Decision]. Amount blank/0 → toast "Enter an amount" (alert) [Confirmed]. When due is ₹0 the button is replaced by the text "Nothing due" [Decision] |
| Submit | #30 (Idem) | Success → panel closes, due flashes, toast "₹{a} received · receipt {receipt.code}" (e.g. "₹1,200 received · receipt VP-P-2627-000019") [Confirmed]. `422 UDHAAR_AMOUNT_INVALID` → toast "Enter an amount" |
| Bill history | #29 (infinite, "Show more" button) | Title "Bill history"; rows "Counter bill {billNo}", sub "{relative time} · {modes joined ' + '}" (Cash/UPI/Udhaar), amount; row → `/invoices?bill={billNo}` [Decision — design rows not clickable]; empty "No bills yet." [Decision] |

**Permission variants:** none (both roles have `customers:*`). Customer create/edit/merge/delete are not available [Confirmed absent].

**States:** table skeleton rows; drawer skeleton; ledger and bills each with their own loading/error.


### C.10 Invoices

Source: [invoices.md](../admin/pages/invoices.md); design B.2 §6; endpoints #31–#33, #87. Route `/invoices?type=&q=&paper=&bill=`.

**Purpose:** find any counter bill, see exactly what was printed (incl. revision notes) and reprint it. Bills are read-only in Admin (OD-33).

**Layout:** two columns `minmax(0,1fr) 520px`; left = toolbar + virtualised bill table; right (sticky `top: 24px`) = paper switch + receipt preview + action tile.

| Region | Spec |
|---|---|
| Toolbar | Search "Bill number or customer" (server `q`; ≥ 3 digits also matches mobile); chips "All" / "Counter" / "Edited" → `type`: All and Counter send no status filter, Edited sends `status=edited` (voided not included) [Confirmed mapping] |
| Table (#31, infinite, sort `-createdAt`) | Columns `180px 90px minmax(0,1fr) 110px 90px 90px`: **"Number"** (JetBrains Mono 13 px) · **"Type"** (StatusChip: completed → "Counter", edited → "Edited", voided → "Voided") · **"Customer"** (`customerName`, else "Walk-in" [Confirmed fallback]) · **"Payment"** (see rule) · **"Amount"** (stored `totalPaise`; voided shows ₹0 in `--ink-3`) · **"Time"** ("12:52 PM" for today's business date; "DD-MM-YYYY" for older bills with the time in the `title` [Decision — the prototype held one day]). Rows 52 px; selected row = left bar `--primary` + `--leaf-50`; click → `?bill={billNo}` (push) |
| Payment rule [Decision — fixes B12] | From `payments` nets: modes with net > 0 joined " + " in the order Cash, UPI, Udhaar (e.g. "Cash + UPI"); a mode with net < 0 is appended as "{Mode} −₹X" in `--danger` (refund in another mode); all zero → "—" |
| Selected bill | `bill` param; when absent, the first row of the current list is previewed (not written to the URL); if the bill is filtered out of the list, the preview keeps showing it [Confirmed] |
| Paper switch | SegmentedControl "80 mm" / "58 mm" (`paper`, default 80) + caption "Thermal preview · 1-bit" [Confirmed]; not persisted beyond the URL, not linked to a terminal |
| Receipt preview | Tray `--surface-3`, radius 20, `max-height: 560px`, scroll; `<ThermalReceipt model={toReceiptModel(bill, settings, { duplicate: reprintCount > 0 })} paper={paper} />` from `@vp/receipt` (302 px / 11 px at 80 mm; 219 px / 9.5 px at 58 mm — owned by the package) |
| Action tile | Only **"Reprint"** (64 px tile, radius 14, full width of the column, printer icon) — Can `invoices:reprint`. "PDF", "WhatsApp", "Return", "Cancel" are **not rendered** (OD-35, ADR-010, OD-33) [Decision] |

`toReceiptModel` (in `features/invoices/model/`) maps #32 + #87 to `ReceiptModel` — shop name/address/phone from settings; GSTIN line only when `gstMode = 'regular'`; title "TAX INVOICE"/"BILL"; bill number; cashier line "Cashier {shortName} {code} · {terminal.code}"; revision line "REVISED BILL · REV {rev} · WAS ₹{firstTotalPaise}" + " · CN {latestCreditNoteNo}" (prefix "VOIDED" when status voided) [Confirmed]; real date + time "DD-MM-YYYY h:mm AM" (fixes the hard-coded date); customer; lines (full name via `fullName(productName, productNameHi)` → "Tomato (Tamatar)", identical to the POS print, "{qty} x {rate}", amount with 2 decimals; quantity POS-style: weighed < 1 kg "250 g", else "2.500 kg"; counted "6 pc", "1 pkt", "2 bunch", "1 dozen"); "Items {n}" (= number of lines); subtotal; "Round off" (±); "TOTAL"; "Paid: {payment rule}"; footer "Thank you · Fresh Everyday" / `upiId`. All amounts are the **stored** values (no recompute — OD-34).

**Reprint:** `POST /bills/{billNo}/reprints` → on 201 update `reprintCount` in the detail cache → print the receipt with the DUPLICATE mark through `print/printReceipt.ts` (render into a hidden iframe with `@vp/receipt` print CSS `@page` for the chosen paper, call `contentWindow.print()`) → toast "Reprinted · marked DUPLICATE" [Confirmed]. The reprint is recorded before printing so the printed copy carries "DUPLICATE" (OD-38). Rate limited (30/min) → toast "Too many requests. Try again in {n} s.".

**States:** list skeleton; empty filter "No bills for this filter." [Confirmed copy reused]; no bills at all "Bills from the counters appear here." [Decision]; preview skeleton (paper-shaped); preview with no bill "Pick a bill to preview it." [Decision]; `404` for `?bill=` → "Not found." in the preview. SSE `bill.completed` prepends new bills (list invalidation); `bill.edited` refreshes the open preview.

**Keyboard:** rows are links (Enter opens preview, ↑/↓ move focus between rows [Decision]); the paper switch is a radiogroup.

### C.11 Payments & day close

Source: [payments.md](../admin/pages/payments.md); design B.2 §7; endpoints #34–#38; OD-26 (per shop, float entered at close). Route `/payments` (today's business date only — AF-OQ-8).

**Layout:** 4 KPI cards → day-closed banner (when closed) → two columns: left "Count the cash drawer"; right "Expected vs counted" above "UPI received today".

| KPI (#34) | Value | Sub [Confirmed] |
|---|---|---|
| "Cash" | `cashPaise` | "counter sales + udhaar received" |
| "UPI" | `upiPaise` | `upiId` (e.g. "veggiepoint@okaxis") |
| "Total collected" | `totalCollectedPaise` | "cash + UPI today" |
| "Udhaar given" | `udhaarGivenPaise` (amber when > 0) | "added to credit book today" |

**Count the cash drawer** (left card): title "Count the cash drawer", sub "All counters · {DD-MM-YYYY}" [Decision — replaces the hard-coded "Counter 1 · Ramesh"; close is per shop]. Nine `DenominationRow`s ₹500, ₹200, ₹100, ₹50, ₹20, ₹10 ("Note" pill) and ₹5, ₹2, ₹1 ("Coin" pill in amber tones) [Confirmed]: 56 px row, label + pill, `Stepper` (− / number input 64×36 / +, aria "Less"/"More"), row total. Counts clamp `max(0, v|0)` [Confirmed]; initial counts 0 [Decision — prototype sample counts are not data]; footer "Notes ₹X · Coins ₹Y" and "Counted cash" `700 24px`.

**Expected vs counted** (right card, data #36):

| Element | Spec |
|---|---|
| "Opening float" | MoneyField, default `suggestedOpeningFloatPaise` (OD-26: float entered at close) [Decision label] |
| "Expected" box (`700 32px`) | `openingFloat + expected.expectedExcludingFloatPaise` (FE preview; server recomputes); caption "Opening ₹{float} + cash sales − refunds" [Confirmed wording with real float]; disclosure "How it's worked out" [Decision] listing "Opening float", "Cash sales", "Cash collected on bill edits", "Udhaar received in cash", "Refunds in cash" from `expected.*` |
| "Counted" box | drawer total, caption "From the drawer count"; FlashValue on change [Confirmed] |
| Difference banner | 0 → "Perfect close · counted matches expected" (success, star `--accent`); counted < expected → "Short ₹{diff}" (amber, alert); counted > expected → "Excess ₹{diff}" (info, alert) [Confirmed] |
| Reason chips | Only when difference ≠ 0, under "Reason for the difference (required)": "Wrong change given", "Petty expense", "Counting error", "Other" → `wrong_change`, `petty_expense`, `counting_error`, `other`; "Other" has no text field [Confirmed]; a chosen reason is sent only while the difference ≠ 0 [Decision] |
| "Approve day close" | 48 px primary, disabled (grey) until difference = 0 or a reason is chosen [Confirmed E18] |

Approve → `POST /day-closes` (Idem) `{ businessDate, openingFloatPaise, denominations: {"500":n,…,"1":n}, differenceReason? }` → 201 → banner appears (`vpFlip` 280 ms), toast "Day closed" [Decision — the design's "Day closed · summary sent to owner" promises a message that no channel sends (ADR-010)]. Errors: `409 DAY_ALREADY_CLOSED` → toast server message "This day is already closed." + refetch; `422 DAY_CLOSE_REASON_REQUIRED` → error under the chips "Reason for the difference (required)".

**Day-closed banner** (status `closed`): 56 px icon circle (star `--accent` when `differencePaise = 0`, else check `--leaf`); title "Perfect close · {DD-MM-YYYY}" / "Day closed · {DD-MM-YYYY}"; sub "Expected ₹{expectedCashPaise} · counted ₹{countedCashPaise}" + " · short ₹X ({reason label})" / " · excess ₹X ({reason label})" + " · approved by {approvedBy.name}" (real approver — fixes the hard-coded name) [Confirmed format]; button "Reopen · owner only" (Can `day_close:reopen`; hidden for the Manager). While closed, the drawer and expected cards are **read-only** and show the stored denominations, float and expected (fixes the live-recomputing banner). If the live expected (float + current `expectedExcludingFloatPaise`) differs from the stored one, an info Notice shows "Sales after the close changed expected cash to ₹{X}." [Decision].

**Reopen:** button → ConfirmDialog "Reopen {DD-MM-YYYY}?" with body "The close is undone so the cash can be counted and approved again." and optional "Reason (optional)" TextField (≤ 120) → `POST /day-closes/{date}/reopen` → toast "Day reopened" [Decision]; status `reopened`: counts become editable, prefilled with the stored denominations and float, reason chip cleared (fixes sticky chip); Notice "Reopened by {name} at {h:mm AM}. Count and approve again." [Decision]. `409 DAY_NOT_CLOSED` → toast + refetch.

**UPI received today** (#35): header "UPI received today" + "{n} of {N} matched with the bank app" (success) [Confirmed]; rows: 20 px checkbox (radius 6; ticked `--leaf` with check), bill number in mono as the reference (POS captures no UPI reference [Inferred]), time, amount; `direction = 'collect'` rows carry a small tag "Collected on edit" [Decision]; ticks are component state only, not required for closing, reset on reload (AB-OQ-23); empty "No UPI payments yet today." [Decision]. Checkbox rows are `<label>` + native checkbox (Space toggles).

**Permission variants:** both roles count and approve (`day_close:approve`); only the Owner reopens.

**States:** KPI/card skeletons; ErrorState per card; SSE `bill.completed`/`bill.edited`/`customer.updated` refresh KPIs, expected and UPI list live; `day_close.changed` (another browser) refreshes status.

```mermaid
stateDiagram-v2
    [*] --> Open: GET day close for today, status open
    Open --> Balanced: counted = float + expected
    Open --> NeedsReason: counted ≠ expected
    NeedsReason --> Ready: reason chip chosen
    Balanced --> Closed: Approve day close (POST, Idempotency-Key)
    Ready --> Closed: Approve day close
    Closed --> Reopened: Reopen · owner only (confirm)
    Reopened --> Balanced
    Reopened --> NeedsReason
    Closed --> Closed: SSE day_close.changed / sales after close (notice)
```

### C.12 Reports

Source: [reports.md](../admin/pages/reports.md); design B.2 §8; endpoints #39–#41; OD-35, OD-37.

**Hub** (`/reports`): grid `repeat(4,1fr)` of cards (radius 20, `min-height: 160px`, 44 px tinted icon radius 14, title `700 16`, description; hover `translateY(-2px)`).

| Card (exact title — description) [Confirmed] | v1 |
|---|---|
| "Daily sales" — "Bills, sales and average bill by day" | link → `/reports/daily-sales` |
| "Payment modes" — "Cash and UPI, day by day" | link → `/reports/payment-modes` |
| "Wastage" — "What spoiled, why, and what it cost" | link → `/reports/wastage` |
| "Product sales" — "Best and slowest sellers" · "Customers" — "New vs returning, top buyers" · "Udhaar book" — "Who owes what, by age" · "GST summary" — "Shown when GST registered" · "Stock movement" — "Received, sold, wasted, corrected" | **Next build — shown disabled** [Decision, OD-35]: opacity .6, no hover lift, `aria-disabled="true"`, still focusable; click/Enter → toast "{title}: next build" (info icon) [Confirmed toast] |

**Report view** (shared): back button "Reports" (arrow icon) → `/reports`; title (`700 22`) = report name; range chips "Today" / "Last 7 days" (default) / "This month" → `range` → `{from, to}` (today…today, today−6…today, 1st…today via `@vp/domain` business date) — functional (OD-37); "Export Excel" **not rendered** (OD-35) [Decision]; 4 KPI StatCards; chart card (220 px tall, bars max 180 px, radius `8px 8px 0 0`, `vpGrowY` 30 ms stagger, value label on top, legend squares); table (rows 48 px; total row weight 700 with `--line-strong` top border). Day labels "Wed 11" style and "Today" for today; for "This month" the day number. Header title stays "Reports".

| Report | KPIs | Chart | Table |
|---|---|---|---|
| **Daily sales** (#39) | "Sales · 7 days" (label by range: "Sales · today", "Sales · 7 days" [Confirmed], "Sales · this month" [Decision]) = `totals.salesPaise`, sub "▲/▼ {x}% vs previous week" (by range: "vs yesterday" / "vs previous week" / "vs previous period"; null → no sub) from `previousPeriod.deltaPct` · "Bills" = `totals.bills`, sub "counter bills" · "Average bill" = `totals.averageBillPaise`, sub "per bill" · "Best day" = `bestDay` "{Ddd D}" (e.g. "Sun 15"), sub its sales; null → "—" | "Sales by day"; legend "Sales" (`--primary`), "Today (live)" (`--accent`); bar label "{x.x}k" | "Day", "Bills", "Sales", "Average bill" + "Total" row |
| **Payment modes** (#40) | "Cash" = `totals.cashPaise`, sub "{cashSharePct}% of sales" · "UPI" = `totals.upiPaise`, sub "{upiSharePct}% of sales" [Decision — the design's fixed " · growing" asserts a trend that is not computed] · "Udhaar given" = `totals.udhaarGivenPaise`, sub "on credit in this period" [Decision; design "today, on credit"] · "Split bills" = `totals.splitBills`, sub "cash + UPI together" | "Cash vs UPI"; stacked bars, legend "Cash" (`chart.cash`), "UPI" (`chart.upi`); label = day total in k | "Day", "Cash", "UPI", "UPI share" (no total row) [Confirmed] |
| **Wastage** (#41) | "Wastage · 7 days" (range label as Daily) = `totals.costPaise` (2 dp, danger), sub "{pctOfSales}% of sales" (one decimal; null → no sub) · "Top item" = `topItem.name`, sub "{qty} · mostly {reason label}" · "Top reason" = reason label, sub "{sharePct}% of wastage" · "Today" = today's `days[]` cost (range without today → "—"), sub "at cost" [Decision — the API gives no per-day entry count] | "Wastage at cost by day"; legend "Wastage ₹"; bars `--danger`, today `--accent`; label "₹{rounded}" | "Product", "Quantity", "Main reason", "Cost" (from `products`) |

Empty periods: charts show zero bars (one per day — the API returns zeros); tables "No bills in this period." / "No wastage in this period." [Decision]. Reports show no Manager-hidden fields (wastage cost visible — AB-OQ-12). Today's figures refresh on `bill.*` / `stock.changed` events.

### C.13 Employees & salary

Source: [employees-and-salary.md](../admin/pages/employees-and-salary.md); design B.2 §9; endpoints #42–#50, #53. Route `/employees?status=&q=&employee=&add=&advance=`.

**Layout:** KPI row → (Notice when no pay month is open) → toolbar → table (`min-width: 1000px`) → Employee drawer (640) / Add employee modal (560) / Pay advance modal (520).

| KPI (#42 `summary`) | Owner | Manager |
|---|---|---|
| "Active staff" | `activeCount`; sub "{inactiveCount} inactive · {withPosLogin} with POS login" | same |
| "Monthly payroll" | `monthlyPayrollPaise`; sub "fixed salaries before deductions" | "₹ ••••" |
| "Paid · {Mon YYYY}" (`payPeriod.month`) | "{paidCount} of {activeCount}" (success); sub "salary due by {DD-MM-YYYY}" | same |
| "Still to pay" | `stillToPayPaise` (danger > 0, success 0); sub "{stillToPayCount} people · partial or pending" | "₹ ••••", sub same |

`payPeriod = null` (no open month): KPI 3 label "Paid", value "—", sub "No pay month open"; amber Notice above the toolbar "No pay month is open. Open {Mon YYYY} to record salaries." with the Owner's "Open {Mon YYYY}" button [Decision, OD-25].

**Toolbar:** search "Name, role, ID or mobile" (server `q`); label "{Mon YYYY} salary"; chips "All", "Paid", "Partial", "Pending" with `chipCounts` (inactive employees only under All) [Confirmed]; Owner (`payroll:pay`): ghost button "Open {next Mon YYYY}" → confirm → `POST /pay-periods` → toast "Pay month {Mon YYYY} opened" [Decision, OD-25; next month = latest `GET /pay-periods` month + 1, or the current calendar month when none]; Owner (`employees:manage`): primary "Add employee" (+) → `?add=1`.

**Table** columns `minmax(220px,2fr) 150px 120px 120px 170px 160px` — **"Employee"** (initials Avatar, name, mono code, info pill "POS {CSH-id}" when `posLogin`) · **"Role"** (designation label + `shiftText` below) · **"Joined"** (`DD-MM-YYYY`, tenure below: "new this month", "{n} mo", "{y} yr {m} mo" against today's business date) · **"Monthly salary"** (‡ "₹ ••••") · **"Contact"** (mobile) · **"{Mon YYYY}"** (StatusChip "Paid"/"Partial"/"Pending"/"Inactive" + sub: Partial "₹{left} left" (Manager: no sub); Pending "overdue since {dueOn}" only when today > `dueOn`, otherwise "due {dueOn}" [Decision — design always said overdue]; Paid "on {lastSalaryPaidOn}"; Inactive none). Rows 64 px, order by code [Confirmed]; row → `?employee={code}`. Empty: "No employees match." [Confirmed].

**Employee drawer** (`EmployeeDrawer`, exported for Expenses; data #43, plus #53 for the advance card):

| Part | Owner | Manager / preview |
|---|---|---|
| Header | Avatar, name, "{code} · {designation} · {Active\|Inactive}", "Edit" (when not editing), close X | no "Edit" |
| Stat tiles | "Monthly salary" (sub shift) · "Joined" (sub tenure) · "Salary paid in {YYYY}" (sub "{salaryPaymentsCount} payments on file") · "Advance outstanding" (sub "₹{emi} / month from salary" or "nothing to recover") [Confirmed] | amounts "₹ ••••"; amount subs hidden |
| Salary card "{Mon YYYY} salary" | "Paid ₹{paid} of ₹{due} · due {DD-MM-YYYY}", StatusChip, 8 px progress `--leaf` (paid ÷ due); when a recovery applies: "Gross salary" ₹, "Advance recovery · deducted on payment" (not booked) / "Advance recovered" (booked) "− ₹X" (amber), "Net payable" ₹ [Confirmed]; active employee: primary "Pay ₹{left}" or "Pay advance or bonus" (left = 0) | StatusChip + "due {DD-MM-YYYY}" only; lock line "Only the owner can see amounts and pay salaries." [Confirmed] |
| Pay form (opens on first press) | see below | — |
| "Salary advance" card | sub "₹X outstanding · ₹Y deducted each month" / "₹X outstanding · no deduction set" / "No advance running" [Confirmed] (values from #53); button "Pay advance" (Can `advances:pay`, active employees only [Decision, AB-OQ-22]) → `?advance={code}` | amounts masked like the rest of the drawer ("₹ •••• outstanding · ₹ •••• deducted each month"; "No advance running" when #53 shows no balance) [Decision, AF-OQ-16]; "Pay advance" allowed (C4) |
| "Employee details" | tiles "Role / designation", "Mobile", "Email" ("—"), "Shift" ("{shift} · weekly off {day}"), "Address", "Emergency contact", "ID proof", "Salary account", "POS login" ("{CSH-id} · {Cashier\|Manager}" + " · disabled", or "No POS login"), "Leaves this month" ("{n} days") [Confirmed] | "Salary account" "••••" |
| "Salary payment history" | columns "Month", "Type", "Amount", "Paid on", "Mode", "Reference"; newest first; type pills; recovery "− ₹X"; reference mono (`reference` or code) with the note in amber below; empty "No payments yet. First salary is due on {DD-MM-YYYY}." [Confirmed] | amounts "₹ ••••" |

**Pay form** (Owner, active employee; `payroll:pay` for salary/bonus, `advances:pay` for advance):

| Field | Spec |
|---|---|
| Defaults | Amount = `salaryCard.leftPaise` (blank if 0); "Paid by" = Cash when `details.paysCashOnly`, else UPI; type = Salary when left > 0, else Advance [Confirmed] |
| "Payment type" | chips "Salary" / "Advance" / "Bonus" (choosing Salary resets Amount to left) |
| "Amount" | MoneyField |
| "Reference (optional)" | placeholder "UPI ref, NEFT no., voucher" |
| "Recover from salary over" (Advance only) | chips "1 month", "2 months", "3 months", "4 months", "6 months" (default 1); note "₹{advanceInstalmentPaise(amount, months)} a month will be deducted from salary · booked under Staff advances in expenses", before an amount "Booked under Staff advances in expenses" [Confirmed] |
| "Paid by" | chips "Cash" / "UPI" / "Bank" |
| Buttons | primary "Confirm payment" → "Confirm payment · ₹{amount}"; "Cancel" closes the form |
| Validation (after submit; first failing) | "Enter an amount." · "{Mon YYYY} salary is already fully paid. Use Advance or Bonus." · "Only ₹{left} of {Mon YYYY} salary is left. Pay the extra as Bonus." · "An advance can’t be more than one month’s salary (₹{salary})." [Confirmed; E7, E9]; Bonus has no cap |
| Submit | `POST /employees/{code}/payments` (Idem) `{ kind, amountPaise, mode, reference?, recoveryMonths? }` → form closes, toast "{Salary\|Advance\|Bonus} ₹{amount} paid to {first name}" [Confirmed]; drawer/table/KPIs refresh |
| Server errors | `SALARY_ALREADY_PAID`, `SALARY_EXCEEDS_REMAINING`, `ADVANCE_EXCEEDS_SALARY` → error line with server message; `NO_OPEN_PAY_PERIOD` → toast "Open the next pay month first." + refetch periods; `EMPLOYEE_INACTIVE` → toast |

**Edit details** (Owner, `employees:manage`; PATCH #45 with dirty fields + If-Match): card with 1.5 px `--primary` border; fields "Role / designation", "Monthly salary (₹)", "Mobile", "Email", "Shift", "Weekly off", "Address", "Emergency contact", "ID proof", "Salary account" (name and joining date not editable) [Confirmed]; status Toggle "Active employee" / "Inactive · left the shop"; validation order "Role is required." · "Enter a monthly salary." · "Enter a 10-digit mobile number." (server, 04 #45) · "This mobile number belongs to another employee." (server 409) · masked fields "Enter only the last 4 digits, e.g. HDFC •••• 2207." (server); "Cancel" / "Save changes". Switching to Inactive when the employee has an **active** POS login asks first ([C.18.2](#c182-confirmation-policy-d4)). Success toast "{first name} updated" + " · new salary ₹X" when the salary changed [Confirmed] + " · POS login {CSH-id} disabled" when `cashierDisabled` [Decision]. Re-activating does not re-enable the POS login (E14) — the details tile then reads "{CSH-id} · Cashier · disabled".

**Add employee modal** (`?add=1`, Owner): fields "Full name" (placeholder "e.g. Imran Shaikh"), "Mobile" ("+91 98200 00000"), "Joining date" (DateField, default today), "Monthly salary (₹)" ("12000"), "Shift" (default "9 AM – 6 PM"; blank → omitted so the server default applies [Decision]); "Role / designation" chips "Cashier", "Store manager", "Delivery rider", "Packer & helper", "Cleaner" → `cashier/store_manager/delivery_rider/packer_helper/cleaner`; Toggle "Create POS login" shown only for Cashier and Store manager (default on), note "New POS ID with a 4-digit PIN · can bill on any counter" [Decision — the design's "New ID CSH-NNN …" needs a next-code preview the API does not offer, Z-2]. Validation (after submit) [Confirmed]: "Enter the full name." · "Enter a 10-digit mobile number." · "This mobile number is already on the staff list." (server 409 → Mobile) · "Enter the monthly salary." · "Pick the joining date.". Submit `POST /employees` → modal closes → with `posLogin`: **PIN-once dialog** ([C.18.3](#c183-pin-shown-once-dialog)) titled "{name} added · {EMP-id}" with "POS login {CSH-id} · {Cashier\|Manager}" and the PIN; without: toast "{name} added · {EMP-id}" [Confirmed]. `409 DUPLICATE_CASHIER_NAME` → error line (server message).

**Pay advance modal:** specified once in [C.14](#c14-expenses--advances) (`PayAdvanceModal`, exported by `employees`).

**Permission variants:** Owner — everything; Manager — page and drawer visible with every amount masked, no "Add employee", no "Edit", no pay form, no "Open … month"; "Pay advance" allowed. 

**States:** KPI/table skeletons; drawer skeleton; history empty text; SSE `staff.changed` refreshes.

```mermaid
sequenceDiagram
    participant O as Owner
    participant D as EmployeeDrawer
    participant API as admin-api
    O->>D: "Pay ₹4,000" (first press)
    D-->>O: pay form: Salary · ₹4,000 · UPI
    O->>D: "Confirm payment · ₹4,000"
    D->>D: zod: amount > 0, ≤ left (₹4,000)
    D->>API: POST /employees/EMP-003/payments {kind:'salary', amountPaise:400000, mode:'upi'} + Idempotency-Key
    alt 201
        API-->>D: {payments: [recovery ₹1,000, salary ₹4,000], salaryCard}
        D-->>O: toast "Salary ₹4,000 paid to Pooja", card shows Paid
        API-->>D: SSE staff.changed → employees, advances, expenses, dashboard refetch
    else 422 SALARY_EXCEEDS_REMAINING
        API-->>D: "Only ₹… of Oct 2026 salary is left. Pay the extra as Bonus."
        D-->>O: error line, same Idempotency-Key reused on retry only if the body is unchanged
    end
```


### C.14 Expenses & advances

Source: [expenses.md](../admin/pages/expenses.md); design B.2 §10; endpoints #46 (via drawer), #47, #50–#67. Route `/expenses?tab=&month=&category=&status=&q=&expense=&pay=&employee=&advance=`.

**Layout:** header row: SegmentedControl (480 px) "Overview" / "All expenses" / "Staff advances" → `tab`; right: secondary "Pay advance" (wallet icon, Can `advances:pay`) → `?advance=new`; primary "Add expense" (+, Can `expenses:write`) → `?expense=new` [Confirmed]. Overlays: Expense form modal (600), Pay advance modal (520), EmployeeDrawer (from `employees`), photo Lightbox.

#### Overview tab (#55 for the current month, #66)

| Element | Spec |
|---|---|
| KPI "Spent · {Mon YYYY}" | `kpis.spentPaise`; sub "▲/▼ {n}% vs {PrevMon} 1–{D} · {payments} payments" (e.g. "▲ 3% vs Oct 1–17 · 16 payments"); null delta → "{payments} payments" [Confirmed format] |
| KPI "Stock purchases" | `stockPurchasesPaise`; sub "{stockPurchasesSharePct}% of spending · mandi & suppliers" |
| KPI "Bills to pay" | `billsToPay.totalPaise` (danger > 0, success 0); sub "{count} bills · next due {DD-MM-YYYY}" ("1 bill · …") or "nothing due" |
| KPI "Advances outstanding" | `advancesOutstanding.totalPaise` (amber); sub "{staffCount} staff · recovered from salary" |
| "Spending vs budget · {Mon YYYY}" | sub "₹{spentInBudgetedPaise} of ₹{totalBudgetPaise} budget used · {usedPct}%"; one row per `budget.rows` (server order): colour square (API colour), name, amount, status text — `recovered_from_salary` "recovered from salary"; `no_budget` "no budget"; `over` "₹{overPaise} over ₹{budgetPaise}" (danger text and bar); `within` "{pct}% of ₹{budgetPaise}"; 6 px bar = min(100, pct) when budgeted, else share of the month's spend [Confirmed] |
| Budget editor (Owner, `budgets:edit`) | "Edit budgets" (hidden while editing) → a ₹ MoneyField per non-recoverable category prefilled from #66 (blank when 0); "Cancel" / "Save budgets" → `PUT /expense-budgets` with every editable category `max(0, round(rupees))`, blank → 0 → toast "Monthly budgets saved" [Confirmed] |
| "Bills to pay" | header "₹{X} pending" / "all paid"; rows (`billsToPay`, due asc): colour square, payee, "Overdue since {DD-MM-YYYY}" (danger, `overdue`) / "Due {DD-MM-YYYY}" (amber) + " · {category}", amount, tonal "Mark paid" → `?pay={code}`; empty "Nothing due. Add a bill as “to pay later” to track it here." [Confirmed] |
| "Running advances" | button "Open" → `tab=advances`; rows: initials, name, "₹{emi} / month from salary · {monthsLeft} left" or "no deduction set", balance; row → `tab=advances`; empty "No advances running. Pay one from the button above when a staff member asks." [Confirmed] |
| "Last 3 months" | StackedBarChart 3 columns, 230 px; labels "{Mon YYYY}" and the current "{Mon YYYY} · to date"; total label on top; segments by group (Stock purchases `chart.cash`, Staff `--primary`, Rent & utilities `chart.upi`, Running costs `--accent`); legend "Stock purchases", "Staff", "Rent & utilities", "Running costs" [Confirmed] |
| "Recent expenses" | newest 6 paid entries (`recent`): colour square, payee, "{DD-MM-YYYY} · {category} · {mode}", camera icon (title "Bill photo attached") when `hasPhoto`, amount; "See all" → `tab=list`; row: manual → `?expense={code}`, payroll → `?employee={employeeCode}` [Confirmed] |

#### All expenses tab (#56, infinite; #57)

| Element | Spec |
|---|---|
| Filters | Search "Paid to, reference or ID" (server `q`); month chips: current month, previous two months ("Nov 2026", "Oct 2026", "Sep 2026") and "All" → `month=YYYY-MM\|all` (default current); category Select "All categories" + all 10 categories (incl. payroll ones) → `category`; status chips "All" / "Paid" / "To pay" → `status=paid\|unpaid` [Confirmed] |
| Summary | "{count} entries · ₹{paidPaise} paid" + " · ₹{unpaidPaise} to pay" when > 0 ("1 entry …") [Confirmed]; note "Salaries and advances come in automatically from Employees & salary." [Confirmed]; secondary "Export CSV" (download icon, Can `expenses:export`) |
| Table | Columns `100px 110px minmax(220px,2fr) 180px 70px 100px 110px 120px 56px`: **"Date"** · **"Entry"** (mono) · **"Paid to"** (bold payee + second line "{reference} · {note}", "From Employees & salary" for payroll, or "—") · **"Category"** (colour square + name) · **"Mode"** ("Cash"/"UPI"/"Bank"/"Card"/"—") · **"Entered by"** (`enteredBy.name` or "Payroll") · **"Amount"** · **"Status"** (unpaid: "Due {date}" amber / "Overdue {date}" danger; payroll "Payroll" info; else "Paid" success) · **"Bill"** (camera IconButton `aria-label="Bill photo"` when `hasPhoto`, else "—") [Confirmed columns] |
| Bill column [Decision — D6, Z-1] | The design's 36 px thumbnail needs the photo file id, which the list row does not carry (Z-1); v1 shows a camera icon button that opens the Lightbox (fetching `GET /expenses/{code}` for `photo.fileId`) — the thumbnail returns once Z-1 lands. The button is separate from the row click. |
| Row click | manual → `?expense={code}`; payroll (`source = 'payroll'`) → `?employee={employeeCode}` (EmployeeDrawer over this page) [Confirmed] |
| Empty | "No expenses match these filters." [Confirmed] |

**Export CSV:** `GET /expenses/export.csv` with the same `month`, `category`, `status`, `q` → read as Blob, filename from `Content-Disposition` (`veggie-point-expenses-{YYYY-MM|all}.csv` [Confirmed]), download via an object URL, toast "{n} expenses exported" with `n` from `X-Total-Count` [Confirmed]. Server-generated (04 #57) so the export covers the whole filtered set, not just loaded pages. `429` → toast "Too many requests. Try again in {n} s.".

#### Staff advances tab (#52, #51, #47)

| Element | Spec |
|---|---|
| KPI strip | "Outstanding" (amber) · "Recovery in {Mon YYYY} salary" · "Staff with an advance" · "Advances given in {YYYY}" [Confirmed] |
| "Running advances · recovered from salary" | Columns **"Employee"** (initials, name, code — button → `?employee={code}`) · **"Given"** · **"Recovered"** (success) · **"Balance"** (amber, bold) · **"Monthly deduction"** (`emiPaise` or "Not set"; below "{n} months left" / "1 month left" or "no deduction"; Owner (`advances:change_emi`): 30 px −/+ Stepper buttons aria "Less"/"More" changing by ₹500, clamped client-side to 0…balance before `PUT /employees/{code}/advance-emi`; no toast [Confirmed]; button shows a spinner while pending) · **"Next deduction"** (`booked` "₹X deducted from {Mon} salary"; `planned` "₹X from {Mon} salary"; `next_month` "From next month’s salary"; `not_set` "Set a monthly deduction") [Confirmed]; empty "No advances running. Everyone is fully recovered." |
| "Advance history" (infinite) | Columns "Entry", "Employee", "Amount", "Reason", "Paid on", "Recover over" ("{n} months"), "Per month", "Paid by" ("{mode} · {reference}" or "—") [Confirmed]; empty "No advances paid yet." |

#### Expense form modal (600)

| Mode | Opened by | Title | Save button |
|---|---|---|---|
| New, "Already paid" | "Add expense", Dashboard "Add an expense" (`?expense=new`) | "Add expense" | "Save expense" + " · ₹{amount}" when > 0 |
| New, "Bill to pay later" | same, segment switched | "Add expense" | "Save bill" + " · ₹{amount}" |
| Edit | row click (`?expense={code}`, data #59) | "Expense {EXP-id}" | "Save changes" |
| Pay | "Mark paid" (`?pay={code}`), or an unpaid bill switched to "Already paid" | "Pay bill · {EXP-id}" | "Mark paid · ₹{amount}" |

All [Confirmed]. Fields (exact labels): segment "Already paid" / "Bill to pay later" (default Already paid) · "Category" chips with colour dots — the 8 non-payroll categories (`isPayroll = false`), default "Mandi & suppliers" · "Paid to / what for" (placeholder "e.g. Vashi APMC · vegetables") · "Amount" (₹) · "Paid on" / "Bill date" (DateField, default today; "Mark paid" resets it to today, switching segment keeps it [Confirmed]) · "Due date" (DateField on `--amber-50`, only for "Bill to pay later", default today + 7) · "Paid by" / "Will pay by" chips "Cash", "UPI", "Bank", "Card" (default Cash) · "Bill / reference no. (optional)" (placeholder "Invoice, slip or UPI ref") · "Note (optional)" · "Bill photo (optional)".

Validation (after submit, error line above the buttons; re-validates on change — D13): "Enter who was paid or what it was for." · "Enter the amount." · "Pick the date." · "Pick the due date." [Confirmed] · "The due date can’t be before the bill date." [Decision, server 04 #60] · server `409 POSSIBLE_DUPLICATE_EXPENSE` "This looks like {EXP-id}, already saved with the same amount and date." [Confirmed E16; blocks — `confirmDuplicate` is never sent, AB-OQ-27] · server `400 fieldErrors.photoFileId` "Pick the photo again." · server `409 PAYROLL_ENTRY_READ_ONLY` / `EXPENSE_ALREADY_PAID` → error line.

Submit: new → `POST /expenses` (Idem) → toast "Expense ₹X saved · {category}" / "Bill ₹X saved · {category}"; edit → `PATCH /expenses/{code}` (dirty fields, If-Match) → toast "Expense {id} updated"; pay → `POST /expenses/{code}/mark-paid` (If-Match **and** Idem) `{ paidOn: <date field>, mode, …changed fields }` → toast "{payee} marked paid · ₹X" [Confirmed toasts]. Modal closes on success.

**Delete** (Owner `expenses:delete`, existing manual entries): danger-ghost "Delete"; first press turns it `--danger-bg` with "Tap again to delete" (reverts after 4 s or on blur [Decision]); second press → `DELETE /expenses/{code}` (If-Match) → modal closes → toast "Expense {id} deleted" (xCircle) [Confirmed two-tap; the only destructive action without a dialog].

**Bill photo field:**

| Step | Spec |
|---|---|
| Empty | dashed upload row (camera icon) "Take a photo or upload the bill" / "JPG or PNG · kept with this expense" [Confirmed]; `<input type="file" accept="image/*">` (no `capture`) |
| Pick | non-image MIME → toast "Pick a photo (JPG or PNG)" (alert) [Confirmed]; image → `image-resize.ts` scales the longest side to ≤ 1,100 px and re-encodes JPEG q 0.72 (canvas) [Confirmed `readPhoto`]; result > 5 MB → toast "This photo is too big. Pick one under 5 MB." (04 copy) |
| Upload | `POST /expense-photos` multipart field `photo` via XHR (`upload.ts`) with progress; tile shows "Uploading… {p}%" and a 4 px progress bar [Decision]; Save is disabled while uploading; `413`/`415` → toast server message; network → "Couldn't upload the photo. Try again." [Decision] |
| Attached | 64 px thumbnail (`<img src="/api/admin/v1/expense-photos/{fileId}">` — same-origin cookie), "Bill photo attached", file name (new) or "Saved with {EXP-id}", buttons "View" (Lightbox), "Replace" (pick again), "Remove" (danger text; sets `photoFileId: null` on save) [Confirmed] |
| Lightbox | full-screen `rgba(8,20,16,.82)`, image fit, "Close" ✕ top-right; Esc or click closes [Confirmed] |

#### Pay advance modal (520) — `PayAdvanceModal` (owned by `employees`, used here and in the drawer)

| Field | Spec |
|---|---|
| Title / sub | "Pay advance" / "Booked under Staff advances in expenses and recovered from salary." [Confirmed] |
| "Employee" | Select "Select employee" + active employees from #53 as "{name} · {designation label}"; choosing one whose `paysCashOnly` switches "Paid by" to Cash; prefilled when opened from a drawer (`?advance={code}`) with 2 months and Cash/UPI per `paysCashOnly` [Confirmed] |
| Context line | Owner: "Salary ₹{monthlySalary} · advance running ₹{advanceBalance}" + " (₹{emi} / month)" when an EMI exists [Confirmed]; Manager: "Salary ₹ •••• · advance running ₹{balance} (₹{emi} / month)" [Decision, AB-OQ-14] |
| "Amount" / "Reason" | MoneyField; text placeholder "e.g. Medical, school fees" |
| "Recover from salary over" | chips "1 month", "2 months", "3 months", "4 months", "6 months" (default "2 months") |
| Plan line | Owner: "₹{per} a month deducted from salary · net salary becomes ₹{salary − min(salary, emi + per)}"; Manager: "₹{per} a month deducted from salary" [Decision]; before an amount: "Pick how many months to recover it over." (`per = advanceInstalmentPaise(amount, months)`) |
| "Paid by" / "Reference (optional)" | chips "Cash", "UPI", "Bank" (default Cash); placeholder "UPI ref, voucher no." |
| Validation (after submit) | "Pick the employee." · "Enter the amount." · "An advance can’t be more than one month’s salary (₹{salary})." (Owner client-side; Manager gets the server message without the amount) · "Add a short reason." [Confirmed] |
| Save | "Pay advance" + " · ₹{amount}" → `POST /advances` (Idem) → toast "Advance ₹{amount} paid to {first name} · ₹{per} / month from salary" [Confirmed] |

**Permission variants:** Manager — page and all tabs, add/edit/mark paid, photos, CSV, Pay advance; no "Edit budgets", no "Delete", no EMI steppers [Confirmed]; amounts visible on this page (AB-OQ-13).

**States:** per-card skeletons; table skeleton; empty texts above; SSE `expense.changed`/`staff.changed` refresh.

### C.15 Cashiers & POS

Source: [cashiers-and-pos-terminals.md](../admin/pages/cashiers-and-pos-terminals.md); design B.2 §11; endpoints #31, #42, #68–#81, #90; OD-06, OD-08, OD-12. Route `/terminals?tab=…`. Both roles have every control (`pos_admin:manage`, C8).

**Layout:** 4 KPI cards (`repeat(4,1fr)`) → SegmentedControl "Live terminals" / "Cashiers" / "Billing history" with a context button on the right ("Add terminal" secondary + on Live terminals; "Create cashier" primary + on Cashiers) → tab content.

| KPI | Value | Sub [Confirmed] |
|---|---|---|
| "Terminals online" | "{onlineUnlocked} of {terminalsTotal}" (#68 `summary`) | "{billingNow} billing now" |
| "Cashier accounts" | `active` (#77 `summary`) | "{onDuty} on duty · {disabled} disabled" |
| "Counter sales today" | `counterSalesTodayPaise` | "{billsToday} bills across all counters" |
| "Bill edits today" | `billEditsToday` (amber > 0) | "₹{refundedTodayPaise} refunded to customers" |

#### Live terminals tab

**Terminal card** (grid `repeat(auto-fill, minmax(340px,1fr))`; data `TerminalRow` from #68):

| Element | Spec |
|---|---|
| Header | 44 px monitor icon tile; name `700 17px` Jakarta; code (mono); location; StatusChip from `status`: `billing` "Billing", `idle` "Idle", `offline` "Offline", `locked` "Locked" with dot [Confirmed precedence, server-derived]; IconButton (pencil) `aria-label="Edit {name}"` → `?editTerminal={code}` [Decision, OD-12] |
| Signed-in box (`--leaf-50`) | when `signedIn`: 36 px amber Avatar, full name, "{cashierCode} · since {h:mm AM}", small danger button "Sign out"; otherwise "No cashier signed in" [Confirmed] |
| Tiles | "Bills" (`billsToday`), "Sales" (`salesTodayPaise`), "Last bill" (relative from `lastBillAt` or "—") |
| "Assigned cashier" | native Select: "— No cashier —" + every active cashier (#77) "{shortName} · {code}" + " (on {Counter N})" when `assignedTerminal` is another counter; value = `assignedCashier` [Confirmed] |
| Device line | `deviceLabel` (Admin-maintained free text, default "Not paired yet"; edited in the Edit terminal modal — 14 §4.4) + status text: `paired` → "Device paired · seen {relative of deviceLastSeenAt}", not paired → "No device paired" [Decision] |
| Footer buttons | ghost "Bills" → `tab=history&terminal={code}` [Confirmed]; tonal "Pair device" (when `!paired`) / ghost "Unpair" (when `paired`) [Decision, OD-06]; "Lock" / "Unlock" with lock icon [Confirmed] |

Terminal actions:

| Action | Confirm ([C.18.2](#c182-confirmation-policy-d4)) | Call | Toast |
|---|---|---|---|
| "Sign out" | yes | `POST /terminals/{code}/sign-out` | "{short} signed out of {Counter}" [Confirmed] |
| Assign a cashier | only when it ends a live session (another cashier signed in here, or the chosen cashier is signed in on another counter) | `PUT /terminals/{code}/assigned-cashier {cashierCode}` | "{short} assigned to {Counter}" [Confirmed] |
| "— No cashier —" | when someone is signed in | `PUT … {cashierCode: null}` | "{Counter} cleared" [Confirmed] |
| "Lock" | yes | `POST /terminals/{code}/lock` | "{Counter} locked · cashier signed out" (lock icon) [Confirmed] |
| "Unlock" | no | `POST /terminals/{code}/unlock` | "{Counter} unlocked" (lock icon) [Confirmed] |
| "Pair device" | no | opens the Pair device dialog (below) | — |
| "Unpair" | yes | `POST /terminals/{code}/unpair` | "{Counter} unpaired" [Decision] |

Production differences shown honestly by server status (E12, E13): after "Unlock" the card shows "Idle" (the session really ended); assigning a cashier does not show "Billing" until that cashier signs in on the device. `400` "Pick an active cashier." → toast. `422 ASSIGN_TERMINAL_LOCKED` cannot occur here (assigning a locked counter is allowed).

**Pair device dialog** (Modal 480, `?pair={code}`) [Decision, OD-06; 02 §6.2]:

| State | Content |
|---|---|
| Requesting | Spinner; `POST /terminals/{code}/pairing-codes` on open |
| Code shown | Title "Pair a device to {Counter}"; code (JetBrains Mono 32 px, letter-spacing .08em) e.g. "K7QM-3XTP"; steps "1. On the counter PC or tablet, open the POS." · "2. Type this code on the pairing screen."; countdown "Code expires in {m:ss}" from `expiresAt`; button "Done" |
| Expired | "This code expired." + secondary "Get a new code" (new POST; the old code is expired by the server) |
| Paired | on SSE `terminal_device.paired` for this terminal: check icon "Device paired", toast "{Counter} paired" [Decision], auto-close after 2 s |
| Errors | `429` → "Too many codes. Try again in a minute." [Decision]; others → ErrorState with "Try again" |

The code lives only in the dialog's state (never cached, logged, or put in the URL); closing the dialog discards it. "Pair device" is offered only for unpaired terminals; to replace a device the user unpairs first [Decision].

**Edit terminal modal** (480, `?editTerminal={code}`): title "Edit {Counter}"; "Counter name", "Location in shop" (placeholder "e.g. Near the billing exit"), "Device" (placeholder "e.g. Android tablet · 58 mm printer"), "Printer paper" chips "80 mm" / "58 mm" (OD-12) [Decision]; validation "Name the counter." · "A counter with this name already exists." (409) [Confirmed copy]; `PATCH /terminals/{code}` (If-Match) → toast "{Counter} updated" [Decision, mirrors the activity text].

**Add POS terminal modal** (480, `?addTerminal=1`): title "Add POS terminal"; sub "Gets the next POS ID automatically. Open the POS on the new device and pair it with a code from this card." [Decision — design sub needs the next code (Z-2) and described pairing by picking the counter]; "Counter name" (prefill "Counter {n + 1}"), "Location in shop", "Device"; validation "Name the counter." · "A counter with this name already exists." (E15) [Confirmed]; `POST /terminals` → toast "{name} added · {POS-id}" [Confirmed]; the new card shows "Offline" and "Pair device".

**Live counter activity** (card after the terminal grid): header "Live counter activity" + indicator "● Live" (green dot when SSE is live; grey dot "Reconnecting…" otherwise [Decision]); rows from `GET /activity?types=sale,edit,pos&limit=8`: icon (sale receipt, edit refresh, pos monitor), text, relative time; empty "Bills, edits and sign-ins from every counter appear here as they happen." [Confirmed].

#### Cashiers tab (#77)

Table (`min-width: 1080px`) columns [Confirmed]: **"Cashier"** (button: Avatar — Manager leaf, Cashier amber; full name; "{code} · PIN ••••" (static text) → `tab=history&cashier={code}`) · **"Role"** ("Cashier"/"Manager") · **"Employee"** (code or "—") · **"Counter now"** (`counterNow.terminalName` in success colour or "—") · **"Bills"** · **"Sales"** · **"Avg bill"** ("—" when null) · **"Edits · refunds"** ("{edits} · ₹{refunded}" amber, or "—") · **"Active"** (ghost small "Reset PIN" + Toggle). Disabled rows at opacity .55 [Confirmed].

| Action | Confirm | Call | Result |
|---|---|---|---|
| "Reset PIN" | yes | `POST /cashiers/{code}/pin-reset` | **PIN-once dialog** "New PIN for {short}" (replaces the 2.5 s toast "New PIN for {short}: {PIN}" — [Decision], AF-OQ-5); session continues (OD-08) |
| Toggle off | yes | `POST /cashiers/{code}/disable` | toast "{short} disabled · signed out of all counters" (info) [Confirmed] |
| Toggle on | no | `POST /cashiers/{code}/enable` | toast "{short} enabled" (info) [Confirmed]; `409 CASHIER_PIN_CONFLICT` → toast "Another cashier now uses this PIN. Reset the PIN to enable this cashier."; `422 EMPLOYEE_INACTIVE` / `409 DUPLICATE_CASHIER_NAME` → toast server message |

**Create cashier modal** (560, `?createCashier=1`):

| Field | Spec |
|---|---|
| Title / sub | "Create cashier" / "Gets the next cashier ID automatically. Every bill and edit is logged to it." [Decision — design "Gets the next ID: CSH-NNN. …" needs Z-2] |
| "Link to employee" | chips "Not on staff list" + active employees without a POS login (from #42: `status = active` and `posLogin = null`) as "{first name} · {EMP-id}"; picking fills "Name" with the full name and Role = Manager when designation is Store manager, else Cashier [Confirmed] |
| "Name" | placeholder "Full name" |
| "4-digit PIN" | mono, plain text, prefilled with a random PIN from `crypto.getRandomValues`, editable [Confirmed] |
| "Role" | chips "Cashier" / "Manager · can approve edits" |
| "Assign to counter (optional)" | chips "Not now" + every **unlocked** terminal, label "{name}" + " · replaces {short}" when it already has a cashier [Confirmed] |
| Validation (after submit) | "Enter a name or link an employee." · "PIN must be 4 digits." · "An active cashier with this name already exists." (server 409) · "Pick a different PIN. Another cashier uses it." (server 409 → PIN field; also when equal to the owner approval PIN — E10, E11) [Confirmed] |
| Success | modal closes, `tab=cashiers`, **PIN-once dialog** titled "Cashier {CSH-id} created" with the PIN from the response (replaces the toast "Cashier {CSH-id} created · PIN {PIN}" [Decision]) |

#### Billing history tab (#31 with `from = to = today`, `include=edits`)

| Element | Spec |
|---|---|
| Filters | chip row "Cashier": "All cashiers" + every cashier incl. disabled "{short} · {code}" → `cashier`; chip row "Counter": "All counters" + terminal names → `terminal`; status chips "Any status", "Completed", "Edited", "Voided" → `status` [Confirmed] |
| Strip (`summary`) | "Bills", "Sales", "Cash (net)", "UPI (net)", "Udhaar", "Edits · refunds" ("{editCount} · ₹{refundedPaise}") [Confirmed] |
| Table (virtualised, infinite) | **"Bill"** · **"Time"** · **"Cashier"** ("{short} · {code}") · **"Counter"** · **"Items"** (`itemCount`) · **"Payment"** (Invoices payment rule) · **"Amount"** (`--ink-3` when voided) · **"Status"** (Completed/Edited/Voided) [Confirmed] |
| Edit-log line | full-width row on `--amber-50` under an edited/voided bill, one segment per `edits[]` joined "  \|  ": "Rev {toRev} · {h:mm AM} · {editor.shortName}: removed {product} {qty}, added {product} {qty} · ₹{from} → ₹{to}" + " · refund ₹X {Cash\|UPI\|Udhaar}" (delta < 0) or " · collected ₹X" (delta > 0) + " · {creditNoteNo}" + " · approved by {approverName}" + " · {reason}" [Confirmed] |
| Row click | → `/invoices?bill={billNo}` [Confirmed] |
| Empty | "No bills for this filter." [Confirmed] |

**States:** card/table skeletons; when SSE is down, terminals and cashiers poll every 30 s; heartbeat events flip Offline/online live.

### C.16 Staff & roles

Source: [staff-and-roles.md](../admin/pages/staff-and-roles.md); design B.2 §12; endpoints #82–#86, #87 (edit limit for the counter table); OD-01, OD-02, OD-05. Route `/staff`. **Owner only** (`staff:manage`); the Manager sees LockCard "No access for this role" / "Only the owner can manage back-office staff and roles." [Decision].

**Top bar:** "View the panel as" + SegmentedControl (330 px) **"Owner" / "Manager"** [Decision — the design's "Cashier" option is removed because cashiers cannot sign in to Admin (OD-02); 02 §7.1 defines the preview with the Manager permission set] + role note "Sees everything" (Owner) / "Cost & profit hidden, shown as a lock" (Manager) [Confirmed] + primary "Add staff" (+) → `?addManager=1` [Confirmed label; OD-05 default: creates a Manager login]. Switching → toast "Viewing as Owner" / "Viewing as Manager · cost and profit hidden" (info) [Confirmed]; the preview behaves as in [B.13](#b13-authorization-integration).

**Staff cards** (#82; grid `repeat(4,1fr)`, wrapping rows; radius 20): 44 px Avatar with presence dot + text, name, role line, mobile, "PIN ••••" [Confirmed layout].

| Card source | Role line | Presence (dot + text) [Decision rules] | Actions |
|---|---|---|---|
| `backOffice` owner | "Owner" | `lastSeenAt` within 5 min → "Online now" (green); else relative ("12 min ago", "Yesterday", "DD-MM-YYYY", grey); null → "Never signed in" | none (owner PIN reset is a server CLI command) |
| `backOffice` manager | "Manager" (+ " · {EMP-id}" when linked) | as above; inactive → "Login deactivated" (grey) | IconButton "More actions for {name}" → menu "Reset PIN" (confirm → `POST /admin-users/{id}/pin-reset` → PIN-once dialog "New back-office PIN for {name}", 6 digits) and "Deactivate login" (confirm → `POST /admin-users/{id}/deactivate` → toast "{name}'s login deactivated" [Decision]) |
| `counter` | "Cashier" / "Manager" + " · {terminalName}" when billing | `billing` → "Billing now" (green); else "Not billing" (grey) | none (managed on Cashiers & POS) |

**Add manager login modal** (560) [Decision, OD-05]: title "Add manager login"; sub "Managers sign in to the back office with their mobile number and a 6-digit PIN. They can't see cost, profit or salaries."; fields "Link to employee (optional)" chips "Not on staff list" + active employees "{first name} · {EMP-id}" (picking fills name and mobile), "Full name", "Mobile" (+91). Validation: "Enter the full name." · "Enter a 10-digit mobile number." · server `409 DUPLICATE_ADMIN_MOBILE` → Mobile "This mobile number already has a back-office login." · `409 EMPLOYEE_ALREADY_HAS_LOGIN` "This employee already has a back-office login." · `422 EMPLOYEE_INACTIVE`. Submit `POST /admin-users` → PIN-once dialog "Back-office PIN for {name}" with the helper "They sign in with their mobile number and this PIN."

**Permission matrix** [Decision — restructured; reasons below]: two tables in one card with the design's cell styles (✓ check `--success`, "—" muted, lock icon + short text `--amber-text`).

1. **"Back office"** — columns "Permission", "Owner", "Manager"; rows generated from `GET /permissions/matrix` (#83, the **enforced** map) with labels from `staff/model/permission-labels.ts`, in this order: "See the dashboard" (`dashboard:view`) · "See cost & profit" (`finance:view_cost_profit`) · "Enter today's cost (changes prices)" (`prices:enter_daily_cost`) · "Mark loose items in stock or out" (`prices:toggle_availability`) · "Edit product details" (`products:edit_details`) · "Change margins, add or delete products" (`products:edit_pricing`) · "Stock & wastage" (`stock:adjust`) · "See customers" (`customers:view`) · "Receive udhaar payments" (`customers:receive_payment`) · "See bills" (`invoices:view`) · "Reprint bills" (`invoices:reprint`) · "Approve day close" (`day_close:approve`) · "Reopen a closed day" (`day_close:reopen`) · "See reports" (`reports:view`) · "Employees & salary" (`employees:view`) · "Add and edit employees" (`employees:manage`) · "Pay salaries and bonuses" (`payroll:pay`) · "Pay advances" (`advances:pay`) · "Change advance deductions" (`advances:change_emi`) · "See expenses" (`expenses:view`) · "Add and edit expenses" (`expenses:write`) · "Export expenses" (`expenses:export`) · "Delete expenses" (`expenses:delete`) · "Edit budgets" (`budgets:edit`) · "Cashiers & POS terminals" (`pos_admin:manage`) · "Staff & roles" (`staff:manage`) · "Change settings" (`settings:edit`). A key without a label renders its raw key (never hidden). For "Employees & salary" the Manager cell shows the lock "view" (amounts hidden) as in the design.
2. **"At the counter"** — columns "Rule", "Cashier", "Manager" (POS logins; static copy from the confirmed POS rule, 02 §7.2, using `editLimitPaise` from #87): "Bill at the counter" ✓ ✓ · "Edit own bill, refund up to ₹{limit}" ✓ ✓ · "Refund above ₹{limit}" lock "PIN" / ✓ · "Edit another cashier's bill" lock "PIN" / ✓ · "Void a bill (remove every item)" lock "PIN" / ✓ · "Approve edits with their PIN" — / ✓.

Reasons: the design's matrix is display-only and contradicts enforced behaviour (C1–C17); v1 shows the server's enforced map (OD-01), drops the Cashier back-office column (OD-02), drops the discount rows (OD-32 out of scope) and the hidden fourth column, and expresses POS rules separately because they apply to POS logins, not Admin users.

**States:** cards and matrix skeletons; ErrorState per card.

### C.17 Settings

Source: [settings.md](../admin/pages/settings.md); design B.2 §13; endpoints #87–#89; OD-14, OD-15, OD-16, OD-36, AB-OQ-15. Route `/settings?approvalPin=1`.

**Layout:** two columns `1.2fr 1fr` — left "Shop profile", "GST", "Invoice series"; right "UPI", "Counter rules" (new, OD-36), "First-time setup".

| Card | Spec |
|---|---|
| "Shop profile" | "Shop name", "Phone", "Address on bills" (full width) — editable for the Owner (OD-16) [Confirmed labels] |
| "GST" | SegmentedControl "Not registered" / "Regular GST" [Confirmed]. Note: Not registered → "Not registered: bills print as “Bill” with no tax lines. Switch any time when you register." [Confirmed]; Regular → "Regular GST: bills print as “Tax Invoice” with your GSTIN." [Decision — the design's text promises HSN codes, tax split and a GST summary report that v1 does not have (OD-14, OD-35)]. **"GSTIN"** TextField (mono, uppercase) shown when Regular is selected or a GSTIN is stored (AB-OQ-15) [Decision]. Mini receipt preview: shop name uppercased, area line (last line of the address), "GSTIN {gstin}" (Regular only), title cross-fading "BILL" ↔ "TAX INVOICE" (220 ms); caption "Bill title changes on every new receipt and invoice." [Decision — "and PDF" dropped, PDF not built] |
| "Invoice series" | Read-only list (mono) from `numberSeries`: "Counter bills" `VP-C-…`, "Credit notes" `VP-R-…`, "Udhaar receipts" `VP-P-…` (`nextCode`) [Confirmed labels]. The design's "Offline bills (Counter 1) VP-OFF-C1-0001" row is **not rendered** [Decision — no offline billing in v1, ADR-007; showing a series that is never used misleads] |
| "UPI" | "UPI ID shown on QR" (mono input) [Confirmed]; 180 px test QR encoding `upi://pay?pa={saved upiId}&pn={shopName}&am=1.00&cu=INR` (OD-15) rendered as SVG by `upi-qr.ts` (QR encoder dependency — [E.4](#e4-performance)); caption "Test QR for ₹1. Scan it with your phone to check the ID." [Confirmed]. The QR always reflects the **saved** UPI ID. |
| "Counter rules" [Decision, OD-36] | "Refund limit without a PIN" MoneyField (`editLimitPaise`), helper "Cashiers can refund up to this amount on their own bills without a manager or owner PIN."; "Owner approval PIN" row: "PIN ••••" + secondary "Change PIN" → `?approvalPin=1` |
| "First-time setup" | Text "Six short steps: shop, GST, UPI, products, staff and printer." [Confirmed] + tonal "Run setup wizard" **disabled** with caption "Coming in a later version." [Decision — F61: the wizard saves nothing and offers out-of-scope options (WhatsApp, Excel import); the wizard overlay is not built] |

**Saving (Owner):** profile fields, GSTIN (when already Regular), UPI ID and refund limit form one RHF form; a StickySaveBar appears when dirty: "Unsaved changes" + ghost "Discard" + primary "Save settings" → `PATCH /settings` (dirty fields, If-Match) → toast "Settings saved" [Decision]. Validation (server copy, shown after submit): "Enter the shop name." · "Enter a valid phone number." · "Enter the address printed on bills." · "Enter the GSTIN." · "Enter a valid GSTIN." · "Enter a valid UPI ID, e.g. veggiepoint@okaxis." · "Enter an amount between ₹0 and ₹1,00,000." [Decision copy from 04 #88]. Leaving the page with unsaved changes asks "Discard changes?".

**GST switch (immediate, as designed):** "Not registered" → `PATCH {gstMode:'none'}` → toast "Bills now print as “Bill”" [Confirmed]. "Regular GST" with a stored GSTIN → `PATCH {gstMode:'regular'}` → toast "Bills now print as “Tax Invoice”" [Confirmed]; without one → the control shows Regular as pending, the GSTIN field is focused with primary "Switch to Regular GST" → `PATCH {gstMode:'regular', gstin}` → same toast; "Cancel" returns to Not registered. No confirmation (reversible).

**Change owner approval PIN modal** (480, `?approvalPin=1`) [Decision, OD-36]: title "Change owner approval PIN"; sub "Used at the counter to approve bill edits. It must be different from every cashier's PIN."; "Your back-office PIN" (6 PinBoxes) and "New approval PIN" (4 PinBoxes); helper "Wrong tries count towards the sign-in lock."; validation "Enter your 6-digit PIN." · "PIN must be 4 digits." [Confirmed copy]; `PUT /settings/owner-approval-pin` → 204 → toast "Approval PIN changed"; `422 WRONG_PIN` → current-PIN error "Wrong PIN. Try again." (boxes cleared); `409 DUPLICATE_CASHIER_PIN` → new-PIN error "Pick a different PIN. Another cashier uses it."; `423 LOCKED` → error line with the server message; `429` → "Too many tries. Wait a minute and try again.". PINs are never kept after the modal closes.

**Manager:** read-only — inputs `readOnly`, GST control disabled, no save bar, "Change PIN" hidden, Notice (info) "Only the owner can change settings." [Decision]. Both roles can read settings (receipt previews need them — 04 #87).

### C.18 Cross-cutting UX standards

#### C.18.1 Interaction patterns

| Pattern | Rule |
|---|---|
| Toasts | One visible at a time (new replaces old), bottom-right, 2.5 s (errors 6 s), icon per meaning: checkCircle success (default), info (neutral info, "next build"), alert (validation-type toasts: "Enter an amount", "Type a margin first"), lock (permission and lock/unlock), xCircle (deletions, errors). Exact copy per page. Toast text never contains a PIN or pairing code. |
| Admin → POS effects | Every action that changes the POS states its effect in the toast or confirm copy: prices "new prices live on the POS"; lock "cashier signed out"; disable "signed out of all counters"; sign-out/assign/clear confirms name the cashier who will be signed out ([integration §3](../admin-pos-integration.md#3-admin--pos-data-flow) A1–A15). |
| Value feedback | KPI count-up (500 ms) + amber flash on change; amount flash after a payment; leaf flash for saved rows / new wastage row. |
| Live data | SSE refresh without spinners: changed values update in place; lists keep scroll position; a row being edited is never replaced under the user (forms are snapshots; 412 handles conflicts). |
| Navigation | Every drill-down is a link (middle-click opens a tab); drawers and modals have URLs; Back closes the top overlay. |
| Drafts | Only Prices cost drafts persist across navigation (in memory). Everything else is discarded on close (with "Discard changes?" for product form, employee edit and Settings). |
| Inline edit | Cost grid (Enter moves down), budget edit mode, employee details edit card, margins table — as designed. |

#### C.18.2 Confirmation policy (D4)

**Rule [Decision — resolves D4]:** confirm an action when it (a) ends a cashier's running POS session or a back-office session, (b) invalidates a credential, (c) cannot be undone from the UI, or (d) closes a financial period. Reversible, low-impact actions (unlock, enable, availability toggle, GST switch, EMI step, discard drafts) are **not** confirmed — as designed. Confirm dialogs use `ConfirmDialog` (focus starts on **Cancel**; confirm button on the right; Enter on the confirm button only).

| Action | Title | Body | Confirm button |
|---|---|---|---|
| Lock terminal | "Lock {Counter}?" | signed in: "{short} is signed out now and nobody can sign in on this counter until you unlock it." · nobody: "Nobody can sign in on this counter until you unlock it." | "Lock" (danger) |
| Sign out terminal | "Sign {short} out of {Counter}?" | "The POS on {Counter} goes back to the sign-in screen." | "Sign out" (danger) |
| Assign that ends a session | "Assign {short} to {Counter}?" | "{other} is signed out of {Counter}." and/or "{short} is signed out of {other Counter}." | "Assign" (primary) |
| Clear assignment while signed in | "Clear {Counter}?" | "{short} is signed out of {Counter}." | "Clear" (danger) |
| Disable cashier | "Disable {short}?" | "{short} is signed out of every counter and can't sign in until enabled again." | "Disable" (danger) |
| Reset cashier PIN | "Reset {short}'s PIN?" | "The old PIN stops working. {short} stays signed in on the counter and needs the new PIN next time." | "Reset PIN" (primary) |
| Unpair device | "Unpair the device on {Counter}?" | "The counter is signed out and must be paired again with a new code before anyone can bill on it." | "Unpair" (danger) |
| Reset Manager PIN | "Reset {name}'s PIN?" | "{name} is signed out of the back office everywhere and must sign in with the new PIN." | "Reset PIN" (primary) |
| Deactivate Manager login | "Deactivate {name}'s login?" | "{name} is signed out and can't sign in to the back office. This can't be undone in this version." | "Deactivate" (danger) |
| Delete product (archive) | "Delete {name}?" | "It disappears from Admin and the POS. Past bills keep it." | "Delete product" (danger) |
| Mark employee inactive (with an active POS login) | "Mark {name} inactive?" | "POS login {CSH-id} is disabled and {first name} is signed out of every counter. Making them active again does not turn the login back on." | "Mark inactive" (danger) |
| Open next pay month | "Open {Mon YYYY} payroll?" | "{prev Mon YYYY} closes. Salary still unpaid for {prev Mon YYYY} stays in history and is not carried over." | "Open {Mon YYYY}" (primary) |
| Reopen day | "Reopen {DD-MM-YYYY}?" | "The close is undone so the cash can be counted and approved again." + "Reason (optional)" | "Reopen" (primary) |
| Discard unsaved form | "Discard changes?" | "Your changes to this {product\|employee\|settings} are not saved." | "Discard" (danger) |
| Expense delete | — (two-tap button as designed [Confirmed]) | — | — |

All titles/bodies above are [Decision] copy. The prototype had no confirmations except expense delete (D4).

#### C.18.3 PIN shown once dialog

Replaces the 2.5 s toasts that carried PINs ("Cashier {CSH-id} created · PIN {PIN}", "New PIN for {short}: {PIN}", "… · POS {CSH-id} · PIN {PIN}") and is used for every PIN-returning endpoint (#44 with login, #78, #81, #84, #85) [Decision — toasts disappear in 2.5 s, are read aloud by screen-reader live regions and leave no way to recover the PIN; 04 E.6 returns it once].

| Part | Spec |
|---|---|
| Container | Modal 560, `role="alertdialog"`, **not** dismissable by scrim click or Esc; only "Done" closes |
| Title | per use: "Cashier {CSH-id} created" · "New PIN for {short}" · "{name} added · {EMP-id}" (with sub "POS login {CSH-id} · {Cashier\|Manager}") · "Back-office PIN for {name}" · "New back-office PIN for {name}" |
| PIN | JetBrains Mono `700 40px`, digits spaced (`letter-spacing: .3em`), inside a `--surface-2` box radius 14; `aria-label="PIN {digits read one by one}"` |
| Helper | "Tell {first name} this PIN now. It is shown only once and can't be seen again." (+ back-office: "They sign in with their mobile number and this PIN.") |
| Button | primary "Done" (focused on open) |
| Data hygiene | PIN held in dialog state only; mutation `gcTime: 0`; not in URL, storage, toasts, logs or GlitchTip (scrubbed); cleared on close |

#### C.18.4 Loading, empty, error and success standards

| State | Standard |
|---|---|
| Route loading | `TopProgress` after 150 ms; the page renders its skeleton immediately (no blank screen) |
| Data loading | Skeletons shaped like the final content (KPI blocks, 56–64 px table rows × 8, card bodies); keep previous data visible while refetching or changing filters (dimmed 60 % only when the key changed) |
| Empty | Every list/table has an empty text (Confirmed copy where it exists, otherwise the [Decision] copy in its page section); illustrated EmptyState only where the design draws one ("All counts match") |
| Error (query) | ErrorState inside the failing card/table: "Couldn't load this." + "Try again" + "Ref {requestId}"; cached data stays with Notice "Showing saved data. Couldn't refresh." |
| Error (mutation) | Business codes inline/toast per [D.4](#d4-error-mapping); unexpected → toast "Something went wrong. Try again." + "Ref …" |
| Success | Toast with the exact copy; the changed value/row flashes; overlays close |
| Permission | LockCard (page), "₹ ••••" / lock icon (field), hidden control (action) |
| Offline | Network failure on GET → ErrorState; SSE status "Reconnecting…"; no offline mode (ADR-007) |

#### C.18.5 Charts

Hand-built (ADR-008; no chart library): vertical bars = CSS grid columns with heights `value / max × H` px, `transform-origin: bottom` + `vpGrowY` (600 ms, 25–30 ms stagger), value labels above, day labels in a separate row, baseline `1px solid var(--hairline)`, native `title` tooltips; stacked bars = `flex-direction: column-reverse` segments in a clipped column; paired bars = two flex children (`max-width: 20px`); donut = SVG `<circle>` strokes with `stroke-dasharray`/`stroke-dashoffset`, 500 ms transition; horizontal bars = 6 px (salary 8 px) on a `--surface-2` track, `width 400ms`; Sparkline = SVG path stroke `--leaf-500` width 2 (DS; available for future use). Colours from `tokens.ts`. Each chart: `role="img"`, `aria-label` with a one-sentence summary (e.g. "Sales by day, last 7 days, highest Sun 15 ₹27,300"), and a visually hidden `ChartDataTable` with the same numbers.

#### C.18.6 Accessibility requirements (WCAG 2.2 AA)

| Area | Requirement |
|---|---|
| Keyboard | Every control reachable and operable; logical tab order (sidebar → top bar → main); skip link "Skip to content" as the first focusable element [Decision]; chip groups/segmented controls use roving tabindex + arrows; tables: row actions via the stretched link/button in the first cell; Prices grid Enter/Shift+Enter; Esc closes the top overlay |
| Focus management | Opening a drawer/modal moves focus to its first focusable element (or the title for read-only dialogs; "Cancel" for confirms; "Done" for PIN-once); focus is trapped; background `inert`; closing returns focus to the opener; after a row disappears (mismatch corrected) focus moves to the next row's input or the tab panel |
| Live regions | Toast region `aria-live="polite"` (errors `role="alert"`); form error line `aria-live="assertive"`; Dashboard sales summary region (≤ once per 30 s); SSE-driven list updates are **not** announced (noise) |
| Semantics | Landmarks `nav`/`header`/`main`; one `<h1>` per page (top bar title); card titles `<h2>`; tables with `<th scope="col">`, `aria-sort` not used (no sorting); `aria-current="page"` on the active nav item; switches `role="switch"`; status chips include text |
| Forms | Visible labels (or visually hidden labels for grid inputs), `aria-invalid` + `aria-describedby` to the error, `autocomplete` on login, `inputmode` numeric/decimal, required fields indicated in the label only where the design does |
| Contrast | Token pairs checked: `--ink-3` on white ≥ 4.5:1; `--amber-text` the only amber text; white never on `--accent`; disabled `--ink-4` buttons carry white text ≥ 3:1 for large text; focus ring `--leaf-500` 2 px ≥ 3:1 against adjacent colours |
| Target size | Interactive targets ≥ 24 × 24 px (WCAG 2.5.8); the smallest designed targets (30 px steppers, 20 px UPI checkbox inside a full-row label) comply |
| Motion | `prefers-reduced-motion` honoured ([C.1](#c1-design-system-and-tokens)) |
| Language | `<html lang="en-IN">`; Devanagari spans `lang="hi"` |
| Verification | axe (`@axe-core/playwright`) zero serious/critical per page in E2E for Owner and Manager; manual keyboard walkthrough per page in the PR |

#### C.18.7 UI consistency rules

1. Labels, headings, toasts and validation messages exactly as quoted in this spec (product copy wins over skills' style advice — S9).
2. Money always via `formatInr` (en-IN grouping; no decimals for whole rupees except costs/line amounts with 2); negatives with "−" (U+2212); masked amounts always "₹ ••••".
3. Dates `DD-MM-YYYY`, months "Oct 2026", times "9:12 AM", relative times per the C.9 rule — all from `@vp/domain`/`shared/lib/format.ts`.
4. IDs and codes always in JetBrains Mono.
5. One primary button per form/footer; destructive actions use danger variants and are confirmed per C.18.2.
6. Status is never colour-only (chip text, ▲/▼ on deltas).
7. Tokens only; no hex in CSS Modules; spacing from the 4-pt scale.
8. Placeholders: excluded features (WhatsApp, PDF, Excel, Return/Cancel, offline series) are **not rendered**; designed placeholders that are future scope (search pill, product photos card, five reports, setup wizard card) are **rendered disabled** with the stated caption/tooltip/toast.

#### C.18.8 Design item resolutions and deviations

| Item | Resolution in v1 |
|---|---|
| D1 No sign-out | User menu "Sign out" in the sidebar footer [Decision] ([B.6](#b6-layout-and-navigation)) |
| D2 Ctrl K search | Search pill shown disabled, no shortcut (F4) [Decision]; AF-OQ-3 |
| D3 "Edit margins" leaves drafts | Drafts kept in memory (Zustand) and restored on return; `beforeunload` guard [Decision] |
| D4 No confirmations | Confirmation policy C.18.2 [Decision]; AF-OQ-4 |
| D5 Report range chips cosmetic | Functional (OD-37) |
| D6 Expense thumbnail not clickable | Camera button opens the Lightbox; thumbnail after Z-1 [Decision] |
| D7 Hard-coded mismatch date | `mismatchSince` from the API |
| D8 Two low-stock rules | Server-defined lists (04: strip/quick action/KPI ≤ 3 incl. ≤ 0; attention 0 < x ≤ 3); colours use `LOW_STOCK_MILLI` |
| D9 "120 h 0 m ago" | Relative-time rule with "Yesterday" / date [Decision] |
| D10 Wizard saves nothing | Wizard not built; card shown with the button disabled (F61) [Decision]; AF-OQ-9 |
| D11 Matrix label vs nav label | Both kept as designed ("Cashiers & POS terminals" in the matrix, "Cashiers & POS" in the nav) |
| D12 Hidden "reserved" column | Not rendered (no online orders) |
| D13 Error timing inconsistent | Unified: errors after the first submit, then live (B.9) [Decision]; AF-OQ-12 |

Other deviations from v3, each with its reason: 6 PIN boxes on login (OD-03); "Viewing as" without Cashier (OD-02); Staff matrix restructured (OD-01/02/32); Invoices tiles reduced to Reprint (OD-33/35, ADR-010); "Export Excel" removed (OD-35); "Offline bills" series removed (ADR-007); day-close sub-label "All counters" + opening float field (OD-26); toast "Day closed" without "summary sent to owner" (ADR-010); review-modal rounding copy (OD-30); GST Regular note and preview caption (OD-14/35); Sales-by-hour static sub-label and "· growing" removed (unverified claims); next-ID sentences without the number (Z-2); Settings "Counter rules" card, GSTIN field, Pair device dialog, Edit terminal modal, Add manager modal, Open pay month control, PIN-once dialog (OD-36, AB-OQ-15, OD-06, OD-12, OD-05, OD-25, E.6).

---

## D. API integration

### D.1 Endpoint → hook → page/component

Every hook lives in `features/<f>/api/{queries,mutations}.ts`, wraps `apiRequest` with the contract descriptor of `@vp/admin-contracts`, and uses the key factory of [B.8.2](#b82-query-key-factories-and-staletime). "Idem" = sends `Idempotency-Key`; "If-Match" = sends the resource version.

| # | Endpoint (04) | Hook | Used by (page → component) |
|---|---|---|---|
| 1 | `POST /auth/login` | `useLoginMutation` | Login → LoginCard |
| 2 | `POST /auth/logout` | `useSignOutMutation` | Shell → UserMenu |
| 3 | `GET /auth/me` | `useMeQuery` | RequireAuth, Sidebar footer, `useEffectivePermissions`, Dashboard Greeting |
| 4 | `GET /dashboard/summary?range` | `useDashboardSummaryQuery(range)` | Dashboard → QuickActions, KpiCards, KpiStrip, PaymentSplitCard, WhereMoneyWentCard |
| 5 | `GET /dashboard/attention` | `useDashboardAttentionQuery()` | Dashboard → NeedsAttentionCard |
| 6 | `GET /dashboard/top-products?date` | `useTopProductsQuery(date)` | Dashboard → TopProductsCard |
| 7 | `GET /dashboard/sales-by-hour?date` | `useSalesByHourQuery(date)` | Dashboard → SalesByHourCard |
| 8 | `GET /dashboard/money-flow?range` | `useMoneyFlowQuery(range)` | Dashboard → MoneyFlowCard |
| 9 | `GET /prices?categoryId&q` | `usePricesQuery(f)` | Prices → PricesIntroCard, CostGrid |
| 10 | `POST /prices/daily-costs/preview` | `useDailyCostPreviewQuery(items)` (a **query** keyed by the drafts hash — read-only POST; `enabled` when ≥ 1 item) | Prices → CostGrid (Manager live preview, debounced 400 ms), ReviewCostsModal |
| 11 | `POST /prices/daily-costs` | `useSaveDailyCostsMutation` | Prices → ReviewCostsModal |
| 12 | `PUT /products/{id}/availability` | `useSetAvailabilityMutation` (optimistic) | Prices → AvailabilityToggle |
| 13 | `GET /categories` | `useCategoriesQuery` | Prices toolbar, ProductForm, MarginsDrawer |
| 14 | `GET /products?filter&q` | `useProductsQuery(f)` | Products → ProductsToolbar, ProductsTable; MarginsDrawer (`filter=all`); Stock → WastageForm select |
| 15 | `GET /products/{id}` | `useProductQuery(id)` | Products → ProductDrawer |
| 16 | `POST /products` | `useCreateProductMutation` | ProductForm (new) |
| 17 | `PATCH /products/{id}` (If-Match) | `useUpdateProductMutation` | ProductForm (edit) |
| 18 | `POST /products/{id}/archive` | `useArchiveProductMutation` | ProductDrawer footer |
| 19 | `POST /products/margin-updates` | `useSaveMarginsMutation` | MarginsDrawer |
| 20 | `GET /stock/overview` | `useStockOverviewQuery` | Stock → StockKpis, OverviewTable |
| 21 | `POST /stock/receipts` (Idem) | `useAddStockMutation` | AddStockModal |
| 22 | `POST /stock/wastage` (Idem) | `useRecordWastageMutation` | WastageForm |
| 23 | `GET /stock/wastage?date` (cursor) | `useWastageLogInfiniteQuery(date)` | WastageLog |
| 24 | `GET /stock/mismatches` | `useMismatchesQuery` | MismatchList, Stock tab label |
| 25 | `POST /stock/counts` (Idem) | `useCountCorrectMutation` | MismatchRow |
| 26 | `GET /customers?q&filter&sort` (cursor) | `useCustomersInfiniteQuery(f)` | Customers → CustomersToolbar (summary), CustomersTable |
| 27 | `GET /customers/{id}` | `useCustomerQuery(id)` | CustomerDrawer header, stats, `hasLedger` |
| 28 | `GET /customers/{id}/ledger` | `useCustomerLedgerQuery(id)` (`enabled: hasLedger`) | UdhaarCard → LedgerTable |
| 29 | `GET /customers/{id}/bills` (cursor) | `useCustomerBillsInfiniteQuery(id)` | CustomerBills |
| 30 | `POST /customers/{id}/udhaar-receipts` (Idem) | `useReceiveUdhaarMutation` | ReceivePaymentPanel |
| 31 | `GET /bills?…` (cursor) | `useBillsInfiniteQuery(f)` | Invoices → BillsTable; Cashiers & POS → BillingHistory (HistoryStrip from `summary`, HistoryTable, `include=edits`, `from=to=today`) |
| 32 | `GET /bills/{billNo}` | `useBillQuery(billNo)` | Invoices → ReceiptPanel |
| 33 | `POST /bills/{billNo}/reprints` | `useReprintBillMutation` | Invoices → ReprintTile |
| 34 | `GET /payments/summary?date` | `usePaymentsSummaryQuery(date)` | Payments → PaymentKpis |
| 35 | `GET /payments/upi-receipts?date` | `useUpiReceiptsQuery(date)` | Payments → UpiReceiptsCard |
| 36 | `GET /day-closes/{date}` | `useDayCloseQuery(date)` | Payments → CashDrawerCard, ExpectedVsCountedCard, DayClosedBanner |
| 37 | `POST /day-closes` (Idem) | `useApproveDayCloseMutation` | ExpectedVsCountedCard |
| 38 | `POST /day-closes/{date}/reopen` | `useReopenDayMutation` | ReopenDayDialog |
| 39 | `GET /reports/daily-sales?from&to` | `useDailySalesReportQuery(range)` | DailySalesReportPage |
| 40 | `GET /reports/payment-modes?from&to` | `usePaymentModesReportQuery(range)` | PaymentModesReportPage |
| 41 | `GET /reports/wastage?from&to` | `useWastageReportQuery(range)` | WastageReportPage |
| 42 | `GET /employees?q&payStatus` | `useEmployeesQuery(f)` | Employees → EmployeeKpis, EmployeesToolbar, EmployeesTable; CreateCashierModal & AddManagerModal (employee chips, unfiltered) |
| 43 | `GET /employees/{code}` | `useEmployeeQuery(code)` | EmployeeDrawer |
| 44 | `POST /employees` | `useAddEmployeeMutation` | AddEmployeeModal |
| 45 | `PATCH /employees/{code}` (If-Match) | `useUpdateEmployeeMutation` | EmployeeEditForm |
| 46 | `POST /employees/{code}/payments` (Idem) | `usePayEmployeeMutation` | PayForm |
| 47 | `PUT /employees/{code}/advance-emi` | `useSetAdvanceEmiMutation` | Expenses → EmiStepper |
| 48 | `GET /pay-periods` | `usePayPeriodsQuery` | OpenPayMonthButton, no-period Notice |
| 49 | `POST /pay-periods` | `useOpenPayPeriodMutation` | OpenPayMonthButton |
| 50 | `POST /advances` (Idem) | `usePayAdvanceMutation` | PayAdvanceModal |
| 51 | `GET /advances` (cursor) | `useAdvanceHistoryInfiniteQuery` | AdvanceHistoryTable |
| 52 | `GET /advances/running` | `useRunningAdvancesQuery` | AdvancesKpis, RunningAdvancesTable |
| 53 | `GET /advances/employee-options` | `useAdvanceEmployeeOptionsQuery` | PayAdvanceModal, EmployeeDrawer AdvanceCard |
| 54 | `GET /expense-categories` | `useExpenseCategoriesQuery` | ExpenseFormModal, ExpensesFilters |
| 55 | `GET /expenses/overview?month` | `useExpensesOverviewQuery(month)` | Expenses Overview cards |
| 56 | `GET /expenses?…` (cursor) | `useExpensesInfiniteQuery(f)` | ExpensesTable, summary line |
| 57 | `GET /expenses/export.csv?…` | `useExportExpensesCsv()` (action using `download.ts`, not cached) | ExportCsvButton |
| 58 | `GET /expenses/duplicates` | **not used in v1** [Decision] — the save endpoints enforce the same rule and return `POSSIBLE_DUPLICATE_EXPENSE`; one fewer round trip | — |
| 59 | `GET /expenses/{code}` | `useExpenseQuery(code)` | ExpenseFormModal (edit/pay), Bill column Lightbox (photo id) |
| 60 | `POST /expenses` (Idem) | `useCreateExpenseMutation` | ExpenseFormModal |
| 61 | `PATCH /expenses/{code}` (If-Match) | `useUpdateExpenseMutation` | ExpenseFormModal |
| 62 | `POST /expenses/{code}/mark-paid` (If-Match + Idem) | `useMarkExpensePaidMutation` | ExpenseFormModal (pay mode) |
| 63 | `DELETE /expenses/{code}` (If-Match) | `useDeleteExpenseMutation` | ExpenseFormModal (two-tap) |
| 64 | `POST /expense-photos` (multipart) | `useUploadExpensePhoto()` (XHR with progress) | BillPhotoField |
| 65 | `GET /expense-photos/{fileId}` | no hook — `<img src>` same-origin | BillPhotoField thumbnail, PhotoLightbox |
| 66 | `GET /expense-budgets` | `useExpenseBudgetsQuery` | BudgetEditor |
| 67 | `PUT /expense-budgets` | `useSaveBudgetsMutation` | BudgetEditor |
| 68 | `GET /terminals` | `useTerminalsQuery` | Cashiers & POS → PosKpis, TerminalCard grid, AddTerminalModal prefill, CreateCashierModal (unlocked terminals), HistoryFilters |
| 69 | `POST /terminals` | `useAddTerminalMutation` | AddTerminalModal |
| 70 | `PATCH /terminals/{code}` (If-Match) | `useUpdateTerminalMutation` | EditTerminalModal |
| 71 | `PUT /terminals/{code}/assigned-cashier` | `useAssignCashierMutation` | AssignCashierSelect |
| 72 / 73 | `POST /terminals/{code}/lock` · `/unlock` | `useLockTerminalMutation` · `useUnlockTerminalMutation` | TerminalCard |
| 74 | `POST /terminals/{code}/sign-out` | `useSignOutTerminalMutation` | TerminalCard |
| 75 | `POST /terminals/{code}/pairing-codes` | `useCreatePairingCodeMutation` (`gcTime: 0`) | PairDeviceDialog |
| 76 | `POST /terminals/{code}/unpair` | `useUnpairTerminalMutation` | TerminalCard |
| 77 | `GET /cashiers` | `useCashiersQuery` | PosKpis, CashiersTable, AssignCashierSelect, HistoryFilters |
| 78 | `POST /cashiers` | `useCreateCashierMutation` (`gcTime: 0`) | CreateCashierModal |
| 79 / 80 | `POST /cashiers/{code}/enable` · `/disable` | `useEnableCashierMutation` · `useDisableCashierMutation` | CashiersTable Toggle |
| 81 | `POST /cashiers/{code}/pin-reset` | `useResetCashierPinMutation` (`gcTime: 0`) | CashiersTable |
| 82 | `GET /staff/overview` | `useStaffOverviewQuery` | Staff → StaffCards |
| 83 | `GET /permissions/matrix` | `usePermissionMatrixQuery` | Staff → PermissionMatrix; preview store (Manager set) |
| 84 | `POST /admin-users` | `useCreateManagerMutation` (`gcTime: 0`) | AddManagerModal |
| 85 | `POST /admin-users/{id}/pin-reset` | `useResetManagerPinMutation` (`gcTime: 0`) | StaffCard menu |
| 86 | `POST /admin-users/{id}/deactivate` | `useDeactivateManagerMutation` | StaffCard menu |
| 87 | `GET /settings` | `useSettingsQuery` | Settings cards; Invoices `toReceiptModel`; Staff CounterRulesTable |
| 88 | `PATCH /settings` (If-Match) | `useUpdateSettingsMutation` | Settings form, GstCard |
| 89 | `PUT /settings/owner-approval-pin` | `useChangeApprovalPinMutation` | ChangeApprovalPinModal |
| 90 | `GET /activity?types&limit` | `useActivityQuery({types, limit})` | Shell → ActivityPanel (`limit=12`), Cashiers & POS → LiveActivityFeed (`types=sale,edit,pos&limit=8`) |
| 91 | `GET /events/stream` (SSE) | `SseProvider` + `sse-client.ts` | global ([B.10.6](#b106-sse-client)) |
| 92 / 93 | `/healthz`, `/readyz` | not called by the browser (process root, not proxied) | — |

### D.2 Request and response handling

| Topic | Rule |
|---|---|
| Request building | Hooks receive UI values, the feature's `toRequest()` converts (rupees → paise, kg/units → milli, chips → wire enums, dates as `YYYY-MM-DD`) and the result is `parse`d with the contract request schema before sending (catches mapping bugs in tests). |
| PATCH | Only dirty fields (RHF `dirtyFields`), never the whole object — required for the Manager on #17 and keeps audits accurate. |
| Response | Parsed with the contract response schema ([B.10.1](#b101-apirequest)); mapped to view models in `model/`. ‡ fields read as optional. |
| Display of server text | Business error `message`s and activity `text` are shown verbatim (server composes them with the same formatters — 04 C.0.1). |
| Time zone | All "today" logic uses `businessDate(now)` (Asia/Kolkata, OD-10) from `@vp/domain`; instants displayed in IST. |

### D.3 Authentication headers, cookies and token lifecycle

| Topic | Rule |
|---|---|
| Cookie | `vp_admin_sid` set by #1 (HttpOnly, Secure, SameSite=Strict, `Path=/api/admin`, 7 days); sent automatically same-origin; never read or stored by JS. |
| CSRF | `X-VP-Client: admin-web@<release>` on every mutation; same origin so `Origin` matches `PUBLIC_ORIGIN` (04 E.4). Upload (XHR) and CSV download send the same headers. SSE is a GET (exempt). |
| Lifetime | 12 h idle / 7 d absolute (OD-04), enforced server-side; `session.expiresAt` from `me` is informational only. |
| Expiry | Next request → `401` → cache cleared, SSE stopped, `/login?returnTo=<path+search>`, notice "Your session ended. Sign in again."; after sign-in the user returns to `returnTo` (validated to be a same-app path). |
| Revocation | Manager PIN reset/deactivation, owner CLI reset or logout elsewhere → the next request or the SSE 60 s revalidation produces 401 → same flow. |
| Multiple tabs | Each tab has its own SSE stream; a 401 in one tab does not proactively sign out others (their next request does). |

### D.4 Error mapping

| Code (HTTP) | Where | UI behaviour |
|---|---|---|
| `VALIDATION_FAILED` (400) | any form | `fieldErrors` → `setError` on mapped fields + error line (first); unknown paths/`headers.if-match` → toast with message |
| `UNAUTHENTICATED` (401) | any | Global: clear cache → `/login?returnTo=…` ("Your session ended. Sign in again.") |
| `INVALID_CREDENTIALS` (401) | #1 | Login error line, PIN cleared (not the global 401 flow) |
| `FORBIDDEN` (403) | any | Toast "You don't have access to this." (lock) + refetch `me` |
| `NOT_FOUND` (404) | detail views/drawers | "Not found." state in the drawer/preview (products: "This product was removed from the list."); in mutations → toast + refetch list |
| `PRECONDITION_FAILED` (412) | #17, #45, #61–#63, #70, #88 | `setQueryData(details.current)`, toast "Updated elsewhere. Showing the latest.", form reset |
| `RATE_LIMITED` (429) | #1, #33, #57, #64, #75, #78, #81, #84, #85, #89 | Toast "Too many requests. Try again in {n} s." (login/PIN modals: inline "Too many tries. Wait a minute and try again.") |
| `LOCKED` (423) | #1, #89 | Inline server message + "Try again after {h:mm AM}" |
| `INTERNAL` (500) / `NETWORK` / `CONTRACT_MISMATCH` | any | Query: ErrorState; mutation: toast "Something went wrong. Try again." + "Ref …" (network: "No connection. Check the internet and try again.") |
| `IDEMPOTENCY_KEY_REUSED` (409) | Idem endpoints | Should not happen (key reset on body change); toast server message, new key generated, user retries |
| `BUSY_RETRY` (503) | any write | Toast "Someone else is saving this. Try again." (server message); not auto-retried for writes — the user retries (same `Idempotency-Key`) |
| `PRICE_ABOVE_MRP` (422) | #11, #16, #17, #19 | Row/field error with server message; review modal/drawer stays open |
| `MRP_BELOW_PRICE` (422) | #17 | MRP field error |
| `PRODUCT_TRACKED` / `PRODUCT_NOT_TRACKED` (422) | #12 / #21, #25 | Toast server message; rollback (availability) |
| `PRODUCT_ARCHIVED` (409) | #11, #12, #17, #21 | Toast; refetch; close drawer/modal; drop draft |
| `UDHAAR_AMOUNT_INVALID` (422) | #30 | Toast "Enter an amount" |
| `DAY_ALREADY_CLOSED` / `DAY_NOT_CLOSED` (409) | #37 / #38 | Toast; refetch day close |
| `DAY_CLOSE_REASON_REQUIRED` (422) | #37 | Error under the reason chips |
| `SALARY_ALREADY_PAID`, `SALARY_EXCEEDS_REMAINING`, `ADVANCE_EXCEEDS_SALARY` (422) | #46, #50 | Pay form / Pay advance error line |
| `EMPLOYEE_INACTIVE` (422) | #46, #50, #78, #79, #84 | Toast or error line (modals) |
| `NO_OPEN_PAY_PERIOD` (409) | #46, #50 | Toast "Open the next pay month first."; refetch pay periods |
| `PAY_PERIOD_EXISTS` (409) | #49 | Toast; refetch |
| `EMI_OUT_OF_RANGE` (422) | #47 | Toast; refetch running advances |
| `DUPLICATE_EMPLOYEE_MOBILE` (409) | #44, #45 | Mobile field error (server message differs add vs edit) |
| `EMPLOYEE_ALREADY_HAS_LOGIN` (409) | #78, #84 | Error line |
| `DUPLICATE_CASHIER_NAME` (409) | #44, #78, #79 | Name field / error line / toast |
| `DUPLICATE_CASHIER_PIN` (409) | #78, #89 | PIN field error |
| `CASHIER_PIN_CONFLICT` (409) | #79 | Toast server message (toggle stays off) |
| `DUPLICATE_TERMINAL_NAME` (409) | #69, #70 | Name field error |
| `ASSIGN_TERMINAL_LOCKED` (422) | #78 | "Assign to counter" chip group error |
| `POSSIBLE_DUPLICATE_EXPENSE` (409) | #60–#62 | Expense form error line (blocks) |
| `PAYROLL_ENTRY_READ_ONLY` / `EXPENSE_ALREADY_PAID` (409) | #61–#63 | Error line; refetch |
| `FILE_TYPE_NOT_ALLOWED` (415) / `FILE_TOO_LARGE` (413) | #64 | Toast server message; photo not attached |
| `WRONG_PIN` (422) | #89 | Current-PIN field error, boxes cleared |
| `DUPLICATE_ADMIN_MOBILE` (409) | #84 | Mobile field error |
| `CANNOT_DEACTIVATE_OWNER` (422) | #86 | Toast (not reachable from the UI; owner card has no menu) |
| unknown code | any | Treated as `INTERNAL` for display; reported to GlitchTip once |

### D.5 Cancellation and retry

Specified in [B.10.2](#b102-retry-policy) and [B.10.5](#b105-cancellation): GET retried at most twice with backoff only for network/5xx; never 4xx; mutations never auto-retried; manual retries reuse the Idempotency-Key; queries abort on unmount/key change via `signal`.

### D.6 Pagination

| Kind | Endpoints | Client |
|---|---|---|
| Cursor (keyset) | #23 wastage log, #26 customers, #29 customer bills, #31 bills, #51 advance history, #56 expenses | `useInfiniteQuery` with `initialPageParam: undefined`, `getNextPageParam: (p) => p.nextCursor ?? undefined`, `limit=50`; `VirtualTable` calls `fetchNextPage()` when the last rendered row is within 10 rows of the end (customer bills: "Show more" button). `summary` objects come from the **first** page response (they cover the whole filter). A filter change resets pages (new key). |
| Bounded | #9, #14, #20, #24, #42, #52, #53, #66, #68, #77, #82, #35 | plain `useQuery`; rendered fully (≤ 500 rows; Prices/Products are not virtualised because ≤ 500 rows render acceptably — reviewed with the profiler, [E.4](#e4-performance)) |
| Fixed size | #90 activity (`limit` 12 / 8), #5, #6 | no paging UI |

### D.7 Filtering and sorting as URL search params

| Page | URL params → API query |
|---|---|
| Dashboard | `range` → #4/#8 `range`; today's `date` → #6/#7 |
| Prices | `cat` → `categoryId`; `q` → `q` |
| Products | `filter` → `filter`; `q` → `q` |
| Stock | `tab` (client only); wastage log `date` = today |
| Customers | `filter` → `filter`; `q` → `q`; `sort` not exposed (server default `-lastSeenAt`) |
| Invoices | `type=edited` → `status=edited` (All/Counter → none); `q` → `q`; `sort=-createdAt` implicit |
| Billing history | `cashier` → `cashier`; `terminal` → `terminal`; `status` → `status`; plus `from=to=today`, `include=edits` |
| Reports | `range` → `from`/`to` (business dates) |
| Employees | `status` → `payStatus` (All → none); `q` → `q` |
| Expenses list | `month` → `month` (default current `YYYY-MM`); `category` → `categoryId`; `status` → `status`; `q` → `q` |

No user-facing sorting exists in v1 (the design has none); every list uses the server's documented default order.

### D.8 File uploads (expense bill photo)

| Step | Rule |
|---|---|
| Accept | `<input type="file" accept="image/*">`; non-image MIME → toast "Pick a photo (JPG or PNG)" |
| Resize | `image-resize.ts`: decode (`createImageBitmap`, EXIF orientation respected), scale longest side to ≤ 1,100 px, draw on canvas, `toBlob('image/jpeg', 0.72)` [Confirmed `readPhoto`]; HEIC or undecodable → same "Pick a photo (JPG or PNG)" toast |
| Size | > 5 MB after resize → toast "This photo is too big. Pick one under 5 MB." (client guard; server limit 5 MB) |
| Upload | `POST /expense-photos`, `multipart/form-data`, single field `photo` (filename `bill.jpg`), headers `X-VP-Client`, `X-Request-Id`; XHR `upload.onprogress` → progress bar; abortable when the modal closes |
| Result | `201 { fileId, mimeType, sizeBytes }` → form field `photoFileId`; linked only when the expense is saved (#60/#61/#62) |
| View | `<img src="/api/admin/v1/expense-photos/{fileId}">` (cookie sent same-origin; `404` → "Photo not available." placeholder [Decision]) |
| Remove | `photoFileId: null` in PATCH |

### D.9 CSV export

Server-generated per 04 #57 (not client-side as in the prototype): the client sends the current filters, receives `text/csv` with BOM, takes the filename from `Content-Disposition`, triggers a download through a temporary object URL (revoked after click), and toasts "{n} expenses exported" from `X-Total-Count`. The button shows a spinner while downloading and is disabled for that time. Empty result → the server returns the header row only; toast "0 expenses exported".

---

## E. Frontend quality

### E.1 Strict TypeScript practices

- Compiler flags from `@vp/tsconfig/react.json` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `useUnknownInCatchVariables`, `verbatimModuleSyntax`); never weakened (11 §2).
- No `any`, no `!`, no unchecked `as` (allowed: `as const`, DOM narrowing after checks, fixtures); `@ts-ignore` forbidden.
- Wire types only from `@vp/admin-contracts` (`z.infer`) — no hand-written DTO interfaces. View models are separate named types in `model/`.
- Branded primitives from `@vp/api-core`/`@vp/domain` (`Paise`, `QtyMilli`, `BusinessDate`, `BillNo`, `CashierCode`) carried through view models; arithmetic only through `@vp/domain`.
- URL search params, `localStorage` values (bell marker) and SSE payloads are parsed with Zod (trust boundaries — 11 §2).
- UI states as discriminated unions (e.g. pair dialog `{ step: 'requesting' } | { step: 'code'; code; expiresAt } | { step: 'expired' } | { step: 'paired' } | { step: 'error'; error }`) with exhaustive `switch` + `never`.
- Label maps typed as `Record<WireEnum, string>` so adding an enum value fails compilation; response enums received from the server that are unknown fall back to the raw value with a GlitchTip warning (13 §10 additive rule).

### E.2 Composition and separation of concerns

Page → containers → presentational → primitives ([B.4](#b4-component-architecture)); data access only in hooks; formatting only in `model/`; business rules only in `@vp/domain` (previews) or the server; one feature per folder with a public `index.ts`; overlays driven by URL; app services (toast, confirm, PIN-once) via hooks.

### E.3 Reuse

| Reuse | Rule |
|---|---|
| Primitives | Every repeated UI element uses `shared/ui` (no feature-local Button/Chip clones). A new primitive needs ≥ 2 call sites (11 §3). |
| Cross-feature | `EmployeeDrawer` and `PayAdvanceModal` from `employees`; `toReceiptModel` from `invoices`; deep-link URL builders from each feature index. |
| Shared packages | Formatters and previews from `@vp/domain`; receipt from `@vp/receipt`; tokens/icons/Logo from `@vp/ui-tokens`. Never copied. |
| Not reused | POS UI components (ADR-011) — even if similar. |

### E.4 Performance

| Topic | Rule |
|---|---|
| Bundle | Shell (router, providers, shell UI, login, query, zod, sentry) ≤ **200 KB gzip** (CI `check:bundle`); each page a lazy chunk; `forms` and `virtual` vendor chunks load with the first route that needs them; contract modules are imported per feature (no barrel import of all contracts in the shell). |
| Lazy routes | All 13 pages + 3 report routes + login are `lazy()`; `TopProgress` covers chunk loading; hovering a nav item prefetches its chunk (`import()` on `pointerenter`/`focus`) [Decision]. |
| Rendering | Tables memoise rows (`React.memo` keyed by id + version); no inline object/array props to memoised children in lists (11 §4); Prices grid rows subscribe to their own draft via a Zustand selector so typing in one row re-renders only that row and the sticky bar. |
| Virtualisation | `VirtualTable` (`@tanstack/react-virtual`) for Invoices, Billing history, Customers, All expenses, wastage log, advance history (lists that can exceed 200 rows — 11 §4). |
| Query waterfalls | Dashboard fires its 5 queries in parallel (independent cards); drawers fetch detail and sub-resources in parallel; no sequential `enabled` chains except the ledger (`hasLedger`). |
| Count-up cost | One rAF loop per animating value, cancelled on unmount; skipped when the tab is hidden (`document.visibilityState`) or under reduced motion; only Dashboard/KPI values animate. |
| SSE | Coalesced invalidations (300 ms); only active queries refetch. |
| Images | Bill photos resized client-side; thumbnails `loading="lazy"`, `decoding="async"`. |
| Fonts | Self-hosted WOFF2 subsets (Latin + Devanagari), `font-display: swap`, preload Inter 400/600 only. |
| New runtime dependencies (need tech-lead approval per 11 §3; propose via `pick-ui-library`) | `react-router` (data router), `@tanstack/react-query`, `react-hook-form`, `@hookform/resolvers`, `zod` (catalog), `zustand`, `@sentry/react` — all named by ADR-008; **plus** `@tanstack/react-virtual` (list virtualisation, ~5 KB gzip, MIT) and a small QR encoder for the Settings test QR (e.g. `qrcode-generator`, MIT, lazy-loaded on Settings only). No chart, date, toast, modal or CSS-in-JS library. Dev: `msw`, `vitest`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `@playwright/test`, `@axe-core/playwright`. |

### E.5 Accessibility

Requirements in [C.18.6](#c186-accessibility-requirements-wcag-22-aa); verified by component tests (roles, names, keyboard), axe in E2E (Owner + Manager), and a manual keyboard walkthrough per page in each UI PR.

### E.6 Testing plan

Tools: Vitest + Testing Library + MSW (component/integration, jsdom), Playwright + axe (E2E). Coverage floor: **≥ 70 % lines per feature** (11 §7.3), states and forms covered; visual-only code excluded. Factories in `test/factories.ts` built from contract fixtures; `renderWithProviders({ route, role: 'owner' | 'manager' })` uses MSW handlers that strip ‡ fields for the Manager.

#### E.6.1 Unit tests

| Subject | Cases |
|---|---|
| `shared/api/client.ts` | headers (X-Request-Id always; X-VP-Client only on mutations; Idempotency-Key; If-Match quoting); envelope → `ApiError`; non-JSON error body → `INTERNAL`; network failure → `NETWORK`; abort passthrough; response schema mismatch → `CONTRACT_MISMATCH` |
| retry policy | retries 2× on 5xx/NETWORK for GET; never on 400/401/403/404/409/412/422/423/429; never for mutations |
| `useIdempotencyKey` | same key across retries of an unchanged body; new key after success; new key when the body changes |
| `sse-client.ts` | parses `id/event/data` across chunk boundaries; ignores comments but resets the dead timer; reconnect with `Last-Event-ID`; backoff sequence; 45 s dead-stream abort; 401 → auth handler |
| `sse-invalidation.ts` | each event type → exact prefixes (table B.8.4); coalescing within 300 ms; unknown type ignored; `resync.required` invalidates all |
| mappers | `toReceiptModel` (revision/void line, DUPLICATE, GSTIN only when regular, Items = line count, stored totals); Invoices payment label (positive modes, negative refund mode, all zero "—"); attention sentences + plurals; dashboard range labels; relative time rule (just now / min / h m / Yesterday / date); tenure; day-close difference banner text; edit-log line composition |
| form schemas | each message and order exactly as in the page section (product, margins, wastage, count, expense, pay form, pay advance, add employee, edit employee, create cashier, add/edit terminal, settings, approval PIN, login) |
| `image-resize.ts` | longest side ≤ 1,100, JPEG output, q 0.72 passed |
| `price-drafts-store` | counted rule (E1), clear on save/discard/sign-out |

#### E.6.2 Component tests per page (Owner unless stated; each page also: loading skeleton, empty text, ErrorState with "Try again", Manager variant)

| Page | Concrete cases |
|---|---|
| Login | validation messages order; INVALID_CREDENTIALS clears PIN and shows message; LOCKED disables button and shows "Try again after …"; success navigates to `returnTo`; reduced motion skips intro |
| Shell | 13 nav items in order with `aria-current`; indicator position; disabled search pill not focusable; bell unseen dot after a new activity seq, cleared on open; panel closes on Esc/outside click; user menu "Sign out" calls #2 and lands on `/login` with "You signed out."; Owner preview shows "Owner · viewing as Manager" and "Back to owner view" |
| Dashboard | range chips change #4/#8 params; deltas render "▲ 5% vs yesterday", none when null; Net cash negative "− ₹X" red; Manager: "₹ ••••"/"owner only", masked strip tiles, no salary attention row; attention composition + empty "Nothing needs attention right now."; SSE `bill.completed` → summary refetch and count-up/flash (fake timers); expenses empty text |
| Prices | E1 equal cost not counted; E2 cost 0.40 × 40 % → ₹1 preview; E3 +60 % → "1 big change" chip and amber review row; Enter moves to next row input and selects; sticky bar singular/plural strings; Discard clears; review uses #10 rows; `mrpExceeded` disables save; save toast "2 costs saved · new prices live on the POS" and drafts cleared; drafts survive navigating to `/products?drawer=margins` and back; Manager: lock icons, placeholder "Cost", preview-driven prices, "Edit margins" toast; availability toggle optimistic + rollback on `PRODUCT_TRACKED` |
| Products | chips with counts; Manager lock icons in Cost/Margin; "Add product" hidden for Manager; drawer validation order (after submit only — D13); E5 price above MRP → message and Save disabled; unchanged cost/margin keeps price; PATCH sends only dirty fields (Manager never sends cost/margin); 412 resets form + toast; Manager `MRP_BELOW_PRICE` on MRP field; Delete → confirm → archive → toast; margins drawer: Apply empty → "Type a margin first"; E4 blank in another category → "Fill a margin for every product"; save toast |
| Stock | KPI masking for Manager; Add stock chips set (not add) the value; disabled until > 0; toast "Tomato +5 kg added"; wastage save keeps product/reason, clears qty, toast; Manager wastage preview fallback text; mismatch blank → "Enter the counted quantity"; success removes row + toast; `mismatchSince` null text |
| Customers | search param debounce; Udhaar chip; drawer stats; ledger shown only with `hasLedger`; E6 ₹5,000 on ₹1,200 due → button "Confirm payment · ₹1,200" and toast receipt code; "Enter an amount" toast; "No limit set"; bill row links to Invoices |
| Invoices | chip → `status=edited`; payment label with negative refund mode; preview revision line and DUPLICATE after reprint; only "Reprint" tile rendered (no PDF/WhatsApp/Return/Cancel); reprint calls #33 then print (mock `contentWindow.print`) and toasts; 80/58 switch; virtual list loads next page |
| Payments | denomination steppers clamp ≥ 0; E18 counted ₹20,500 vs expected ₹20,530 → "Short ₹30", Approve disabled until a reason chip; approve sends all 9 keys + reason, banner with real approver; closed state read-only; "Sales after the close …" notice; Manager has no "Reopen"; reopen confirm → editable with stored counts; UPI ticks count "2 of 6 matched…" |
| Reports | hub: 3 links, 5 disabled cards → toast "Product sales: next build"; no "Export Excel"; range chips change `from/to`; daily KPIs incl. best day "—" when null; payment-modes subs; wastage "Today" KPI "—" when range excludes today; total row |
| Employees | Manager masking (KPIs, column, drawer, history) and hidden Add/Edit/pay; E8 Pooja fixture → "Paid ₹8,000 of ₹12,000", recovery ₹1,000, Partial, "₹4,000 left"; E7 salary above left → exact message; E9 advance ₹15,000 allowed, ₹15,001 → message; toast "Salary ₹4,000 paid to Pooja"; Pending sub "due …" vs "overdue since …"; no-pay-month Notice and Open month confirm → #49; edit form validation; inactive with POS login → confirm, toast with "POS login CSH-001 disabled" (E14); add employee with login → PIN-once dialog (not a toast) |
| Expenses | overview cards text formats; budget editor Owner only, blank → 0; Mark paid opens pay mode "Pay bill · EXP-…" with today's date; E16 duplicate → error line; due before bill date error; photo non-image toast; resize + upload progress; Remove → `photoFileId: null`; two-tap delete (Owner only) with 4 s revert; payroll row opens EmployeeDrawer; Export CSV filename + toast count; EMI stepper clamps and hidden for Manager; Pay advance Manager context "Salary ₹ ••••" |
| Cashiers & POS | KPI texts; status chips from server; Lock confirm (two body variants) → toast; Sign out confirm; assign confirm only when a session would end; E13: after assign the card stays "Idle" until SSE `terminal_session.changed`; E12: after unlock "Idle"; Pair device: code shown, countdown, expired → "Get a new code", SSE `terminal_device.paired` → "Device paired" + toast + auto-close; Unpair confirm; Edit terminal printer paper; E15 duplicate name error; create cashier validation, E10/E11 server `DUPLICATE_CASHIER_PIN` on PIN field, success → PIN-once dialog; Reset PIN confirm → PIN-once; disable confirm → toast; `CASHIER_PIN_CONFLICT` toast; billing history filters → params, edit-log line text, row → Invoices; "● Live"/"Reconnecting…" from SSE status |
| Staff & roles | Manager sees LockCard; Owner/Manager switch toast and preview masking app-wide; matrix rows from #83 with labels; unknown key shows raw key; counter rules use edit limit; Add manager → PIN-once (6 digits); Reset PIN/Deactivate confirms |
| Settings | Manager read-only + Notice; save bar appears when dirty; PATCH dirty fields + If-Match; GST to Regular without GSTIN → field + "Switch to Regular GST"; toasts "Bills now print as “Tax Invoice”/“Bill”"; no "Offline bills" row; wizard button disabled; test QR encodes saved UPI ID; approval PIN modal: WRONG_PIN on current field, DUPLICATE_CASHIER_PIN on new field, toast "Approval PIN changed" |

#### E.6.3 Integration tests (Vitest + MSW, whole app router)

1. 401 on any query → `/login?returnTo=` → sign in → back on the original URL with filters.
2. SSE scripted sequence (MSW stream): `bill.completed` → dashboard, invoices, terminals refetch once (coalesced); `resync.required` → all active queries refetch; reconnect sends `Last-Event-ID`.
3. Owner preview as Manager across Dashboard → Products → Employees: masked everywhere; "Back to owner view" restores.
4. 412 race: open product drawer, server version bumped by a scripted SSE + handler → save → form reset and toast.
5. Idempotent retry: payment POST fails with NETWORK, retry sends the same `Idempotency-Key`; changing the amount generates a new key.
6. Deep links: `/expenses?tab=list&employee=EMP-003` opens EmployeeDrawer over Expenses; Back closes it.

#### E.6.4 E2E journeys (Playwright, built app + real admin-api + demo seed; POS context where noted; axe on every page visited, Owner and Manager)

| # | Journey | Covers |
|---|---|---|
| A1 | Owner sign-in → Dashboard KPIs render; sign out → login notice | 11 §7.1 #1, D1 |
| A2 | Enter today's cost → review → save → POS tile shows the new price (POS context) | #2, U4 |
| A3 | POS sale (POS context) → Admin Dashboard "Sales" updates live, bill appears in Invoices with correct receipt | #3 |
| A4 | Lock Counter 1 → POS shows "Counter locked from the back office"; Sign out → "You were signed out from the back office" | #6, E12 |
| A5 | Create cashier → PIN-once dialog → cashier appears on POS sign-in; disable → forced sign-out | #7, E10 |
| A6 | Pair device: generate code → enter on POS pairing screen → Admin dialog shows "Device paired" | OD-06 |
| A7 | POS oversell → mismatch in Admin → Count & correct clears it | #8 |
| A8 | Receive udhaar ₹5,000 on ₹1,200 → capped, receipt code toast | #9, E6 |
| A9 | Expense with photo → duplicate blocked → bill to pay later → Mark paid → CSV export | #10, E16 |
| A10 | Pay salary partial/full; advance above salary message; open next pay month | #11, E7, E9 |
| A11 | Day close with difference requires reason; Manager cannot reopen; Owner reopens | #12, E18 |
| A12 | Manager role: cost/profit fields show "₹ ••••"/lock; owner-only buttons absent; Staff & roles LockCard; direct API call to an owner-only endpoint returns 403 | #13 |
| A13 | Product create (Owner) → archive → gone from list | OD-19 |
| A14 | Settings: switch GST with GSTIN → Invoices preview shows "TAX INVOICE"; change approval PIN | OD-14, OD-36 |
| A15 | Keyboard-only: complete A2 and A8 without a mouse | a11y |

#### E.6.5 QA edge cases with UI consequences

| QA | Expected in v1 UI | Test |
|---|---|---|
| E1 | Cost equal to current → row not marked, not counted | component (Prices) |
| E2 | Cost ₹0.40, margin 40 % → preview ₹1 | component (Prices) |
| E3 | +60 % → "1 big change"; review amber row "Big cost change. Check it is not a typo."; save allowed | component (Prices) |
| E4 | Blank margin in another category → toast "Fill a margin for every product" | component (Products) |
| E5 | Price above MRP → "Price goes above MRP ₹X. Lower the margin.", Save disabled | component (Products) |
| E6 | ₹5,000 on ₹1,200 due → button shows ₹1,200; due 0 after save | component + E2E A8 |
| E7 | Salary above left → "Only ₹X of {Mon YYYY} salary is left. Pay the extra as Bonus." | component + E2E A10 |
| E8 | Pooja EMP-003 → Partial, net ₹12,000, left ₹4,000 (server values rendered) | component (fixture) |
| E9 | Advance ₹15,000 allowed; more → message with (₹15,000) for Owner | component + E2E A10 |
| E10 | PIN 2222 duplicate → "Pick a different PIN. Another cashier uses it." | component + E2E A5 |
| E11 | PIN equal to the owner approval PIN → **rejected** with the same message (production fix, 02 §6.4) | component |
| E12 | Lock then Unlock → POS signed out; card shows "Idle" (not "Billing") | E2E A4 |
| E13 | Assign Pooja to Counter 3 → confirm names her Counter 2 sign-out; Counter 3 stays "Idle" until she signs in | component |
| E14 | Deactivate Ramesh → confirm, toast with "POS login CSH-001 disabled"; reactivating leaves "· disabled" | component |
| E15 | Terminal "counter 2" → "A counter with this name already exists." | component |
| E16 | Duplicate expense → "This looks like EXP-0021, already saved with the same amount and date." | component + E2E A9 |
| E17 | Cashier preview → not applicable (no Cashier role, OD-02); Manager preview on Prices can save costs, sees no cost | component (Prices Manager) |
| E18 | Counted ₹20,500 vs ₹20,530 → "Short ₹30", Approve disabled until reason | component + E2E A11 |

### E.7 Code review standards specific to Admin

In addition to 11 §8 (R1–R14) and 10 §7, reviewers of `apps/admin-web` check:

| # | Check |
|---|---|
| AR1 | Copy matches this spec character for character (toasts, labels, errors, plurals); [Decision] strings unchanged |
| AR2 | No hex/px values outside tokens (except design one-off sizes listed in C.1); no new colours |
| AR3 | ‡ fields rendered only via `MaskedMoney`/`LockedValue`; nothing derives hidden values; preview masking works |
| AR4 | Mutations send Idempotency-Key exactly for the Idem endpoints and If-Match exactly for versioned ones; PATCH sends dirty fields only |
| AR5 | Every new query key comes from the feature factory and appears in the SSE map if an event affects it |
| AR6 | No PIN/pairing code in toasts, URL, storage, cache (`gcTime: 0`), logs or GlitchTip |
| AR7 | Overlays are URL-driven, focus-trapped, return focus, Esc-closable (except PIN-once) |
| AR8 | Excluded features absent (WhatsApp, PDF, Excel, Return/Cancel, offline series); placeholders rendered as specified |
| AR9 | Owner and Manager screenshots at 1440 × 900 next to Admin v3 in the PR; loading/empty/error screenshots |
| AR10 | Bundle report attached when shell imports change; new dependency justified (11 §3) |

---

## F. Developer workflow

| Step | Command / rule |
|---|---|
| Prerequisites | Node 24 LTS (`.nvmrc`), `corepack enable` (pnpm 10), Git for Windows (Git Bash) on Windows, Docker (for the local API stack) |
| Install | `pnpm install` at the repo root (`--frozen-lockfile` in CI) |
| Env | `cp apps/admin-web/.env.example apps/admin-web/.env` — `VITE_API_BASE=/api/admin/v1`, `VITE_GLITCHTIP_DSN=` (empty in dev), `VITE_RELEASE=dev`, `VITE_API_MOCKS=false`. No secrets ever (07 §10). |
| Run against the real API | `pnpm db:up && pnpm db:migrate && pnpm db:seed` then `pnpm dev:admin` (admin-web on http://localhost:5173 + admin-api on 4001; Vite proxies `/api/admin`); demo seed users: see 14 §8 (credentials are never committed in docs or code) |
| Mock mode (no backend) | `pnpm --filter @vp/admin-web dev:mock` — MSW with stateful handlers from contract fixtures; `?mockRole=manager` strips ‡ fields; `?mockScenario=empty\|error\|slow` switches handler sets; SSE scripts in `src/mocks/sse.ts` (dev only) |
| Tests | `pnpm --filter @vp/admin-web test` (Vitest run), `test:watch`, `test:coverage` |
| E2E | `pnpm --filter @vp/admin-web e2e` (builds, starts preview + API with demo seed and `NODE_ENV=test` clock header); `e2e:ui` for debugging |
| Build / preview | `pnpm --filter @vp/admin-web build` → `dist/` (+ `check:bundle`); `pnpm --filter @vp/admin-web preview` |
| Lint / types / format | `pnpm --filter @vp/admin-web lint`, `typecheck`; `pnpm lint:deps`; `pnpm format` / `format:check`; full gate `pnpm verify` |
| Working with mocks | Handlers return contract-valid data (`Schema.parse` in dev); when a contract changes, update fixtures-based handlers in the same PR as the UI change; never invent fields absent from the contract |
| Git | Branch `feat/admin-web/<short-desc>` / `fix/admin-web/<short-desc>` (≤ 3 days, rebase daily); Conventional Commits with scope `admin-web` (`feat(admin-web): prices review modal`); PR ≤ ~400 lines, template filled incl. spec section link, Owner + Manager screenshots, AI disclosure; one feature folder per branch (08 §2.2) |

`apps/admin-web/package.json` scripts: `dev` (`vite`), `dev:mock` (`vite --mode mock`), `build` (`vite build && node scripts/check-bundle.mjs`), `check:bundle`, `preview` (`vite preview`), `typecheck` (`tsc --noEmit -p .`), `lint` (`eslint .`), `test` (`vitest run`), `test:watch` (`vitest`), `test:coverage` (`vitest run --coverage`), `e2e` (`playwright test`), `e2e:ui` (`playwright test --ui`).

---

## Definition of Done for Admin Frontend features

A page/feature is Done only when every item holds (extends 11 §9):

**Functional**
- [ ] Implements its section of this spec exactly: every region, interaction, toast, validation message, state and permission variant listed.
- [ ] Exact copy (Confirmed and [Decision]) verified by component tests asserting the strings.
- [ ] Open decisions touched use the documented default and are referenced in code comments (e.g. `// OD-26 default: per-shop close, float at close`, `// AF-OQ-5`).
- [ ] Owner **and** Manager variants implemented and tested (‡ masking, hidden controls, LockCard/read-only where specified); Owner "Viewing as Manager" preview renders the Manager variant.
- [ ] SSE events affecting the page are in the invalidation map and covered by a test.

**Quality**
- [ ] `pnpm verify` green; feature coverage ≥ 70 %; tests at the layers in §E.6 including the QA cases mapped to the page.
- [ ] Side-by-side screenshots vs Admin v3 at **1440 × 900** for Owner and Manager (and loading/empty/error states) attached to the PR; deviations only those listed in C.18.8.
- [ ] Keyboard walkthrough of the page recorded in the PR checklist (all actions reachable; focus returns from overlays; Esc behaviour).
- [ ] `@axe-core/playwright` zero serious/critical violations for the page (Owner and Manager).
- [ ] Shell bundle ≤ 200 KB gzip (`check:bundle`); page chunk size reported; no new dependency without approval.
- [ ] Works at 1280 and 1024 px widths per C.3; reduced-motion verified.
- [ ] No PIN/pairing-code leakage (AR6); no console errors; no GlitchTip errors after exercising the page on staging.

**Contract & process**
- [ ] Uses only endpoints/fields in 04 and the merged contract; MSW handlers updated from fixtures.
- [ ] `/interface-design:design-review` and `/web-design-guidelines` run on the changed files (findings fixed or justified; Title-Case findings ignored).
- [ ] `/code-review` on the branch; `/security-review` when auth, PINs, sessions, permissions, money or uploads are touched.
- [ ] Reviewed and approved by an Admin FE CODEOWNER; spec updated (docs PR) if a gap was found.

---

## How to Work with AI Coding Agents

Structured as [10](10_AI_IMPLEMENTATION_GUIDELINES.md): this spec is the agent's **primary implementation authority** for `apps/admin-web`; the agent implements, never redesigns.

### Context pack

| Always | Plus for the ticket |
|---|---|
| `CLAUDE.md`, this file (`documentation/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md`), `documentation/SPEC_TECHNICAL/11_ENGINEERING_STANDARDS.md`, `.interface-design/system.md`, `packages/admin-contracts/src/<module>.ts` (read-only) | `documentation/admin/pages/<page>.md`; the matching part of `ui-refrence/Admin v3.dc.html` (line refs in the page doc); `04_ADMIN_BACKEND_SPEC.md` §C.<n> for the endpoints **as reference only — do not implement** |

### Skills to activate (install commands in [09 §4–§5](09_CLAUDE_CODE_SKILLS_GUIDE.md#5-admin-frontend-developer))

| Skill | Use on this app |
|---|---|
| **superpowers** | brainstorming only when this spec leaves something open (then stop and ask) → writing-plans (> 3 files) → test-driven-development → verification-before-completion; systematic-debugging for bugs |
| **typescript-lsp** | always on |
| **ponytail** (`lite`) | smallest complete change; optional `/ponytail-review staged` |
| **`/code-review`**, **`/security-review`** | per branch; security review for auth, PIN, session, permission, money, upload PRs |
| **interface-design** | read `.interface-design/system.md` (extracted once from v3 + tokens) and run `/interface-design:design-review` before a PR — **never propose a direction** |
| **web-design-guidelines** | `/web-design-guidelines apps/admin-web/src/features/<feature>/**/*.tsx` before every UI PR; ignore Title-Case findings (S9) |
| **break-ui** (recommended) | after a page works: long Hinglish/Devanagari names, ₹ lakh totals, 1,000-row lists, empty days, Manager masked view; keep its harness files out of the PR |
| **impeccable** (recommended, audit-only) | `/impeccable audit` / `critique` report-only at milestone end; run `/impeccable hooks off`; **never** `/impeccable document` |
| **vercel-react-best-practices** | data-heavy pages and perf review; ignore Next.js-only rules |
| **pick-ui-library** | only when proposing a dependency (e.g. the virtualiser, the QR encoder) |
| **animate** + **review-animations** (situational) | only for motion this spec lists (count-up, toast, drawer/modal, nav indicator, segmented thumb, bar grow, flashes) |

Not used: GSD (`/gsd:*`), frontend-design, design-taste-frontend or any skill that sets a visual direction; `DESIGN.md`/`MASTER.md` files (ADR-014).

### How to phrase a task

One page section (or one drawer/modal) per task, with explicit allowed paths, the exact spec section, the contract module, acceptance criteria copied from this spec (copy strings, states, permission variants, QA cases), and the validation commands. Use the template in [10 §4](10_AI_IMPLEMENTATION_GUIDELINES.md#4-writing-a-task-for-an-agent).

### Allowed and forbidden paths

| Allowed | Forbidden |
|---|---|
| `apps/admin-web/src/features/<assigned feature>/**`, its tests and MSW handler `apps/admin-web/src/mocks/handlers/<feature>.ts`, `apps/admin-web/e2e/<feature>.spec.ts`; one registration line in `apps/admin-web/src/app/routes.tsx`; `apps/admin-web/src/shared/**` only when the task is a shared-UI task assigned by the app lead | `apps/pos-web/**`, `apps/pos-api/**`, `apps/admin-api/**`; any `packages/**` (contracts, domain, api-core, ui-tokens, receipt — changes go through 08 §4 in their own PRs); `packages/database/migrations/**`; root configs, lockfile (unless the task adds an approved dependency), `.claude/` settings, `CLAUDE.md` |

### Validation commands (paste the output)

```bash
pnpm --filter @vp/admin-web typecheck
pnpm --filter @vp/admin-web lint
pnpm lint:deps
pnpm --filter @vp/admin-web test
pnpm --filter @vp/admin-web build      # includes check:bundle
pnpm --filter @vp/admin-web e2e        # when journeys of the feature exist
pnpm verify                            # before opening the PR
```

Then run the app (`pnpm dev:admin` or `dev:mock`) and compare with Admin v3 at 1440 × 900 as Owner and as Manager, checking every state in the section.

### Review checklist for agent PRs

1. `git diff --stat main...` touches only allowed paths.
2. Every string matches this spec (AR1); no invented copy, endpoints, fields, enum values or rules.
3. No prototype leakage ("Anil Shah", "17-11-2026", demo PINs, `localStorage` data, client-computed totals sent as truth).
4. ‡ masking and permission hiding as in B.13; server remains the authority.
5. Idempotency-Key / If-Match / dirty-field PATCH correct (AR4); query keys + SSE map updated (AR5).
6. Tests assert behaviour (copy, states, keyboard), not implementation; QA cases present.
7. No `any`, `!`, unjustified `as`, `@ts-ignore`, `eslint-disable` without reason.
8. Tokens only; overlays accessible; reduced motion respected.
9. Screenshots (Owner/Manager, states) and keyboard walkthrough in the PR.

### Prompt templates

**1. Implement a page section**

```text
You are implementing part of the Veggie Point Admin Frontend (apps/admin-web).
PRIMARY AUTHORITY: documentation/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md §C.<n> <Page name>
(also §B for architecture rules and §D.1/§D.4 for the hooks and error mapping).
Also read: CLAUDE.md, documentation/SPEC_TECHNICAL/11_ENGINEERING_STANDARDS.md, .interface-design/system.md,
documentation/admin/pages/<page>.md (labels/rules), packages/admin-contracts/src/<module>.ts (read-only).
Reference only (do not implement): documentation/SPEC_TECHNICAL/04_ADMIN_BACKEND_SPEC.md §C.<m>.

GOAL: build the <Page name> page exactly as specified: every region, interaction, toast, validation message,
loading/empty/error state, Owner and Manager variant, and keyboard behaviour listed in §C.<n>.

RULES: The spec is the primary implementation authority. Do NOT redesign the UI or the architecture, do NOT
invent business logic, endpoints, fields, enum values or copy, and do NOT touch other apps, packages/**,
migrations or root config. Use only Admin primitives from src/shared/ui and tokens from @vp/ui-tokens.
Server data only through TanStack Query hooks with the feature key factory; add the page's SSE invalidations
per §B.8.4. If the spec is silent or conflicts with the contract or product doc, STOP and report it with a
proposed AF-OQ and default — do not guess.

ALLOWED PATHS: apps/admin-web/src/features/<feature>/**, apps/admin-web/src/mocks/handlers/<feature>.ts,
apps/admin-web/e2e/<feature>.spec.ts, one route line in apps/admin-web/src/app/routes.tsx.

PROCESS: superpowers writing-plans → test-driven-development (component tests for each state, Owner and
Manager, exact strings, the QA cases mapped to this page in §E.6.5) → verification-before-completion.
DONE WHEN: pnpm --filter @vp/admin-web typecheck lint test build pass (paste output), pnpm lint:deps passes,
you list every changed file, attach notes for Owner/Manager screenshots at 1440×900, and list any gaps found.
```

**2. Implement a drawer/modal form with React Hook Form + Zod against the contract**

```text
Implement the <form name> (<drawer|modal>, URL param ?<param>) for apps/admin-web.
PRIMARY AUTHORITY: documentation/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md §C.<n> (<form name>) and §B.9 Forms,
§B.10 API client, §D.4 Error mapping. Contract (read-only): packages/admin-contracts/src/<module>.ts → <descriptor>.

Requirements:
- Input-shaped Zod schema in features/<feature>/schemas/<form>.ts with the EXACT messages and order from the spec;
  toRequest() converts rupees→paise / qty→milli with @vp/domain and the result must parse with the contract
  request schema.
- React Hook Form with zodResolver, mode 'onSubmit', reValidateMode 'onChange' (errors only after the first
  submit — spec D13 decision); first failing rule shown as the error line; aria-invalid/aria-describedby.
- Map VALIDATION_FAILED.details.fieldErrors to fields; map the business codes listed for this endpoint in §D.4.
- Idempotency-Key via useIdempotencyKey() if the endpoint is Idem; If-Match from the version the form opened
  with if versioned; PATCH sends dirty fields only.
- Success: exact toast, cache updates/invalidations from §B.8.3, overlay closes; focus returns to the opener.
- PIN-returning endpoints: show the PIN-once dialog (§C.18.3), never a toast; mutation gcTime 0.
Do NOT redesign the UI, invent fields/rules/copy, or edit files outside apps/admin-web/src/features/<feature>/**
(+ its mocks handler). If the contract and spec disagree, STOP and report.
TESTS: every validation message, each mapped server code, success toast, 412 (if versioned), Manager variant,
keyboard (Tab order, Esc, focus return). Paste typecheck/lint/test output and list changed files.
```

**3. Fix a bug**

```text
Bug in apps/admin-web: <symptom>, page <route>, role <Owner|Manager>, requestId/GlitchTip link <…>, steps <…>.
PRIMARY AUTHORITY for expected behaviour: documentation/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md §<section>.
Use superpowers systematic-debugging: reproduce with a failing test first (component or integration with MSW),
find the root cause, fix minimally inside <allowed paths>, keep the regression test.
Do not change behaviour beyond the bug, do not redesign UI or architecture, do not invent business logic, and do
not touch other apps, packages/** or migrations. If the spec itself is wrong or silent, stop and report instead
of choosing a behaviour. Report: root cause, fix, test names, and pasted output of
pnpm --filter @vp/admin-web typecheck lint test.
```

---

## Open decisions affecting this app

### Global open decisions ([01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register))

| OD | Question | Default implemented here | Pages affected |
|---|---|---|---|
| OD-01 | Role gating vs in-app matrix; keep "Viewing as"? | 02 §7.1 permissions; enforced matrix shown; preview Owner-only, client-side | all; Staff & roles |
| OD-02 | Cashier login to Admin | No — no Cashier role, no Cashier preview, no Cashier lock screens | Login, Staff & roles |
| OD-03 | Admin PIN length | 6 digits (6 PIN boxes) | Login, Settings approval-PIN modal, Add manager |
| OD-04 | Session timeouts | Server 12 h idle / 7 d; client handles 401 with return-to | all |
| OD-05 | Manager-account UI | "Add staff" → Add manager login; Reset PIN; Deactivate (Owner) | Staff & roles |
| OD-06 | Device pairing | Pair device dialog + Unpair on terminal cards | Cashiers & POS |
| OD-07 | Counter credit | Udhaar given shown (0 in v1); limit displayed only | Dashboard, Payments, Reports, Customers |
| OD-08 | Reset PIN ends POS session | No — confirm copy says the cashier stays signed in | Cashiers & POS |
| OD-10 | Business-day cut-off | Midnight IST for all "today" UI | all |
| OD-11 | FY reset of series | Series shown as returned (`nextCode`) | Settings |
| OD-12 | Printer width per terminal | "Printer paper" 80/58 in Edit terminal; Invoices preview switch independent | Cashiers & POS, Invoices |
| OD-14 | GST computation | Title/GSTIN only; Regular note reworded | Settings, Invoices |
| OD-15 | UPI QR payload | Test QR `upi://pay` ₹1 from saved UPI ID | Settings |
| OD-16 | Shop profile & UPI editing | Owner-only editable fields | Settings |
| OD-17 | Category management | None; chips from #13 | Prices, Products |
| OD-18 | Favourite flag | Toggle "Show in POS favourites" in product form | Products |
| OD-19 | Product create/archive | Owner "Add product"; "Delete product" = archive with confirm | Products |
| OD-24 | "Updated today" | Per business date (server) | Prices, Dashboard |
| OD-25 | Pay-period rollover | Owner "Open {Mon YYYY}" with confirm; Notice when none open | Employees, Expenses |
| OD-26 | Day close per shop; opening float | Per shop ("All counters"); "Opening float" field at close | Payments |
| OD-27 | Lifetime spend | Shown from server | Customers |
| OD-30 | Price rounding | Nearest rupee; review copy says so | Prices, Products |
| OD-31 | Dashboard Sales billed vs collected | Billed value; udhaar receipts not in Sales | Dashboard, Reports |
| OD-32 | Discounts | Out of scope; discount matrix rows removed | Staff & roles |
| OD-33 | Invoices Return/Cancel | Not rendered | Invoices |
| OD-35 | Next-build reports, Excel/PDF | 5 cards disabled with "next build" toast; Excel/PDF not rendered; CSV for expenses | Reports, Invoices |
| OD-36 | UI for edit limit & owner approval PIN | Settings "Counter rules" card + Change PIN modal (Owner) | Settings, Staff & roles |
| OD-37 | Range chips functional | Yes | Dashboard, Reports |
| OD-38 | Audit reprints | Reprint recorded (#33) before printing; DUPLICATE persists | Invoices |

OD-09, OD-13, OD-20–OD-23, OD-28, OD-29, OD-34 (display only), OD-39–OD-42 do not change Admin UI behaviour.

### Questions discovered while writing this spec (AF-OQ)

| ID | Question | Default implemented | Pages |
|---|---|---|---|
| AF-OQ-1 | Should Admin get a mobile/narrow layout (DS mentions a 390 px Admin target; v3 has none)? | Supported ≥ 1024 px; below that `min-width: 1024px` with horizontal scroll; no mobile navigation | all |
| AF-OQ-2 | Dark mode for Admin (DS defines it; v3 does not)? | Light only | all |
| AF-OQ-3 | Global search scope and Ctrl K | Pill shown disabled with tooltip "Search comes in a later version"; no shortcut | Shell |
| AF-OQ-4 | Which actions need a confirmation (D4)? | Policy and list in C.18.2 | Cashiers & POS, Staff, Products, Employees, Payments |
| AF-OQ-5 | How are new/reset PINs delivered (design: 2.5 s toast)? | PIN-once dialog, dismissed only by "Done" | Cashiers & POS, Employees, Staff |
| AF-OQ-6 | Keep a "Cashier" option in "View the panel as" now that cashiers cannot sign in? | Removed; Owner/Manager only | Staff & roles |
| AF-OQ-7 | Permission matrix content (design matrix contradicts enforcement) | Enforced back-office matrix from #83 + static "At the counter" rules; discount rows dropped | Staff & roles |
| AF-OQ-8 | Can a missed earlier day be closed from the UI? | No — today only (the API supports past dates) | Payments |
| AF-OQ-9 | Setup wizard in v1? | Card shown, button disabled "Coming in a later version" | Settings |
| AF-OQ-10 | Show "Offline bills (Counter 1)" series with no offline billing? | Not rendered | Settings |
| AF-OQ-11 | Day-close toast "summary sent to owner" with no channel | "Day closed" | Payments |
| AF-OQ-12 | Unified validation timing (D13) | Errors after the first submit, then live | all forms |
| AF-OQ-13 | Next-ID previews ("Gets the next ID: CSH-005", "POS-04", "New ID CSH-NNN") | Sentences without the number until Z-2 is accepted | Cashiers & POS, Employees |
| AF-OQ-14 | Expense list photo thumbnails | Camera button opening the Lightbox until Z-1 | Expenses |
| AF-OQ-15 | Unverified static copy ("Morning peak 8–11 AM …", "· growing", GST Regular "HSN codes … GST summary report turns on") | Not rendered / reworded | Dashboard, Reports, Settings |
| AF-OQ-16 | Manager sees advance balances on Expenses and in the Pay advance modal (AB-OQ-13/14) but the Employees drawer masks them | Drawer masks all amounts incl. the advance card; modal and Expenses show balances (salary masked) | Employees, Expenses |
| AF-OQ-17 | Customers: udhaar limit not set — show "₹0" (design) or "No limit set"? | "No limit set", no progress bar | Customers |
| AF-OQ-18 | Re-pairing a terminal that already has a device | "Pair device" only when unpaired; Unpair first | Cashiers & POS |

### Not specifiable for lack of product information

Contents of the five unbuilt reports; global search behaviour; mobile layout; product photos; which physical printer an Admin reprint reaches (browser print dialog is used); the hidden fourth matrix column; UPI bank references for reconciliation (bill numbers are shown instead).

---

## Appendix Z — Proposed changes to foundation documents or to 04

**Status (2026-11-28): all items accepted by the tech lead and applied** — Z-1, Z-2, Z-5 in 04 (`photoFileId`, `nextEmployeeCode`/`nextTerminalCode`/`nextCashierCode`, explicit event list); Z-3, Z-4 in 07 §4; Z-6 in 01 OD-26. The "Interim" column is kept for history; use the targets.

| # | Document | Finding / proposal | Interim behaviour |
|---|---|---|---|
| Z-1 | 04 #55 (`recent`), #56 `ExpenseRow` | The design shows a 36 px bill-photo thumbnail per list row, but `ExpenseRow` carries only `hasPhoto`. Proposal (additive): add `photoFileId: string \| null` to `ExpenseRow`. | Camera icon button; Lightbox fetches `GET /expenses/{code}` for the file id (AF-OQ-14) |
| Z-2 | 04 #42, #68, #77 | Create cashier, Add POS terminal and Add employee show the next ID ("CSH-005", "POS-04") but no endpoint returns it. Proposal (additive): `summary.nextCashierCode` on #77 (and #42 for the Add employee note) and `summary.nextTerminalCode` on #68, computed from `platform.number_series` without allocating. | Sentences without the number (AF-OQ-13) |
| Z-3 | 07 §4 `@vp/domain` (04 K7) | The FE needs shared display/input helpers so formatting is not duplicated: `formatAgo(instant, now)` with the C.9 rule (just now / {m} min ago / {h} h {m} m ago / Yesterday / DD-MM-YYYY), `formatTenure(joinedOn, today)`, `formatDateRange(from, to)` for dashboard labels, `parseInrInput(string) → Paise \| null`, `parseQtyInput(string, unit) → QtyMilli \| null`. Proposal: add to `@vp/domain` (tech lead + BE leads), tested to 100 %. | Implemented in `apps/admin-web/src/shared/lib/format.ts` on top of existing `@vp/domain` primitives, to be replaced by the package functions when merged |
| Z-4 | 07 §4 `@vp/ui-tokens` (co-owned with POS FE) | Admin needs named tokens beyond colours: `--z-*` scale (5/30/40/41/50/51/60/80/90), motion (`--dur-instant/fast/base/medium/slow`, `--ease-standard/decelerate/accelerate`), radii `--r-*`, spacing `--space-*`, shadows (`--shadow-float/dialog/drawer/toast/login/cta`), Admin control heights (32/40/44/48/52) and the chart palette in `tokens.ts`. Proposal: include them in the joint tokens PR. | Admin defines any missing ones as local custom properties in `global.css` mapped to the same values, removed once tokens land |
| Z-5 | 04 B.9 (events streamed to Admin) | The list omits `terminal.heartbeat_restored` and `terminal_device.paired` (02 §5.2 lists both for the Admin audience; they are covered by "any future type" wording). Proposal: name them explicitly so the FE map (B.8.4) and fixtures are reviewed against 04. | FE handles both as specified |
| Z-6 | 04 #36/#37 (OD-26) | The UI needs a label for the opening float; 04 defines the field but no copy. Proposal: adopt "Opening float" (this spec) in product docs. | "Opening float" |

Note (no change proposed): `platform.store_settings.owner_approver_name` (14 §4.1) is maintained by the Admin Backend when the owner's name changes; there is no owner-name UI in v1, so the Admin Frontend has nothing to render. `staff.terminals.device_label` is Admin-maintained free text (14 §4.4); paired/online state comes from `paired`/`deviceLastSeenAt`, refreshed on `terminal_device.paired`.

