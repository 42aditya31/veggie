# 13 — API Contract Strategy

> **Status:** Approved baseline for v1 · **Owner:** each backend team owns its API's contract package; the tech lead owns `@vp/api-core` · **Applies to:** Admin API, POS API, both frontends
>
> This document defines **how** APIs are designed, typed, versioned, mocked, changed and tested. The **concrete endpoint catalogues** live in the backend specs ([04 §C](04_ADMIN_BACKEND_SPEC.md), [06 §D](06_POS_BACKEND_SPEC.md)) and, in machine-checked form, in the contract packages `@vp/admin-contracts` and `@vp/pos-contracts`.

---

## Contents

1. [Contract-first principle](#1-contract-first-principle)
2. [Contract packages](#2-contract-packages)
3. [HTTP conventions](#3-http-conventions)
4. [Lists: pagination, filtering, sorting](#4-lists-pagination-filtering-sorting)
5. [Error model](#5-error-model)
6. [Idempotency and concurrency](#6-idempotency-and-concurrency)
7. [Real-time event contracts (SSE)](#7-real-time-event-contracts-sse)
8. [Database views as contracts](#8-database-views-as-contracts)
9. [Mock strategy for parallel development](#9-mock-strategy-for-parallel-development)
10. [Contract change process and compatibility](#10-contract-change-process-and-compatibility)
11. [Contract testing](#11-contract-testing)

---

## 1. Contract-first principle

**[Decision — ADR-003]** An endpoint exists only after its Zod schemas are merged into the contract package. Order of work for any new or changed endpoint:

```mermaid
flowchart LR
    A["1. Backend dev drafts schemas<br/>in contracts package + example fixtures"] --> B["2. PR reviewed by backend owner<br/>AND consuming frontend owner"]
    B --> C["3. Merge to main"]
    C --> D["4a. Backend implements route<br/>using the schemas for validation"]
    C --> E["4b. Frontend builds UI against<br/>MSW mocks generated from fixtures"]
    D --> F["5. Integration checkpoint:<br/>frontend switches mock off"]
    E --> F
```

Why Zod (not hand-written OpenAPI): the same schema object validates requests in Fastify (`fastify-type-provider-zod`), produces TypeScript types for the frontend (`z.infer`), and can emit OpenAPI for human docs (`zod-openapi`, generated, never hand-edited). One source, no drift.

---

## 2. Contract packages

### 2.1 Layout

```text
packages/
├── api-core/                    # @vp/api-core — owned by tech lead
│   └── src/
│       ├── errors.ts            # ErrorEnvelope schema, ERROR_CODES registry
│       ├── pagination.ts        # CursorPage<T>, cursor encode/decode helpers
│       ├── primitives.ts        # Paise, QtyMilli, MobileNumber, BusinessDate, Codes (BillNo, CashierCode…)
│       ├── events.ts            # SseEnvelope + every event payload schema (02 §5.2)
│       └── index.ts
├── admin-contracts/             # @vp/admin-contracts — owned by Admin Backend team
│   └── src/
│       ├── auth.ts  products.ts  prices.ts  stock.ts  customers.ts  invoices.ts
│       ├── payments.ts  reports.ts  dashboard.ts  employees.ts  expenses.ts
│       ├── pos-admin.ts  staff.ts  settings.ts  activity.ts
│       ├── fixtures/            # example request/response objects per endpoint
│       └── index.ts
└── pos-contracts/               # @vp/pos-contracts — owned by POS Backend team
    └── src/
        ├── device.ts  session.ts  catalog.ts  customers.ts  sales.ts  bills.ts  edits.ts
        ├── fixtures/
        └── index.ts
```

### 2.2 What a contract file contains

For each endpoint, a contract module exports **one object**:

```ts
// packages/pos-contracts/src/sales.ts
import { z } from 'zod';
import { Paise, QtyMilli, MobileNumber, BillNo } from '@vp/api-core';

export const CreateSaleRequest = z.object({
  txn: z.string().regex(/^POS-\d{2}-[0-9a-z]+-[0-9a-z]{4}$/),
  lines: z.array(z.object({
    productId: z.number().int().positive(),
    qtyMilli: QtyMilli,
    unitPricePaise: Paise,
    entryMode: z.enum(['scale', 'typed_weight', 'typed_amount', 'count']),
  })).min(1),
  payments: z.object({
    mode: z.enum(['cash', 'upi', 'split']),
    cashTenderedPaise: Paise.optional(),
    cashPaise: Paise.optional(),
    upiPaise: Paise.optional(),
  }),
  customer: z.object({ mobile: MobileNumber, name: z.string().trim().max(80).optional() }),
});

export const createSale = {
  method: 'POST',
  path: '/api/pos/v1/sales',
  request: { body: CreateSaleRequest },
  response: { 201: SaleResponse, 200: SaleResponse /* replayed txn */ },
  errors: ['VALIDATION_FAILED', 'PRICE_CHANGED', 'PRODUCT_UNAVAILABLE', 'SESSION_ENDED', 'PAYMENT_MISMATCH'],
  auth: 'cashier-session',
  idempotency: 'txn',
} as const;

export type CreateSaleRequest = z.infer<typeof CreateSaleRequest>;
```

*(Illustrative only — the authoritative request shape is in [06 §D](06_POS_BACKEND_SPEC.md) (e.g. `payment` is a discriminated union and the request carries `expectedTotalPaise` and `delivery: 'print'`) and, once merged, in the package.)*

### 2.3 Package rules

| Rule | Why |
|---|---|
| Contract packages depend only on `zod` and `@vp/api-core` (and `@vp/domain` for shared enums). | Keeps them importable from browser and Node. |
| No runtime code beyond schemas, constants and fixtures. | Contracts describe; apps implement. |
| `admin-web` may import `@vp/admin-contracts` but **not** `@vp/pos-contracts`; `pos-web` the reverse. Enforced by `package.json` dependencies (pnpm strict isolation) and dependency-cruiser ([07 §5](07_PNPM_WORKSPACE_ARCHITECTURE.md#5-dependency-rules-and-enforcement)). | Frontend never couples to the other backend. |
| Response schemas for Manager-visible data mark cost/profit fields `.optional()`; the server omits them for roles without `finance:view_cost_profit`. | Field-level authorization without two schemas. |

---

## 3. HTTP conventions

| Topic | Convention |
|---|---|
| Base paths | Admin: `/api/admin/v1/…` · POS: `/api/pos/v1/…`. Version in path; v1 for the life of this release. |
| Resource naming | Plural nouns, kebab-case: `/products`, `/stock-movements`, `/udhaar-receipts`. Actions that are not CRUD use a sub-resource noun with POST: `/terminals/{code}/lock`, `/cashiers/{code}/pin-reset`, `/bills/{billNo}/edits`. |
| Identifiers in paths | Public codes where they exist: `/bills/VP-C-2627-000213`, `/cashiers/CSH-001`, `/terminals/POS-01`, `/employees/EMP-003`, `/expenses/EXP-0039`. Products by numeric id: `/products/12`. Customers by id: `/customers/481`. |
| Methods | `GET` read (safe, cacheable) · `POST` create or command · `PATCH` partial update (JSON merge semantics on listed fields) · `PUT` only for whole-resource replace of small config (e.g. budgets map) · `DELETE` only where the product allows deletion (expenses). |
| Status codes | 200 OK · 201 Created (`Location` header) · 204 No Content · 400 `VALIDATION_FAILED` · 401 `UNAUTHENTICATED` / `SESSION_ENDED` · 403 `FORBIDDEN` · 404 `NOT_FOUND` · 409 conflict codes · 412 `PRECONDITION_FAILED` (stale `If-Match`) · 422 business-rule violations · 423 `LOCKED` (PIN lockout, locked terminal) · 429 `RATE_LIMITED` · 500 `INTERNAL` · 503 `BUSY_RETRY` (lock timeout / deadlock retries exhausted / DB briefly unavailable — safe to retry with the same idempotency key). |
| JSON | `camelCase` keys; `null` for "known absent", omit for "not provided/not permitted". UTF-8. |
| Money | Integer paise, field suffix `Paise`: `totalPaise: 18600`. Never decimal strings, never floats. |
| Quantity | Integer milli-units, suffix `Milli`: `qtyMilli: 1250`. |
| Time | Instants as ISO-8601 UTC strings `2026-11-17T09:12:44.120Z` (suffix `At`). Business dates as `YYYY-MM-DD` (suffix `Date` or `On`). The frontend formats to `DD-MM-YYYY` / "9:12 AM" in `Asia/Kolkata`. |
| Mobile | 10-digit string `"9844455667"` on the wire. |
| Enums | lowercase snake strings on the wire (`"completed"`, `"typed_amount"`); the frontend maps to exact UI labels ("Completed", "₹ amount") via a label table in the app. |
| Headers (request) | `X-Request-Id` (uuid v4, generated by the api client) · `Idempotency-Key` on listed mutations · `If-Match` where §6 says so · `X-VP-Client: admin-web\|pos-web@<version>` on all **mutating** requests (EventSource cannot send custom headers, so SSE streams are exempt). |
| Headers (response) | `X-Request-Id` · `ETag` on cacheable GETs (catalogue, settings) · `Cache-Control: no-store` on everything authenticated except ETag'd catalogue (`private, no-cache`). |
| Auth | Cookies only (02 §6). No bearer tokens in browsers. |
| Compression | gzip/brotli at nginx. |
| Max body | 64 KB JSON; 5 MB for multipart photo upload (Admin only). |

---

## 4. Lists: pagination, filtering, sorting

| Topic | Convention |
|---|---|
| Pagination | **Cursor (keyset)** for unbounded, time-ordered lists (bills, invoices, activity, stock movements, wastage, expenses, staff payments): `?limit=50&cursor=<opaque>` → `{ "items": [...], "nextCursor": "…" \| null }`. Default limit 50, max 200. **No pagination** for small bounded lists (products ≤ 500, cashiers, terminals, employees, categories): return `{ "items": [...] }`. |
| Cursor | Base64url of `{ "k": [<sort value>, <id>] }`; opaque to clients; built/parsed by `@vp/api-core/pagination`. |
| Filtering | Flat query params named after fields: `?status=edited&terminal=POS-01&from=2026-11-01&to=2026-11-17&q=tomato`. Date ranges are inclusive business dates. `q` = free-text search (server decides which fields). Multiple values: repeated param `?status=edited&status=voided`. |
| Sorting | `?sort=createdAt` / `?sort=-createdAt` (minus = descending). Each list endpoint documents its allowed sort keys; others → `VALIDATION_FAILED`. |
| Totals | Lists that drive a KPI return aggregates alongside items in a `summary` object (e.g. invoices list returns `summary.totalPaise`) rather than a separate count endpoint. |

---

## 5. Error model

Envelope: [02 §8.2](02_SYSTEM_ARCHITECTURE.md#82-error-envelope-identical-in-both-backends). Registry lives in `@vp/api-core/errors.ts`; adding a code is a PR to that file.

### 5.1 Generic codes

| Code | HTTP | Meaning | Frontend handling |
|---|---|---|---|
| `VALIDATION_FAILED` | 400 | Zod rejected input; `details.fieldErrors: {path: message}` | Admin: map to form fields (React Hook Form `setError`). POS: map to the keypad/field message of the open overlay (controlled inputs, no RHF — ADR-008). Unknown paths → toast |
| `UNAUTHENTICATED` | 401 | No/expired session | Admin: go to sign-in. POS: go to sign-in (device still paired) |
| `SESSION_ENDED` | 401 | POS session closed; `details.reason` | POS: sign-in screen with the reason's confirmed message |
| `DEVICE_NOT_PAIRED` | 401 | POS device token missing/revoked | POS: pairing screen |
| `FORBIDDEN` | 403 | Permission missing | Toast "You don't have access to this." + hide control |
| `NOT_FOUND` | 404 | Entity missing | Inline empty state / toast |
| `PRECONDITION_FAILED` | 412 | `If-Match` stale | Refetch, show "Updated elsewhere. Showing the latest." |
| `RATE_LIMITED` | 429 | Too many requests | Toast with retry-after |
| `LOCKED` | 423 | PIN lockout / locked terminal; `details.until` | Show message with time |
| `INTERNAL` | 500 | Unexpected | Toast "Something went wrong. Try again." + requestId |
| `BUSY_RETRY` | 503 | Transient contention or DB unavailability. Message per app: POS "Something went wrong. Try again."; Admin "Someone else is saving this. Try again." | POS: retry automatically with the same `txn` / `Idempotency-Key`, then show the message. Admin: GETs retried; writes show the toast and the user retries with the same key |

### 5.2 Business codes (examples; each backend spec lists all of its codes)

| Code | HTTP | User message (exact product copy where it exists) | Owner |
|---|---|---|---|
| `BILL_REVISION_CONFLICT` | 409 | "This bill changed on another counter. Showing the latest." [Confirmed] | POS |
| `BILL_ALREADY_VOIDED` | 409 | "Voided · cannot edit" [Confirmed] | POS |
| `APPROVAL_REQUIRED` | 422 | "{reason}. Ask a manager." (`details.reason`) | POS |
| `APPROVAL_PIN_INVALID` | 422 | "Wrong PIN" [Confirmed — bill-history edit approval] | POS |
| `WRONG_PIN` | 422 | "Wrong PIN. Try again." [Confirmed] | POS, Admin |
| `TERMINAL_LOCKED` | 423 | "This counter is locked by the owner" [Confirmed] | POS |
| `PRICE_CHANGED` | 409 | "Price of {name} changed. Check the bill." | POS |
| `PRODUCT_UNAVAILABLE` | 422 | "{name} is out of stock" | POS |
| `PAYMENT_MISMATCH` | 422 | "Payment doesn't match the total." | POS |
| `DUPLICATE_CASHIER_PIN` | 409 | "Pick a different PIN. Another cashier uses it." [Confirmed] | Admin |
| `DUPLICATE_CASHIER_NAME` | 409 | "An active cashier with this name already exists." [Confirmed] | Admin |
| `DUPLICATE_TERMINAL_NAME` | 409 | "A counter with this name already exists." [Confirmed] | Admin |
| `DUPLICATE_EMPLOYEE_MOBILE` | 409 | "This mobile number is already on the staff list." [Confirmed] | Admin |
| `SALARY_EXCEEDS_REMAINING` | 422 | "Only ₹X of {month} salary is left. Pay the extra as Bonus." [Confirmed] | Admin |
| `ADVANCE_EXCEEDS_SALARY` | 422 | "An advance can’t be more than one month’s salary (₹X)." [Confirmed] | Admin |
| `PRICE_ABOVE_MRP` | 422 | "Price goes above MRP ₹X. Lower the margin." [Confirmed] | Admin |
| `POSSIBLE_DUPLICATE_EXPENSE` | 409 | "This looks like EXP-…, already saved with the same amount and date." [Confirmed] — client may resend with `confirmDuplicate: true` | Admin |

Rule: **where the product docs give an exact message, the API returns that exact message.** Frontends may display `message` directly for business codes.

The complete per-app lists are in [04 §C](04_ADMIN_BACKEND_SPEC.md) and [06 §D](06_POS_BACKEND_SPEC.md); every code they introduce (e.g. Admin: `INVALID_CREDENTIALS`, `BUSY_RETRY`, `MRP_BELOW_PRICE`, `PRODUCT_TRACKED`, `PRODUCT_NOT_TRACKED`, `PRODUCT_ARCHIVED`, `UDHAAR_AMOUNT_INVALID`, `DAY_ALREADY_CLOSED`, `DAY_NOT_CLOSED`, `DAY_CLOSE_REASON_REQUIRED`, `SALARY_ALREADY_PAID`, `EMPLOYEE_INACTIVE`, `NO_OPEN_PAY_PERIOD`, `PAY_PERIOD_EXISTS`, `EMI_OUT_OF_RANGE`, `EMPLOYEE_ALREADY_HAS_LOGIN`, `CASHIER_PIN_CONFLICT`, `ASSIGN_TERMINAL_LOCKED`, `PAYROLL_ENTRY_READ_ONLY`, `EXPENSE_ALREADY_PAID`, `FILE_TYPE_NOT_ALLOWED`, `FILE_TOO_LARGE`, `DUPLICATE_ADMIN_MOBILE`, `CANNOT_DEACTIVATE_OWNER`; POS codes listed in 06 §D.3) is registered in `@vp/api-core/errors.ts` by a tech-lead PR **before** the endpoint using it merges.

---

## 6. Idempotency and concurrency

| Mechanism | Where | Rule |
|---|---|---|
| `txn` (body) | `POST /api/pos/v1/sales` | [Confirmed] key generated when the payment panel opens; unique in `sales.bills.txn`. Replay → `200` with the original bill (not `201`). The POS client keeps the same `txn` across automatic retries of the same submission. |
| `Idempotency-Key` header (uuid) | Every other mutating POS endpoint **except** credential-issuing or naturally idempotent ones (`POST /device/pairing`, `POST /session`, `DELETE /session`, `POST /device/heartbeat`); Admin money-moving endpoints (receive payment, pay salary/advance/bonus, add stock, wastage, count, create expense, mark expense paid, day close) | Stored in `*.idempotency_keys` for 48 h with request hash. Same key + same body → stored response replayed. Same key + different body → `409 IDEMPOTENCY_KEY_REUSED`. Generated once per user action by the api client (not per retry). |
| `expectRev` (body) | `POST /api/pos/v1/bills/{billNo}/edits` | [Confirmed] optimistic concurrency → `409 BILL_REVISION_CONFLICT` with `details.bill` (latest) so the POS can show it immediately. |
| `If-Match: "<version>"` | Admin `PATCH` on products, employees, expenses, settings, terminals; `DELETE /expenses/{code}` | Resources expose `version` (= `updated_at` epoch ms) in responses and `ETag`. Stale → `412`. Prevents two back-office users silently overwriting each other. |
| Server-side deltas | Stock | Never send absolute stock from POS; Admin count correction sends the counted value and the server computes the delta under row lock (14 §6). |

---

## 7. Real-time event contracts (SSE)

| Topic | Contract |
|---|---|
| Endpoints | `GET /api/admin/v1/events/stream` (admin session cookie), `GET /api/pos/v1/events/stream` (POS **device** cookie — the sign-in screen needs live updates before any cashier is signed in); `text/event-stream` |
| Message | `id: <seq>` · `event: <type>` · `data: <JSON SseEnvelope>` |
| Envelope | `{ "seq": 4812, "type": "bill.completed", "at": "…Z", "entity": {"type":"bill","id":"VP-C-2627-000213"}, "payload": { … } }` — payload schema per type in `@vp/api-core/events.ts` |
| Heartbeat | Comment line `: ping` every 15 s (keeps proxies open; lets clients detect dead streams after 45 s) |
| Resume | Client sends `Last-Event-ID`; server replays `seq > id` for the client's audience; if older than retention → single `resync.required` event |
| Audience filtering | Admin stream: all events except POS-private (`session.ended`). POS stream: `product.updated`, `stock.changed`, `cashier.updated`, `terminal.updated`, `settings.updated`, `bill.completed`, `bill.edited`, `bill.customer_set`, `customer.updated`, `terminal_session.changed`, and `session.ended` addressed to that terminal only |
| Client implementation | Clients may use `EventSource` or `fetch` streaming. The POS uses `fetch` streaming so it can observe `: ping` comments (dead-stream detection after 45 s), send `Last-Event-ID` on client-initiated reconnects and see the HTTP status (e.g. `401 DEVICE_NOT_PAIRED`). No server difference. |
| Client rule | Events are **invalidation hints**: map event type → TanStack Query keys to invalidate. The mapping table lives in each frontend spec. Exception: `session.ended` (POS) acts immediately. |
| Versioning | Adding event types or optional payload fields is non-breaking. Clients must ignore unknown event types. |

### 7.1 Canonical event payloads

One schema per event type in `@vp/api-core/events.ts`, shared by every emitter. Where an app spec shows a narrower payload, it is a subset of this union.

| Event | Payload |
|---|---|
| `terminal.updated` | `{ terminalCode: string, changes: ('created' \| 'details' \| 'assigned_cashier' \| 'locked' \| 'session_epoch' \| 'device_epoch' \| 'pairing_code')[], assignedCashierCode: string \| null, locked: boolean }` — the last two always carry current values |
| `stock.changed` | `{ productIds: number[], reason: 'receive' \| 'wastage' \| 'count_correction' \| 'product_form' \| 'opening' \| 'sale' \| 'bill_edit', ref?: string /* billNo for sale/bill_edit */, mismatchRaised?: number[] /* productIds newly flagged */ }` |
| `customer.updated` | `{ customerId: number, change: 'created' \| 'visit' \| 'udhaar_payment', receiptCode?: string /* VP-P-… when udhaar_payment */ }` |
| `product.updated` | `{ productIds: number[], fields: string[] }` — never contains cost or margin values (forwarded to counters) |
| others | as defined in [04 C.16.3](04_ADMIN_BACKEND_SPEC.md) (Admin-emitted) and [06 B.11](06_POS_BACKEND_SPEC.md) (POS-emitted) |

---

## 8. Database views as contracts

The Admin Backend reads POS-owned data. To let the POS team evolve its tables freely, Admin BE reads **only** these POS-owned views and tables, whose columns are a contract with the same change rules as an API (§10):

| Object | Columns relied on by Admin BE |
|---|---|
| `sales.bills` | `id, bill_no, terminal_id, cashier_id, customer_id, customer_name_snapshot, customer_mobile, rev, status, subtotal_paise, round_off_paise, total_paise, business_date, created_at, edited_at` |
| `sales.bill_current_lines` (view) | `bill_id, line_no, product_id, product_name_snapshot, product_name_hi_snapshot, unit_snapshot, unit_price_paise, qty_milli, amount_paise` |
| `sales.bill_payments` | `bill_id, rev, direction, mode, amount_paise, business_date, created_at` |
| `sales.bill_edits` + `sales.bill_edit_lines` + `sales.credit_notes` | as defined in 14 §4.7 (Invoices revision note, Billing history log text) |
| `sales.daily_mode_totals` (view) | `business_date, terminal_id, mode, sale_paise, refund_paise, collect_paise, net_paise, bill_count, void_count` — `business_date` is the money-movement date (`bill_payments.business_date`): refunds/collects are attributed to the **edit's** business date and editing terminal; `bill_count`/`void_count` are **per mode**, so never sum them across modes (a Cash + UPI bill appears in both) — use `sales.bills` for bill counts |
| `sales.terminal_live_status` (view) | `terminal_id, cashier_id, session_started_at, device_last_seen_at, is_online, bills_today, sales_today_paise, last_bill_at` — `bills_today`/`sales_today_paise` = today's business date, non-voided bills; `is_online` = a valid device seen within 60 s; `device_last_seen_at` is NULL when no valid device |

POS BE must hide archived products (`catalog.products.archived_at IS NOT NULL`) from the catalogue. Likewise POS BE reads Admin-owned `catalog.products`, `catalog.categories`, `inventory.stock_levels`, `staff.cashiers`, `staff.terminals`, `platform.store_settings` — the column lists it relies on are stated in [06 §E](06_POS_BACKEND_SPEC.md).

---

## 9. Mock strategy for parallel development

| Layer | Tool | Owner | Rule |
|---|---|---|---|
| Fixtures | `packages/*-contracts/src/fixtures/*.ts` | Backend team | One valid example per response status per endpoint, typed with the contract (`satisfies z.infer<…>`), so fixtures cannot drift from schemas. |
| Browser mocks | **MSW** (`msw` v2) handlers in `apps/*-web/src/mocks/` | Frontend team | Built from fixtures; enabled with `VITE_API_MOCKS=true`. Handlers may add stateful behaviour (e.g. a cart → sale flow) but must return contract-valid data — handlers call `Schema.parse()` on what they return in dev. |
| SSE mocks | MSW `http.get(…/events/stream)` returning a `ReadableStream` | Frontend team | Scriptable sequences (e.g. "lock counter after 10 s") for UI tests. |
| Backend without frontend | Fastify `inject()` in API tests; `.http` files (`apps/*-api/requests/*.http`) for manual calls | Backend team | — |
| Hardware mocks | `DemoScale` and `ScreenPreviewPrinter` adapters (POS FE) | POS FE | Development/test builds only; excluded from production bundle by `import.meta.env.PROD` guard. |

---

## 10. Contract change process and compatibility

| Change type | Examples | Allowed in v1? | Process |
|---|---|---|---|
| **Additive (non-breaking)** | new endpoint, new optional request field, new response field, new enum value **in a response** that clients map with a fallback, new error code on an existing endpoint, new event type | Yes | PR to contracts package; reviewer = backend owner + consuming frontend owner; note in `CHANGELOG.md` of the package |
| **Breaking** | remove/rename a field, make an optional field required, change type/units, new required request field, remove an endpoint, change error semantics | Only with a migration path | Add new field/endpoint alongside (expand) → frontend migrates → remove old (contract) in a later PR. Both owners approve; announced in the team channel with the PR link. Never in a single PR that also changes app code on both sides. |

**Version compatibility rule:** frontends and backends deploy together from the same commit in v1, but every merged contract change must keep the **previous** frontend working against the **new** backend for one deployment (counters may hold an old PWA bundle until reload). The POS frontend checks `GET /api/pos/v1/meta` → `{ minClientVersion }` and shows "Update available · reload" when it is older.

---

## 11. Contract testing

| Test | Location | What it proves |
|---|---|---|
| Route-schema binding | `apps/*-api/test/contract/*.test.ts` | Every route in the contract package is registered with exactly that method/path and uses the package schemas (iterates the exported contract objects). |
| Response conformance | API tests (Fastify `inject`) | Every tested response parses with the declared response schema for its status; error responses parse with `ErrorEnvelope`. |
| Fixture validity | `packages/*-contracts/test/fixtures.test.ts` | All fixtures parse. |
| Frontend usage | `tsc --noEmit` across the workspace | Frontend compiles against current contract types — a breaking change fails CI in the consuming app. |
| Event schemas | `packages/api-core/test/events.test.ts` + backend tests asserting emitted outbox payloads parse | Events match their schemas. |
