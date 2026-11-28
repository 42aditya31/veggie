# 06 — POS Backend Specification (`apps/pos-api`)

> **Status:** Draft for review → becomes the approved v1 baseline once the POS Backend lead, POS Frontend lead and tech lead sign off · **Owner:** POS Backend team · **Package:** `@vp/pos-api` · **Base path:** `/api/pos/v1`
>
> **This spec is the implementation authority for `apps/pos-api`.** It implements and refines [02 System Architecture](02_SYSTEM_ARCHITECTURE.md), [13 API Contract Strategy](13_API_CONTRACT_STRATEGY.md), [14 Database Architecture](14_DATABASE_ARCHITECTURE.md) and [07 Workspace Architecture](07_PNPM_WORKSPACE_ARCHITECTURE.md); it never contradicts them silently. Every place where this spec needs a foundation document to change is listed in [Appendix Z](#appendix-z--proposed-changes-to-foundation-documents) and must be resolved by a PR to that document — until then the behaviour stated here is what the POS Backend builds.
>
> **Product sources** (the only source of requirements): [POS docs](../pos/README.md) (incl. every page in [pos/pages/](../pos/pages/README.md)), [Admin ↔ POS integration](../admin-pos-integration.md), and the Admin controls in [Cashiers & POS terminals](../admin/pages/cashiers-and-pos-terminals.md). WhatsApp is **excluded** in v1 ([ADR-010](decisions/README.md)); bill delivery is **Print only**.

**Evidence tags** (same discipline as the product docs and 02):

| Tag | Meaning |
|---|---|
| **[Confirmed]** | Established by the product documentation (which cites the v3 designs). UI messages tagged [Confirmed] must be returned **verbatim**. |
| **[Inferred]** | Strongly implied by the product documentation. |
| **[Decision]** | Production design choice. With an ADR id when it comes from a foundation document; otherwise a choice made **in this spec** (rationale given inline). |
| **[Open]** | Pending product decision — global id `OD-nn` ([01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register)) or local id `PB-OQ-n` ([Open decisions](#open-decisions-affecting-this-app)). The build implements the stated default. |
| **[Proposed]** | Recommended in the product docs but not designed; adopted here only where stated. |
| **[Unknown]** | Not established anywhere; this spec says what it does in the meantime. |

---

## Contents

- [A. Backend overview](#a-backend-overview)
- [Ownership & Responsibility Boundaries](#ownership--responsibility-boundaries)
- [B. Backend architecture](#b-backend-architecture)
  - [B.1 Folder structure](#b1-folder-structure) · [B.2 Bootstrap & plugin order](#b2-fastify-bootstrap-and-plugin-order) · [B.3 Wiring](#b3-wiring-factory-functions) · [B.4 Module anatomy (create-sale)](#b4-module-anatomy--the-create-sale-endpoint) · [B.5 Validation](#b5-validation) · [B.6 Errors & PG mapping](#b6-error-handling-and-postgresql-error-mapping) · [B.7 Device & session validator](#b7-device-authentication-and-the-session-validator) · [B.8 Event-driven session ender](#b8-event-driven-session-ender) · [B.9 Heartbeat & offline sweeper](#b9-heartbeat-and-offline-sweeper) · [B.10 SSE stream](#b10-sse-stream) · [B.11 Outbox writer](#b11-outbox-writer-and-activity-texts) · [B.12 Background jobs](#b12-background-jobs)
- [C. POS business logic](#c-pos-business-logic)
  - [C.1 Device pairing](#c1-device-pairing) · [C.2 Sign-in options](#c2-list-sign-in-options) · [C.3 Cashier sign-in](#c3-cashier-sign-in) · [C.4 Sign-out](#c4-sign-out) · [C.5 Catalogue](#c5-catalogue-fetch) · [C.6 Customer lookup](#c6-customer-lookup-by-mobile) · [C.7 Complete sale](#c7-complete-sale) · [C.8 Set customer on a past bill](#c8-set-customer-on-a-past-bill) · [C.9 Bill history & detail](#c9-bill-history-list-and-bill-detail) · [C.10 Reprint](#c10-reprint) · [C.11 Bill edit / refund / collect / void](#c11-bill-edit--refund--collect--void) · [C.12 My-day summary](#c12-my-day-summary-cashier-menu) · [C.13 Counter configuration](#c13-counter-configuration-counter-devices) · [C.14 Meta](#c14-meta-and-minclientversion)
- [D. API contracts](#d-api-contracts)
- [E. PostgreSQL usage](#e-postgresql-usage)
- [F. Security and reliability](#f-security-and-reliability)
- [G. Infrastructure](#g-infrastructure)
- [Definition of Done for POS Backend features](#definition-of-done-for-pos-backend-features)
- [How to Work with AI Coding Agents](#how-to-work-with-ai-coding-agents)
- [Open decisions affecting this app](#open-decisions-affecting-this-app)
- [Appendix Z — Proposed changes to foundation documents](#appendix-z--proposed-changes-to-foundation-documents)

---

## A. Backend overview

### A.1 What the POS Backend is

`apps/pos-api` is the **server-side authority for counter billing**. It is a Node.js 24 + TypeScript process running Fastify 5, connected to the shared PostgreSQL 17 database as role `vp_pos_app` ([02 §2](02_SYSTEM_ARCHITECTURE.md#2-the-four-applications), [ADR-001](decisions/README.md)). It replaces the prototype's client-side store functions `posSignIn`, `posSignOut`, `posSale`, `saveCustomer`, `setBillCustomer` and `editBill` ([Confirmed] integration §7) with server-enforced equivalents, fixing the prototype's client-only enforcement gap ([Confirmed gap] G14).

### A.2 Business logic it owns

| Area | What the backend decides | Product source |
|---|---|---|
| Device trust | Which browsers may act as a counter (pairing, device token) | [Decision ADR-006], OD-06 |
| Cashier sessions | Who is signed in where; one cashier ↔ one counter; takeover; forced sign-out on Admin control changes; PIN verification and lockout | [Confirmed] F1, F2, W1–W3; [Decision] lockout |
| Sales | Bill number, every amount (line, subtotal, round-off, total, change), price-capture tolerance, availability ("OUT"), payment split, stock decrement and mismatch flag, customer upsert | [Confirmed] F11, F13–F18, W4; [Decision ADR-005] |
| Bill edits | Revision check, edit computation, approval rule and approver verification, refund/collect movements, credit notes, stock returns, status transitions | [Confirmed] F23–F26, W10–W11 |
| Bill history | Scopes, search (incl. removed items), summaries, detail with edit history, reprint audit | [Confirmed] F19–F21; OD-38 |
| Read models for Admin | DB views `sales.daily_mode_totals`, `sales.terminal_live_status`, `sales.bill_current_lines` | [13 §8](13_API_CONTRACT_STRATEGY.md#8-database-views-as-contracts) |
| Real-time | Outbox events for every POS change; POS SSE stream with per-terminal targeting | [ADR-002] |

### A.3 Relationships

```mermaid
flowchart LR
    PFE["POS Frontend (pos-web)<br/>3 counters"] -->|"HTTPS JSON /api/pos/v1<br/>cookies vp_pos_device + vp_pos_sid"| PBE["POS Backend (pos-api)"]
    PBE -->|"SSE /api/pos/v1/events/stream"| PFE
    PBE -->|"role vp_pos_app<br/>owned schema: sales<br/>limited writes elsewhere"| PG[("PostgreSQL 17<br/>veggiepoint")]
    PG -.->|"LISTEN vp_events"| PBE
    ABE["Admin Backend (admin-api)"] -->|"role vp_admin_app"| PG
    PG -.->|"LISTEN vp_events"| ABE
    PBE -.-|"never HTTP"| ABE
```

| Counterpart | Relationship | Rule |
|---|---|---|
| **POS Frontend** | Its only client. Sends commands and reads; receives invalidation hints over SSE. | Frontend totals, approval hints and stock warnings are **previews**; the backend recomputes and is authoritative ([02 §9 F4](02_SYSTEM_ARCHITECTURE.md#9-financial-correctness-rules)). Contract = `@vp/pos-contracts`. |
| **PostgreSQL** | Owns schema `sales`; writes listed columns of Admin-owned tables; reads Admin-owned catalogue, staff and settings. | Grants are the write boundary ([14 §2.3](14_DATABASE_ARCHITECTURE.md#23-grant-matrix)). |
| **Admin Backend** | **Indirect only**: shared tables + `platform.app_events` outbox + LISTEN/NOTIFY. | The two backends never call each other over HTTP ([ADR-001]). Admin reads POS data only via the views and columns in [E.3](#e3-views-pos-provides-to-admin-contract). |
| **Hardware** | None. | Scale and printer are POS Frontend adapters ([02 §10](02_SYSTEM_ARCHITECTURE.md#10-hardware-boundary-pos)). The backend supplies data (bill, printer width, UPI id), never renders or prints. |

### A.4 Non-goals in v1

Offline billing (ADR-007: connectivity required; idempotent retry only), WhatsApp sending (ADR-010), discounts (OD-32), hold bill, card payments, udhaar sales at the counter (OD-07), GST computation (OD-14), shift/day close (Admin-only), receipt rendering (`@vp/receipt` in POS FE).

---

## Ownership & Responsibility Boundaries

### Owns

| Object | Kind | Notes |
|---|---|---|
| Schema `sales` (all tables in [14 §4.7](14_DATABASE_ARCHITECTURE.md#47-sales-owned-by-pos-backend)) | Tables, migrations (`*_sales_*`), indexes, triggers on them | `terminal_devices`, `terminal_sessions`, `bills`, `bill_lines`, `bill_payments`, `bill_edits`, `bill_edit_lines`, `credit_notes`, `idempotency_keys`, `pin_failures` |
| Views `sales.bill_current_lines`, `sales.daily_mode_totals`, `sales.terminal_live_status` | Read contracts for Admin | SQL in [E.3](#e3-views-pos-provides-to-admin-contract) |
| Number series rows `VP-C`, `VP-R` in `platform.number_series` | Row-level ownership (`owner_app = 'pos'`) | Allocation only (`next_value`) |
| POS API `/api/pos/v1/**` and `@vp/pos-contracts` | HTTP contract | [D](#d-api-contracts) |
| POS-emitted outbox events | `bill.completed`, `bill.edited`, `bill.customer_set`, `stock.changed` (sale/edit), `customer.updated` (POS upserts), `terminal_session.changed`, `terminal.heartbeat_lost`, `session.ended`, `terminal.heartbeat_restored`, `terminal_device.paired` | Payload schemas in `@vp/api-core/events` |
| POS SSE stream | `/api/pos/v1/events/stream` | Audience filter + per-terminal targeting |
| Business decisions listed in [A.2](#a2-business-logic-it-owns) | Code in `apps/pos-api/src/modules/**` | Pure calculations live in `@vp/domain` (shared, tech-lead owned) |

### Consumes (Admin-owned objects, exact columns read)

| Table | Columns read | Columns written (grant) | Why |
|---|---|---|---|
| `catalog.categories` | `id, name, icon, sort_order` | — | Category tabs |
| `catalog.products` | `id, name, name_hi, name_dev, category_id, unit, price_paise, track_stock, available, favourite, icon, price_changed_at, archived_at, updated_at` | — | Tiles, sale validation. **Never** read or expose `cost_paise`, `margin_pct`, `mrp_paise`. |
| `catalog.price_history` | `product_id, price_paise, created_at` | — | Price-capture tolerance (F5) |
| `inventory.stock_levels` | `product_id, on_hand_milli, mismatch, mismatch_since, updated_at` | `on_hand_milli, mismatch, mismatch_since, updated_at` | Tile stock label; sale/edit deltas |
| `inventory.stock_movements` | — (insert only) | INSERT rows with `type IN ('sale','bill_edit')` (RLS) | Delta ledger (F7) |
| `staff.cashiers` | `id, code, name, short_name, role, pin_hash, credential_version, active` | — | Sign-in grid, PIN check, approvers |
| `staff.terminals` | `id, code, name, location, printer_width_mm, locked, assigned_cashier_id, session_epoch, device_epoch` | — | Sign-in, session validity, printer width |
| `staff.terminal_pairing_codes` | `id, terminal_id, code_hash, expires_at, consumed_at` | `consumed_at, consumed_by_device_id` | Pairing |
| `platform.store_settings` | `shop_name, shop_phone, shop_address, gst_mode, gstin, upi_id, edit_limit_paise, owner_approval_pin_hash, updated_at` , `owner_approver_name` | — | Receipt header, UPI, edit policy |
| `platform.number_series` | `series_key, fy_code, next_value, pad, owner_app` (rows `VP-C`, `VP-R` only, RLS) | `next_value`; INSERT of a missing FY row | Bill / credit-note numbers |
| `platform.app_events` | `seq, type, source_app, entity_type, entity_id, terminal_id, payload, created_at` | INSERT | Outbox read (fan-out) and write |
| `platform.audit_log` | — | INSERT | `terminal.paired`, `bill.reprint` |
| `customers.customers` | `id, mobile, name, name_is_placeholder, udhaar_due_paise, visits, last_seen_at` | INSERT; UPDATE `name, name_is_placeholder, visits, last_seen_at, updated_at` | Lookup, sale upsert |
| `customers.udhaar_ledger` | — in v1 | none in v1 (OD-07) | Credit settlement is unreachable in v1 |

### Exposes

| Surface | Consumer | Contract |
|---|---|---|
| REST API `/api/pos/v1` ([D](#d-api-contracts)) | POS Frontend only | `@vp/pos-contracts` (Zod) |
| SSE `/api/pos/v1/events/stream` | POS Frontend only | `@vp/api-core/events` |
| Outbox events (table `platform.app_events`) | Admin Backend (and the POS SSE fan-out) | `@vp/api-core/events` — payloads in [B.11](#b11-outbox-writer-and-activity-texts) |
| DB objects read by Admin BE | Admin Backend | `sales.bills` (13 §8 column list), `sales.bill_payments`, `sales.bill_edits`, `sales.bill_edit_lines`, `sales.credit_notes`, views in [E.3](#e3-views-pos-provides-to-admin-contract) — column changes follow [13 §10](13_API_CONTRACT_STRATEGY.md#10-contract-change-process-and-compatibility) |

### Must never implement

| Never | Reason / owner |
|---|---|
| Change prices, costs, margins, availability, favourites, product details | Admin ([Confirmed] integration §1.2) |
| Stock adjustments other than **sale** and **bill-edit** deltas (no receive, wastage, count, clearing `mismatch`) | Admin; enforced by RLS on `stock_movements` |
| Create/disable cashiers, reset PINs, set PIN hashes, create terminals, lock/unlock, assign, forced sign-out, generate pairing codes, unpair | Admin ([Confirmed] A7–A14) — POS only **reacts** |
| Admin authentication (`admin_users`, `admin_sessions`) | Admin ([02 §6.1](02_SYSTEM_ARCHITECTURE.md#61-admin-users-decision--adr-006)) |
| Udhaar receipts / payments; editing customer tags, pincode, limits, due | Admin |
| WhatsApp sending, opt-in, templates, test messages | Excluded (ADR-010). A future `notifications` module would consume `bill.completed` from the outbox ([02 §14](02_SYSTEM_ARCHITECTURE.md#14-explicitly-out-of-scope)). |
| Receipt rendering, print layout, DUPLICATE/REVISED/VOIDED marks | POS Frontend via `@vp/receipt`; backend only flags (`duplicate`, `receiptMark`) |
| Scale / printer / Web Serial / UPI QR image generation | POS Frontend (ADR-009); backend supplies `upiId` and amounts only |
| Daily totals as running counters | Forbidden by F8 — totals are derived (views) |
| HTTP calls to Admin Backend | ADR-001 |

### Other teams' responsibilities this backend depends on

| Team | Responsibility |
|---|---|
| **Admin Backend** | Bump `terminals.session_epoch` on "Sign out"; set `locked`, `assigned_cashier_id`, `device_epoch`; set `cashiers.active`; emit `terminal.updated` / `cashier.updated` / `settings.updated` / `product.updated` / `stock.changed` in the **same transaction**; append a `catalog.price_history` row on **every** change of `price_paise` (F5 depends on it); generate pairing codes and store `code_hash` per the agreed scheme; maintain PIN uniqueness (02 §6.4) when creating/resetting cashier PINs and the owner approval PIN; create next-FY `VP-C`/`VP-R` series rows if Appendix Z-1 is rejected. |
| **POS Frontend** | Generate `txn` once per payment-panel opening and **reuse it on every retry of that submission**; send `Idempotency-Key` per user action; render receipts only from server responses; treat SSE events as invalidation hints, except `session.ended` (act only if `payload.sessionId` equals its current session); heartbeat every 20 s. |
| **Tech lead** | `@vp/domain` functions (`lineAmount`, `billTotals`, `needsApproval`, `fyCode`, `businessDate`, `formatInr`, code formatters), `@vp/api-core` error registry and event schemas, `@vp/server-core` (`SseHub`, `OutboxListener`, idempotency plugin, error handler, logger redaction), database grants test. |

### Contracts to agree before implementation

| # | Contract | With | Proposed content |
|---|---|---|---|
| K1 | `@vp/pos-contracts` schemas for every endpoint in [D](#d-api-contracts) | POS FE | As specified in D; fixtures per status |
| K2 | Event payload schemas (POS-emitted and the Admin events POS consumes) | Tech lead, Admin BE | [B.11](#b11-outbox-writer-and-activity-texts). Admin's `terminal.updated` payload must carry `changes: string[]` (e.g. `["locked"]`, `["assigned_cashier"]`, `["session_epoch"]`, `["device_epoch"]`) and `assignedCashierCode`; `product.updated` payloads must not contain cost/margin (they are forwarded to counters). |
| K3 | Pairing-code hashing | Admin BE | Code: 8 chars from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, displayed `XXXX-XXXX`; `code_hash = SHA-256(UTF-8(normalised code))` where normalised = upper-case, spaces/hyphens removed. Short-lived (15 min) and single-use, so unpeppered SHA-256 is acceptable. |
| K4 | PIN hash format | Admin BE | Argon2id encoded string (`$argon2id$v=19$m=…`) produced by `argon2` with Admin's parameters; POS only calls `argon2.verify`. |
| K5 | Price-history completeness | Admin BE | Every write that changes `catalog.products.price_paise` inserts `catalog.price_history` in the same transaction. |
| K6 | Error codes added to `@vp/api-core` registry | Tech lead | [D.3](#d3-error-code-catalogue-pos-api) |
| K7 | View columns in [E.3](#e3-views-pos-provides-to-admin-contract), incl. the per-mode meaning of `bill_count` | Admin BE | As specified |
| K8 | Owner approver display name source | Admin BE | Appendix Z-4 |

---

## B. Backend architecture

### B.1 Folder structure

Follows the skeleton in [07 §3.1](07_PNPM_WORKSPACE_ARCHITECTURE.md#31-application-skeletons-summary--each-spec-details-its-own). One folder per module; a module exposes only its routes factory and service factory through `index.ts`.

```text
apps/pos-api/
├── package.json                    # @vp/pos-api; scripts: dev (tsx watch src/main.ts), build (tsup), start, test, typecheck, lint
├── tsconfig.json                   # extends @vp/tsconfig/node.json; paths "@/*" → "./src/*"
├── tsup.config.ts                  # entry src/main.ts, format esm, target node24, noExternal [/^@vp\//]
├── vitest.config.ts                # projects: unit (src/**/*.test.ts), integration (test/**)
├── .env.example
├── requests/                       # .http files for manual calls (pairing, sign-in, sale, edit)
├── src/
│   ├── main.ts                     # loadEnv → initGlitchTip → buildApp → listen → start jobs/listener; graceful shutdown
│   ├── app.ts                      # buildApp(deps): Fastify instance, plugins in fixed order (B.2), module registration
│   ├── config/
│   │   └── env.ts                  # EnvSchema (Zod) per 07 §10.1
│   ├── plugins/
│   │   ├── client-header.ts        # requires X-VP-Client on mutating requests
│   │   ├── device-auth.ts          # decorates req.device; route config auth >= 'device'
│   │   ├── session-auth.ts         # decorates req.actor; route config auth = 'session'
│   │   └── rate-limits.ts          # @fastify/rate-limit buckets (pairing, sign-in, lookup)
│   ├── modules/
│   │   ├── device/                 # C.1, C.13
│   │   │   ├── device.routes.ts  device.service.ts  device.repository.ts  pairing-code.ts  device.test.ts  index.ts
│   │   ├── session/                # C.2–C.4, C.12, B.7, B.8
│   │   │   ├── session.routes.ts  session.service.ts  session.repository.ts
│   │   │   ├── session-validator.ts        # one-query validator + lazy close
│   │   │   ├── session-ender.ts            # outbox-driven forced sign-out
│   │   │   ├── session-reasons.ts          # ended_reason → exact UI message
│   │   │   ├── pin-guard.ts                # lockout counting (sign-in + approval)
│   │   │   ├── pin-verifier.ts             # argon2 wrapper (injectable for tests)
│   │   │   └── session.test.ts  index.ts
│   │   ├── heartbeat/              # B.9
│   │   │   ├── heartbeat.routes.ts  heartbeat.service.ts  offline-sweeper.ts  heartbeat.test.ts  index.ts
│   │   ├── catalog/                # C.5
│   │   │   ├── catalog.routes.ts  catalog.service.ts  catalog.repository.ts  catalog-etag.ts  index.ts
│   │   ├── customers/              # C.6 (+ upsert used by sales)
│   │   │   ├── customers.routes.ts  customers.service.ts  customers.repository.ts  index.ts
│   │   ├── sales/                  # C.7
│   │   │   ├── sales.routes.ts  sales.service.ts  sales.repository.ts
│   │   │   ├── price-capture.ts            # F5 tolerance query + check
│   │   │   ├── sale-builder.ts             # pure: request + products → lines, totals, payments
│   │   │   └── sales.test.ts  index.ts
│   │   ├── bills/                  # C.8–C.10
│   │   │   ├── bills.routes.ts  bills.service.ts  bills.repository.ts
│   │   │   ├── bill-mapper.ts              # rows → BillDetail / BillListItem DTOs
│   │   │   ├── bill-search.ts              # scope + q → Kysely where
│   │   │   └── bills.test.ts  index.ts
│   │   ├── edits/                  # C.11
│   │   │   ├── edits.routes.ts  edits.service.ts  edits.repository.ts
│   │   │   ├── edit-calc.ts                # pure: current lines + requested qty → EditPlan
│   │   │   ├── approval.ts                 # approver resolution (uses pin-verifier)
│   │   │   └── edits.test.ts  index.ts
│   │   ├── stock/
│   │   │   └── stock.repository.ts         # applyStockDeltas(trx, deltas, ref, actor, now) — ascending product id
│   │   ├── numbering/
│   │   │   └── number-series.repository.ts # allocate(trx, 'VP-C'|'VP-R', fyCode)
│   │   ├── outbox/
│   │   │   ├── outbox.repository.ts        # insertEvents(trx, events[])
│   │   │   └── activity-text.ts            # exact prototype sentences
│   │   ├── events/                 # B.10
│   │   │   ├── events.routes.ts  pos-audience.ts  index.ts
│   │   ├── meta/
│   │   │   └── meta.routes.ts
│   │   └── jobs/                   # B.12
│   │       ├── scheduler.ts  idempotency-cleanup.ts  pin-failure-cleanup.ts
│   ├── shared/
│   │   ├── errors.ts               # POS AppError subclasses (codes from @vp/api-core)
│   │   ├── pg-errors.ts            # SQLSTATE + constraint name → typed errors (B.6)
│   │   ├── tokens.ts               # randomToken(), hashToken() (HMAC-SHA256 with SESSION_PEPPER)
│   │   ├── clock.ts                # Clock interface { now(): Date }; systemClock; fixedClock for tests
│   │   ├── cursor.ts               # thin wrapper over @vp/api-core/pagination
│   │   └── actor.ts                # Actor, DeviceContext types
│   └── types/
│       └── fastify.d.ts            # request decorations (device, actor), route config typing
└── test/
    ├── helpers/                    # db.ts (migrate, truncate, connect as vp_pos_app), factories.ts, app.ts (inject), clock.ts
    ├── integration/                # per-module API tests via inject()
    ├── concurrency/                # F.6 list — real PostgreSQL, parallel connections
    └── contract/
        └── routes.contract.test.ts # every @vp/pos-contracts descriptor is registered with its schemas
```

### B.2 Fastify bootstrap and plugin order

Order is fixed; changing it is a review-blocking change.

| # | Registration | Source | Purpose |
|---|---|---|---|
| 0 | `initGlitchTip({ dsn, release, project: 'vp-pos-api' })` | `@vp/server-core` (in `main.ts`, before Fastify) | 5xx capture with scrubbing ([F.4](#f4-what-never-goes-to-logs-or-glitchtip)) |
| 1 | `requestIdPlugin` | `@vp/server-core` | Reads/creates `X-Request-Id` (uuid v4), echoes it, binds `req.id` |
| 2 | Logger | `createLogger({ redact })` passed as `loggerInstance` | pino JSON with redaction paths ([F.4](#f4-what-never-goes-to-logs-or-glitchtip)); URL logged **without query string** |
| 3 | `@fastify/cookie` | npm | Parses `vp_pos_device`, `vp_pos_sid` |
| 4 | `clientHeaderPlugin` | local | Mutating requests must send `X-VP-Client: pos-web@<semver>` → else `403 FORBIDDEN` (CSRF defence with SameSite=Strict, mirrors 02 §6.1) |
| 5 | `deviceAuthPlugin` | local | `onRequest`: if route `config.auth` ∈ {`device`, `session`} → resolve device ([B.7](#b7-device-authentication-and-the-session-validator)) or `401 DEVICE_NOT_PAIRED` |
| 6 | `sessionAuthPlugin` | local | `onRequest`: if `config.auth === 'session'` → session validator → `req.actor` or `401 UNAUTHENTICATED` / `SESSION_ENDED` |
| 7 | Zod type provider | `fastify-type-provider-zod` | `setValidatorCompiler(validatorCompiler)`, `setSerializerCompiler(serializerCompiler)` |
| 8 | `rateLimitPlugin` | `@fastify/rate-limit` (`global: false`) | Per-route buckets ([F.1](#f1-device-token-and-cashier-session-cookies)) |
| 9 | `idempotencyPlugin({ table: 'sales.idempotency_keys' })` | `@vp/server-core` | Routes with `config.idempotency = 'header'` |
| 10 | Routes, registered under prefix `/api/pos/v1` | modules | |
| 11 | `errorHandlerPlugin` (`setErrorHandler` + `setNotFoundHandler`) | `@vp/server-core` | Error envelope ([02 §8.2](02_SYSTEM_ARCHITECTURE.md#82-error-envelope-identical-in-both-backends)) |
| — | `GET /healthz`, `GET /readyz` | `@vp/server-core` health routes | Outside the prefix; not proxied by nginx |

Route-level config is typed:

```ts
// src/types/fastify.d.ts
declare module 'fastify' {
  interface FastifyContextConfig {
    auth: 'none' | 'device' | 'session' | 'session-optional';
    idempotency?: 'header' | 'txn';
    rateLimitBucket?: 'pairing' | 'signIn' | 'lookup';
  }
  interface FastifyRequest {
    device?: DeviceContext;   // { deviceId, terminalId, terminalCode }
    actor?: Actor;            // { sessionId, cashierId, cashierCode, name, shortName, role, terminalId, terminalCode, terminalName, deviceId }
  }
}
```

`auth` has **no default**: a route without `config.auth` fails the contract test (prevents accidentally public routes).

### B.3 Wiring (factory functions)

No DI container. `buildApp` receives infrastructure and builds services by plain factories; tests pass fakes (clock, pin verifier) the same way.

```ts
// src/app.ts (excerpt)
export async function buildApp(infra: { db: Kysely<DB>; env: Env; logger: Logger; clock?: Clock; pinVerifier?: PinVerifier }) {
  const clock = infra.clock ?? systemClock;
  const pinVerifier = infra.pinVerifier ?? argonPinVerifier;
  const outbox = createOutbox();                                   // insertEvents(trx, events)
  const pinGuard = createPinGuard({ db: infra.db, clock });
  const sessions = createSessionService({ db: infra.db, outbox, clock, logger: infra.logger, pinVerifier, pinGuard, pepper: infra.env.SESSION_PEPPER });
  const sales = createSalesService({ db: infra.db, outbox, clock, logger: infra.logger });
  const edits = createEditsService({ db: infra.db, outbox, clock, logger: infra.logger, pinVerifier, pinGuard });
  const bills = createBillsService({ db: infra.db, clock });
  // … catalog, customers, device, heartbeat

  const app = Fastify({ loggerInstance: infra.logger, bodyLimit: 64 * 1024, trustProxy: 'loopback' });
  // plugins in B.2 order …
  await app.register(async (api) => {
    await api.register(salesRoutes({ sales }));
    await api.register(editsRoutes({ edits }));
    // …
  }, { prefix: '/api/pos/v1' });
  return app;
}
```

`main.ts` additionally starts: the `OutboxListener` (dedicated `pg.Client`, not from the pool) feeding the `SseHub` and the session ender, and the job scheduler ([B.12](#b12-background-jobs)). Shutdown order on `SIGTERM`: stop accepting connections → close SSE streams → stop jobs → `UNLISTEN` → drain pool (max 10 s).

### B.4 Module anatomy — the create-sale endpoint

**Route** (HTTP only — schema, auth, status code):

```ts
// src/modules/sales/sales.routes.ts
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { createSale } from '@vp/pos-contracts';
import type { SalesService } from './sales.service';

export const salesRoutes = (deps: { sales: SalesService }): FastifyPluginAsyncZod => async (app) => {
  app.post('/sales', {
    schema: { body: createSale.request.body, response: createSale.response },
    config: { auth: 'session', idempotency: 'txn' },
  }, async (req, reply) => {
    const result = await deps.sales.completeSale(req.body, req.actor!);
    return reply
      .code(result.replayed ? 200 : 201)
      .header('Location', `/api/pos/v1/bills/${result.bill.billNo}`)
      .send(result.bill);
  });
};
```

**Service** (business rules, transaction, events — no HTTP):

```ts
// src/modules/sales/sales.service.ts (abridged)
export function createSalesService({ db, outbox, clock, logger }: SalesDeps) {
  return {
    async completeSale(input: CreateSaleRequest, actor: Actor): Promise<{ bill: SaleResponse; replayed: boolean }> {
      assertTxnBelongsToTerminal(input.txn, actor.terminalCode);          // VALIDATION_FAILED otherwise

      const existing = await salesRepo.findBillByTxn(db, input.txn);       // fast path, no locks
      if (existing) return replay(existing, actor);

      const now = clock.now();
      const businessDate = businessDateOf(now);                            // @vp/domain, Asia/Kolkata
      const products = await salesRepo.loadProducts(db, input.lines.map((l) => l.productId));
      const priceOk = await checkPriceCapture(db, input.lines, now);       // F5, see C.7
      const plan = buildSale(input, products, priceOk);                    // pure; throws PRODUCT_UNAVAILABLE / PRICE_CHANGED / PAYMENT_MISMATCH / BILL_TOTAL_ZERO

      try {
        return await db.transaction().execute(async (trx) => {
          await sessionRepo.lockOwnOpenSession(trx, actor.sessionId);      // FOR SHARE; throws SESSION_ENDED
          const billNo = await numbering.allocate(trx, 'VP-C', fyCode(businessDate));   // FOR UPDATE on series row
          const raced = await salesRepo.findBillByTxn(trx, input.txn);    // re-probe after the series lock
          if (raced) throw new TxnReplay(raced);                           // rolls back the allocation

          const stock = await stockRepo.applyStockDeltas(trx, plan.stockDeltas, { refType: 'bill', refId: billNo, type: 'sale' }, actor, now);
          const customer = await customersRepo.upsertFromSale(trx, input.customer, now);
          const bill = await salesRepo.insertBill(trx, { plan, billNo, txn: input.txn, actor, customer, businessDate, now });
          await outbox.insertEvents(trx, saleEvents({ bill, actor, stock, customer, now }));
          return { bill: toSaleResponse(bill), replayed: false };
        });
      } catch (err) {
        if (err instanceof TxnReplay) return replay(err.bill, actor);
        const mapped = mapPgError(err);                                    // 23505 bills_txn_key → TxnUniqueViolation
        if (mapped instanceof TxnUniqueViolation) return replay(await salesRepo.findBillByTxn(db, input.txn), actor);
        throw mapped;
      }
    },
  };
}
```

**Repository** (Kysely only; receives `trx`; no business decisions):

```ts
// src/modules/numbering/number-series.repository.ts
export async function allocate(trx: Transaction<DB>, key: 'VP-C' | 'VP-R', fy: string): Promise<string> {
  await sql`INSERT INTO platform.number_series (series_key, fy_code, next_value, pad, owner_app)
            VALUES (${key}, ${fy}, 1, 6, 'pos') ON CONFLICT DO NOTHING`.execute(trx);   // needs Appendix Z-1
  const row = await trx.selectFrom('platform.number_series')
    .select(['next_value', 'pad'])
    .where('series_key', '=', key).where('fy_code', '=', fy)
    .forUpdate().executeTakeFirstOrThrow();
  await trx.updateTable('platform.number_series')
    .set({ next_value: sql`next_value + 1` })
    .where('series_key', '=', key).where('fy_code', '=', fy).execute();
  return formatDocNo(key, fy, Number(row.next_value), row.pad);        // @vp/domain → "VP-C-2627-000213"
}

// src/modules/stock/stock.repository.ts
export async function applyStockDeltas(trx: Transaction<DB>, deltas: StockDelta[], ref: StockRef, actor: Actor, now: Date) {
  const results: StockResult[] = [];
  for (const d of [...deltas].sort((a, b) => a.productId - b.productId)) {   // lock order: ascending product_id
    await trx.insertInto('inventory.stock_movements').values({
      product_id: d.productId, type: ref.type, delta_milli: d.deltaMilli,
      ref_type: ref.refType, ref_id: ref.refId, actor_type: 'cashier', actor_id: actor.cashierId, created_at: now,
    }).execute();
    const r = await sql<{ on_hand_milli: string; mismatch: boolean; raised: boolean }>`
      UPDATE inventory.stock_levels
         SET on_hand_milli  = on_hand_milli + ${d.deltaMilli},
             mismatch       = mismatch OR (on_hand_milli + ${d.deltaMilli} < 0),
             mismatch_since = CASE WHEN NOT mismatch AND on_hand_milli + ${d.deltaMilli} < 0 THEN ${now} ELSE mismatch_since END,
             updated_at     = ${now}
       WHERE product_id = ${d.productId}
   RETURNING on_hand_milli, mismatch, (mismatch AND mismatch_since = ${now}) AS raised`.execute(trx);
    if (r.rows.length !== 1) throw new InternalError('stock_levels row missing', { productId: d.productId });
    results.push({ productId: d.productId, onHandMilli: Number(r.rows[0]!.on_hand_milli), mismatchRaised: r.rows[0]!.raised });
  }
  return results;
}
```

### B.5 Validation

| Layer | Validates | Failure |
|---|---|---|
| Zod (route schema from `@vp/pos-contracts`) | Shape, types, enums, integer paise/milli, lengths, regexes (`txn`, mobile, pairing code) | `400 VALIDATION_FAILED` with `details.fieldErrors` (error handler maps `ZodError` paths) |
| Service | Business rules needing data: product exists/available, price capture, payment equals total, session still valid, revision, approval, ordered sign-in checks | Typed `AppError` with the exact UI message |
| Database | Invariants: CHECKs, partial unique indexes, deferred payment-sum trigger, RLS, grants | Mapped in [B.6](#b6-error-handling-and-postgresql-error-mapping) |

Rules:
- Request bodies are `.strict()` (unknown keys rejected) — catches client/server contract drift early.
- The **sign-in** request schema is deliberately permissive (all fields optional strings with max lengths) so the service can apply the confirmed **ordered** checks and return the first failing message exactly as the design orders them ([C.3](#c3-cashier-sign-in)).
- Money/quantity: `Paise = z.number().int().nonnegative().max(9_999_999_999)`; `QtyMilli = z.number().int().positive().max(999_999)` (≤ 999.999 kg/units per line, PB-OQ-11).
- Response schemas are enforced by the serializer compiler in development and test (`fastify-type-provider-zod` serializer) — a response that doesn't parse is a 500 in tests.

### B.6 Error handling and PostgreSQL error mapping

`shared/errors.ts` defines subclasses of `AppError` from `@vp/server-core` (`ValidationError`, `UnauthenticatedError`, `SessionEndedError(reason)`, `DeviceNotPairedError`, `ForbiddenError`, `NotFoundError`, `ConflictError(code, details)`, `BusinessRuleError(code, message, details)` (422), `LockedError(code, until)`, `ServiceBusyError`). The shared error handler emits the envelope; business 4xx are logged at `info` without stack; 5xx at `error` + GlitchTip with `requestId`, route, `actor.cashierId`, `device.terminalCode`.

`shared/pg-errors.ts` maps `pg` errors by SQLSTATE **and constraint name** (constraint names are fixed in the `sales` migrations, [E.5](#e5-migrations-and-conventions)):

| SQLSTATE | Constraint / source | Mapped to | Handling |
|---|---|---|---|
| `23505` | `bills_txn_key` | `TxnUniqueViolation` | **Replay path**: re-read the bill by `txn` → `200` with the original bill ([C.7](#c7-complete-sale)) |
| `23505` | `terminal_sessions_one_open_per_terminal`, `terminal_sessions_one_open_per_cashier` | `SessionRace` | Sign-in transaction retried (max 2 retries, jittered 20–60 ms); still failing → `503 BUSY_RETRY` |
| `23505` | `bill_edits_bill_idempotency_key` | `EditReplay` | Re-read the stored edit → `200` replay ([C.11](#c11-bill-edit--refund--collect--void)) |
| `23505` | `bills_bill_no_key`, `credit_notes_cn_no_key` | `InternalError` | Impossible under the series row lock → 500 + GlitchTip (numbering bug) |
| `23514` | `check_sale_payments` trigger at COMMIT | `InternalError` | Service guarantees Σ payments = total; reaching the trigger is a bug → 500 + GlitchTip |
| `23514` | other CHECKs | `InternalError` | Validation gap → 500 + GlitchTip |
| `23503` | FK violation | `InternalError` | — |
| `40P01` | deadlock | retried once by the service wrapper `withTxnRetry` | then `503 BUSY_RETRY` |
| `55P03` | `lock_timeout` (3 s, 14 §2.2) | `ServiceBusyError` | `503 BUSY_RETRY`, message "Something went wrong. Try again."; POS FE retries with the same `txn` / `Idempotency-Key` |
| `57014` | `statement_timeout` (10 s) | `ServiceBusyError` | `503` |
| `42501` | insufficient privilege / RLS | `InternalError` (tag `grant_drift`) | 500 + GlitchTip alert — means grants diverged from 14 §2.3 |
| `08xxx`, `57P01` | connection loss | `ServiceBusyError` | `503`; `/readyz` turns red |

Never in a response: SQL, constraint names, table names, stack traces, internal numeric ids other than the documented ones (`productId`, `customerId`, `sessionId`).

### B.7 Device authentication and the session validator

**Tokens.** Both cookies carry a 256-bit random token (`crypto.randomBytes(32).toString('base64url')`). The database stores only `token_hash = HMAC-SHA256(SESSION_PEPPER, token)` (`bytea`, UNIQUE). A database leak therefore yields no usable cookie.

**Device resolution** (routes with `auth: 'device'`):

```sql
SELECT d.id AS device_id, d.terminal_id, t.code AS terminal_code
  FROM sales.terminal_devices d
  JOIN staff.terminals t ON t.id = d.terminal_id
 WHERE d.token_hash = $1
   AND d.revoked_at IS NULL
   AND d.device_epoch_at_pairing = t.device_epoch;
```

No row → `401 DEVICE_NOT_PAIRED` and the `vp_pos_device` cookie is cleared.

**Session validator** (routes with `auth: 'session'`) — **one indexed query** (unique `token_hash` on both tables) that also performs the device check:

```sql
SELECT s.id              AS session_id,   s.ended_at, s.ended_reason,
       s.session_epoch_at_start,          s.credential_version_at_start, s.started_at,
       t.id AS terminal_id, t.code AS terminal_code, t.name AS terminal_name,
       t.locked, t.session_epoch, t.assigned_cashier_id, t.device_epoch,
       c.id AS cashier_id, c.code AS cashier_code, c.name AS cashier_name, c.short_name,
       c.role, c.active, c.credential_version,
       d.id AS device_id, d.revoked_at, d.device_epoch_at_pairing
  FROM sales.terminal_sessions s
  JOIN sales.terminal_devices d ON d.id = s.device_id
  JOIN staff.terminals       t ON t.id = s.terminal_id
  JOIN staff.cashiers        c ON c.id = s.cashier_id
 WHERE s.token_hash = $1          -- hash(vp_pos_sid)
   AND d.token_hash = $2;         -- hash(vp_pos_device): session is bound to the device that opened it
```

Evaluation (first match wins; produces `ended_reason`):

| # | Condition | Result |
|---|---|---|
| 1 | No row (unknown session, or session belongs to another device) | `401 UNAUTHENTICATED`; clear `vp_pos_sid` |
| 2 | `ended_at IS NOT NULL` | `401 SESSION_ENDED` with `details.reason = ended_reason` |
| 3 | `revoked_at IS NOT NULL OR device_epoch_at_pairing <> device_epoch` | close as `device_revoked` → `401 DEVICE_NOT_PAIRED` |
| 4 | `locked` | close as `terminal_locked` |
| 5 | `session_epoch_at_start < session_epoch` | close as `admin_signed_out` |
| 6 | `NOT active` | close as `cashier_disabled` |
| 7 | `assigned_cashier_id IS NOT NULL AND assigned_cashier_id <> cashier_id` | close as `reassigned` |
| 8 | `credential_version_at_start < credential_version` | **ignored** by default (OD-08: Reset PIN keeps the session); if OD-08 flips, close as `pin_reset` |
| — | otherwise | `req.actor` populated |

**Lazy close** (rows 3–7): the validator runs the same close routine as the session ender ([B.8](#b8-event-driven-session-ender)) for that one session, then answers `401 SESSION_ENDED` (or `DEVICE_NOT_PAIRED` for row 3) with the reason. This guarantees the confirmed behaviour even if the LISTEN connection missed the event ([02 §6.3](02_SYSTEM_ARCHITECTURE.md#63-how-admin-controls-end-a-pos-session)).

**Reason → message** (`session-reasons.ts`; also put in the `session.ended` payload so the frontend shows the same text):

| `ended_reason` | Message on the sign-in pill | Source |
|---|---|---|
| `terminal_locked` | "Counter locked from the back office" | [Confirmed] |
| `admin_signed_out`, `cashier_disabled`, `reassigned`, `device_revoked`, `pin_reset` | "You were signed out from the back office" | [Confirmed] |
| `taken_over`, `signed_in_elsewhere` | "Signed in on another counter" | [Decision] 02 §6.3 (fixes [Confirmed] B11) |
| `signed_out` | — (own sign-out; no pill) | [Confirmed] W2 |

`session_id` values are returned to the client (they are not secrets) so that it can ignore `session.ended` events about an older session on the same device (takeover on the same counter).

### B.8 Event-driven session ender

`session-ender.ts` subscribes to the outbox fan-out (in-process callback from `OutboxListener`) and reacts to `terminal.updated` and `cashier.updated` (from Admin) — and runs on a 60-second safety timer and at startup.

```mermaid
sequenceDiagram
    participant ABE as Admin Backend
    participant PG as PostgreSQL
    participant L as POS OutboxListener
    participant E as Session ender
    participant H as SseHub (POS)
    participant FE as POS Frontend (Counter 1)
    ABE->>PG: UPDATE staff.terminals SET locked = true + INSERT app_events terminal.updated (one txn)
    PG-->>L: NOTIFY vp_events (seq)
    L->>PG: SELECT * FROM platform.app_events WHERE seq > last ORDER BY seq
    L->>H: fan-out terminal.updated (all POS streams)
    L->>E: onEvent(terminal.updated)
    E->>PG: BEGIN, UPDATE terminal_sessions SET ended_at, ended_reason RETURNING, INSERT terminal_session.changed + session.ended, COMMIT
    PG-->>L: NOTIFY (new seqs)
    L->>H: session.ended (terminal POS-01 only)
    H-->>FE: event session.ended {sessionId, reason terminal_locked, message}
    FE->>FE: sessionId matches current, clear session, show "Counter locked from the back office"
```

**Close routine** (`closeInvalidSessions(trx, scope)`), one statement, idempotent:

```sql
WITH candidates AS (
  SELECT s.id,
         CASE
           WHEN d.revoked_at IS NOT NULL OR d.device_epoch_at_pairing <> t.device_epoch THEN 'device_revoked'
           WHEN t.locked                                                             THEN 'terminal_locked'
           WHEN s.session_epoch_at_start < t.session_epoch                           THEN 'admin_signed_out'
           WHEN NOT c.active                                                         THEN 'cashier_disabled'
           WHEN t.assigned_cashier_id IS NOT NULL AND t.assigned_cashier_id <> s.cashier_id THEN 'reassigned'
           WHEN s.cashier_id = $assigned_cashier_id AND s.terminal_id <> $assigned_terminal_id THEN 'reassigned'
         END AS reason
    FROM sales.terminal_sessions s
    JOIN sales.terminal_devices d ON d.id = s.device_id
    JOIN staff.terminals t        ON t.id = s.terminal_id
    JOIN staff.cashiers c         ON c.id = s.cashier_id
   WHERE s.ended_at IS NULL
)
UPDATE sales.terminal_sessions s
   SET ended_at = $now, ended_reason = c.reason, last_seen_at = $now
  FROM candidates c
 WHERE s.id = c.id AND c.reason IS NOT NULL AND s.ended_at IS NULL
RETURNING s.id, s.terminal_id, s.cashier_id, s.ended_reason;
```

- `$assigned_cashier_id` / `$assigned_terminal_id` are set only when the triggering event is `terminal.updated` with `changes` containing `assigned_cashier` and a non-null assignee — this implements [Confirmed] A11 "the assigned cashier's session on any other counter ends too", which is a **moment-in-time** effect of the assignment, not a standing rule (otherwise it is `NULL` and the line never matches).
- For each returned row, in the same transaction: insert `terminal_session.changed` (`change: 'ended'`, reason; **no activity text** — Admin's own `terminal.updated`/`cashier.updated` event already records the action in the feed, PB-OQ-10) and `session.ended` (`terminal_id` = the session's terminal; payload `{sessionId, terminalCode, reason, message}`).
- Concurrency: the `WHERE s.ended_at IS NULL` guard makes concurrent closers (validator lazy close, ender, safety timer, another instance) safe — only the transaction whose UPDATE returns the row emits events.
- Device revocation (Admin "Unpair device", `device_epoch + 1`): besides closing sessions, the ender asks `SseHub` to close every stream of devices of that terminal; their reconnect gets `401 DEVICE_NOT_PAIRED` → pairing screen.
- `settings.updated` does not end sessions (edit limit / owner PIN changes apply at the next edit).

### B.9 Heartbeat and offline sweeper

| Item | Rule |
|---|---|
| Heartbeat | `POST /device/heartbeat` every **20 s** from each paired device ([02 §4.3](02_SYSTEM_ARCHITECTURE.md#43-how-the-prototypes-two-writer-fields-are-split)). Updates `terminal_devices.last_seen_at`, `app_version`; when a `vp_pos_sid` cookie is present, runs the session validator (with lazy close) and, if valid, updates `terminal_sessions.last_seen_at`. Returns the session state so a counter that missed `session.ended` notices within 20 s. |
| Online/offline | A terminal is **Online** iff it has a valid device with `last_seen_at > now() − 60 s` (exposed in `sales.terminal_live_status.is_online`). Fixes [Confirmed] B12/G6. |
| Sweeper | `offline-sweeper.ts`, every **15 s**, under advisory lock `pg_try_advisory_lock(hashtext('pos.offline_sweeper'))`: `UPDATE sales.terminal_devices SET offline_since = $now WHERE revoked_at IS NULL AND offline_since IS NULL AND last_seen_at < $now - interval '60 seconds' RETURNING id, terminal_id, last_seen_at` → for each terminal that now has **no** online valid device, insert `terminal.heartbeat_lost` `{terminalCode, lastSeenAt}` (no activity text, 02 §5.2). Requires column `offline_since` (Appendix Z-2). |
| Restored | The heartbeat clears `offline_since` and, when it was set, inserts `terminal.heartbeat_restored` so Admin's Live terminals flips back without polling (Appendix Z-2/Z-5). |
| Sessions | Going offline never ends a session (OD-04: no idle timeout). |

### B.10 SSE stream

`GET /api/pos/v1/events/stream` — `auth: 'device'` (not cashier session: the **sign-in screen** also needs live terminal/cashier changes). Implemented with `SseHub` from `@vp/server-core`.

| Topic | Rule |
|---|---|
| Headers | `Content-Type: text/event-stream`, `Cache-Control: no-store`, `X-Accel-Buffering: no`, `Connection: keep-alive` |
| Message | `id: <seq>` · `event: <type>` · `data: <SseEnvelope JSON>` ([13 §7](13_API_CONTRACT_STRATEGY.md#7-real-time-event-contracts-sse)) |
| Heartbeat | `: ping` comment every 15 s |
| Start | No `Last-Event-ID` → start after the current `max(seq)` (no history) |
| Resume | `Last-Event-ID: n` → replay `seq > n` matching the audience; if `n < min(seq)` retained (30 days) → single `resync.required` |
| Audience (`pos-audience.ts`) | Allowlist: `product.updated`, `stock.changed`, `cashier.updated`, `terminal.updated`, `settings.updated`, `bill.completed`, `bill.edited`, `bill.customer_set`, `customer.updated`, `terminal_session.changed`, `session.ended`, `resync.required`. Everything else (`expense.changed`, `staff.changed`, `terminal.heartbeat_*`, `terminal_device.paired`, …) is never sent to counters. |
| Targeting | `session.ended` is delivered **only** to streams whose device belongs to `app_events.terminal_id`. All other allowlisted types go to every POS stream. |
| Payload hygiene | Envelopes are forwarded as stored; contract K2 requires Admin payloads to be minimal (ids + changed field names; never cost/margin/PIN data). `pos-audience.ts` additionally strips any payload key in a denylist (`cost*`, `margin*`, `pin*`) as defence in depth. |
| Limits | ≤ 3 concurrent streams per device (older ones closed); total ≤ 50. |
| Device revoked | Streams of that device are closed by the hub ([B.8](#b8-event-driven-session-ender)). |

### B.11 Outbox writer and activity texts

`outbox.repository.ts#insertEvents(trx, events)` inserts into `platform.app_events` with `source_app = 'pos'`, `actor_type = 'cashier' | 'system'`, `terminal_id`, `activity_type`, `text`, `payload`. Always called inside the business transaction (02 §5.1). Payload schemas are defined in `@vp/api-core/events` (K2); tests parse every emitted payload.

| Event type | Entity | `activity_type` | `text` (exact) | Payload |
|---|---|---|---|---|
| `bill.completed` | `bill` / bill no | `sale` | "Counter bill ₹248 · POS-02" [Confirmed S317] — `"Counter bill " + formatInr(totalPaise) + " · " + terminalCode` | `{billNo, terminalCode, cashierCode, totalPaise, businessDate, modes: ('cash'\|'upi')[]}` |
| `bill.edited` | `bill` | `edit` | refund: "Bill VP-C-2627-000205 edited · refund ₹60" [Confirmed]; void: "Bill VP-C-2627-000205 voided · refund ₹248" [Confirmed]; collect: "Bill VP-C-2627-000205 edited · collected ₹30" [Confirmed fragment "… collected ₹X"]; unchanged total: "Bill VP-C-2627-000205 edited · no change in total" [Confirmed fragment] | `{billNo, rev, status, deltaPaise, creditNoteNo, settlementMode, terminalCode, cashierCode, businessDate}` |
| `bill.customer_set` | `bill` | — | — | `{billNo, customerId}` |
| `stock.changed` | `bill` (ref) | — (02 §5.2: stock activity is Admin-originated only) | — | `{reason: 'sale'\|'bill_edit', ref: billNo, productIds: number[], mismatchRaised: number[]}` |
| `customer.updated` | `customer` / id | — | — | `{customerId, change: 'created' \| 'visit'}` (canonical union in 13 §7.1) |
| `terminal_session.changed` (start) | `terminal` / code | `pos` | "Ramesh signed in on Counter 1" [Confirmed] — `shortName + " signed in on " + terminalName` | `{terminalCode, cashierCode, sessionId, change: 'started'}` |
| `terminal_session.changed` (own sign-out) | `terminal` | `pos` | "Ramesh signed out of Counter 1" [Confirmed] | `{…, change: 'ended', reason: 'signed_out'}` |
| `terminal_session.changed` (forced / takeover end) | `terminal` | — | — (PB-OQ-10) | `{…, change: 'ended', reason}` |
| `session.ended` | `terminal` | — | — | `{sessionId, terminalCode, reason, message}`; `terminal_id` set |
| `terminal.heartbeat_lost` | `terminal` | — | — | `{terminalCode, lastSeenAt}` |
| `terminal.heartbeat_restored` (Appendix Z-5) | `terminal` | — | — | `{terminalCode}` |
| `terminal_device.paired` (Appendix Z-5) | `terminal` | — | — | `{terminalCode, deviceId, userAgent}` |

`formatInr` comes from `@vp/domain` (Indian grouping; activity texts use the whole-rupee form `formatInr(paise)` → `₹1,248`; line amounts elsewhere use `formatInr(paise, { decimals: 2 })` → `₹24.96`).

### B.12 Background jobs

In-process scheduler (`setInterval` + `pg_try_advisory_lock` per job, so a second instance never runs the same job concurrently).

| Job | Interval | Action |
|---|---|---|
| Offline sweeper | 15 s | [B.9](#b9-heartbeat-and-offline-sweeper) |
| Session safety sweep | 60 s (and at startup) | `closeInvalidSessions` with no assignment parameters — catches missed NOTIFYs |
| Outbox catch-up | 5 s | `OutboxListener.poll()` reads `seq > last` even without NOTIFY (covers a dropped LISTEN connection until it reconnects) |
| Idempotency-key cleanup | daily 03:30 IST | `DELETE FROM sales.idempotency_keys WHERE created_at < now() - interval '48 hours'` (14 §4.1) |
| PIN-failure cleanup | daily 03:35 IST | `DELETE FROM sales.pin_failures WHERE created_at < now() - interval '24 hours'` (Appendix Z-3) |

`platform.app_events` retention is an Admin BE job (14 §4.1); POS never deletes events.

---

## C. POS business logic

Conventions for every operation below:

- **Clock.** The service takes `now = clock.now()` once per request and uses it for every timestamp it writes and for `businessDate = businessDate(now)` (Asia/Kolkata, OD-10 midnight cutoff) and `fy = fyCode(businessDate)` (e.g. `2627`), all from `@vp/domain`. Database `DEFAULT now()` is not relied on inside business transactions.
- **Lock order** (deadlock prevention, [14 §6](14_DATABASE_ARCHITECTURE.md#6-transactions-and-locking) extended — Appendix Z-9): own `terminal_sessions` row (`FOR SHARE`) → `platform.number_series` row → `sales.bills` row (`FOR UPDATE`) → `inventory.stock_levels` rows in **ascending `product_id`** → `customers.customers` row.
- **No network or CPU-heavy work inside a transaction**: Argon2 verification and GlitchTip calls happen outside (14 §6).
- **Messages**: [Confirmed] strings are returned verbatim in `error.message`; [Decision] strings are new copy that the POS FE spec (05) must adopt or replace through a contract PR.

### C.1 Device pairing

| | |
|---|---|
| **Purpose** | Bind a counter browser to one Admin-defined terminal so that only paired devices can attempt cashier PINs ([Decision ADR-006], OD-06 default: build it). |
| **Endpoint** | `POST /device/pairing` · auth `none` · rate bucket `pairing` (10 requests / 15 min / IP) |
| **Input** | `{ pairingCode: string }` — what the owner/manager read from Admin → Cashiers & POS → terminal card → "Pair device". |
| **Validation** | Normalise (upper-case, strip spaces and `-`); must match `^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$` else `400 VALIDATION_FAILED` "Enter the 8-character code from the back office." [Decision]. |

**Processing**

1. `hash = SHA-256(normalised)` (K3).
2. Transaction:
   1. `SELECT id, terminal_id FROM staff.terminal_pairing_codes WHERE code_hash = $hash AND consumed_at IS NULL AND expires_at > $now FOR UPDATE` (the table is tiny; a sequential scan is acceptable). None → `422 PAIRING_CODE_INVALID` "This code is wrong or has expired. Ask for a new code." [Decision].
   2. `SELECT device_epoch, code, name, location, printer_width_mm FROM staff.terminals WHERE id = $terminal` (plain read — `vp_pos_app` cannot take row locks on `staff.terminals`, see Appendix Z-18; an Admin "Unpair" racing this transaction is caught by the device check on the next request, because `device_epoch_at_pairing` no longer matches).
   3. Revoke earlier devices of this terminal and, if the request carried a valid old `vp_pos_device` cookie, that device too: `UPDATE sales.terminal_devices SET revoked_at = $now WHERE revoked_at IS NULL AND (terminal_id = $terminal OR id = $oldDeviceId) RETURNING id` — **one valid device per terminal** [Decision, PB-OQ-1]. Then run `closeInvalidSessions` for those devices (reason `device_revoked`) with the usual events.
   4. `INSERT INTO sales.terminal_devices (terminal_id, token_hash, device_epoch_at_pairing, user_agent, paired_at, last_seen_at, app_version) VALUES (…)` with a fresh token.
   5. `UPDATE staff.terminal_pairing_codes SET consumed_at = $now, consumed_by_device_id = $device WHERE id = $code`.
   6. `INSERT INTO platform.audit_log (actor_type 'system', action 'terminal.paired', entity_type 'terminal', entity_id code, after {deviceId, userAgent}, request_id)`.
   7. Outbox `terminal_device.paired` (Admin audience only; Admin refreshes the terminal card's paired state from `sales.terminal_live_status` — `device_label` stays Admin-maintained free text, see 14 §4.4).
3. `Set-Cookie: vp_pos_device=<token>; HttpOnly; Secure; SameSite=Strict; Path=/api/pos; Max-Age=34560000` (400 days).

**Output** `201 { terminal: { code, name, location, printerWidthMm } }`.

**Failures** `400 VALIDATION_FAILED`, `422 PAIRING_CODE_INVALID`, `429 RATE_LIMITED`.

**Idempotency/concurrency** Exempt from `Idempotency-Key` (credential-issuing; a retry after a lost response fails with `PAIRING_CODE_INVALID` because the code is single-use — the owner generates a new one) — Appendix Z-7. Two devices racing the same code: the `FOR UPDATE` on the code row serialises them; the second sees `consumed_at` set → `PAIRING_CODE_INVALID`.

**Events** `terminal_device.paired`; plus `terminal_session.changed` + `session.ended` for sessions of revoked devices.

### C.2 List sign-in options

| | |
|---|---|
| **Purpose** | Feed the "Sign in to a counter" screen: "1 · Counter" cards and "2 · Cashier" grid ([Confirmed] F1, page [sign-in](../pos/pages/sign-in-to-a-counter.md)). |
| **Endpoint** | `GET /session/options` · auth `device` |
| **Input** | none |

**Processing** (read-only, no transaction):

```sql
-- terminals with their open session (if any)
SELECT t.code, t.name, t.location, t.locked, t.assigned_cashier_id,
       s.id AS session_id, c.code AS session_cashier_code, c.short_name AS session_cashier_short
  FROM staff.terminals t
  LEFT JOIN sales.terminal_sessions s ON s.terminal_id = t.id AND s.ended_at IS NULL
  LEFT JOIN staff.cashiers c ON c.id = s.cashier_id
 ORDER BY t.code;
-- active cashiers only [Confirmed L476]
SELECT code, name, short_name, role FROM staff.cashiers WHERE active ORDER BY lower(name);
```

**Output** `200`:

```json
{
  "pairedTerminalCode": "POS-01",
  "terminals": [
    { "code": "POS-01", "name": "Counter 1", "location": "Main counter · entrance",
      "status": "in_use", "inUseBy": { "cashierCode": "CSH-002", "shortName": "Pooja" },
      "assignedCashierCode": null, "selectable": true }
  ],
  "cashiers": [ { "code": "CSH-001", "name": "Ramesh Yadav", "shortName": "Ramesh", "role": "cashier" } ]
}
```

- `status`: `locked` if `locked` (first), else `in_use` if an open session exists, else `free` — the design's "Locked" / "In use · {short}" / "Free" ([Confirmed] L473).
- `selectable = (code = pairedTerminalCode) AND NOT locked` — a paired device signs in **only on its own terminal** [Decision, PB-OQ-2]; other counters are shown read-only for status. The takeover note "Signing in here ends Pooja’s session on Counter 2." is built by the FE from `inUseBy`.
- **Never** returns PIN hashes, credential versions or mobiles. The prototype's demo PIN hints ("Demo PIN for Ramesh: 1111") must not ship ([Confirmed] D11) — the API has no field from which they could be built.

**Related** live updates via SSE `terminal.updated`, `cashier.updated`, `terminal_session.changed` → FE refetches.

### C.3 Cashier sign-in

| | |
|---|---|
| **Purpose** | Authenticate a cashier with their 4-digit PIN on the paired counter and open a `sales.terminal_sessions` row; enforce one-cashier-one-counter and takeover ([Confirmed] F1, W1, S385). |
| **Endpoint** | `POST /session` · auth `device` · rate bucket `signIn` (30 / min / device) · no `Idempotency-Key` (Appendix Z-7) |
| **Input** | `{ terminalCode?: string, cashierCode?: string, pin?: string }` (permissive schema, B.5) |

**Ordered validation** — the confirmed order ([Confirmed] L283–287), with the production additions placed where they reveal nothing about the PIN:

| # | Check | Error | Message |
|---|---|---|---|
| 1 | `terminalCode` present and exists | `400 VALIDATION_FAILED` (`fieldErrors.terminalCode`) | "Pick a counter" [Confirmed] |
| 2 | Terminal = device's paired terminal | `403 TERMINAL_NOT_PAIRED` | "This device is paired with {Counter 1}." [Decision, PB-OQ-2] |
| 3 | Terminal not locked | `423 TERMINAL_LOCKED` | "This counter is locked by the owner" [Confirmed] |
| 4 | `cashierCode` present, exists, `active` | `400 VALIDATION_FAILED` (`fieldErrors.cashierCode`) | "Pick your name" [Confirmed] |
| 5 | `pin` matches `^\d{4}$` | `400 VALIDATION_FAILED` (`fieldErrors.pin`) | "Enter your 4-digit PIN" [Confirmed] |
| 6 | Terminal not assigned to a different cashier (`assigned_cashier_id IS NULL OR = cashier`) | `409 TERMINAL_ASSIGNED_TO_OTHER` | "This counter is assigned to {short}. Ask the manager." [Decision, PB-OQ-3] |
| 7 | Not locked out: < 5 failures for (cashier, terminal, `sign_in`) in the last 10 min since the cashier's last successful sign-in on this terminal | `423 LOCKED` `details: { until }` | "Too many tries. Wait 5 minutes or ask the manager." [Decision 02 §6.2] |
| 8 | `argon2.verify(cashier.pin_hash, pin)` (outside any transaction) | `422 WRONG_PIN` | "Wrong PIN. Try again." [Confirmed] |

On failure at #8: insert `sales.pin_failures (kind 'sign_in', terminal_id, cashier_id, device_id, created_at)`. Lock window: when the 5th failure inside 10 minutes is recorded, `until = fifthFailure.created_at + 5 min`; attempts before `until` get #7 without verifying the PIN (no oracle while locked). A successful sign-in resets the count (failures older than the last success are ignored). Check #6 deliberately precedes PIN verification so a refused sign-in never consumes a PIN attempt.

**Transaction** (14 §6 "Sign in cashier"; retried up to 2× on `SessionRace`, B.6):

```sql
SELECT locked, session_epoch, assigned_cashier_id, name FROM staff.terminals WHERE id = $t;
-- re-check #3 and #6 (Admin may have changed them since the read). Plain read: FOR SHARE needs UPDATE
-- privilege, which vp_pos_app does not have on staff.terminals (Appendix Z-18).
SELECT active, credential_version, short_name FROM staff.cashiers WHERE id = $c;   -- re-check #4
UPDATE sales.terminal_sessions
   SET ended_at = $now, last_seen_at = $now,
       ended_reason = CASE WHEN terminal_id = $t THEN 'taken_over' ELSE 'signed_in_elsewhere' END
 WHERE ended_at IS NULL AND (terminal_id = $t OR cashier_id = $c)
RETURNING id, terminal_id, cashier_id, ended_reason;
INSERT INTO sales.terminal_sessions (terminal_id, cashier_id, device_id, token_hash,
       session_epoch_at_start, credential_version_at_start, started_at, last_seen_at)
VALUES ($t, $c, $device, $tokenHash, $sessionEpoch, $credentialVersion, $now, $now)
RETURNING id;
-- outbox: per ended row → terminal_session.changed (no text) + session.ended (targeted)
--         new row      → terminal_session.changed, activity 'pos', text "Ramesh signed in on Counter 1"
-- final re-read (new statement snapshot under READ COMMITTED) just before COMMIT:
SELECT locked, session_epoch, assigned_cashier_id FROM staff.terminals WHERE id = $t;  -- changed → ROLLBACK, answer per #3/#6
```

Admin changes that commit in the instant between the final re-read and COMMIT are caught by the session ender (the Admin event is processed after the sign-in commits, and `closeInvalidSessions` is state-based) or, at the latest, by the validator on the counter's next request — so a session on a locked or reassigned counter can never be used.

- **Takeover** ([Confirmed] L475): the open session on this terminal (another cashier, or the same cashier from a lost cookie) ends with `taken_over`. Because takeover happens on the same paired device, the device receives a `session.ended` for the **old** `sessionId`, which the FE ignores (B.7).
- **One cashier, one counter** ([Confirmed] S385): this cashier's open session on another terminal ends with `signed_in_elsewhere`; that counter shows "Signed in on another counter".
- **Race safety**: the partial unique indexes `(terminal_id) WHERE ended_at IS NULL` and `(cashier_id) WHERE ended_at IS NULL` guarantee the invariant even when two sign-ins interleave; the loser's `INSERT` fails with `23505`, the transaction is retried, its `UPDATE` now ends the winner's session, and the last sign-in wins deterministically.

**Output** `201` + `Set-Cookie: vp_pos_sid=<token>; HttpOnly; Secure; SameSite=Strict; Path=/api/pos` (session cookie, no `Max-Age`; server-side no idle timeout, OD-04):

```json
{
  "session": { "id": 9412, "startedAt": "2026-11-28T03:42:10.000Z" },
  "terminal": { "code": "POS-01", "name": "Counter 1", "location": "Main counter · entrance" },
  "cashier": { "code": "CSH-001", "name": "Ramesh Yadav", "shortName": "Ramesh", "role": "cashier" }
}
```

The FE shows the toast "Ramesh signed in on Counter 1" [Confirmed] and empties the cart (client state).

```mermaid
sequenceDiagram
    actor R as Ramesh at Counter 2
    participant FE2 as POS FE Counter 2
    participant API as POS Backend
    participant PG as PostgreSQL
    participant FE1 as POS FE Counter 1
    R->>FE2: pick name, type PIN, Enter
    FE2->>API: POST /session {terminalCode POS-02, cashierCode CSH-001, pin}
    API->>API: ordered checks 1-7, argon2.verify outside txn
    alt wrong PIN
        API->>PG: INSERT pin_failures
        API-->>FE2: 422 WRONG_PIN "Wrong PIN. Try again."
    else PIN ok
        API->>PG: BEGIN, re-read terminal, end open sessions (POS-02 taken_over, Ramesh on POS-01 signed_in_elsewhere), INSERT session, outbox, final re-read, COMMIT
        API-->>FE2: 201 + vp_pos_sid cookie
        PG-->>API: NOTIFY
        API-->>FE1: SSE session.ended {sessionId old, reason signed_in_elsewhere}
        FE1->>FE1: sign-in screen "Signed in on another counter"
    end
```

**Related** C.2, C.4, B.7, B.8. **Events** `terminal_session.changed` (start, with activity), `terminal_session.changed` + `session.ended` (ended ones).

### C.4 Sign-out

| | |
|---|---|
| **Purpose** | "Sign out · switch cashier" ([Confirmed] W2, cashier menu). |
| **Endpoint** | `DELETE /session` · auth `session-optional` (device required; session looked up by token without validity checks, so signing out an already-ended session still succeeds) |
| **Processing** | `UPDATE sales.terminal_sessions SET ended_at = $now, ended_reason = 'signed_out', last_seen_at = $now WHERE token_hash = $h AND device_id = $device AND ended_at IS NULL RETURNING id, terminal_id, cashier_id`. If a row is returned → outbox `terminal_session.changed` with activity `pos` and text "Ramesh signed out of Counter 1" [Confirmed S386] (no `session.ended` — the requesting device already knows). |
| **Output** | `204`, `vp_pos_sid` cleared (`Max-Age=0`). No confirmation step and no cart check ([Confirmed] D2) — the cart is client state. |
| **Idempotency** | Naturally idempotent; no `Idempotency-Key` (Appendix Z-7). |

### C.5 Catalogue fetch

| | |
|---|---|
| **Purpose** | Products, categories, prices, stock and availability for tiles, search and the weight modal ([Confirmed] F4–F6, F9). |
| **Endpoint** | `GET /catalog` · auth `session` · conditional `If-None-Match` |

**Query** (archived products excluded; ≈ hundreds of rows):

```sql
SELECT p.id, p.name, p.name_hi, p.name_dev, p.category_id, p.unit, p.price_paise,
       p.track_stock, p.available, p.favourite, p.icon, p.price_changed_at,
       CASE WHEN p.track_stock THEN s.on_hand_milli END AS on_hand_milli
  FROM catalog.products p
  JOIN inventory.stock_levels s ON s.product_id = p.id
 WHERE p.archived_at IS NULL
 ORDER BY p.category_id, p.name;
SELECT id, name, icon, sort_order FROM catalog.categories ORDER BY sort_order;
```

**ETag** (`catalog-etag.ts`): one cheap query `SELECT max(p.updated_at), count(*), max(s.updated_at) FROM catalog.products p JOIN inventory.stock_levels s …` → `W/"<pMaxEpochMs>-<count>-<sMaxEpochMs>"`. If equal to `If-None-Match` → `304` without running the main query. `Cache-Control: private, no-cache` ([13 §3](13_API_CONTRACT_STRATEGY.md#3-http-conventions)).

**Output** `200`:

```json
{
  "serverTime": "2026-11-28T05:10:00.000Z",
  "categories": [ { "id": 1, "name": "Vegetables", "icon": "tomato", "sortOrder": 1 } ],
  "products": [
    { "id": 1, "name": "Tomato", "nameHi": "Tamatar", "nameDev": "टमाटर", "categoryId": 1,
      "unit": "kg", "pricePaise": 4000, "trackStock": true, "available": true, "favourite": true,
      "icon": "tomato", "priceChangedAt": "2026-11-28T05:09:58.900Z", "onHandMilli": 18500, "out": false }
  ]
}
```

- `out = !trackStock && !available` — the "OUT" ribbon rule ([Confirmed] L611). Tracked products at or below zero stay sellable ([Confirmed] D10).
- `onHandMilli` only for tracked products (`null` otherwise); the FE derives "Stock 0", amber ≤ 2 units ([Confirmed] L614) and the oversell warning ([Confirmed] F9).
- `priceChangedAt` + `serverTime` let the FE flash tiles changed in the last 2.5 s ([Confirmed] L612) without trusting the counter clock.
- Unit `g`: price is per kg and quantities are milli-kg (grams) — same as `kg` on the wire ([Confirmed] S7).
- **Never** included: `cost_paise`, `margin_pct`, `mrp_paise`, `mismatch`.

**Invalidation** SSE `product.updated`, `stock.changed` → FE refetches with `If-None-Match`.

### C.6 Customer lookup by mobile

| | |
|---|---|
| **Purpose** | Show up to 3 matching customers (with udhaar chip) while the cashier types a mobile ([Confirmed] F12, page [customer-mobile](../pos/pages/customer-mobile.md)). |
| **Endpoint** | `GET /customers/lookup?digits=98333` · auth `session` · rate bucket `lookup` (120 / min / session) |
| **Validation** | `digits` matches `^\d{4,10}$` (matches appear from 4 digits [Confirmed L573]); else `400 VALIDATION_FAILED`. |

**Query** — substring anywhere in the stored 10-digit mobile ([Confirmed] "contain the typed digits anywhere"), exact match first:

```sql
SELECT id, mobile, name, name_is_placeholder, udhaar_due_paise, (mobile = $digits) AS exact
  FROM customers.customers
 WHERE mobile LIKE '%' || $digits || '%'
 ORDER BY (mobile = $digits) DESC, last_seen_at DESC
 LIMIT 3;
```

(`$digits` contains only digits, so no LIKE escaping is needed.) Customer counts are in the low thousands; a sequential scan is < 10 ms. A trigram index is proposed for later (Appendix Z-10).

**Output** `200 { "items": [ { "id": 481, "mobile": "9833344556", "name": "Asha Patil", "nameIsPlaceholder": false, "udhaarDuePaise": 0, "exact": true } ] }`.

- The FE shows the "Udhaar ₹1,200" chip when `udhaarDuePaise > 0` (informational only — no credit sale in v1, [Confirmed]).
- A placeholder name (`'Customer'`) is returned with `nameIsPlaceholder: true` so the FE can still show the "New customer · name (optional)" field semantics ([Confirmed] POS may replace a placeholder name, never a real one).
- Validation message for the modal ("Enter a 10-digit mobile number starting with 6, 7, 8 or 9." [Confirmed]) is enforced on the **sale** request ([C.7](#c7-complete-sale)), not here — lookup accepts partial input.
- Nothing is written: the customer record is created/updated only when the sale completes ([Confirmed] L361).
- Logging: the query string is never logged (B.2 #2); `digits` is a mobile fragment.

### C.7 Complete sale

| | |
|---|---|
| **Purpose** | Record a counter bill exactly once, with server-computed amounts, stock deltas and customer upsert ([Confirmed] F17, F18, W4; [Decision ADR-005]). Replaces `posSale` + `saveCustomer`. |
| **Endpoint** | `POST /sales` · auth `session` · idempotency by body `txn` |

**Input** (`CreateSaleRequest`, strict):

| Field | Type | Rule |
|---|---|---|
| `txn` | string | `^POS-\d{2}-[0-9a-z]{6,12}-[0-9a-z]{4}$` ([Confirmed] `{terminal}-{base36 time}-{random4}`); the `POS-NN` prefix must equal the session terminal code, else `400 VALIDATION_FAILED` "Something is wrong with this payment. Open payment again." [Decision] |
| `lines[]` | 1–100 items | each `{ productId: int > 0, qtyMilli: QtyMilli, unitPricePaise: Paise > 0, entryMode: 'scale' \| 'typed_weight' \| 'typed_amount' \| 'count' }` |
| `payment` | object | `{ mode: 'cash', cashTenderedPaise }` \| `{ mode: 'upi' }` \| `{ mode: 'split', cashPaise }` (discriminated union) |
| `expectedTotalPaise` | Paise | the TOTAL the customer was shown (FE preview via the same `@vp/domain` functions) |
| `customer` | object | `{ mobile: '^[6-9]\d{9}$', name?: string (trimmed, 1–80) }` — mobile mandatory ([Confirmed] A9) |
| `delivery` | `'print'` | the only v1 value (WhatsApp excluded, ADR-010); stored in `bills.delivery` |

Zod messages: `customer.mobile` → "Enter a 10-digit mobile number starting with 6, 7, 8 or 9." [Confirmed].

**Validation & computation** (pure `sale-builder.ts` after loading products; order matters):

1. **Unit/entry-mode consistency.** Weighed units (`kg`, `g`) require `entryMode ∈ {scale, typed_weight, typed_amount}`; counted units (`piece`, `bunch`, `dozen`, `packet`) require `entryMode = 'count'` and `qtyMilli % 1000 = 0`. Violation → `400 VALIDATION_FAILED`.
2. **Product exists.** Unknown id → `400 VALIDATION_FAILED`; archived → `422 PRODUCT_UNAVAILABLE` "{name} is out of stock".
3. **OUT rule.** `!track_stock && !available` → `422 PRODUCT_UNAVAILABLE` "{name} is out of stock" `details: { productId }` ([Confirmed] L348). Tracked products are **never** rejected for stock — a sale may drive stock negative ([Confirmed] F7).
4. **Price capture (F5).** For each distinct `(productId, unitPricePaise)` the captured price is accepted iff it equals the product's **current** `price_paise`, **or** it was the product's price at any instant within the 30 minutes before `now` ([Confirmed] lines keep the price at the moment they were added, L335; [Decision] 30-minute tolerance, 02 §9 F5):

   ```sql
   SELECT l.product_id, l.unit_price_paise,
          (p.price_paise = l.unit_price_paise)
       OR EXISTS (SELECT 1 FROM catalog.price_history h
                   WHERE h.product_id = l.product_id AND h.price_paise = l.unit_price_paise
                     AND h.created_at >= $windowStart)                       -- set during the window
       OR (SELECT h.price_paise FROM catalog.price_history h
            WHERE h.product_id = l.product_id AND h.created_at < $windowStart
            ORDER BY h.created_at DESC LIMIT 1) = l.unit_price_paise          -- in force at window start
          AS ok
     FROM unnest($productIds::int[], $prices::bigint[]) AS l(product_id, unit_price_paise)
     JOIN catalog.products p ON p.id = l.product_id;           -- $windowStart = now - 30 min
   ```

   Not ok → `409 PRICE_CHANGED` "Price of {name} changed. Check the bill." `details: { productId, currentPricePaise }`. (02 §9 F4's wording is superseded by F5 — Appendix Z-11.)
5. **Line amounts and totals** via `@vp/domain`: `amountPaise = lineAmount(unitPricePaise, qtyMilli)` = `roundHalfUp(price × qty / 1000)`; `{ subtotalPaise, roundOffPaise, totalPaise } = billTotals(amounts)` (total = subtotal rounded half-up to the rupee) ([Confirmed] F11, 02 §9 F3). For `typed_amount` lines the client already converted the typed rupees to `qtyMilli = round(amount × 1000 / price)` (OD-34); the server stores **its** computed qty and amount and the bill total is the server's — this fixes [Confirmed] B1/B2 by making the response the only source the FE prints and displays.
6. **Zero total.** `totalPaise = 0` (sub-total under ₹0.50, [Inferred] B18) → `422 BILL_TOTAL_ZERO` "Bill total is ₹0. Add an item or remove this one." [Decision, PB-OQ-6] (a zero bill cannot carry a payment row: `amount_paise > 0`).
7. **Expected total.** `totalPaise ≠ expectedTotalPaise` → `422 PAYMENT_MISMATCH` "Payment doesn't match the total." `details: { totalPaise }`. With identical `@vp/domain` code on both sides this only fires on a client bug — it prevents recording a UPI amount the customer did not pay.
8. **Payment split** ([Confirmed] L356–358):
   - `cash`: `cashTenderedPaise ≥ totalPaise` else `PAYMENT_MISMATCH`; payment row `cash = total`, `tendered_paise = cashTenderedPaise`, `change_paise = tendered − total` (change shown as "Return ₹X", [Confirmed] L363).
   - `upi`: one row `upi = total`.
   - `split`: `0 ≤ cashPaise ≤ totalPaise` else `PAYMENT_MISMATCH`; rows `cash = cashPaise` (if > 0) and `upi = total − cashPaise` (if > 0) — either may be 0 ([Confirmed] F15); no change in split mode.
   - No `credit` mode at checkout ([Confirmed] A1; OD-07).
9. **Stock deltas.** For tracked products only, aggregate per product: `deltaMilli = −Σ qtyMilli` (weighed lines never merge, so one product can appear on several lines, [Confirmed] D4).

**Transaction** (14 §6 "Complete sale", in lock order):

| Step | Statement | Notes |
|---|---|---|
| 0 | `SELECT bill_no … FROM sales.bills WHERE txn = $txn` (before BEGIN) | Fast replay path |
| 1 | `SELECT 1 FROM sales.terminal_sessions WHERE id = $sid AND ended_at IS NULL FOR SHARE` | Not found → `401 SESSION_ENDED` (reason read from the row). Serialises against the session ender: no bill can commit after its session was ended. |
| 2 | `allocate(trx, 'VP-C', fy)` | Row lock on the series row; gapless, never duplicated (F10). Top-bar "next bill" is only a preview ([Confirmed] B4). |
| 3 | Re-probe `txn` | Sales are serialised by the series lock, so a concurrent duplicate committed first is visible now → roll back (number released) and replay |
| 4 | `applyStockDeltas` (ascending product id): `stock_movements` (`type 'sale'`, `delta_milli < 0`, `ref_type 'bill'`, `ref_id billNo`, `actor_type 'cashier'`) + `UPDATE stock_levels … RETURNING` | `mismatch = true` (and `mismatch_since`) when the result is < 0 ([Confirmed] S311) |
| 5 | Customer upsert (below) | Last lock in the order |
| 6 | `INSERT sales.bills` (`status 'completed'`, `rev 1`, totals, `business_date`, `session_id`, `customer_id`, `customer_name_snapshot`, `customer_mobile`, `delivery 'print'`, `created_at = now`), `INSERT sales.bill_lines` (`line_no` 1…n, snapshots of product name, Hinglish name (`product_name_hi_snapshot` ← `products.name_hi`, NULL when empty) and unit, `unit_price_paise`, `qty_milli`, `amount_paise`, `entry_mode`, `valid_from_rev 1`), `INSERT sales.bill_payments` (`rev 1`, `direction 'sale'`, `business_date`) | Inserting new rows takes no conflicting locks, so placing them after the stock/customer locks keeps the documented lock order and avoids a second UPDATE of the bill to set `customer_id` |
| 7 | Outbox: `bill.completed` (text "Counter bill ₹248 · POS-02"), `stock.changed` (if any tracked line), `customer.updated` | |
| 8 | COMMIT | Deferred trigger `check_sale_payments` verifies Σ sale payments = total (F6) |

**Customer upsert** (only columns POS may write):

```sql
INSERT INTO customers.customers AS c (mobile, name, name_is_placeholder, tags, visits, last_seen_at)
VALUES ($mobile, coalesce($name, 'Customer'), $name IS NULL, '{Counter}', 1, $now)
ON CONFLICT (mobile) DO UPDATE
   SET visits = c.visits + 1,
       last_seen_at = EXCLUDED.last_seen_at,
       name = CASE WHEN c.name_is_placeholder AND NOT EXCLUDED.name_is_placeholder
                   THEN EXCLUDED.name ELSE c.name END,
       name_is_placeholder = c.name_is_placeholder AND EXCLUDED.name_is_placeholder,
       updated_at = EXCLUDED.last_seen_at
RETURNING id, name, name_is_placeholder, (xmax = 0) AS created;
```

- New customer: name or `'Customer'`, tags `{Counter}`, visits 1 ([Confirmed] S330). Existing: `visits + 1`, `last_seen_at` ([Confirmed] S330); a stored real name wins over a typed name ([Confirmed] L398); a placeholder name is replaced by a typed name ([Confirmed]). Tags and `spend` are not touched — lifetime spend is computed from bills (OD-27).
- **Bill name snapshot**: the customer's name if it is a real name, otherwise `'Walk-in'` ([Confirmed] A10 — a mobile is stored even for "Walk-in").

**Output** `201` (new) or `200` (replayed `txn`), body `SaleResponse` = [`BillDetail`](#d2-endpoint-details) plus `{ replayed: boolean, nextBillNoPreview: string }`. The receipt is rendered by the FE from this body only (02 §10).

**Failure scenarios**

| Situation | Response | Client action |
|---|---|---|
| Same `txn` already committed (double Enter, retry after timeout) | `200` original bill, `replayed: true` | Show success with the original number — never a second bill ([Confirmed] F18) |
| Same `txn` but bill belongs to another terminal | `409 IDEMPOTENCY_KEY_REUSED` | Cannot happen with a valid prefix; logged |
| Price outside tolerance | `409 PRICE_CHANGED` | FE refreshes catalogue; cashier re-adds the line |
| OUT / archived product | `422 PRODUCT_UNAVAILABLE` | Remove line |
| Session ended mid-payment (Admin lock) | `401 SESSION_ENDED` `details.reason` | Sign-in screen with the reason message; cart kept in memory ([Confirmed] B5) |
| Lock timeout / DB unavailable | `503 BUSY_RETRY` | **Retry with the same `txn`** (ADR-007); after 3 failures show "Something went wrong. Try again." and keep the panel open — the next attempt reuses the same `txn` until the panel is closed |

```mermaid
sequenceDiagram
    participant FE as POS Frontend
    participant API as POS Backend
    participant PG as PostgreSQL
    FE->>API: POST /sales {txn POS-01-mf3k2a-x7q2, lines, payment, expectedTotalPaise, customer}
    API->>PG: SELECT bill by txn
    alt txn already recorded
        PG-->>API: bill VP-C-2627-000213
        API-->>FE: 200 original bill, replayed true
    else new txn
        API->>PG: products + price-capture check (no locks)
        API->>API: sale-builder: lines, totals, payments, stock deltas
        API->>PG: BEGIN, session FOR SHARE, VP-C series FOR UPDATE
        API->>PG: re-probe txn
        alt committed meanwhile by a duplicate request
            API->>PG: ROLLBACK (number released)
            API-->>FE: 200 original bill, replayed true
        else
            API->>PG: stock movements + stock_levels asc, customer upsert, bill, lines, payments, outbox
            API->>PG: COMMIT (deferred payment-sum trigger)
            alt unique violation on bills_txn_key
                API->>PG: SELECT bill by txn
                API-->>FE: 200 original bill, replayed true
            else ok
                API-->>FE: 201 bill with server totals and number
            end
        end
    end
    Note over FE,API: network error or 503 - FE retries with the SAME txn
```

**Related** C.5 (prices), C.9 (history), B.11 (events), E.3 (views read by Admin Dashboard/Invoices). **Events** `bill.completed`, `stock.changed`, `customer.updated`.

### C.8 Set customer on a past bill

| | |
|---|---|
| **Purpose** | Attach a mobile (and name for a "Walk-in" bill) to a completed bill — prototype `setBillCustomer` + `saveCustomer` ([Confirmed] P5, S333). |
| **Reachability in v1** | The design's only entry points are WhatsApp actions ("Add number & send", Bill history "WhatsApp" on a bill without a mobile), which are **excluded** (ADR-010), and every v1 sale already requires a mobile ([Confirmed] A9). The endpoint is therefore **dormant in v1** but specified so a future notifications module (02 §14) or imported legacy bills can use it. |
| **Endpoint** | `POST /bills/{billNo}/customer` · auth `session` · `Idempotency-Key` |
| **Input** | `{ mobile: '^[6-9]\d{9}$', name?: string }` |
| **Rules** | Bill must exist (`404 NOT_FOUND` "Bill not found" [Confirmed]). Only when `customer_mobile IS NULL` — otherwise `409 BILL_HAS_CUSTOMER` "This bill already has a customer number." [Decision, PB-OQ-7] (the prototype overwrote the mobile; overwriting a customer link silently is unsafe). Voided bills allowed ([Confirmed] no check). |
| **Transaction** | `SELECT … FROM sales.bills WHERE bill_no = $1 FOR UPDATE` → customer upsert (same SQL as C.7; `visits + 1`) → `UPDATE sales.bills SET customer_id, customer_mobile, customer_name_snapshot = CASE WHEN customer_name_snapshot = 'Walk-in' AND <real name> THEN name ELSE customer_name_snapshot END` (in-place update beyond F12's list — Appendix Z-8) → outbox `bill.customer_set`, `customer.updated` (no activity text — [Confirmed] the prototype commits without an event). |
| **Output** | `200 BillDetail` |

### C.9 Bill history list and bill detail

**List** — `GET /bills` · auth `session` ([Confirmed] F19, page [bill-history](../pos/pages/bill-history.md)).

| Query param | Rule |
|---|---|
| `scope` | `mine` (default) = `cashier_id = actor` · `counter` = `terminal_id = actor terminal` · `all` = every bill ([Confirmed] L487). Every cashier may use `all` ([Confirmed], OD-39). |
| `q` | Optional, 1–60 chars. Case-insensitive substring over **bill number**, **customer name snapshot**, and **product names on any revision of the bill** — current lines *and* lines removed or replaced by earlier edits ([Confirmed] L300 `prevLines`). Mobile numbers, cashier names and amounts are **not** searched ([Confirmed]). |
| `status` | Optional, repeatable: `completed`, `edited`, `voided` (13 §4 convention; the design has no status chips on POS — available for future use). |
| `from`, `to` | Optional inclusive business dates. **No default date window**: the design lists all bills ([Confirmed] L299) — PB-OQ-5. |
| `limit`, `cursor` | Keyset pagination, default 50, max 200 ([13 §4](13_API_CONTRACT_STRATEGY.md#4-lists-pagination-filtering-sorting)). Sort fixed: newest first (`created_at DESC, id DESC`). |

Search predicate (wildcards in `q` escaped with `\`):

```sql
WHERE ( b.bill_no ILIKE $pat ESCAPE '\'
     OR b.customer_name_snapshot ILIKE $pat ESCAPE '\'
     OR EXISTS (SELECT 1 FROM sales.bill_lines l
                 WHERE l.bill_id = b.id AND l.product_name_snapshot ILIKE $pat ESCAPE '\') )
```

Because `bill_lines` versions are never deleted (14 §4.7), "all revisions" is simply "all line rows of the bill" — no JSON copies of `prevLines` are needed.

**List output** `200`:

```json
{
  "items": [
    { "billNo": "VP-C-2627-000205", "status": "edited", "rev": 2,
      "createdAt": "2026-11-28T10:28:00.000Z", "businessDate": "2026-11-28",
      "cashier": { "code": "CSH-002", "shortName": "Pooja" },
      "terminal": { "code": "POS-02", "name": "Counter 2" },
      "customerName": "Walk-in", "customerMobile": "9833344556",
      "itemCount": 3, "paymentModes": ["upi"], "totalPaise": 24800 }
  ],
  "nextCursor": "eyJrIjpbIjIwMjYtMTEtMjhUMTA6MjguMDAwWiIsODgxXX0",
  "summary": { "count": 10, "totalPaise": 223900 },
  "scopeCounts": { "mine": 5, "counter": 6, "all": 10 }
}
```

- `itemCount` = number of current lines ([Confirmed] "items = number of lines"); `paymentModes` = modes whose **net** (sale + collect − refund) is > 0 ([Confirmed] "positive parts only").
- `summary` covers the whole filtered result (not just the page) and **excludes voided bills** ([Confirmed] L491); `scopeCounts` ignore `q` ([Confirmed] "counts ignore search").
- The FE adds the "dd/mm" date prefix for bills not from today and "Walk-in" display ([Confirmed] L495).

**Detail** — `GET /bills/{billNo}` · auth `session` → `200 BillDetail` ([D.2](#d2-endpoint-details)): header (number, status, rev, time, cashier, terminal, customer), current lines, item count, subtotal, round-off, total, `originalTotalPaise` (= `from_total_paise` of the first edit, for the struck-through total, [Confirmed] L503), payments (net per mode — negative parts become "UPI refund ₹60" in the FE, [Confirmed] L494 — plus raw movements and cash tendered/change of the sale), `hasCredit` (bill had any credit sale payment — drives the "Udhaar" settlement chip), and `edits[]` newest first, each with: `toRev`, time, editor short name and terminal name ("Rev 2 · 4:16 PM · Pooja · Counter 2"), `fromTotalPaise → toTotalPaise`, per-product changes with name and unit ("Removed Tomato 1.5 kg"), reason, `approvedByName` ("approved by Sunita Rao"), settlement mode and amount, `creditNoteNo` ("credit note VP-R-2627-000044") — every field the [Confirmed] "Edit history" card shows (L507–509). `404 NOT_FOUND` "Bill not found" [Confirmed S351].

Queries: header by `bill_no` (unique); lines via `sales.bill_current_lines`; edits joined to `bill_edit_lines`, `credit_notes`, `staff.cashiers`, `staff.terminals`; product names for edit lines from the bill's own `bill_lines` snapshots (any revision). Four indexed queries, no transaction (READ COMMITTED snapshot per statement is acceptable for a display; the `rev` returned is what the edit uses as `expectRev`).

**Invalidation** SSE `bill.completed`, `bill.edited`, `bill.customer_set`.

### C.10 Reprint

| | |
|---|---|
| **Purpose** | "Reprint" any bill, including voided, marked DUPLICATE ([Confirmed] F21); record the reprint (OD-38, fixes [Confirmed] C8 "reprints are not logged"). |
| **Endpoint** | `POST /bills/{billNo}/reprints` · auth `session` · `Idempotency-Key` (one per button press) |
| **Processing** | Load bill (404 "Bill not found"); `INSERT platform.audit_log (actor_type 'cashier', actor_id, action 'bill.reprint', entity_type 'bill', entity_id billNo, after {terminalCode, rev}, request_id)`. No outbox event (Admin shows no reprint data, [Confirmed] integration §4). |
| **Output** | `201 { bill: BillDetail, duplicate: true, reprintedAt }` — the FE prints with the DUPLICATE mark and toasts "Reprinted VP-C-2627-000208 · marked DUPLICATE" [Confirmed]. |

### C.11 Bill edit / refund / collect / void

| | |
|---|---|
| **Purpose** | Save a new revision of a bill: reduce, remove or increase existing lines; settle the money difference; return/take stock; issue a credit note when the total falls; enforce the approval rule server-side ([Confirmed] F23–F26, W10–W11, S349–381; [Decision] 02 §6.4, §7.2). Replaces `editBill`. |
| **Endpoint** | `POST /bills/{billNo}/edits` · auth `session` · `Idempotency-Key` header **and** `expectRev` in the body |

**Input** (`CreateBillEditRequest`, strict):

| Field | Type | Rule |
|---|---|---|
| `expectRev` | int ≥ 1 | the `rev` shown when edit mode opened ([Confirmed] S353) |
| `lines[]` | 1–100 | `{ lineNo: int, qtyMilli: int ≥ 0 }` — the **new** quantity of an existing current line; `0` = removed (×); omitted lines are unchanged. Duplicate `lineNo` → `400`. |
| `reason` | enum | `customer_changed_mind` (UI default) \| `wrong_quantity` \| `wrong_item_billed` \| `damaged_not_fresh` → stored as the exact labels "Customer changed mind", "Wrong quantity", "Wrong item billed", "Damaged / not fresh" ([Confirmed] L526) |
| `settlementMode` | `'cash' \| 'upi' \| 'credit'` | Required when the total changes; ignored when it does not |
| `approvalPin` | `^\d{4}$`, optional | Manager's or owner's PIN when approval is needed |

**Check order** (prototype order: not found → voided → revision, [Confirmed] S351–353):

1. Bill by `bill_no` → `404 NOT_FOUND` "Bill not found" [Confirmed].
2. `status = 'voided'` → `409 BILL_ALREADY_VOIDED` "Voided · cannot edit" [Confirmed] (voided bills are final, S352).
3. `rev ≠ expectRev` → first check `bill_edits` for this `(bill_id, Idempotency-Key)`: if found → **replay** `200` (this request already succeeded); else `409 BILL_REVISION_CONFLICT` "This bill changed on another counter. Showing the latest." [Confirmed] with `details.bill = BillDetail` (latest) so the FE shows it immediately (13 §6).
4. Every `lineNo` must be a current line → else `422 EDIT_ADDS_ITEM` "New items can't be added to a saved bill." [Decision; Confirmed rule A14/OD-41 "new items cannot be added"].
5. Counted units: `qtyMilli % 1000 = 0` → else `400 VALIDATION_FAILED`. Weighed units accept any milli value — the UI steps (0.5 kg, 0.25 kg, 1) are client affordances; the server keeps full gram precision, fixing [Confirmed] B8.

**Edit computation** (`edit-calc.ts`, pure, exhaustively unit-tested):

```text
input : current lines C = [{lineNo, productId, unitPricePaise, qtyMilli, amountPaise, unit}]  (rev r)
        requested R = {lineNo -> newQtyMilli}; bill.totalPaise (current); bill.cashierId
for each c in C:
    newQty   = R[c.lineNo] ?? c.qtyMilli
    changed  = newQty != c.qtyMilli
    newAmt   = newQty > 0 ? lineAmount(c.unitPricePaise, newQty) : 0        # captured price is kept
if no line changed                         -> 422 EDIT_NO_CHANGE "No changes yet"   [Confirmed delta label]
newLines   = lines with newQty > 0
{subtotalPaise, roundOffPaise, totalPaise} = billTotals(newLines.amounts)  # all 0 when newLines is empty
deltaPaise = totalPaise - bill.totalPaise                                  # < 0 refund, > 0 collect
isVoid     = newLines is empty                                             # "Removing every item voids the bill"
perProduct = group C by productId: changeMilli = Σ(newQty - c.qtyMilli)    # bill_edit_lines rows where != 0
             removed = changeMilli < 0, added = changeMilli > 0           # [Confirmed] removed/added
stock      = for tracked products (current catalog.products.track_stock, PB-OQ-9):
             deltaMilli = -changeMilli                                     # returns go back, increases are taken
status     = isVoid ? 'voided' : 'edited'                                  # even when deltaPaise == 0 [Confirmed]
refundPaise = max(0, -deltaPaise)
```

Note: two lines of the same product changed in opposite directions can net to `changeMilli = 0` (no `bill_edit_lines` row) while amounts still differ (different captured prices) — the edit is still valid and recorded.

**Settlement mode rules**

| `deltaPaise` | `settlementMode` | Result |
|---|---|---|
| `0` | ignored (stored `NULL`) | "No money change" / "Saved · total unchanged" [Confirmed] |
| ≠ 0, missing | `422 SETTLEMENT_MODE_REQUIRED` "Pick Refund by or Collect by." [Decision] | The FE pre-selects the confirmed default (Udhaar if the bill had credit, UPI if paid only by UPI, else Cash — L314) |
| ≠ 0, `cash` / `upi` | accepted, even if the sale used another mode — a cash refund of a UPI bill makes net cash negative ([Confirmed] S349–381 `pays[mode] += delta`) | |
| ≠ 0, `credit` | accepted only if `hasCredit`; v1 bills can never have credit (OD-07), and POS lacks the grants to post udhaar ledger rows, so v1 returns `422 SETTLEMENT_MODE_NOT_ALLOWED` "Udhaar is only for bills that used udhaar." [Decision] — schema support kept (Appendix Z-15) | |

**Approval rule** — `@vp/domain` `needsApproval` (02 §7.2), re-run by the server, authoritative:

| Order | Condition (actor is not a Manager) | `approval_reason` | Reason text ([Confirmed] L311) |
|---|---|---|---|
| — | actor role `manager` | none — never needs a PIN | |
| 1 | `bill.cashier_id ≠ actor.cashier_id` | `billed_by_other` | "Billed by {short}" (bill cashier's short name) |
| 2 | `isVoid` | `void` | "Removing every item voids the bill" |
| 3 | `refundPaise > store_settings.edit_limit_paise` | `refund_above_limit` | "Refund above ₹{limit}" (`formatInr(limit)`, e.g. "Refund above ₹500") |
| — | otherwise (incl. any collect, any qty change with no money change) | none | |

The limit is **per edit** ([Confirmed] A5; OD-09 default). Increases ("Collect from customer") never need a PIN on own bills ([Confirmed] A7).

- Approval needed, no `approvalPin` → `422 APPROVAL_REQUIRED` message "{reason text}. Ask a manager." (13 §5.2) `details: { reason, reasonText, approverNames }` where `approverNames` = active Manager short names + the owner approver name — lets the FE render the design's "Billed by Pooja. Ask Sunita or Anil." without hard-coding names ([Confirmed] L527, A17). The FE normally blocks earlier with "Enter the manager PIN to save" [Confirmed].
- Approval needed, PIN given → **approver resolution** (`approval.ts`, outside any transaction):
  1. Approval-lockout check for this terminal (kind `approval`, 5 failures / 10 min → 5 min) → `423 LOCKED` "Too many tries. Wait 5 minutes or ask the manager." [Decision, PB-OQ-8].
  2. If the PIN verifies against the **actor's own** `pin_hash` → reject as invalid. A cashier's own PIN never approves their own restricted edit (02 §6.4), even if legacy data violates PIN uniqueness ([Confirmed gap] G15).
  3. Verify against each **active** cashier with role `manager` (`SELECT id, name, pin_hash FROM staff.cashiers WHERE active AND role = 'manager'`) → first match → `approved_by_cashier_id`, snapshot = full name ("Sunita Rao", [Confirmed]).
  4. Else verify against `store_settings.owner_approval_pin_hash` → `approved_by_owner = true`, snapshot = "{store_settings.owner_approver_name} (owner)" ("Anil Shah (owner)", [Confirmed]).
  5. No match → insert `pin_failures (kind 'approval')` → `422 APPROVAL_PIN_INVALID` "Wrong PIN" [Confirmed L319] (13 says "Wrong PIN. Try again." — Appendix Z-6).
  - Uniqueness assumption (02 §6.4): no two active cashiers share a PIN and no cashier PIN equals the owner PIN; if it is ever violated, managers are checked before the owner and step 2 still blocks self-approval.
- Approval **not** needed but a PIN was sent → the PIN is ignored and **not verified** (no oracle) and no approver is recorded ([Confirmed] approvedBy only when required, L321).

**Transaction** (14 §6 "Edit / void bill", aligned to the global lock order — Appendix Z-9):

| Step | Statement |
|---|---|
| 0 | *(outside)* Load bill + current lines + settings, run checks 1–5, compute the plan, resolve the approver. |
| 1 | `SELECT 1 FROM sales.terminal_sessions WHERE id = $sid AND ended_at IS NULL FOR SHARE` → else `401 SESSION_ENDED`. |
| 2 | If the plan has `deltaPaise < 0`: `allocate(trx, 'VP-R', fyCode(businessDate(now)))` (credit-note number of the **edit date's** FY). |
| 3 | `SELECT id, rev, status, cashier_id, total_paise FROM sales.bills WHERE bill_no = $1 FOR UPDATE`; re-check voided / `rev = expectRev` (on mismatch: idempotency lookup → replay, else conflict; the allocated VP-R number rolls back). Because every change to a bill increments `rev`, an unchanged `rev` proves the plan computed in step 0 is still exact. |
| 4 | Re-read `edit_limit_paise` and re-run `needsApproval`; if approval is now required but none was resolved → `APPROVAL_REQUIRED`. If an approver cashier was resolved, re-check `active` (`SELECT active FROM staff.cashiers WHERE id = $approver`). |
| 5 | Line versions: `UPDATE sales.bill_lines SET valid_to_rev = $newRev WHERE bill_id = $b AND valid_to_rev IS NULL AND line_no = ANY($changedLineNos)`; `INSERT` new versions for changed lines with `newQty > 0` (same `line_no`, `product_id`, snapshots, `unit_price_paise`, `entry_mode`; new `qty_milli`, `amount_paise`; `valid_from_rev = $newRev`). Removed lines get no new version. |
| 6 | `INSERT sales.bill_edits` (`from_rev`, `to_rev = from_rev + 1`, `edited_by_cashier_id`, `terminal_id` = actor terminal, `approval_reason`, `approved_by_cashier_id` / `approved_by_owner`, `approver_name_snapshot`, `reason` label, `from_total_paise`, `to_total_paise`, `delta_paise`, `settlement_mode`, `idempotency_key`, `created_at`); `INSERT sales.bill_edit_lines` per product with `change_milli ≠ 0`. |
| 7 | Money: `deltaPaise < 0` → `bill_payments (rev newRev, direction 'refund', mode, amount −delta, business_date = businessDate(now))` and `credit_notes (cn_no, bill_id, edit_id, amount_paise = −delta, mode)` — **including voids** ([Confirmed] credit note when delta < 0; fixes B15 by returning `creditNoteNo`); `deltaPaise > 0` → `bill_payments (direction 'collect')`. |
| 8 | `applyStockDeltas` (`type 'bill_edit'`, ascending product id; `mismatch` raised when an increase drives stock below zero; returns never clear `mismatch` — only Admin's count does). |
| 9 | `UPDATE sales.bills SET rev = $newRev, status = $status, subtotal_paise, round_off_paise, total_paise, edited_at = $now WHERE id = $b` (F12 + Appendix Z-8). |
| 10 | Udhaar ledger + customer due — only for `credit` settlement, unreachable in v1 (OD-07). |
| 11 | Outbox: `bill.edited` with the exact activity text (B.11), `stock.changed` if any movement. COMMIT. |

**Status transitions**

```mermaid
stateDiagram-v2
    [*] --> completed : POST /sales (rev 1)
    completed --> edited : edit leaves at least one line (also when total unchanged)
    edited --> edited : further edit (rev + 1)
    completed --> voided : edit removes every line (approval needed for non-managers)
    edited --> voided : edit removes every line
    voided --> [*]
    note right of voided
        BILL_ALREADY_VOIDED on any edit
        reprint still allowed
        total_paise 0, credit note issued
    end note
```

**Output** `201`:

```json
{
  "edit": { "toRev": 2, "deltaPaise": -6000, "settlementMode": "upi", "creditNoteNo": "VP-R-2627-000045",
            "status": "edited", "approvedByName": null, "approvalReason": null },
  "receiptMark": "REVISED",
  "bill": { "billNo": "VP-C-2627-000205", "rev": 2, "status": "edited", "totalPaise": 24800, "…": "BillDetail" }
}
```

`receiptMark` = `REVISED` or `VOIDED` — what the FE prints after the save (OD-42 default, pending approval). The FE builds the confirmed toasts from `edit`: "Saved · refund ₹60 by UPI · VP-R-2627-000045", "Saved · collect ₹30 in cash", "Bill voided · refund ₹248 in cash" (+ credit note number, B15), "Saved · total unchanged" [Confirmed L324–325].

**Idempotency & concurrency**

- `Idempotency-Key` (uuid, one per Save press) goes through the generic plugin (stored response for 48 h) **and** into `bill_edits.idempotency_key` (UNIQUE per bill) — so a retry whose first attempt committed but whose stored response was lost still replays (check 3 and the `bill_edits_bill_idempotency_key` mapping in B.6).
- Two counters editing the same bill with the same `expectRev`: the bill row lock serialises them; the second sees `rev` advanced → `409 BILL_REVISION_CONFLICT` with the latest bill ([Confirmed] W11). Stock and money move once.
- Edits on different bills sharing products cannot deadlock: stock rows are always locked in ascending product id; VP-R is always locked before any bill.

```mermaid
flowchart TD
    A["POST /bills/{no}/edits"] --> B{"Bill exists?"}
    B -- No --> B1["404 Bill not found"]
    B -- Yes --> C{"Voided?"}
    C -- Yes --> C1["409 BILL_ALREADY_VOIDED"]
    C -- No --> D{"rev == expectRev?"}
    D -- No --> D2{"Same Idempotency-Key already saved?"}
    D2 -- Yes --> D3["200 replay"]
    D2 -- No --> D1["409 BILL_REVISION_CONFLICT + latest bill"]
    D -- Yes --> E["edit-calc: new lines, totals, delta, per-product changes"]
    E --> F{"Any change?"}
    F -- No --> F1["422 EDIT_NO_CHANGE"]
    F -- Yes --> G{"delta != 0 and no valid settlement mode?"}
    G -- Yes --> G1["422 SETTLEMENT_MODE_REQUIRED or NOT_ALLOWED"]
    G -- No --> H{"needsApproval(actor, bill, void, refund, limit)"}
    H -- none --> T["Transaction"]
    H -- reason --> I{"approvalPin sent?"}
    I -- No --> I1["422 APPROVAL_REQUIRED + reasonText + approverNames"]
    I -- Yes --> J{"Locked out?"}
    J -- Yes --> J1["423 LOCKED"]
    J -- No --> K{"Own PIN? / active Manager PIN? / owner PIN?"}
    K -- "own or none" --> K1["record failure, 422 APPROVAL_PIN_INVALID Wrong PIN"]
    K -- "Manager or owner" --> T
    T --> T1["session FOR SHARE, VP-R if refund, bill FOR UPDATE, recheck rev"]
    T1 --> T2["line versions, bill_edits, edit lines, payments, credit note, stock asc, bill totals, outbox"]
    T2 --> OK["201 edit + receiptMark + bill"]
```

**Related** C.9 (detail feeds the edit screen), E.3 (`daily_mode_totals` picks up refund/collect rows by edit date and editing terminal). **Events** `bill.edited`, `stock.changed`.

### C.12 My-day summary (cashier menu)

| | |
|---|---|
| **Purpose** | Cashier menu figures "My bills today" and "My sales", plus the session line ([Confirmed] F3, page [cashier-menu](../pos/pages/cashier-menu.md)) and the top-bar next-bill preview ([Confirmed] F30). |
| **Endpoint** | `GET /session/summary` · auth `session` |
| **Rule** | Count and Σ `total_paise` (current revision) of the actor's bills with `status <> 'voided'` and `business_date = businessDate(now)` [Decision, PB-OQ-4]. The prototype applied **no** date filter despite the label ([Confirmed] L464, A16); this spec follows the label and F8 (daily figures by business date). |
| **Query** | `SELECT count(*), coalesce(sum(total_paise), 0) FROM sales.bills WHERE cashier_id = $c AND business_date = $today AND status <> 'voided'` (index `(business_date, cashier_id)`); next number `SELECT next_value, pad FROM platform.number_series WHERE series_key = 'VP-C' AND fy_code = $fy` (no lock — preview only, [Confirmed] B4). |
| **Output** | `200 { "session": { "id", "startedAt" }, "terminal": { "code", "name", "location" }, "cashier": { "code", "name", "shortName", "role" }, "billsToday": 5, "salesTodayPaise": 128600, "nextBillNoPreview": "VP-C-2627-000213" }` — the FE renders "Ramesh Yadav · CSH-001", "Counter 1 (POS-01) · Main counter · entrance · since 7:15 AM". |

`GET /session` (same auth) returns the session/terminal/cashier block plus `edit: { limitPaise, approverNames }` for session restore on reload ([Confirmed] F2) and for the FE's pre-submit approval preview.

### C.13 Counter configuration ("Counter devices")

| | |
|---|---|
| **Purpose** | Data the counter needs for printing and UPI, replacing the design's static texts ([Confirmed] G5/C1 "POS always shows 80 mm") — OD-12, OD-15. |
| **Endpoint** | `GET /device` · auth `device` |
| **Output** | `200 { "terminal": { "code": "POS-02", "name": "Counter 2", "location": "Fruits & dairy side", "printerWidthMm": 58 }, "shop": { "name": "Veggie Point", "phone": "…", "address": "…", "upiId": "veggiepoint@okaxis", "gstMode": "none", "gstin": null }, "device": { "id": 17, "pairedAt": "…" } }` |
| **Notes** | `printerWidthMm` from `staff.terminals.printer_width_mm` (default 80, OD-12). The FE builds the UPI QR payload from `shop.upiId`, `shop.name` and the bill amount (OD-15 — payload format needs approval). `gstMode`/`gstin` drive the receipt title ("BILL"/"TAX INVOICE") and GSTIN line on the printed bill (01 OD-14, 02 §14); GST amounts are **not computed**. There is no WhatsApp sender field (ADR-010) and no scale data (client-only, [Confirmed] F27). Invalidation: `terminal.updated`, `settings.updated`. |

### C.14 Meta and `minClientVersion`

`GET /meta` · auth `none` → `200 { "minClientVersion": "2026.12.1", "serverRelease": "pos-api@2026.12.05-1", "serverTime": "…" }` from env `MIN_CLIENT_VERSION` and `RELEASE`. The POS FE compares its own version and shows "Update available · reload" when older ([13 §10](13_API_CONTRACT_STRATEGY.md#10-contract-change-process-and-compatibility)). Raise `MIN_CLIENT_VERSION` only when a deployed contract change is not backward-compatible with the previous bundle.

---

## D. API contracts

All paths are relative to `/api/pos/v1`. Conventions from [13 §3](13_API_CONTRACT_STRATEGY.md#3-http-conventions): camelCase JSON, integer paise (`…Paise`), integer milli-units (`…Milli`), ISO-8601 UTC instants (`…At`), business dates `YYYY-MM-DD`, 10-digit mobiles, lowercase snake enums, `X-Request-Id` on every request and response, `X-VP-Client: pos-web@<version>` required on mutating requests, `Cache-Control: no-store` except the ETag'd catalogue. Auth levels: **none**; **device** = valid `vp_pos_device`; **session** = valid `vp_pos_device` + valid `vp_pos_sid` bound to it ([B.7](#b7-device-authentication-and-the-session-validator)).

### D.1 Endpoint summary

| # | Method | Path | Auth | Idempotency | Purpose | Spec |
|---|---|---|---|---|---|---|
| 1 | POST | `/device/pairing` | none | exempt (single-use code) | Pair this browser with a terminal | [C.1](#c1-device-pairing) |
| 2 | GET | `/device` | device | — | Counter configuration (printer width, shop, UPI id) | [C.13](#c13-counter-configuration-counter-devices) |
| 3 | POST | `/device/heartbeat` | device (+ optional session) | exempt (idempotent) | Liveness every 20 s; returns session state | [B.9](#b9-heartbeat-and-offline-sweeper) |
| 4 | GET | `/session/options` | device | — | Terminals + active cashiers for sign-in | [C.2](#c2-list-sign-in-options) |
| 5 | POST | `/session` | device | exempt (credential-issuing) | Cashier sign-in | [C.3](#c3-cashier-sign-in) |
| 6 | GET | `/session` | session | — | Current session (restore on reload) + edit policy | [C.12](#c12-my-day-summary-cashier-menu) |
| 7 | GET | `/session/summary` | session | — | "My bills today", "My sales", next-bill preview | [C.12](#c12-my-day-summary-cashier-menu) |
| 8 | DELETE | `/session` | session-optional | exempt (idempotent) | Sign out | [C.4](#c4-sign-out) |
| 9 | GET | `/catalog` | session | — (ETag) | Categories + products + stock | [C.5](#c5-catalogue-fetch) |
| 10 | GET | `/customers/lookup` | session | — | Up to 3 customers matching mobile digits | [C.6](#c6-customer-lookup-by-mobile) |
| 11 | POST | `/sales` | session | body `txn` | Complete a sale | [C.7](#c7-complete-sale) |
| 12 | GET | `/bills` | session | — | Bill history (scopes, search, keyset) | [C.9](#c9-bill-history-list-and-bill-detail) |
| 13 | GET | `/bills/{billNo}` | session | — | Bill detail with edit history | [C.9](#c9-bill-history-list-and-bill-detail) |
| 14 | POST | `/bills/{billNo}/customer` | session | `Idempotency-Key` | Attach mobile to a past bill (dormant in v1) | [C.8](#c8-set-customer-on-a-past-bill) |
| 15 | POST | `/bills/{billNo}/reprints` | session | `Idempotency-Key` | Reprint (DUPLICATE) + audit | [C.10](#c10-reprint) |
| 16 | POST | `/bills/{billNo}/edits` | session | `Idempotency-Key` + body `expectRev` | Edit / refund / collect / void | [C.11](#c11-bill-edit--refund--collect--void) |
| 17 | GET | `/events/stream` | device | — (`Last-Event-ID`) | SSE invalidation stream | [B.10](#b10-sse-stream) |
| 18 | GET | `/meta` | none | — | `minClientVersion`, release, server time | [C.14](#c14-meta-and-minclientversion) |
| 19 | GET | `/sales/{txn}` | session | — | Resolve an unknown sale outcome after a lost response: own terminal's `txn` only → `200 BillDetail` or `404 NOT_FOUND` (additive, from 05 Appendix Z-9) | [D.2 #19](#19-get-salestxn) |
| — | GET | `/healthz`, `/readyz` (no prefix) | none (internal) | — | Liveness / DB readiness | [G](#g-infrastructure) |

Each row is one exported descriptor object in `@vp/pos-contracts` (`device.ts`, `session.ts`, `catalog.ts`, `customers.ts`, `sales.ts`, `bills.ts`, `edits.ts`, `meta.ts`) with `method`, `path`, `request`, `response` (per status), `errors`, `auth`, `idempotency` ([13 §2.2](13_API_CONTRACT_STRATEGY.md#22-what-a-contract-file-contains)).

### D.2 Endpoint details

Shared DTOs (Zod in `@vp/pos-contracts/src/bills.ts`):

```ts
const CashierRef = z.object({ code: z.string(), name: z.string(), shortName: z.string() });   // receipt "Cashier Ramesh CSH-001", history titles
const TerminalRef = z.object({ code: z.string(), name: z.string() });                          // "POS-01" / "Counter 1"

export const BillLine = z.object({
  lineNo: z.number().int(), productId: z.number().int(), name: z.string(), nameHi: z.string().nullable(), // snapshots at sale time → "Tomato (Tamatar)"
  unit: Unit,
  unitPricePaise: Paise, qtyMilli: QtyMilli, amountPaise: Paise,
  entryMode: z.enum(['scale', 'typed_weight', 'typed_amount', 'count']),
});

export const BillEditEntry = z.object({
  toRev: z.number().int(), createdAt: z.string().datetime(),
  editedBy: CashierRef, terminal: TerminalRef,
  reason: z.enum(['Customer changed mind', 'Wrong quantity', 'Wrong item billed', 'Damaged / not fresh']),
  fromTotalPaise: Paise, toTotalPaise: Paise, deltaPaise: z.number().int(),
  changes: z.array(z.object({ productId: z.number().int(), name: z.string(), unit: Unit, changeMilli: z.number().int() })),
  settlementMode: z.enum(['cash', 'upi', 'credit']).nullable(),
  creditNoteNo: CreditNoteNo.nullable(),
  approvalReason: z.enum(['billed_by_other', 'void', 'refund_above_limit']).nullable(),
  approvedByName: z.string().nullable(),
});

export const BillDetail = z.object({
  billNo: BillNo, status: z.enum(['completed', 'edited', 'voided']), rev: z.number().int(),
  businessDate: BusinessDate, createdAt: z.string().datetime(), editedAt: z.string().datetime().nullable(),
  terminal: TerminalRef, cashier: CashierRef,
  customer: z.object({ name: z.string(), mobile: MobileNumber.nullable() }),
  lines: z.array(BillLine), itemCount: z.number().int(),
  subtotalPaise: Paise, roundOffPaise: z.number().int(), totalPaise: Paise,
  originalTotalPaise: Paise.nullable(),
  payments: z.object({
    net: z.array(z.object({ mode: z.enum(['cash', 'upi', 'credit']), amountPaise: z.number().int() })), // may be negative
    movements: z.array(z.object({ rev: z.number().int(), direction: z.enum(['sale', 'refund', 'collect']),
      mode: z.enum(['cash', 'upi', 'credit']), amountPaise: Paise, businessDate: BusinessDate, createdAt: z.string().datetime() })),
    cashTenderedPaise: Paise.nullable(), changePaise: Paise.nullable(),
  }),
  hasCredit: z.boolean(),
  edits: z.array(BillEditEntry),          // newest first
});
```

#### 1. `POST /device/pairing`
| | |
|---|---|
| Request body | `{ pairingCode: string (1–20 raw; normalised to 8 chars) }` |
| 201 | `{ terminal: { code, name, location, printerWidthMm: 58\|80 } }` + `Set-Cookie: vp_pos_device` |
| Errors | `400 VALIDATION_FAILED`, `422 PAIRING_CODE_INVALID`, `429 RATE_LIMITED` |

#### 2. `GET /device`
| | |
|---|---|
| 200 | `{ terminal: { code, name, location, printerWidthMm }, shop: { name, phone, address, upiId, gstMode: 'none'\|'regular', gstin: string\|null }, device: { id, pairedAt } }` — `shop.address` may contain `
` line breaks, which clients preserve (receipt prints the address on two lines) |
| Errors | `401 DEVICE_NOT_PAIRED` |

#### 3. `POST /device/heartbeat`
| | |
|---|---|
| Request body | `{ appVersion: string (semver-like, ≤ 32) }` |
| 200 | `{ serverTime, minClientVersion, session: { state: 'none'\|'active'\|'ended', reason?: EndedReason, message?: string } }` |
| Errors | `401 DEVICE_NOT_PAIRED` |
| Notes | Never returns `401 SESSION_ENDED` — the state is reported in the body. |

#### 4. `GET /session/options`
| | |
|---|---|
| 200 | `{ pairedTerminalCode, terminals: [{ code, name, location, status: 'free'\|'in_use'\|'locked', inUseBy: { cashierCode, shortName }\|null, assignedCashierCode: string\|null, selectable: boolean }], cashiers: [{ code, name, shortName, role: 'cashier'\|'manager' }] }` |
| Errors | `401 DEVICE_NOT_PAIRED` |

#### 5. `POST /session`
| | |
|---|---|
| Request body | `{ terminalCode?: string ≤ 10, cashierCode?: string ≤ 10, pin?: string ≤ 8 }` (ordered checks in C.3) |
| 201 | `{ session: { id, startedAt }, terminal: { code, name, location }, cashier: { code, name, shortName, role } }` + `Set-Cookie: vp_pos_sid` |
| Errors | `400 VALIDATION_FAILED` ("Pick a counter" / "Pick your name" / "Enter your 4-digit PIN"), `403 TERMINAL_NOT_PAIRED`, `409 TERMINAL_ASSIGNED_TO_OTHER`, `422 WRONG_PIN`, `423 TERMINAL_LOCKED`, `423 LOCKED` (`details.until`), `429 RATE_LIMITED`, `503 BUSY_RETRY` |

#### 6. `GET /session`
| | |
|---|---|
| 200 | `{ session, terminal, cashier, edit: { limitPaise, approverNames: string[] } }` |
| Errors | `401 UNAUTHENTICATED`, `401 SESSION_ENDED` (`details.reason`), `401 DEVICE_NOT_PAIRED` |

#### 7. `GET /session/summary`
| | |
|---|---|
| 200 | `{ session, terminal, cashier, billsToday: int, salesTodayPaise, nextBillNoPreview: BillNo }` |
| Errors | as #6 |

#### 8. `DELETE /session`
| | |
|---|---|
| 204 | `vp_pos_sid` cleared |
| Errors | `401 DEVICE_NOT_PAIRED` |

#### 9. `GET /catalog`
| | |
|---|---|
| Request headers | `If-None-Match` (optional) |
| 200 | `{ serverTime, categories: [{ id, name, icon, sortOrder }], products: [{ id, name, nameHi, nameDev, categoryId, unit: 'kg'\|'g'\|'piece'\|'bunch'\|'dozen'\|'packet', pricePaise, trackStock, available, favourite, icon\|null, priceChangedAt\|null, onHandMilli\|null, out }] }` + `ETag` |
| 304 | ETag matched |
| Errors | session errors (#6) |

#### 10. `GET /customers/lookup`
| | |
|---|---|
| Query | `digits` — `^\d{4,10}$` |
| 200 | `{ items: [{ id, mobile, name, nameIsPlaceholder, udhaarDuePaise, exact }] }` (≤ 3) |
| Errors | `400 VALIDATION_FAILED`, `429 RATE_LIMITED`, session errors |

#### 11. `POST /sales`
| | |
|---|---|
| Request body | `{ txn, lines: [{ productId, qtyMilli, unitPricePaise, entryMode }] (1–100), payment: { mode: 'cash', cashTenderedPaise } \| { mode: 'upi' } \| { mode: 'split', cashPaise }, expectedTotalPaise, customer: { mobile, name? }, delivery: 'print' }` |
| 201 / 200 | `BillDetail & { replayed: boolean, nextBillNoPreview }` + `Location: /api/pos/v1/bills/{billNo}` (200 = replayed `txn`) |
| Errors | `400 VALIDATION_FAILED`, `401 SESSION_ENDED`, `409 PRICE_CHANGED` (`details.productId`, `currentPricePaise`), `409 IDEMPOTENCY_KEY_REUSED`, `422 PRODUCT_UNAVAILABLE` (`details.productId`), `422 PAYMENT_MISMATCH` (`details.totalPaise`), `422 BILL_TOTAL_ZERO`, `503 BUSY_RETRY` |

#### 12. `GET /bills`
| | |
|---|---|
| Query | `scope=mine\|counter\|all` (default `mine`), `q?` (1–60), `status?` (repeatable), `from?`, `to?` (business dates), `limit?` (1–200, default 50), `cursor?` |
| 200 | `{ items: [{ billNo, status, rev, createdAt, businessDate, cashier: { code, shortName }, terminal: { code, name }, customerName, customerMobile\|null, itemCount, paymentModes: ('cash'\|'upi'\|'credit')[], totalPaise }], nextCursor: string\|null, summary: { count, totalPaise }, scopeCounts: { mine, counter, all } }` |
| Errors | `400 VALIDATION_FAILED` (bad cursor, `from > to`), session errors |

#### 13. `GET /bills/{billNo}`
| | |
|---|---|
| Params | `billNo` — `^VP-C-\d{4}-\d{6}$` |
| 200 | `BillDetail` |
| Errors | `400`, `404 NOT_FOUND` "Bill not found", session errors |

#### 14. `POST /bills/{billNo}/customer`
| | |
|---|---|
| Headers | `Idempotency-Key: <uuid>` (required) |
| Request body | `{ mobile, name? }` |
| 200 | `BillDetail` |
| Errors | `400`, `404`, `409 BILL_HAS_CUSTOMER`, `409 IDEMPOTENCY_KEY_REUSED`, session errors |

#### 15. `POST /bills/{billNo}/reprints`
| | |
|---|---|
| Headers | `Idempotency-Key` (required) |
| Request body | `{}` |
| 201 | `{ bill: BillDetail, duplicate: true, reprintedAt }` |
| Errors | `404`, `409 IDEMPOTENCY_KEY_REUSED`, session errors |

#### 16. `POST /bills/{billNo}/edits`
| | |
|---|---|
| Headers | `Idempotency-Key` (required) |
| Request body | `{ expectRev, lines: [{ lineNo, qtyMilli ≥ 0 }] (1–100), reason: 'customer_changed_mind'\|'wrong_quantity'\|'wrong_item_billed'\|'damaged_not_fresh', settlementMode?: 'cash'\|'upi'\|'credit', approvalPin?: '^\d{4}$' }` |
| 201 / 200 | `{ edit: { toRev, deltaPaise, settlementMode, creditNoteNo, status, approvedByName, approvalReason }, receiptMark: 'REVISED'\|'VOIDED', bill: BillDetail }` (200 = replay) |
| Errors | `400`, `401 SESSION_ENDED`, `404 NOT_FOUND`, `409 BILL_ALREADY_VOIDED`, `409 BILL_REVISION_CONFLICT` (`details.bill`), `409 IDEMPOTENCY_KEY_REUSED`, `422 EDIT_NO_CHANGE`, `422 EDIT_ADDS_ITEM`, `422 SETTLEMENT_MODE_REQUIRED`, `422 SETTLEMENT_MODE_NOT_ALLOWED`, `422 APPROVAL_REQUIRED` (`details.reason`, `reasonText`, `approverNames`), `422 APPROVAL_PIN_INVALID`, `423 LOCKED`, `503 BUSY_RETRY` |

#### 17. `GET /events/stream`
| | |
|---|---|
| Headers | `Last-Event-ID` (optional) |
| 200 | `text/event-stream` per [B.10](#b10-sse-stream) |
| Errors | `401 DEVICE_NOT_PAIRED` (before the stream opens) |

#### 18. `GET /meta`
| | |
|---|---|
| 200 | `{ minClientVersion, serverRelease, serverTime }` |

#### 19. `GET /sales/{txn}`
| | |
|---|---|
| Auth | session; the `txn` must start with the session terminal's code (`POS-NN-`) |
| 200 | `BillDetail` of the bill created with that `txn` |
| Errors | `404 NOT_FOUND` (no bill with that `txn` on this terminal — the sale did not commit), `401 SESSION_ENDED` |
| Use | POS FE calls it when a `POST /sales` response was lost and the cart has since changed, instead of relying on resubmitting an identical cart ([05](05_POS_FRONTEND_SPEC.md) PF-OQ-10). Reads `sales.bills` by the unique `txn` index. |

### D.3 Error code catalogue (POS API)

Generic codes from [13 §5.1](13_API_CONTRACT_STRATEGY.md#51-generic-codes) are used as defined (`VALIDATION_FAILED`, `UNAUTHENTICATED`, `SESSION_ENDED`, `DEVICE_NOT_PAIRED`, `FORBIDDEN`, `NOT_FOUND`, `RATE_LIMITED`, `LOCKED`, `INTERNAL`). POS business codes (registry additions marked ➕ — Appendix Z-6):

| Code | HTTP | Message | Tag |
|---|---|---|---|
| `TERMINAL_LOCKED` | 423 | "This counter is locked by the owner" | [Confirmed] |
| `WRONG_PIN` | 422 | "Wrong PIN. Try again." | [Confirmed] |
| `LOCKED` (PIN lockout) | 423 | "Too many tries. Wait 5 minutes or ask the manager." | [Decision 02 §6.2] |
| ➕ `TERMINAL_NOT_PAIRED` | 403 | "This device is paired with {terminal name}." | [Decision] |
| ➕ `TERMINAL_ASSIGNED_TO_OTHER` | 409 | "This counter is assigned to {short}. Ask the manager." | [Decision] PB-OQ-3 |
| ➕ `PAIRING_CODE_INVALID` | 422 | "This code is wrong or has expired. Ask for a new code." | [Decision] |
| `PRICE_CHANGED` | 409 | "Price of {name} changed. Check the bill." | 13 |
| `PRODUCT_UNAVAILABLE` | 422 | "{name} is out of stock" | 13 |
| `PAYMENT_MISMATCH` | 422 | "Payment doesn't match the total." | 13 |
| ➕ `BILL_TOTAL_ZERO` | 422 | "Bill total is ₹0. Add an item or remove this one." | [Decision] PB-OQ-6 |
| ➕ `IDEMPOTENCY_KEY_REUSED` | 409 | "This request was already used for something else. Try again." | 13 §6 (code named, not registered) |
| `BILL_REVISION_CONFLICT` | 409 | "This bill changed on another counter. Showing the latest." | [Confirmed] |
| `BILL_ALREADY_VOIDED` | 409 | "Voided · cannot edit" | [Confirmed] |
| ➕ `EDIT_NO_CHANGE` | 422 | "No changes yet" | [Confirmed label] |
| ➕ `EDIT_ADDS_ITEM` | 422 | "New items can't be added to a saved bill." | [Decision] OD-41 |
| ➕ `SETTLEMENT_MODE_REQUIRED` | 422 | "Pick Refund by or Collect by." | [Decision] |
| ➕ `SETTLEMENT_MODE_NOT_ALLOWED` | 422 | "Udhaar is only for bills that used udhaar." | [Decision] OD-07 |
| `APPROVAL_REQUIRED` | 422 | "{reason}. Ask a manager." | 13 (reason texts [Confirmed]) |
| `APPROVAL_PIN_INVALID` | 422 | "Wrong PIN" | [Confirmed L319] |
| ➕ `BILL_HAS_CUSTOMER` | 409 | "This bill already has a customer number." | [Decision] PB-OQ-7 |
| ➕ `BUSY_RETRY` | 503 | "Something went wrong. Try again." | [Decision] (02 §8.2 5xx copy) |

### D.4 Pagination, filtering and idempotency summary

| Topic | POS API rule |
|---|---|
| Pagination | Only `GET /bills` (keyset, `created_at DESC, id DESC`, cursor `{k: [createdAt, id]}` via `@vp/api-core/pagination`). Catalogue, options, lookup are bounded lists. |
| Filtering | `GET /bills`: `scope`, `q`, `status`, `from`, `to`. No sort parameter (fixed newest first) — any `sort` → `400`. |
| `txn` | `POST /sales` only. Replay → `200` with the original bill. Retries must reuse the same `txn`. |
| `Idempotency-Key` | Required on #14, #15, #16 (uuid v4, one per user action, reused across automatic retries). Stored in `sales.idempotency_keys` (scope = route id, actor = cashier id) for 48 h with a SHA-256 request hash; same key + same body → stored response; same key + different body → `409 IDEMPOTENCY_KEY_REUSED`; concurrent duplicate while the first is in flight → the plugin's in-progress answer (`409 IDEMPOTENCY_KEY_REUSED` with `details.inProgress = true`; client retries after 1 s). 5xx responses are not stored. |
| Exempt mutations | #1, #3, #5, #8 (Appendix Z-7). |
| `expectRev` | #16 only. |

---

## E. PostgreSQL usage

### E.1 Tables owned

All tables of schema `sales` as defined in [14 §4.7](14_DATABASE_ARCHITECTURE.md#47-sales-owned-by-pos-backend) — this spec does **not** redefine them. Proposed additions (Appendix Z): `sales.terminal_devices.offline_since` (Z-2), `sales.pin_failures` (Z-3), indexes (Z-10).

| Table | Written by (module) | Mutability |
|---|---|---|
| `sales.terminal_devices` | device, heartbeat | insert; update `last_seen_at`, `app_version`, `revoked_at`, (`offline_since`) |
| `sales.terminal_sessions` | session (+ ender, validator) | insert; update `ended_at`, `ended_reason`, `last_seen_at` |
| `sales.bills` | sales, edits, bills (set customer) | insert; update `rev`, `status`, `subtotal_paise`, `round_off_paise`, `total_paise`, `edited_at` (edits); `customer_*` once (C.8) |
| `sales.bill_lines` | sales, edits | insert; update `valid_to_rev` only |
| `sales.bill_payments`, `sales.bill_edits`, `sales.bill_edit_lines`, `sales.credit_notes` | sales, edits | append-only |
| `sales.idempotency_keys` | idempotency plugin, cleanup job | insert, update (status/response), delete (> 48 h) |

### E.2 Admin-owned objects used

Exact columns: see [Consumes](#consumes-admin-owned-objects-exact-columns-read). Additional rules:

- `catalog.products` is read **without locks**; price drift during a sale is covered by the F5 tolerance, availability drift by re-reading inside the request (a product made OUT a millisecond after the check is still sold — acceptable, same as the prototype's "price read when the line is created").
- `inventory.stock_levels` rows are locked only by the conditional `UPDATE` (row lock until commit), always in ascending `product_id`.
- `staff.terminals` and `staff.cashiers` are **never locked** by POS: `SELECT … FOR SHARE/UPDATE` requires UPDATE privilege, which `vp_pos_app` does not have on them (Appendix Z-18). Races with Admin control changes are closed by re-reads, the state-based session ender and the per-request validator.
- `platform.number_series` rows `VP-C` / `VP-R` are locked `FOR UPDATE` only inside the committing transaction (F10).

### E.3 Views POS provides to Admin (contract)

Created and owned by `*_sales_*` migrations; `GRANT SELECT … TO vp_admin_app, vp_readonly`. Column names and meanings are a contract ([13 §8](13_API_CONTRACT_STRATEGY.md#8-database-views-as-contracts)) — changes follow the expand/contract process.

```sql
-- Current lines of every bill (13 §8 columns)
CREATE VIEW sales.bill_current_lines AS
SELECT l.bill_id, l.line_no, l.product_id, l.product_name_snapshot, l.product_name_hi_snapshot, l.unit_snapshot,
       l.unit_price_paise, l.qty_milli, l.amount_paise
  FROM sales.bill_lines l
 WHERE l.valid_to_rev IS NULL;

-- Money by business date, terminal and mode (Dashboard, Payments & day close, Reports)
CREATE VIEW sales.daily_mode_totals AS
WITH m AS (
  SELECT p.business_date,
         CASE WHEN p.direction = 'sale' THEN b.terminal_id ELSE e.terminal_id END AS terminal_id,
         p.mode, p.direction, p.amount_paise, p.bill_id, b.status
    FROM sales.bill_payments p
    JOIN sales.bills b ON b.id = p.bill_id
    LEFT JOIN sales.bill_edits e ON e.bill_id = p.bill_id AND e.to_rev = p.rev AND p.direction <> 'sale'
), s AS (
  SELECT business_date, terminal_id, mode,
         COALESCE(SUM(amount_paise) FILTER (WHERE direction = 'sale'),    0)::bigint AS sale_paise,
         COALESCE(SUM(amount_paise) FILTER (WHERE direction = 'refund'),  0)::bigint AS refund_paise,
         COALESCE(SUM(amount_paise) FILTER (WHERE direction = 'collect'), 0)::bigint AS collect_paise,
         COUNT(DISTINCT bill_id) FILTER (WHERE direction = 'sale' AND status <> 'voided')::int AS bill_count,
         COUNT(DISTINCT bill_id) FILTER (WHERE direction = 'sale' AND status =  'voided')::int AS void_count
    FROM m GROUP BY business_date, terminal_id, mode
)
SELECT business_date, terminal_id, mode, sale_paise, refund_paise, collect_paise,
       (sale_paise + collect_paise - refund_paise)::bigint AS net_paise, bill_count, void_count
  FROM s;
```

Semantics (K7):
- `sale_paise` is attributed to the **bill's** business date and terminal; `refund_paise` / `collect_paise` to the **edit's** business date (`bill_payments.business_date`) and the **editing** terminal (`bill_edits.terminal_id`) — the drawer that actually paid out or took the money. This makes day close correct when an old bill is refunded today (F8, [Confirmed gap] G8).
- `net_paise` per mode = prototype `pays` netting (Σ sale + collect − refund).
- `bill_count` / `void_count` count bills **having a sale payment in that mode**; a Cash + UPI bill counts once under `cash` and once under `upi`. **Do not sum `bill_count` across modes** — distinct bill counts come from `sales.bills` (`business_date`, `terminal_id`, `status` are contract columns). Voided bills are excluded from `bill_count` (prototype `sales.bills − 1` on void).

```sql
-- Live terminals card (Admin Cashiers & POS)
CREATE VIEW sales.terminal_live_status AS
SELECT t.id                                     AS terminal_id,
       s.cashier_id,
       s.started_at                             AS session_started_at,
       d.last_seen_at                           AS device_last_seen_at,
       COALESCE(d.last_seen_at > now() - interval '60 seconds', false) AS is_online,
       COALESCE(bt.bills_today, 0)::int         AS bills_today,
       COALESCE(bt.sales_today_paise, 0)::bigint AS sales_today_paise,
       lb.last_bill_at
  FROM staff.terminals t
  LEFT JOIN sales.terminal_sessions s ON s.terminal_id = t.id AND s.ended_at IS NULL
  LEFT JOIN LATERAL (
        SELECT max(dv.last_seen_at) AS last_seen_at
          FROM sales.terminal_devices dv
         WHERE dv.terminal_id = t.id AND dv.revoked_at IS NULL
           AND dv.device_epoch_at_pairing = t.device_epoch) d ON true
  LEFT JOIN LATERAL (
        SELECT count(*) FILTER (WHERE b.status <> 'voided')             AS bills_today,
               sum(b.total_paise) FILTER (WHERE b.status <> 'voided')   AS sales_today_paise
          FROM sales.bills b
         WHERE b.terminal_id = t.id
           AND b.business_date = (now() AT TIME ZONE 'Asia/Kolkata')::date) bt ON true
  LEFT JOIN LATERAL (
        SELECT max(b.created_at) AS last_bill_at FROM sales.bills b WHERE b.terminal_id = t.id) lb ON true;
```

- `cashier_id` / `session_started_at` come from the open session — so after Admin "Lock" the card no longer shows the old cashier as "Billing" (fixes the [Confirmed] stale-cashier artefact of A12). Admin derives "Billing / Idle / Offline / Locked" from `terminals.locked`, `is_online` and `cashier_id`.
- "Today" = business date in Asia/Kolkata with midnight cutoff (OD-10); if OD-10 changes, this expression and `@vp/domain businessDate` change together.

### E.4 Indexes relied on

| Index | Source | Used by |
|---|---|---|
| `terminal_sessions(token_hash)` UNIQUE, `terminal_devices(token_hash)` UNIQUE | 14 | Validator (one query) |
| `terminal_sessions(terminal_id) WHERE ended_at IS NULL`, `(cashier_id) WHERE ended_at IS NULL` (partial UNIQUE) | 14 | Sign-in invariant, options, live status |
| `bills(txn)` UNIQUE, `bills(bill_no)` UNIQUE | 14 | Replay, detail |
| `bills(business_date, cashier_id)`, `(business_date, terminal_id)`, `(created_at DESC)` | 14 | Summary, live status, history |
| `bill_lines(bill_id) WHERE valid_to_rev IS NULL` | 14 | Current lines |
| `bill_payments(business_date, mode)` | 14 | `daily_mode_totals` by date |
| `bill_edits(bill_id, idempotency_key)` UNIQUE | 14 | Edit replay |
| `customers(mobile)` UNIQUE | 14 | Upsert |
| `price_history(product_id, created_at DESC)` | 14 | F5 check |
| Defined in 14 §4.7 (pg_trgm GIN later): `bills(cashier_id, created_at DESC, id DESC)`, `bills(terminal_id, created_at DESC, id DESC)`, `bill_payments(bill_id)`, `bill_edits(bill_id)`, UNIQUE `bill_lines(bill_id, line_no) WHERE valid_to_rev IS NULL`, `pg_trgm` GIN on `bills.bill_no`, `bills.customer_name_snapshot`, `bill_lines.product_name_snapshot` | Appendix Z-10 | History scopes and search at > 100k bills; edit line identity |

### E.5 Migrations and conventions

- File names `YYYYMMDDHHmm_sales_<desc>.ts` in `packages/database/migrations/` ([14 §7](14_DATABASE_ARCHITECTURE.md#7-migrations)); raw SQL via `sql\`\``; grants for every new table/view in the same migration; CODEOWNERS = POS Backend + tech lead.
- **Constraint names are fixed** (B.6 maps on them): `bills_txn_key`, `bills_bill_no_key`, `terminal_sessions_one_open_per_terminal`, `terminal_sessions_one_open_per_cashier`, `bill_edits_bill_idempotency_key`, `credit_notes_cn_no_key`, `check_sale_payments` (constraint trigger).
- Initial migration set (in order): `…_sales_tables` (14 §4.7 DDL + checks + partial uniques), `…_sales_triggers` (`check_sale_payments`, `touch_updated_at` where applicable), `…_sales_views` (E.3), `…_sales_grants` (14 §2.3 incl. `vp_admin_app` SELECT, `vp_readonly` exclusions for `terminal_sessions`/`terminal_devices`).
- Changes touching `inventory` or `customers` (e.g. the proposed customers trigram index) are Admin-owned migrations requiring both teams' approval.
- Expand → migrate → contract; views are replaced with `CREATE OR REPLACE VIEW` only when columns are appended (never renamed/removed in the same release).
- After migrating: `pnpm db:codegen`; commit `packages/database/src/generated/db.ts`.

### E.6 Transactions

| Operation | Isolation | Locks (in order) | Spec |
|---|---|---|---|
| Pairing | READ COMMITTED | pairing code `FOR UPDATE` (column-level UPDATE grant makes this legal) → device rows (UPDATE) → insert | C.1 |
| Sign-in | READ COMMITTED | session rows (UPDATE) → insert → final terminal re-read; retry on 23505 | C.3 |
| Sign-out / session close | READ COMMITTED | session row (UPDATE … WHERE ended_at IS NULL) | C.4, B.8 |
| Complete sale | READ COMMITTED | own session `FOR SHARE` → `VP-C` series `FOR UPDATE` → stock rows asc → customer row → inserts | C.7 |
| Edit / void | READ COMMITTED | own session `FOR SHARE` → `VP-R` series (if refund) → bill `FOR UPDATE` → stock rows asc → (customer if credit) | C.11 |
| Set customer | READ COMMITTED | bill `FOR UPDATE` → customer row | C.8 |

Every transaction: `db.transaction().execute(async (trx) => …)`; repositories take `trx`; no awaits on anything but the database inside; `withTxnRetry` retries once on `40P01`.

### E.7 Data integrity

| Invariant | Enforced by |
|---|---|
| Σ sale payments = bill total at creation (F6) | Service + deferred constraint trigger `check_sale_payments` |
| One open session per terminal / per cashier | Partial UNIQUE indexes |
| No duplicate sale | `bills.txn` UNIQUE + re-probe under series lock |
| Gapless, unique bill / credit-note numbers | Series row lock inside the committing transaction |
| Edit approval recorded iff required | CHECK on `bill_edits` (14) + service |
| Credit note iff `delta < 0` | Service; `credit_notes.edit_id` UNIQUE |
| Stock movement types limited to sale / bill_edit | RLS policy `pos_insert_sale_types` |
| POS writes only its columns | Column-level grants; `grants.test.ts` |
| Line version continuity | `valid_to_rev` closed exactly when a new version or removal is written; UNIQUE `(bill_id, line_no) WHERE valid_to_rev IS NULL` (14 §4.7) |
| Money and quantity are integers | `bigint` columns; Zod `int()` |

### E.8 Query optimisation

- **Catalogue**: ETag precheck (one aggregate query) → `304` for unchanged catalogue; full payload only on change (gzip at nginx).
- **Bill history**: keyset pagination on `(created_at, id)`; `summary` and `scopeCounts` computed with a single aggregate query per request (`count(*) FILTER (…)` for the three scopes); search via `ILIKE` with trigram indexes once volume warrants (Z-10). Expected volume ≤ 500 bills/day (14 §9).
- **Validator**: single query over two unique indexes; < 1 ms.
- **Pool**: max 10 connections + 1 dedicated LISTEN client (14 §9). Long-lived SSE streams hold **no** DB connection — replay queries borrow from the pool briefly.
- `log_min_duration_statement = 500ms` and `pg_stat_statements` reviewed after the first week of production.

---

## F. Security and reliability

### F.1 Device token and cashier session cookies

| Cookie | Attributes | Server-side record | Revocation |
|---|---|---|---|
| `vp_pos_device` | `HttpOnly; Secure; SameSite=Strict; Path=/api/pos; Max-Age=34560000` (400 days) | `sales.terminal_devices.token_hash` (HMAC-SHA256 with `SESSION_PEPPER`) | Admin "Unpair device" (`device_epoch + 1`), re-pairing the terminal (PB-OQ-1) |
| `vp_pos_sid` | `HttpOnly; Secure; SameSite=Strict; Path=/api/pos` (browser-session cookie) | `sales.terminal_sessions.token_hash`; bound to `device_id` | Sign-out, takeover, sign-in elsewhere, lock, Admin sign-out, cashier disabled, reassignment, device revoked |

- Tokens: 32 random bytes, base64url; compared only via the hash lookup (no timing-sensitive string compare in JS).
- `SESSION_PEPPER` rotation invalidates all devices and sessions (counters must re-pair) — documented in the runbook; not done routinely.
- CSRF: same-origin (`pos.<domain>`), `SameSite=Strict`, and `X-VP-Client` required on every mutating request (B.2 #4). `EventSource` cannot set headers, which is why GET routes (incl. SSE) do not require it.
- Rate limits (`@fastify/rate-limit`, in-memory store — single instance): `pairing` 10 / 15 min / IP; `signIn` 30 / min / device; `lookup` 120 / min / session; global 600 / min / device. Exceeded → `429 RATE_LIMITED` with `Retry-After`.
- Unpaired browsers can reach only `POST /device/pairing`, `GET /meta` and health routes.

### F.2 PIN verification and lockout

- Sign-in PINs are verified with `argon2.verify(pin_hash, pin)` **outside** any transaction; hashes are produced by Admin (K4). POS never stores, logs, returns or compares plaintext PINs.
- Lockout [Decision 02 §6.2]: 5 wrong PINs for (cashier, terminal) within 10 minutes → locked for 5 minutes from the 5th failure; attempts during the lock are refused **without** verifying (no oracle). Counted from `sales.pin_failures` (Appendix Z-3), so a restart does not reset it. A successful sign-in clears the count.
- A locked terminal or a terminal assigned to someone else is refused **before** the PIN is checked (C.3 #3, #6), so these refusals never consume attempts.
- Reset PIN (Admin) changes `pin_hash` and `credential_version`; the next sign-in uses the new PIN; the running session continues (OD-08 default).

### F.3 Approval PIN verification

- Verified server-side inside `POST /bills/{no}/edits` only when `needsApproval` returns a reason (C.11) — never trusted from the client.
- Candidates: the **actor's own** hash (match ⇒ reject), then active `manager` cashiers, then `store_settings.owner_approval_pin_hash`. Disabled managers never approve ([Confirmed] A9 effect on approvals).
- Lockout: 5 wrong approval PINs per terminal within 10 minutes → 5-minute block of approvals on that terminal (PB-OQ-8). Without it, a cashier could enumerate a 4-digit manager PIN in minutes.
- Stored: `approved_by_cashier_id` **or** `approved_by_owner = true`, plus `approver_name_snapshot` — fixes [Confirmed] B20 (approver stored only as display name).
- PIN uniqueness is Admin's responsibility (02 §6.4); POS's own-PIN check and manager-before-owner order are defence in depth for legacy data (G15).

### F.4 What never goes to logs or GlitchTip

| Data | Treatment |
|---|---|
| `pin`, `approvalPin`, `pairingCode` (body) | pino `redact` paths → `[REDACTED]`; GlitchTip `beforeSend` scrub (02 §13) |
| Cookies, `Set-Cookie`, tokens, token hashes | Redacted; never put in error `details` |
| Customer mobiles (`customer.mobile`, `mobile`, lookup `digits`) | Body paths redacted; URLs logged **without query string**; any string matching `\+?91[ -]?\d{5}[ -]?\d{5}` or 10 digits starting 6–9 in a log message is masked to `XXXXX XXXXX` by the logger serializer |
| Customer names | Not logged |
| PIN hashes | Never selected except in `pin-verifier`/`approval` call sites; never logged or returned |
| Actor identity | Logged as `cashierId`, `terminalCode`, `deviceId` only |

nginx access logs for `pos.<domain>` must use a log format without `$args` (G).

### F.5 Authorization on every request

| Rule | Where |
|---|---|
| Every route declares `config.auth`; contract test fails if missing | B.2 |
| Every session route re-validates the session (one query) — Admin controls take effect on the next request even without SSE | B.7 |
| Sales and edits re-check the session **inside** the transaction (`FOR SHARE`) | C.7, C.11 |
| Edits: approval rule re-run server-side with the bill's real `cashier_id`, real totals and the current `edit_limit_paise`; approver identity from a verified PIN only | C.11 |
| Bill visibility: every signed-in cashier may read all bills (OD-39 default) | C.9 |
| Sign-in only on the device's paired terminal (PB-OQ-2) | C.3 |
| Inputs: strict Zod schemas; body limit 64 KB; arrays capped at 100; string lengths capped; LIKE wildcards escaped; all SQL parameterised (Kysely / `sql` tag) — no string-built SQL | B.5, C.9 |

### F.6 Concurrency handling and the concurrency test suite

Mechanisms: series row lock (numbers), `txn` UNIQUE + re-probe (sales), bill row lock + `rev` (edits), partial unique indexes + retry (sessions), ascending product-id locking (stock), session row `FOR SHARE` (sale vs forced sign-out), `WHERE ended_at IS NULL` guards (session closers), advisory locks (jobs).

`test/concurrency/` — real PostgreSQL 17, separate pool connections per actor, `Promise.all` with a start barrier; each test asserts final DB state, not only HTTP codes:

| # | Scenario | Expected |
|---|---|---|
| CC-1 | **Last stock unit**: product tracked with `on_hand_milli = 1000`; two counters sell 1 unit each in parallel | Both `201`; 2 bills with consecutive numbers; 2 `sale` movements; `on_hand_milli = -1000`; `mismatch = true`, `mismatch_since` set once |
| CC-2 | **Double submit**: 10 parallel `POST /sales` with the same `txn` | Exactly 1 bill; exactly 1 set of movements and one customer `visits + 1`; one `201`, nine `200` with the same `billNo`; series advanced by 1 |
| CC-3 | **Concurrent edits** with the same `expectRev` on one bill from two counters | One `201`; one `409 BILL_REVISION_CONFLICT` whose `details.bill.rev = expectRev + 1`; stock and refund applied once; at most one credit note |
| CC-4 | **Same cashier, two counters**: simultaneous `POST /session` for one cashier on POS-01 and POS-02 | Both requests end `201` (retry path); exactly one open session for the cashier (the later commit); the other ended with `signed_in_elsewhere`; matching `session.ended` event |
| CC-5 | **Two cashiers, one counter**: simultaneous sign-ins on POS-01 | Exactly one open session on POS-01; the other ended `taken_over` |
| CC-6 | **Sale vs Admin lock**: sale in flight while a test transaction sets `terminals.locked = true` and the ender runs | Either the bill commits and the session ends after it, or the sale gets `401 SESSION_ENDED`; never a bill whose `created_at` is after its session's `ended_at` |
| CC-7 | **Numbering under load**: 3 terminals × 50 sales in parallel | Bill numbers 1…150 for the FY, no gaps, no duplicates |
| CC-8 | **Deadlock freedom**: sale on products {3, 7} and refund edit on products {7, 3} concurrently, repeated 100× | No `40P01` surfaced; stock totals consistent |
| CC-9 | **Edit idempotency**: same `Idempotency-Key` sent twice in parallel | One `bill_edits` row; second response is a replay (`200`) or in-progress `409`, then replay |
| CC-10 | **Session closers race**: validator lazy close + ender + safety sweep on the same invalid session | One `ended_at`; exactly one `terminal_session.changed` and one `session.ended` event |

### F.7 Transaction safety and idempotency (summary)

- One business operation = one transaction; outbox events inside it (no event without the change, no change without the event).
- Retry policy: the **client** retries `503`/network errors with the same `txn` / `Idempotency-Key`; the **server** retries internally only for `40P01` (once) and sign-in `SessionRace` (twice).
- Replays return the stored or re-read result with `200`; never re-execute side effects.
- Crash between COMMIT and response: sales replay via `txn`; edits replay via `bill_edits.idempotency_key`; reprint may audit twice (harmless); sign-in leaves an open session that the next sign-in takes over.

### F.8 Testing plan

| Layer | Tooling | Scope | Critical cases |
|---|---|---|---|
| Pure units | Vitest | `sale-builder`, `edit-calc`, `approval` (fake verifier), price-window evaluation, `session-reasons`, `activity-text`, cursor encode/decode, txn prefix check, ETag | Rounding at ±50 paise boundaries; typed-amount lines; split with 0 cash/0 UPI; edits: reduce, remove, increase, mixed, void, same-total qty change, opposite changes on two lines of one product; approval ordering (other cashier beats void beats limit; manager never); refund exactly = limit (no PIN) vs limit + 1 paisa (PIN) |
| Repository + API integration | Vitest + Fastify `inject()` + real PostgreSQL 17, **connected as `vp_pos_app`** (so grant/RLS violations fail tests) | Every endpoint: happy path + each listed error; response parses with the contract schema; emitted outbox payloads parse with `@vp/api-core/events` | Sign-in ordered messages; lockout window; takeover; forced sign-out per Admin control (simulate Admin by writing `staff.*` with the admin role + inserting the Admin event); sale replay; PRICE_CHANGED inside/outside the 30-min window; OUT product; edit conflict/void/credit note/approval; history search finds removed items |
| Concurrency | real PostgreSQL | CC-1 … CC-10 | — |
| Contract | `test/contract/routes.contract.test.ts` | Every `@vp/pos-contracts` descriptor registered with identical method/path/schemas; every route has `config.auth` | — |
| Views | SQL tests | `daily_mode_totals` and `terminal_live_status` on fixture data (split bills, cross-day refunds by another terminal, voids) | Values Admin depends on |
| E2E (owned by POS FE, 07 §11) | Playwright | sign-in, sale, bill edit, price change → POS, lock counter | Backend provides demo seed + stable fixtures |

Product edge cases the backend must cover (tests reference these ids):

| Id | Backend handling | Test |
|---|---|---|
| [B1](../pos/open-questions.md#b-technical) "₹ amount" not persisted | Server stores computed `qty_milli` and `amount_paise`; total is the server's (OD-34) | sale with `typed_amount` lines; response total = stored total |
| B2 overlay amount source | Sale response is the only source for success overlay/receipt | response contains totals, split, change |
| B3 idempotency scope | Retries reuse `txn`; replay `200` | CC-2, retry-after-503 test |
| B4 next bill preview | Number allocated at commit; preview in `/session/summary` | CC-7 |
| B8 2-decimal edit rounding | Milli precision end to end | edit 1235 → 1735 milli stays exact |
| B11 wrong forced-sign-out message | `signed_in_elsewhere` / `taken_over` → "Signed in on another counter" | CC-4 asserts reason + message |
| B12 `online` never false | Heartbeat + sweeper + `is_online` | sweeper test with fake clock |
| B13 plaintext PINs, no lockout | Argon2 verify, lockout | lockout tests |
| B14 no failure path | Typed errors, `503 BUSY_RETRY`, replay | lock-timeout simulation (hold series lock in a test transaction) |
| B15 void toast omits credit note | `creditNoteNo` returned for voids | void test |
| B16 hourly "1 PM" bucket | No counters; derived from `created_at` / business date | view tests |
| B18 zero-rupee bills | `BILL_TOTAL_ZERO` | sale with sub-total 40 paise |
| B20 approver as display name | `approved_by_cashier_id` / `approved_by_owner` + snapshot | approval tests |
| A5 per-edit limit | Two refunds of ₹300 on own bill need no PIN | edit test |
| A7 collect never needs PIN (own bill) | Rule order | edit test |
| A8 / OD-40 no time limit | Old bill editable | edit on a bill dated 40 days ago |
| A9 mobile mandatory | Zod | sale without mobile → 400 |
| A10 "Walk-in" with mobile | Snapshot rule | new customer without name |
| A14 / OD-41 no exchanges | `EDIT_ADDS_ITEM` | unknown `lineNo` |
| A16 day boundary | Business date (PB-OQ-4) | summary across midnight IST with fake clock |
| G6 Offline | Heartbeat | — |
| G8 day boundary for totals | Views by business date | — |
| G14 client-only enforcement | All rules server-side | approval bypass attempt: non-manager posts a void without PIN → `APPROVAL_REQUIRED` |
| G15 self-approval via owner PIN | Own-PIN check | fixture where a cashier's PIN equals the owner PIN → `APPROVAL_PIN_INVALID` |
| W11 concurrent edit | `BILL_REVISION_CONFLICT` | CC-3 |

Frontend-only items (B5, B6, B7, B9, B10, B17, B19, D-series) are out of this app's scope.

### F.9 Coverage targets

| Scope | Target (lines) |
|---|---|
| `modules/sales`, `modules/edits`, `modules/session` (incl. validator, ender, pin-guard) | **≥ 90 %** |
| `modules/stock`, `modules/numbering`, `modules/outbox` | ≥ 90 % |
| Whole `apps/pos-api` | ≥ 80 % |
| Every error code in D.3 | exercised by at least one test (asserted by a test that iterates the code list) |

---

## G. Infrastructure

| Item | v1 |
|---|---|
| Container | `infra/docker/Dockerfile.api` with `ARG APP=pos-api`; `node:24-alpine`; `tsup` bundle in `dist/`; runs as non-root; `restart: unless-stopped` ([02 §12](02_SYSTEM_ARCHITECTURE.md#12-deployment-topology-milespay-vps-sm-l2)) |
| Env vars ([07 §10.1](07_PNPM_WORKSPACE_ARCHITECTURE.md#101-variables)) | `NODE_ENV`, `PORT` (`4002`), `DATABASE_URL` (role `vp_pos_app`), `SESSION_PEPPER` (≥ 32 random bytes, base64), `GLITCHTIP_DSN`, `RELEASE`, `LOG_LEVEL`, `PUBLIC_ORIGIN` (`https://pos.<domain>`), `MIN_CLIENT_VERSION`. Validated by `loadEnv`; the process exits on any problem. Timing constants (20 s / 60 s / 15 s, lockout windows, 30-min price window) are code constants, not env. |
| Health | `GET /healthz` → `200` if the process runs; `GET /readyz` → `200` only if `SELECT 1` succeeds **and** the LISTEN client is connected; used by the container health check |
| LISTEN | One dedicated `pg.Client` (`LISTEN vp_events`), auto-reconnect with backoff 1 s → 30 s; on reconnect, catch up from the last processed `seq`; 5 s polling fallback (B.12) |
| nginx dependency | `location /api/pos/` proxy to `pos-api:4002`; for `/api/pos/v1/events/stream`: `proxy_buffering off; proxy_read_timeout 1h; proxy_http_version 1.1; proxy_set_header Connection "";`; forward `X-Request-Id`; access log format without query string |
| GlitchTip | Project `vp-pos-api`, `@sentry/node` via `@vp/server-core`, 5xx/unexpected only, tracing off, scrubbing per F.4 |
| Deploy order | Migrations container first, then `pos-api` (02 §12); deploy outside shop hours (OD-22) because counters need connectivity (ADR-007) |

---

## Definition of Done for POS Backend features

A POS Backend feature (endpoint, job or rule) is done when **all** boxes are checked in the PR:

- [ ] The contract descriptor and Zod schemas are merged in `@vp/pos-contracts` (separate contract PR approved by POS BE + POS FE owners) with one fixture per response status.
- [ ] The route uses the package schemas unchanged; `routes.contract.test.ts` passes; the route declares `config.auth` and, if mutating, its idempotency mode.
- [ ] Business rules match this spec's section line by line; every [Confirmed] message is returned verbatim (asserted in tests by exact string).
- [ ] Amounts use only `@vp/domain` (`lineAmount`, `billTotals`, `needsApproval`, `formatInr`, `businessDate`, `fyCode`); no float arithmetic on money or quantity (`grep` for `parseFloat`/`toFixed` in `modules/` is empty).
- [ ] All writes happen in one transaction that also inserts the outbox events; lock order respected; no network/CPU-heavy calls inside the transaction.
- [ ] Integration tests run against PostgreSQL 17 as `vp_pos_app` and cover the happy path plus **every** error listed for the endpoint in D.2; emitted event payloads parse.
- [ ] Concurrency tests from F.6 relevant to the feature are present and green (sales: CC-1, CC-2, CC-6, CC-7, CC-8; edits: CC-3, CC-8, CC-9; sessions: CC-4, CC-5, CC-10).
- [ ] Coverage thresholds of F.9 hold (`pnpm --filter @vp/pos-api test -- --coverage`).
- [ ] No PIN, token, cookie or full mobile appears in logs (log-capture test for sign-in, sale and edit).
- [ ] Migrations (if any) follow E.5, include grants, `db:codegen` diff committed, and 14 updated in the same PR.
- [ ] `pnpm verify` is green; `/security-review` run for any change touching auth, sessions, PINs, sales or edits, findings resolved or documented.
- [ ] Any deviation from 02/13/14 is added to Appendix Z and raised with the tech lead; any new product question is added as `PB-OQ-n` with its default.
- [ ] `requests/*.http` updated for manual verification.

---

## How to Work with AI Coding Agents

This section tells a POS Backend developer how to use Claude Code (or a similar agent) on `apps/pos-api` without breaking boundaries. General rules are in [10 AI Implementation Guidelines](10_AI_IMPLEMENTATION_GUIDELINES.md); skill installation in [09 Claude Code Skills Guide](09_CLAUDE_CODE_SKILLS_GUIDE.md).

### Give the agent these documents

| Always | When relevant |
|---|---|
| **This spec** (`06_POS_BACKEND_SPEC.md`) — the primary implementation authority | [14](14_DATABASE_ARCHITECTURE.md) for table DDL and grants · [13](13_API_CONTRACT_STRATEGY.md) for HTTP/error/idempotency conventions · [02](02_SYSTEM_ARCHITECTURE.md) §5–§9 for events, sessions and financial rules · [07](07_PNPM_WORKSPACE_ARCHITECTURE.md) for package boundaries · [11](11_ENGINEERING_STANDARDS.md) coding standards · the product page the feature implements (e.g. [bill-history](../pos/pages/bill-history.md)) for exact UI messages |

Point at sections, not whole folders ("implement C.11 using D.2 #16 and E.6"). Do **not** give it `research/`, the root `BUILD-AND-DEPLOY-GUIDE.md` or old v1/v2 designs.

### Skills for this role

| Skill | Use |
|---|---|
| **superpowers** — `brainstorming` → `writing-plans` → `test-driven-development` → `verification-before-completion`; `systematic-debugging` for bugs | Default workflow for every feature: plan against the spec section, write failing tests first (integration + concurrency for money/stock/session code), verify with real commands before claiming done |
| **typescript-lsp** | Type-aware navigation and refactors across `@vp/*` packages |
| **ponytail** at `lite` | Keeps agent context lean on long sessions |
| Built-in **`/code-review`** | Before opening a PR |
| Built-in **`/security-review`** | **Essential for this role** — mandatory for any change to device/session auth, PIN handling, approvals, sales, edits, SSE targeting or logging redaction |
| graphify (later) | Codebase graph once the app is large; not needed in v1 |

### How to phrase a task

State: the spec section(s) to implement, the files allowed to change, the tests that must exist, the commands that must pass, and what is out of scope. Ask for a plan first; approve it; then let the agent implement TDD-first. Name the exact messages and error codes from D.3 rather than paraphrasing them.

### Preventing unrelated modifications

| Allowed | Only via a separate PR | Forbidden |
|---|---|---|
| `apps/pos-api/**` | `packages/pos-contracts/**` (contract PR, POS FE co-review) · `packages/database/migrations/*_sales_*` + 14 update (db PR, tech lead review) · `packages/domain/**`, `packages/api-core/**`, `packages/server-core/**` (tech-lead-owned; propose, don't edit in a feature branch) | `apps/admin-api/**`, `apps/admin-web/**`, `apps/pos-web/**`, `packages/admin-contracts/**`, Admin-owned schema migrations (`*_platform_*`, `*_catalog_*`, `*_inventory_*`, `*_staff_*`, `*_finance_*`, `*_customers_*`), `documentation/**` except Appendix Z / PB-OQ entries agreed with the lead |

Tell the agent explicitly: "If the change seems to require editing a forbidden path, stop and report instead." Review `git diff --stat` before every commit.

### Validation commands

```bash
pnpm --filter @vp/pos-api typecheck
pnpm --filter @vp/pos-api lint
pnpm --filter @vp/pos-api test                      # unit + integration + concurrency (needs pnpm db:up && pnpm db:migrate)
pnpm --filter @vp/pos-api test -- --coverage
pnpm lint:deps                                      # dependency-cruiser boundaries
pnpm verify                                         # what CI runs
```

### Review checklist for agent-written code

- [ ] Server recomputes every amount; nothing from the request is trusted as a total, approver, cashier, terminal or price beyond the F5 check.
- [ ] Transaction boundaries and lock order exactly as C/E.6; outbox insert inside the transaction.
- [ ] Error codes/messages exactly as D.3; [Confirmed] strings byte-identical (watch "·", "’", "₹").
- [ ] Idempotency: `txn` replay path and `Idempotency-Key` handling present; replay returns `200`.
- [ ] No PIN/token/mobile in logs; redaction paths cover new fields.
- [ ] No reads of `cost_paise`/`margin_pct`; no writes outside the grant matrix.
- [ ] Tests assert DB state (rows, stock, events), not only status codes; concurrency tests use parallel connections.
- [ ] No new dependencies, packages, env vars or architectural patterns that this spec doesn't name.

### Prompt templates

**1 — Implement an endpoint**

```text
You are implementing one endpoint in apps/pos-api of the Veggie Point monorepo.
The PRIMARY implementation authority is documentation/SPEC_TECHNICAL/06_POS_BACKEND_SPEC.md.
Do not redesign the architecture, do not invent business logic, and do not touch any other app.

Endpoint: <e.g. GET /bills (D.2 #12)>, business logic in <C.9>, SQL/indexes in <E.4/E.8>.
Conventions: 13_API_CONTRACT_STRATEGY.md §3–§6. Tables: 14_DATABASE_ARCHITECTURE.md §4.7 (do not change schemas).

Allowed files: apps/pos-api/** only. The contract schemas already exist in @vp/pos-contracts — import them, do not edit them.
If something in the spec is ambiguous or seems to require another package or app, STOP and list the question.

Process (superpowers): brainstorm briefly against the spec section → write a plan → TDD:
1. Integration tests (Fastify inject, real PostgreSQL as vp_pos_app) for the happy path and EVERY error in D.2 for this endpoint,
   asserting exact messages from D.3 and that responses parse with the contract schema.
2. Implement route (HTTP only) → service (rules) → repository (Kysely, receives trx) following B.4.
3. Run: pnpm --filter @vp/pos-api typecheck && pnpm --filter @vp/pos-api lint && pnpm --filter @vp/pos-api test
Report: files changed, tests added, command output, and any spec gaps found.
```

**2 — Implement the sale transaction TDD-first with concurrency tests**

```text
Implement POST /api/pos/v1/sales in apps/pos-api exactly as specified in
documentation/SPEC_TECHNICAL/06_POS_BACKEND_SPEC.md sections C.7, B.4, B.6, D.2 #11, E.6 and F.6.
This spec is the primary implementation authority. Do not redesign architecture, do not invent rules
(no stock rejection, no discounts, no credit mode), and do not modify any other app or shared package.

Non-negotiables:
- All amounts via @vp/domain (lineAmount, billTotals); integer paise / milli only.
- F5 price-capture SQL as written in C.7; PRODUCT_UNAVAILABLE only for !track_stock && !available or archived.
- Transaction order: own session FOR SHARE → allocate VP-C (FOR UPDATE) → re-probe txn → stock deltas ascending
  product_id with mismatch flag → customer upsert → bill/lines/payments → outbox (bill.completed text
  "Counter bill ₹248 · POS-02", stock.changed, customer.updated) → COMMIT.
- txn replay returns 200 with the original bill (fast path, re-probe, and 23505 bills_txn_key mapping).

TDD order:
1. Unit tests for sale-builder (rounding boundaries, typed_amount, split 0/0, cash short, zero total).
2. Integration tests for every error in D.2 #11 (exact messages).
3. Concurrency tests CC-1, CC-2, CC-6, CC-7, CC-8 against real PostgreSQL 17 with parallel connections,
   asserting final rows (bills, movements, stock_levels, customers.visits, number_series, app_events).
4. Implementation until green. Then run pnpm --filter @vp/pos-api test -- --coverage (sales ≥ 90% lines)
   and /security-review. Report results with command output.
```

**3 — Fix a bug**

```text
Bug in apps/pos-api: <symptom, request id, failing request/response, expected behaviour with spec reference>.
documentation/SPEC_TECHNICAL/06_POS_BACKEND_SPEC.md is the primary implementation authority; the fix must make the
code match the spec, not change the spec. Do not redesign, do not touch other apps or shared packages.

Use superpowers systematic-debugging:
1. Reproduce with a failing test (integration or concurrency, real PostgreSQL as vp_pos_app).
2. Identify the root cause; explain it in two sentences with file:line.
3. Minimal fix in apps/pos-api only. If the root cause is in a shared package or the spec itself, STOP and report.
4. Run pnpm --filter @vp/pos-api typecheck lint test; paste the output.
5. If the bug touched auth, PINs, sales or edits, run /security-review.
```

---

## Open decisions affecting this app

Global decisions (defaults implemented until answered — [01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register)):

| Id | Question | Default implemented | Endpoints / parts affected |
|---|---|---|---|
| OD-04 | Session timeouts | POS: no idle timeout; session cookie without Max-Age | `POST /session`, validator |
| OD-06 | Terminal device pairing | Built (C.1) | `/device/*`, all device-auth routes |
| OD-07 | Udhaar/credit sales at counter | None; credit settlement rejected (`SETTLEMENT_MODE_NOT_ALLOWED`) because no v1 bill has credit; schema support kept | `POST /sales`, `POST /bills/{no}/edits` |
| OD-08 | Reset PIN ends POS session | No (`credential_version` ignored by validator) | Validator, ender |
| OD-09 | Bill-edit approval rule | Confirmed POS rule, per edit | `POST /bills/{no}/edits` |
| OD-10 | Business-day cutoff | Midnight IST | Sales, edits (payment dates), summary, views |
| OD-11 | FY reset of series | Reset (new `fy_code` row starts at 1) | Numbering (needs Z-1) |
| OD-12 | Printer width per terminal | `staff.terminals.printer_width_mm`, default 80 | `GET /device`, pairing response |
| OD-13 | Android tablet scale | Manual entry (FE) — no backend impact | — |
| OD-14 | GST | Not computed; `gstMode`/`gstin` supplied only | `GET /device` |
| OD-15 | UPI QR payload | Backend supplies `upiId` + shop name; FE builds `upi://pay?…` (needs approval) | `GET /device` |
| OD-27 | Customer spend | Computed from bills by Admin; POS never stores spend | Sale upsert |
| OD-32 | Discounts | Out | — |
| OD-34 | "₹ amount" lines | Client converts to `qtyMilli`; server stores its qty & amount; server total wins | `POST /sales` |
| OD-38 | Reprint audit | `platform.audit_log` action `bill.reprint` | `POST /bills/{no}/reprints` |
| OD-39 | "All counters" visible to cashiers | Yes | `GET /bills` |
| OD-40 | Time limit on editing old bills | None | `POST /bills/{no}/edits` |
| OD-41 | Exchanges in edits | Not allowed (`EDIT_ADDS_ITEM`) | `POST /bills/{no}/edits` |
| OD-42 | What prints after an edit | `receiptMark` REVISED / VOIDED + credit note number (needs approval) | `POST /bills/{no}/edits` |

Local questions raised by this spec:

| Id | Question | Default implemented | Affected |
|---|---|---|---|
| PB-OQ-1 | May a terminal have more than one paired device? | No — pairing revokes the terminal's earlier devices | `POST /device/pairing` |
| PB-OQ-2 | May a paired device sign in on a counter other than its own? | No — other counters are shown read-only (`selectable: false`); `TERMINAL_NOT_PAIRED` | `GET /session/options`, `POST /session` |
| PB-OQ-3 | What happens when a cashier signs in on a counter Admin assigned to someone else? (prototype assignment was momentary; production `assigned_cashier_id` is persistent and the validator ends non-assigned sessions) | Refused with `TERMINAL_ASSIGNED_TO_OTHER` "This counter is assigned to {short}. Ask the manager." | `POST /session` |
| PB-OQ-4 | "My bills today" / "My sales": today only, or all bills as the prototype computed (A16)? | Today's business date | `GET /session/summary` |
| PB-OQ-5 | Should Bill history default to a date window (today / last N days)? | No window (design lists all bills); paginated; summary over the whole scope | `GET /bills` |
| PB-OQ-6 | ₹0 bills (sub-total < ₹0.50, B18) | Rejected `BILL_TOTAL_ZERO` | `POST /sales` |
| PB-OQ-7 | May "set customer" overwrite an existing mobile on a bill? | No (`BILL_HAS_CUSTOMER`); endpoint dormant in v1 (WhatsApp excluded) | `POST /bills/{no}/customer` |
| PB-OQ-8 | Lockout for wrong approval PINs | 5 per terminal / 10 min → 5 min, same copy as sign-in lockout | `POST /bills/{no}/edits` |
| PB-OQ-9 | Edit stock adjustment when a product's tracking flag changed since the sale | Use the product's **current** `track_stock` | `POST /bills/{no}/edits` |
| PB-OQ-10 | Should forced/takeover session ends appear in the activity feed? | No (Admin's own action event already does; the prototype logged only the sign-in) | Session ender, sign-in |
| PB-OQ-11 | Input limits | ≤ 100 lines per bill; ≤ 999.999 kg/units per line | `POST /sales`, edits |
| PB-OQ-12 | New UI copy introduced by production behaviour (pairing, not-paired, assigned, lockout, zero total, settlement mode, edit adds item, bill has customer) | The [Decision] strings in D.3 | POS FE (05) and these endpoints |

---

## Appendix Z — Proposed changes to foundation documents

**Status (2026-11-28): all items accepted by the tech lead and applied to 02, 13 and 14** (Z-4 resolved with `platform.store_settings.owner_approver_name`; Z-15 stays conditional on OD-07). The "Interim" column is kept for history only — implement the foundation documents as now written.

| # | Document | Proposed change | Why | Interim |
|---|---|---|---|---|
| Z-1 | 14 §2.3, §4.1 | Grant `INSERT` on `platform.number_series` to `vp_pos_app` (RLS `pos_own_series` already restricts to `owner_app = 'pos'`) | 14 says a missing FY row is created on first use with `INSERT … ON CONFLICT`, but POS has only `S U(next_value)` — the first sale of a new FY would fail | Required seed / Admin job creates `VP-C`/`VP-R` rows for the current **and next** FY; POS logs `error` + `503` if the row is missing (Admin BE review) |
| Z-2 | 14 §4.7 | Add `sales.terminal_devices.offline_since timestamptz NULL` | Emit `terminal.heartbeat_lost` exactly once per outage and `heartbeat_restored` on return | Sweeper without the column would re-emit each run — column required before B.9 ships |
| Z-3 | 14 §4.7, §2.3 | Add `sales.pin_failures (id bigint identity PK, kind text CHECK IN ('sign_in','approval'), terminal_id bigint NN FK, cashier_id bigint NULL FK, device_id bigint NN FK, created_at timestamptz NN)`, index `(kind, terminal_id, cashier_id, created_at DESC)`; excluded from `vp_readonly` | 02 §6.2 lockout needs durable attempt counting; POS cannot write `staff.cashiers` | Required before sign-in ships |
| Z-4 | 14 §4.1 | Add `platform.store_settings.owner_approver_name text NN DEFAULT 'Owner'` maintained by Admin (or grant POS `SELECT (name, role, active)` on `platform.admin_users`) | Approver snapshot "Anil Shah (owner)" ([Confirmed]) needs the owner's name; POS has no access to `admin_users` (Admin BE review) | Snapshot "Owner"; `approverNames` uses "Owner" |
| Z-5 | 02 §5.2, 13 §7 | Event catalogue: add `session.ended` (POS BE → POS, stored in the outbox with `terminal_id`, targeted), `terminal.heartbeat_restored` (POS BE → Admin), `terminal_device.paired` (POS BE → Admin); add **POS** to the audience of `bill.completed` and `terminal_session.changed` (other counters' Bill history; sign-in screen "In use · {short}") | 02 references `session.ended` but does not list it; POS screens need the two audience additions | Implemented as described in B.10/B.11 |
| Z-6 | 13 §5.2 | `APPROVAL_PIN_INVALID` message "Wrong PIN" (product doc bill-history L319 says "Wrong PIN", not "Wrong PIN. Try again."); register the ➕ codes of D.3 in `@vp/api-core` | Product docs are the source of truth for copy | D.3 messages |
| Z-7 | 13 §6, 02 §9 F11 | Exempt from `Idempotency-Key`: `POST /device/pairing`, `POST /session`, `DELETE /session`, `POST /device/heartbeat` | Credential-issuing (a stored replay cannot re-issue a cookie) or naturally idempotent | As listed in D.4 |
| Z-8 | 02 §9 F12 | Allowed in-place updates of `sales.bills`: `rev`, `status`, `subtotal_paise`, `round_off_paise`, `total_paise`, `edited_at`, `updated_at`; and `customer_id`, `customer_mobile`, `customer_name_snapshot` **once**, only while `customer_mobile IS NULL` (C.8) | F12 lists only rev/status/total/timestamps, but an edit must also change subtotal/round-off | As listed |
| Z-9 | 14 §6 | (a) Prepend "own `sales.terminal_sessions` row `FOR SHARE`" to the global lock order; (b) the edit recipe allocates `VP-R` **before** `SELECT … bills FOR UPDATE` (the recipe lists the bill lock first, contradicting the global order number_series → bills); (c) the sale recipe may insert bill/lines/payments after stock and customer locks (new rows take no conflicting locks) | Deadlock-free ordering consistent with the stated rule; guarantees no sale commits after a forced sign-out | As in C.7, C.11 |
| Z-10 | 14 §4.7 (+ §4.6 for customers, Admin BE review) | Indexes: `bills(cashier_id, created_at DESC, id DESC)`, `bills(terminal_id, created_at DESC, id DESC)`, `bill_payments(bill_id)`, `bill_edits(bill_id)`, UNIQUE `bill_lines(bill_id, line_no) WHERE valid_to_rev IS NULL`; later `pg_trgm` GIN on `bills.bill_no`, `bills.customer_name_snapshot`, `bill_lines.product_name_snapshot`, `customers.mobile` | History scopes/search and edit line identity | Functional without them at launch volume; unique line index required with C.11 |
| Z-11 | 02 §9 F4 | Reword: "POS BE accepts the line's captured price if it equals the product's current price or a price in force within the last 30 minutes (F5); otherwise `PRICE_CHANGED`" | F4's "differs from both the current price and the line's captured price" is self-contradictory | F5 implemented (C.7) |
| Z-12 | 02 §6.2 | State that a paired device signs in only on its paired terminal (PB-OQ-2) and that sign-in on a terminal assigned to another cashier is refused (PB-OQ-3); the A11 "assigned cashier's other sessions end" effect is applied at assignment time only | 02 keeps the "Pick a counter" step without saying what other counters mean; persistent assignment + per-request check would otherwise end valid sessions | As in C.2/C.3/B.8 |
| Z-13 | 14 §4.4 | `staff.terminals.device_label` "updated from pairing": POS cannot write `staff.terminals`; Admin BE updates it on `terminal_device.paired` (payload carries `userAgent`) or displays `sales.terminal_devices` data | Grant boundary | POS emits the event only |
| Z-14 | 13 §8 | Document `daily_mode_totals` semantics: refund/collect attributed to edit date + editing terminal; `bill_count`/`void_count` are per mode (do not sum across modes) | Prevents Admin double-counting split bills | E.3 |
| Z-15 | 14 §2.3 | If OD-07 enables counter credit: grant `vp_pos_app` `INSERT` on `customers.udhaar_ledger` and `UPDATE (udhaar_due_paise)` on `customers.customers` | Credit-mode edits post ledger rows and change the due (prototype S369) | Credit settlement rejected |
| Z-16 | 13 §3, §7 | `X-VP-Client` required on mutating requests only (EventSource cannot send custom headers); POS SSE stream authenticates with the **device** cookie (sign-in screen needs live updates without a cashier session) | Browser constraint / confirmed sign-in screen behaviour | As in B.2, B.10 |
| Z-17 | 13 §2.2 (illustrative) | `CreateSaleRequest` uses `payment` as a discriminated union, adds `expectedTotalPaise` and `delivery: 'print'` | Server must not record a UPI amount different from what the customer saw | D.2 #11 |
| Z-18 | 14 §6 ("Sign in cashier") | Replace "lock terminal row `FOR SHARE`" with "read terminal row, re-read before COMMIT; races resolved by the session ender and validator" | PostgreSQL requires UPDATE privilege for `SELECT … FOR SHARE`; `vp_pos_app` has only SELECT on `staff.terminals` (14 §2.3), so the recipe as written fails with `42501`. Granting an UPDATE column just to lock would widen the write boundary | As in C.3 |
