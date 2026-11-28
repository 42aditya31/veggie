# 02 — System Architecture

> **Status:** Approved baseline for v1 · **Owner:** Architecture (tech lead) · **Applies to:** all four applications
>
> This document defines *how the Veggie Point system is shaped*: the four applications, how they communicate, who owns which data, how changes propagate, how users authenticate, and how errors flow. The four application specifications ([03](03_ADMIN_FRONTEND_SPEC.md), [04](04_ADMIN_BACKEND_SPEC.md), [05](05_POS_FRONTEND_SPEC.md), [06](06_POS_BACKEND_SPEC.md)) implement this document; they may refine it but never contradict it. A contradiction is a bug in one of the documents — raise it (see [08 §5](08_TEAM_COLLABORATION_GUIDELINES.md)).

**Evidence tags used in this folder** (same meaning as the product docs):

| Tag | Meaning |
|---|---|
| **[Confirmed]** | Established by the product documentation in `documentation/admin`, `documentation/pos`, `documentation/admin-pos-integration.md` (which in turn cite the v3 designs) |
| **[Inferred]** | Strongly implied by the product documentation |
| **[Decision]** | An architectural decision made in this folder, with an ADR in [decisions/](decisions/README.md) |
| **[Open]** | Needs a product decision; tracked in [01 §6 Open decisions](01_PROJECT_OVERVIEW.md#6-open-decisions-register) with the default the build uses until it is answered |

---

## Contents

1. [Architectural drivers](#1-architectural-drivers)
2. [The four applications](#2-the-four-applications)
3. [System context and container diagram](#3-system-context-and-container-diagram)
4. [Data ownership model](#4-data-ownership-model)
5. [Change propagation (real-time)](#5-change-propagation-real-time)
6. [Authentication and session model](#6-authentication-and-session-model)
7. [Authorization model](#7-authorization-model)
8. [Request lifecycle and error flow](#8-request-lifecycle-and-error-flow)
9. [Financial correctness rules](#9-financial-correctness-rules)
10. [Hardware boundary (POS)](#10-hardware-boundary-pos)
11. [Shared packages](#11-shared-packages)
12. [Deployment topology (MilesPay VPS SM-L2)](#12-deployment-topology-milespay-vps-sm-l2)
13. [Observability (GlitchTip)](#13-observability-glitchtip)
14. [Explicitly out of scope](#14-explicitly-out-of-scope)
15. [Future considerations](#15-future-considerations)

---

## 1. Architectural drivers

These are the forces every decision below is measured against. Each traces to the product docs.

| # | Driver | Source |
|---|---|---|
| D1 | **Admin changes must reach counters immediately** — price saves are "live on POS", Lock / Sign out / disable cashier end a POS session at once. | [Confirmed] integration §3 A1–A13, §5.1 |
| D2 | **Counter sales must reach Admin immediately** — Dashboard KPIs, Live terminals, Live counter activity, bell. | [Confirmed] integration §4 P1–P9 |
| D3 | **A sale must never be recorded twice** — `txn` idempotency key per payment-panel opening. | [Confirmed] integration §5.1 |
| D4 | **Bill edits must not overwrite concurrent edits** — `expectRev` optimistic concurrency; "This bill changed on another counter. Showing the latest." | [Confirmed] integration §5.1 |
| D5 | **Money and stock are server-authoritative** — the prototype enforced permissions and totals client-side only (G14); production must not. | [Confirmed gap] integration §9 G14 |
| D6 | **Single shop, 3 counters, 1–3 back-office users.** Scale is small; correctness, latency at the counter and operability on one VPS matter more than horizontal scale. | [Confirmed] integration §1.1 |
| D7 | **Four independently developed applications** (Admin FE, Admin BE, POS FE, POS BE) by parallel teams and AI agents. | Project constraint |
| D8 | **Fixed stack:** React + Vite + TypeScript, Node.js + TypeScript, PostgreSQL, pnpm workspaces, MilesPay VPS SM-L2, GlitchTip. | Project constraint |
| D9 | **No WhatsApp messaging in this phase.** | Project constraint |

---

## 2. The four applications

| Application | Workspace path | Package name | Runs where | Talks to |
|---|---|---|---|---|
| **Admin Frontend** | `apps/admin-web` | `@vp/admin-web` | Owner/Manager browser (laptop, phone) | Admin Backend only (HTTPS JSON + SSE) |
| **Admin Backend** | `apps/admin-api` | `@vp/admin-api` | VPS, Node.js process | PostgreSQL (role `vp_admin_app`) |
| **POS Frontend** | `apps/pos-web` | `@vp/pos-web` | Counter PC (Chrome/Edge, installed as PWA), 1366 × 768 | POS Backend only (HTTPS JSON + SSE); local USB scale (Web Serial); local printer (browser print) |
| **POS Backend** | `apps/pos-api` | `@vp/pos-api` | VPS, Node.js process | PostgreSQL (role `vp_pos_app`) |

**Hard rules [Decision — ADR-001]:**

1. A frontend talks **only** to its own backend. Admin Frontend never calls the POS Backend and vice versa.
2. The two backends **never call each other over HTTP.** They share one PostgreSQL database, in which every table has exactly one *owning* backend (§4). Cross-application effects travel through owned data plus the event outbox (§5).
3. Each backend connects with its own PostgreSQL role. The grants on that role **are** the write boundary — a backend physically cannot write a table it does not own (except the explicitly listed shared-write columns in §4.3).

Why two backends share one database rather than each owning a database: a counter sale must decrement stock (Admin-owned data) in the **same transaction** that records the bill (POS-owned data) (D3, D5). Separate databases would need distributed transactions or eventual consistency for stock, and would double operational load on a single VPS (D6). The trade-off — coupling at the schema level — is contained by schema ownership, role grants and a single migration stream (§4, ADR-001, ADR-004).

---

## 3. System context and container diagram

```mermaid
flowchart LR
    subgraph Shop["Shop premises"]
        subgraph Counter["Each counter (Counter 1..3)"]
            POSFE["POS Frontend<br/>React PWA in Chrome/Edge"]
            SCALE["USB weighing scale<br/>Web Serial, 9600 baud"]
            PRN["Thermal printer 80/58 mm<br/>OS driver + browser print"]
            POSFE --- SCALE
            POSFE --- PRN
        end
    end
    OWNER["Owner / Manager<br/>browser"] --> ADMFE["Admin Frontend<br/>React SPA"]

    subgraph VPS["MilesPay VPS SM-L2"]
        NGINX["nginx<br/>TLS, static files, reverse proxy"]
        ADMAPI["Admin Backend<br/>Node.js / Fastify"]
        POSAPI["POS Backend<br/>Node.js / Fastify"]
        PG[("PostgreSQL<br/>one database, schema-per-owner")]
        FILES[("Private file storage<br/>/var/lib/veggiepoint/files")]
    end
    GT["GlitchTip<br/>errors from all 4 apps"]

    ADMFE -->|"HTTPS /api/admin/v1 + SSE"| NGINX
    POSFE -->|"HTTPS /api/pos/v1 + SSE"| NGINX
    NGINX --> ADMAPI
    NGINX --> POSAPI
    ADMAPI -->|"role vp_admin_app"| PG
    POSAPI -->|"role vp_pos_app"| PG
    ADMAPI --- FILES
    PG -.->|"LISTEN/NOTIFY vp_events"| ADMAPI
    PG -.->|"LISTEN/NOTIFY vp_events"| POSAPI
    ADMFE -.-> GT
    POSFE -.-> GT
    ADMAPI -.-> GT
    POSAPI -.-> GT
```

**Hostnames [Decision — ADR-012]:** `admin.<domain>` serves the Admin Frontend and proxies `/api/admin/` to the Admin Backend; `pos.<domain>` serves the POS Frontend and proxies `/api/pos/` to the POS Backend. Each frontend therefore calls its backend **same-origin** — no CORS, and cookies are `SameSite=Strict`. The domain name itself is **[Open] OD-20**.

---

## 4. Data ownership model

### 4.1 Schemas and owners [Decision — ADR-001]

One PostgreSQL database `veggiepoint`, divided into schemas. **Owner** = the only backend allowed to change the table's shape (via migrations it authors) and the only one allowed to write it, except for listed shared-write columns.

| Schema | Owner | Contains (summary — full DDL in [14](14_DATABASE_ARCHITECTURE.md)) | Other backend's access (summary — the authoritative, column-level grant matrix is [14 §2.3](14_DATABASE_ARCHITECTURE.md#23-grant-matrix)) |
|---|---|---|---|
| `platform` | Admin BE | `store_settings`, `number_series`, `app_events` (outbox), `admin_users`, `admin_sessions`, `audit_log`, `files`, `idempotency_keys` | POS BE: **read** `store_settings`; **read + row-lock + insert/update** its own rows in `number_series` (`VP-C`, `VP-R`); **insert** into `app_events`, `audit_log` |
| `catalog` | Admin BE | `categories`, `products`, `price_history` | POS BE: **read** |
| `inventory` | Admin BE | `stock_levels`, `stock_movements`, `wastage_entries`, `stock_counts` | POS BE: **insert** `stock_movements` (types `sale`, `bill_edit` only); **update** `stock_levels.on_hand_milli`, `stock_levels.mismatch` |
| `staff` | Admin BE | `employees`, `staff_payments`, `advances`, `pay_periods`, `cashiers`, `terminals`, `terminal_pairing_codes` | POS BE: **read** `cashiers`, `terminals`; **update** `terminal_pairing_codes.consumed_at` |
| `finance` | Admin BE | `expenses`, `expense_categories`, `expense_budgets`, `day_closes`, `udhaar_receipts` | none |
| `customers` | Admin BE (schema & migrations) — **shared-write** | `customers`, `udhaar_ledger` | POS BE: **insert** customers; **update** `visits`, `last_seen_at`, `name` (only when current name is the placeholder) |
| `sales` | **POS BE** | `bills`, `bill_lines`, `bill_payments`, `bill_edits`, `bill_edit_lines`, `credit_notes`, `terminal_devices`, `terminal_sessions`, `idempotency_keys` | Admin BE: **read** |

### 4.2 Ownership by business entity

| Entity (canonical name) | Owner | Writer(s) | Readers | Source |
|---|---|---|---|---|
| Product, price, cost, margin, availability | Admin | Admin | POS | [Confirmed] integration §2 |
| Stock level / mismatch flag | Admin | Admin (receive, wastage, count) **and** POS (sale, bill edit) — deltas only | Both | [Confirmed] integration §2, §5.2 |
| Counter Bill, Bill Line, Bill Edit, Credit Note | POS | POS | Admin | [Confirmed] |
| Customer | Admin (schema) | POS (create, visits, placeholder name), Admin (udhaar receipts) | Both | [Confirmed] |
| Udhaar Ledger Entry | Admin (schema) | Admin (payments); POS only if credit sales are enabled ([Open] OD-07) | Both | [Confirmed] |
| Cashier (identity, PIN hash, role, active) | Admin | Admin | POS | [Confirmed] |
| Terminal (name, location, device, lock, assigned cashier) | Admin | Admin | POS | [Confirmed] |
| Terminal session (who is signed in where, since when) | **POS** | POS | Admin | [Decision] — replaces the prototype's two-writer `terminal.cashier/since/online` fields |
| Employee, Staff Payment, Advance, Expense, Budget, Day Close | Admin | Admin | — | [Confirmed] |
| Store Settings | Admin | Admin | POS (edit limit, owner approval PIN hash, GST mode) | [Confirmed] |
| Activity Event | Both (insert-only outbox) | Both | Both | [Confirmed] shape; [Decision] transport |

### 4.3 How the prototype's two-writer fields are split

The prototype let both apps write `terminal.cashier`, `terminal.since`, `terminal.online`, `terminal.lastBill`. That makes ownership ambiguous, so production splits them **[Decision — ADR-001]**:

| Prototype field | Production location | Owner |
|---|---|---|
| `terminal.locked` | `staff.terminals.locked` | Admin |
| Admin "assign cashier" (`terminal.cashier` set by Admin) | `staff.terminals.assigned_cashier_id` | Admin |
| Admin "Sign out" | `staff.terminals.session_epoch` (+1 per forced sign-out) | Admin |
| POS sign-in (`terminal.cashier`, `since`) | `sales.terminal_sessions` (one open row per terminal) | POS |
| `terminal.online` | Derived from `sales.terminal_devices.last_seen_at` (heartbeat every 20 s; Offline if > 60 s) | POS |
| `terminal.lastBill` | Derived: `max(sales.bills.created_at)` per terminal | POS |

Admin never writes POS tables; it changes Admin-owned control fields and the POS Backend reacts (§6.3). This keeps one writer per row while preserving every confirmed behaviour (integration §3 A9–A13).

### 4.4 Enforcement

| Mechanism | What it guarantees | Owner |
|---|---|---|
| PostgreSQL role grants (`vp_admin_app`, `vp_pos_app`), column-level where listed | A backend cannot write data it doesn't own | Database owner (see [08 §2](08_TEAM_COLLABORATION_GUIDELINES.md)) |
| Single migration stream in `packages/database` with `CODEOWNERS` per schema folder | Only the owning team changes a schema; the other team reviews cross-schema changes | Database owner + schema owners |
| Integration test `grants.test.ts` in `packages/database` | Fails CI if grants drift from §4.1 | Database owner |

---

## 5. Change propagation (real-time)

### 5.1 Mechanism [Decision — ADR-002]

```mermaid
sequenceDiagram
    participant AFE as Admin Frontend
    participant ABE as Admin Backend
    participant PG as PostgreSQL
    participant PBE as POS Backend
    participant PFE as POS Frontend (Counter 1)
    AFE->>ABE: PATCH /api/admin/v1/terminals/POS-01 {locked:true}
    ABE->>PG: BEGIN; UPDATE staff.terminals; INSERT platform.app_events(type terminal.updated); COMMIT
    PG-->>ABE: NOTIFY vp_events (seq)
    PG-->>PBE: NOTIFY vp_events (seq)
    ABE-->>AFE: 200 {terminal}
    ABE-->>AFE: SSE event terminal.updated (Live terminals refresh)
    PBE->>PG: SELECT events WHERE seq > last_seen
    PBE-->>PFE: SSE event session.ended {reason: terminal_locked}
    PFE->>PFE: clear session, show "Counter locked from the back office"
```

1. **Transactional outbox.** Every state change that another app (or another screen) must see inserts a row into `platform.app_events` **in the same transaction** as the change. If the transaction rolls back, no event exists.
2. **Wake-up.** A trigger on `platform.app_events` calls `pg_notify('vp_events', seq::text)`. Notifications are only a wake-up signal; the event row is the source of truth.
3. **Fan-out.** Each backend holds one dedicated `LISTEN vp_events` connection, reads new rows by `seq`, filters by audience, and pushes them to connected browsers over **Server-Sent Events** (`GET /api/admin/v1/events/stream`, `GET /api/pos/v1/events/stream`).
4. **Gap recovery.** SSE messages carry `id: <seq>`. On reconnect, browsers send `Last-Event-ID`; the backend replays missed events from the table (retained 30 days). If the gap is older than retention, the backend sends `resync.required` and the client refetches its queries.
5. **Clients treat events as invalidation hints**, not as data to merge blindly: the frontend invalidates the matching TanStack Query keys and refetches (exception: the POS session-ended event, which acts immediately). This keeps the client simple and the server authoritative.

Why SSE rather than WebSockets: traffic is server → client only (commands go over REST), SSE works through nginx with plain HTTP, reconnects automatically with `Last-Event-ID`, and needs no extra library. Why LISTEN/NOTIFY rather than Redis or a broker: no extra infrastructure on one VPS, and the outbox keeps events transactional (ADR-002).

### 5.2 Event catalogue

Event names are `<entity>.<verb-past>`. Payloads are minimal (ids + the fields a client needs to decide what to refetch). Full schemas live in `@vp/api-core/events` (see [13 §7](13_API_CONTRACT_STRATEGY.md)).

| Event type | Emitted by | Audience | Activity-feed type (prototype `events[].type`) | Triggers |
|---|---|---|---|---|
| `product.updated` | Admin BE | POS, Admin | `price` | price/cost/margin/details/availability saves |
| `stock.changed` | Admin BE, POS BE | POS, Admin | `stock` (Admin-originated only) | receive, wastage, count; sale/edit stock deltas |
| `cashier.updated` | Admin BE | POS, Admin | `pos` | create, enable/disable, reset PIN, employee deactivation |
| `terminal.updated` | Admin BE | POS, Admin | `pos` | add, assign/clear, lock/unlock, forced sign-out |
| `settings.updated` | Admin BE | POS, Admin | — | GST mode, edit limit, owner PIN changed |
| `bill.completed` | POS BE | Admin, POS (other counters' Bill history) | `sale` | sale committed |
| `bill.edited` | POS BE | Admin, POS | `edit` | edit/void committed |
| `bill.customer_set` | POS BE | Admin, POS | — | mobile added to a past bill (dormant in v1 — WhatsApp excluded) |
| `customer.updated` | POS BE, Admin BE | Both | `sale` (udhaar receipt only) | upsert from POS, udhaar receipt |
| `terminal_session.changed` | POS BE | Admin, POS (sign-in screen "In use · {short}") | `pos` | sign-in, sign-out, forced end |
| `session.ended` | POS BE | the one affected POS terminal (targeted by `terminal_id`) | — | session closed by lock, sign-out, disable, reassignment, takeover, device revocation |
| `terminal.heartbeat_lost` / `terminal.heartbeat_restored` | POS BE (sweeper / heartbeat) | Admin | — | no heartbeat for 60 s / first heartbeat after an outage |
| `terminal_device.paired` | POS BE | Admin | `pos` | a device redeemed a pairing code (Admin refreshes the terminal card's paired state) |
| `day_close.changed` | Admin BE | Admin | — | day closed or reopened (Dashboard "Day not closed yet") |
| `expense.changed`, `staff.changed` | Admin BE | Admin | `expense`, `staff` | expenses, budgets, payroll |
| `resync.required` | either BE | the one client | — | replay gap too old |

The Admin bell and "Live counter activity" feed are **queries** over `platform.app_events` filtered to rows with an activity-feed type and `text` (the human sentence, e.g. "Bill VP-C-2627-000205 edited · refund ₹60"), replacing the prototype's 40-item array.

---

## 6. Authentication and session model

### 6.1 Admin users [Decision — ADR-006]

**[Confirmed]** The sign-in screen collects **"Mobile number"** and **"PIN"** and says "Owner and manager accounts only." / "Forgot PIN? Ask the owner to reset it." Credential checking, sign-out and timeouts are **[Unknown]** in the design.

| Aspect | v1 behaviour |
|---|---|
| Identity | `platform.admin_users` (mobile unique, role `owner` \| `manager`, `pin_hash`, `active`). Cashiers have **no** Admin login ([Decision] from the sign-in copy; [Open] OD-02 if product wants a cashier view). |
| Credential | Mobile + PIN. PIN length: 6 digits minimum is recommended; the design shows 4 dots — **[Open] OD-03**, default **6 digits** for back-office users. Hashed with Argon2id. |
| Session | Opaque 256-bit token, stored hashed in `platform.admin_sessions`; delivered as cookie `vp_admin_sid` — `HttpOnly; Secure; SameSite=Strict; Path=/api/admin`. No JWT (server-side revocation is required for staff departures). |
| Lifetime | Idle timeout 12 h, absolute 7 days ([Open] OD-04 confirms). Sliding refresh on activity. |
| Sign-out | `POST /api/admin/v1/auth/logout` — revokes the session row. A sign-out control is added to the user menu (the design has none — [Confirmed absent]; adding it is required for shared devices). |
| Lockout | 5 failed PINs per mobile in 15 min → 15 min lock; per-IP rate limit 20/min on the login route. |
| CSRF | `SameSite=Strict` same-origin cookie + required header `X-VP-Client: admin-web` on mutating requests. |
| PIN reset | Owner resets a Manager's PIN in Staff & roles ([Open] OD-05 — UI is "Add staff" Placeholder in v3). Owner's own PIN reset: CLI command on the server (`pnpm --filter @vp/admin-api cli reset-owner-pin`). |

### 6.2 POS terminals and cashiers [Decision — ADR-006]

Two layers of credential:

1. **Terminal credential (device).** A counter device must be *paired* once with a terminal record. The owner/manager generates a one-time 8-character pairing code in Admin → Cashiers & POS → terminal card ("Pair device"), types it on the counter's POS screen, and the POS Backend issues a long-lived device token stored as cookie `vp_pos_device` (`HttpOnly; Secure; SameSite=Strict; Path=/api/pos; Max-Age=400 days`). Unpaired browsers see only the pairing screen. The design's `device` field defaulting to "Not paired yet" implies pairing [Inferred]; the pairing UI itself is new → **[Open] OD-06** (default: build it, because otherwise anyone who finds the URL can try cashier PINs).
2. **Cashier session.** On a paired device the confirmed flow runs: "Pick a counter" → "Pick your name" → 4-digit PIN. With pairing, the counter is pre-selected by the device: the "Pick a counter" step is kept, other counters are shown read-only with their status, and a device signs in **only on its paired terminal** (PB-OQ-2). Sign-in on a terminal Admin has assigned to a different cashier is refused ("This counter is assigned to {short}. Ask the manager." — PB-OQ-3); the confirmed A11 effect "the assigned cashier's other sessions end" is applied at assignment time. The confirmed takeover rule still applies on the paired counter. The server verifies the PIN hash, opens a row in `sales.terminal_sessions`, and returns cookie `vp_pos_sid` (`HttpOnly; Secure; SameSite=Strict; Path=/api/pos`).

| Rule | Behaviour | Source |
|---|---|---|
| One cashier, one counter | Opening a session closes the cashier's other open session (reason `signed_in_elsewhere`). | [Confirmed] Store L385 |
| Takeover | Signing in on a counter in use ends the other cashier's session there (reason `taken_over`). | [Confirmed] POS L475 |
| Locked counter | Sign-in refused: "This counter is locked by the owner". | [Confirmed] |
| PIN errors | "Enter your 4-digit PIN", "Wrong PIN. Try again." | [Confirmed] |
| PIN lockout | 5 wrong PINs per cashier per terminal in 10 min → 5 min lock ("Too many tries. Wait 5 minutes or ask the manager."). | [Decision] — design has no limit ([Confirmed absent]) |
| Session idle | No idle timeout by default (counters stay signed in during the day); [Open] OD-04. | — |

### 6.3 How Admin controls end a POS session

The POS Backend validates the cashier session **on every request** (one indexed query) and **on every relevant event**:

| Admin action ([Confirmed] integration §3) | Admin writes | POS BE detects | POS message ([Confirmed]) |
|---|---|---|---|
| Lock (A12) | `terminals.locked = true` | locked terminal | "Counter locked from the back office" |
| Sign out (A13) | `terminals.session_epoch += 1` | session epoch < terminal epoch | "You were signed out from the back office" |
| Disable cashier (A9) / deactivate employee | `cashiers.active = false` | inactive cashier | "You were signed out from the back office" |
| Assign other cashier (A11) | `terminals.assigned_cashier_id = X` | session cashier ≠ assigned (when assigned is set) | "You were signed out from the back office" |
| Reset PIN (A10) | `cashiers.pin_hash`, `credential_version += 1` | **Not** a session end by default ([Confirmed] design keeps the session) — [Open] OD-08 | — |
| Move assignment to another counter (A11, QA E13) | new terminal's `assigned_cashier_id = X`; if X is signed in on their previous counter, that terminal's `session_epoch += 1` | epoch mismatch on the previous counter | "You were signed out from the back office" |
| Clear assignment ("— No cashier —") | `assigned_cashier_id = null`, `session_epoch += 1` | epoch mismatch | "You were signed out from the back office" |
| Takeover by another counter | (POS-side) | session closed with reason | "Signed in on another counter" — fixes [Confirmed] B11 wrong message |

When the POS BE ends a session it closes the `terminal_sessions` row (`ended_reason`), emits `terminal_session.changed`, and sends `session.ended {reason}` on that terminal's SSE stream. Any later request with the old cookie gets `401 SESSION_ENDED` with the same reason, so a POS that missed the SSE message still lands on the right screen.

### 6.4 Approval PINs for bill edits

**[Confirmed]** Restricted edits need a Manager cashier's PIN or the owner approval PIN (`settings.mgrPin`). Production rules [Decision]:

- Approval is verified **server-side** inside `POST /bills/{no}/edits`: the request carries `approvalPin`; the server matches it against active Manager cashiers' PIN hashes and the owner approval PIN hash, and stores `approved_by_cashier_id` or `approved_by_owner = true` plus the display name.
- **PIN uniqueness [Decision]:** no two active cashiers may share a PIN, and no cashier PIN may equal the owner approval PIN — fixes G15 (a cashier approving their own edit as owner). Because PINs are hashed, uniqueness is checked by verifying the candidate against the active set at creation/reset time (≤ 20 cashiers — cheap).
- A cashier's own PIN never approves their own restricted edit.

---

## 7. Authorization model

**[Decision — ADR-006]** Authorization is **enforced in the backends**; frontends only hide controls for usability. Each backend owns a single permission map in code.

### 7.1 Admin permissions

Permission keys are `area:action`. The baseline is the role behaviour enforced by the v3 design ([Confirmed] admin/roles-permissions.md "Enforced permission matrix"), corrected where the in-app matrix and design copy clearly intend a restriction that the prototype never checked. Every deviation is listed so product can overturn it ([Open] OD-01).

| Permission key | Owner | Manager | Basis |
|---|---|---|---|
| `dashboard:view` | ✅ | ✅ | Confirmed |
| `finance:view_cost_profit` (cost, margin, gross profit, stock value at cost, salary totals) | ✅ | ❌ — **fields omitted from API responses**, not masked client-side | Confirmed (matrix "See cost & profit"); [Decision] extends masking to Prices grid "Last cost" and Stock "value at cost" which the prototype left visible (C3) |
| `prices:enter_daily_cost` | ✅ | ✅ | Confirmed (C2) |
| `prices:toggle_availability` | ✅ | ✅ | Confirmed |
| `products:edit_details` | ✅ | ✅ | Confirmed |
| `products:edit_pricing` (cost, margin, price, update margins) | ✅ | ❌ | Confirmed |
| `stock:adjust` (add stock, wastage, count & correct) | ✅ | ✅ | Confirmed |
| `customers:view`, `customers:receive_payment` | ✅ | ✅ | Confirmed |
| `invoices:view`, `invoices:reprint` | ✅ | ✅ | Confirmed |
| `day_close:approve` | ✅ | ✅ | Confirmed (enforced logic); matrix differs (C6) |
| `day_close:reopen` | ✅ | ❌ | [Decision] label "Reopen · owner only" |
| `reports:view` | ✅ | ✅ | Confirmed |
| `employees:view` | ✅ | ✅ (amounts omitted) | Confirmed |
| `employees:manage` (add, edit, deactivate) | ✅ | ❌ | Confirmed |
| `payroll:pay` (salary, bonus) | ✅ | ❌ | Confirmed |
| `advances:pay` | ✅ | ✅ | Confirmed (C4) |
| `advances:change_emi` | ✅ | ❌ | Confirmed |
| `expenses:view`, `expenses:write`, `expenses:export` | ✅ | ✅ | Confirmed |
| `expenses:delete`, `budgets:edit` | ✅ | ❌ | Confirmed |
| `pos_admin:manage` (terminals, cashiers, pairing, lock, sign-out, reset PIN) | ✅ | ✅ | Confirmed (C8) |
| `staff:manage` (admin users) | ✅ | ❌ | Matrix "Staff & settings" owner only |
| `settings:edit` (GST mode, POS edit limit, owner approval PIN, shop profile) | ✅ | ❌ | [Decision] matrix "Staff & settings" owner only; prototype left it unchecked (C7) |
| `authenticated` (pseudo-key: any signed-in admin user) | ✅ | ✅ | Reads without a page-specific key: categories, product/stock lists used across pages, settings read, `me`, activity, SSE stream |

Keys reused for actions the matrix doesn't name: product create/archive → `products:edit_pricing` (AB-OQ-26); open next pay period → `payroll:pay`; manager accounts → `staff:manage`.

The "Viewing as" preview switch on Staff & roles is **[Decision] kept as a client-only preview for the Owner** (it renders the UI with the Manager permission set and hides cost fields client-side); it never changes server permissions. [Open] OD-01 may remove it.

### 7.2 POS permissions

Implemented exactly as the confirmed POS rule ([Confirmed] pos/roles-permissions.md "PIN requirement rule"), server-side:

```text
needsApproval(edit, actor):
  if actor.role == 'Manager': return null
  if bill.cashier_id != actor.cashier_id: return BILLED_BY_OTHER   // "Billed by {short}"
  if edit removes every line:             return VOID              // "Removing every item voids the bill"
  if refund > settings.edit_limit:        return REFUND_ABOVE_LIMIT // "Refund above ₹{limit}"
  return null
```

The function lives in `@vp/domain` so the POS Frontend can show the same "PIN needed" block before submit; the POS Backend re-runs it and is authoritative. [Open] OD-09 covers the Admin-matrix contradiction (G2) and per-edit vs per-bill limits (A5); default is the confirmed POS behaviour above.

---

## 8. Request lifecycle and error flow

```mermaid
sequenceDiagram
    participant FE as Frontend (api client)
    participant NG as nginx
    participant R as Fastify route
    participant MW as Hooks (requestId, auth, rate limit)
    participant S as Service
    participant RP as Repository (Kysely)
    participant PG as PostgreSQL
    FE->>NG: HTTPS request + X-Request-Id (uuid)
    NG->>R: proxy
    R->>MW: onRequest: requestId, session lookup, permission check
    MW-->>FE: 401/403 error envelope (if rejected)
    R->>R: Zod validation (params, query, body) -> 400 VALIDATION_FAILED
    R->>S: typed input + actor context
    S->>RP: domain operations inside db.transaction()
    RP->>PG: SQL (parameterised)
    PG-->>RP: rows / constraint error
    RP-->>S: domain objects / mapped DomainError
    S-->>R: result or throws AppError
    R-->>FE: 2xx JSON  |  error handler -> error envelope
```

### 8.1 Layer responsibilities (both backends)

| Layer | Allowed to | Never |
|---|---|---|
| **Route** (`*.routes.ts`) | Declare method, path, Zod schemas, required permission; call one service method; map result to HTTP status | Contain business rules, SQL, or try/catch for business errors |
| **Service** (`*.service.ts`) | Business rules, orchestration, transactions, emitting events (via outbox repository), throwing `AppError` subclasses | Know about HTTP (request/reply objects, status codes) |
| **Repository** (`*.repository.ts`) | Kysely queries; map rows ↔ domain types; translate PG constraint violations into typed errors | Contain business decisions; open their own transactions (they receive a `Transaction` or `Kysely` handle) |
| **Domain** (`@vp/domain`) | Pure calculations (money, quantity, pricing, totals, approval rule, payroll status) | IO of any kind |

### 8.2 Error envelope (identical in both backends)

Every non-2xx response body:

```json
{
  "error": {
    "code": "BILL_REVISION_CONFLICT",
    "message": "This bill changed on another counter. Showing the latest.",
    "requestId": "0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10",
    "details": { "currentRev": 3 }
  }
}
```

| Field | Rule |
|---|---|
| `code` | `UPPER_SNAKE_CASE`, stable, from the error-code registry in `@vp/api-core` ([13 §5](13_API_CONTRACT_STRATEGY.md#5-error-model)). Frontends branch on `code`, never on `message`. |
| `message` | Safe to show to the user. For business errors it is the **exact UI copy from the product docs** (e.g. "Wrong PIN. Try again."). For 5xx it is always "Something went wrong. Try again." — never a stack trace, SQL, table name or internal id. |
| `requestId` | Echo of `X-Request-Id` (generated by the backend if absent). Shown in the frontend error toast detail and attached to GlitchTip events, so support can correlate. |
| `details` | Optional, typed per code (e.g. `fieldErrors` for `VALIDATION_FAILED`). Never contains secrets or other users' data. |

**Logging rule:** 4xx business errors are logged at `info` without stack; 5xx and unexpected errors are logged at `error` and sent to GlitchTip with `requestId`, route, actor id (not name/mobile). PINs, session tokens, cookies and `Authorization` headers are redacted by the logger configuration in `@vp/server-core`.

---

## 9. Financial correctness rules

These rules apply to both backends and both frontends. They are **[Decision — ADR-005]** unless marked.

| # | Rule |
|---|---|
| F1 | **Money is stored and transported as integer paise** (`bigint` in PostgreSQL, `number` in TypeScript — safe up to ₹90 trillion). Never floats for money. Display formatting (`₹1,234.50`, Indian digit grouping) happens only in frontends via `@vp/domain` formatters. |
| F2 | **Quantities are integer milli-units** (`qty_milli`): 1.250 kg = 1250; 3 pieces = 3000. Matches the confirmed 3-decimal weight precision and removes the 2-decimal edit rounding bug ([Confirmed] B8). |
| F3 | **Line amount** = `roundHalfUp(price_paise × qty_milli / 1000)` paise. **Bill subtotal** = Σ line amounts. **Bill total** = subtotal rounded half-up to the whole rupee; **round off** = total − subtotal. (Matches confirmed `round2`/`round` behaviour expressed in paise.) |
| F4 | **The server computes every amount.** POS Frontend sends `{productId, qtyMilli, unitPricePaise}` per line (the price captured when the line was added) plus the total it displayed. POS Backend accepts the line's captured price if it equals the product's current price or a price in force within the last 30 minutes (F5), otherwise rejects with `PRICE_CHANGED`; it then recomputes every amount itself (see [06](06_POS_BACKEND_SPEC.md)). Frontend totals are previews. |
| F5 | **Price capture [Confirmed]:** a cart line keeps the price at the moment it was added (POS L335). The sale request carries that price; the server accepts it if it equals the product's current price **or** a price that product had within the last 30 minutes (`catalog.price_history`), else `PRICE_CHANGED`. |
| F6 | **Payments must equal the total** at sale time: Σ `bill_payments.amount_paise` (direction `sale`) = `bills.total_paise`. Enforced by the service and by a deferred constraint trigger. |
| F7 | **Stock changes are deltas** recorded in `inventory.stock_movements`; `inventory.stock_levels.on_hand_milli` is updated in the same transaction (`UPDATE … SET on_hand_milli = on_hand_milli + $delta`). Sales may drive stock negative, which sets `mismatch = true` ([Confirmed]). |
| F8 | **Daily totals are derived** from bills, payments and receipts by business date — never running counters ([Confirmed gap] G8, prototype "1 PM" bucket). |
| F9 | **Business date** = calendar date in `Asia/Kolkata` (stored timestamps are `timestamptz` UTC). [Open] OD-10 (shop may want a cut-off such as 04:00); default midnight IST. |
| F10 | **Document numbers are allocated by the server inside the committing transaction** from `platform.number_series` (row lock). Formats ([Confirmed]): `VP-C-{FY}-{6 digits}` bills, `VP-R-{FY}-{6}` credit notes, `VP-P-{FY}-{6}` udhaar receipts, `EMP-{3}`, `SAL-{5}`, `ADV-{3}`, `EXP-{4}`, `CSH-{3}`, `POS-{2}`. `{FY}` = financial-year code, e.g. `2627` for 1 Apr 2026 – 31 Mar 2027 [Inferred]; whether series reset each FY is [Open] OD-11 (default: reset). The POS top bar's "next bill" is a preview only ([Confirmed] B4). |
| F11 | **Idempotency:** every mutating POS command carries an `Idempotency-Key` (sales reuse the confirmed `txn`) — except credential-issuing or naturally idempotent calls: device pairing, sign-in, sign-out, heartbeat; Admin money-moving commands (receive payment, pay salary/advance, add stock, record wastage, save expense) also require it. See [13 §6](13_API_CONTRACT_STRATEGY.md#6-idempotency-and-concurrency). |
| F12 | **Append-only financial history:** bills are never updated in place after an edit except `rev`, `status`, `subtotal_paise`, `round_off_paise`, `total_paise` and timestamps (plus the customer fields once, while still empty — [14 §4.7](14_DATABASE_ARCHITECTURE.md#salesbills)); each edit writes `bill_edits` + `bill_edit_lines` + refund/collect `bill_payments` rows. Nothing financial is hard-deleted (expenses use soft delete with audit). |

---

## 10. Hardware boundary (POS)

**[Confirmed]** POS reads a USB scale through the browser **Web Serial API** at 9600 baud and prints to a thermal printer; printing in the prototype is simulated and the print protocol is [Unknown].

| Device | v1 approach [Decision — ADR-009] | Owned by |
|---|---|---|
| Weighing scale | `ScaleAdapter` interface in POS Frontend with `WebSerialScale` (confirmed parsing & stability rules) and `ManualEntryScale` ("Type weight"). The demo scale exists only in development builds. | POS Frontend |
| Thermal printer | `PrinterAdapter` interface with `BrowserPrintPrinter`: renders an 80 mm / 58 mm receipt HTML into a hidden iframe and calls `print()`. Counter PCs run Chrome/Edge with `--kiosk-printing` so no dialog appears. Paper width per terminal comes from `staff.terminals.printer_width_mm` ([Open] OD-12, fixes G5). ESC/POS over Web Serial/WebUSB is a future adapter. | POS Frontend (receipt content is built from the **server's bill response**, never the cart) |
| Android tablet counter | Web Serial is unavailable on Android browsers [Inferred]; that counter uses manual weight entry until [Open] OD-13 is decided. | POS Frontend |

Backends never talk to hardware.

---

## 11. Shared packages

Shared packages exist only where two or more applications must agree on **the same bytes**: the same calculation, the same wire contract, or the same database. Full rules, dependency directions and enforcement are in [07 §4](07_PNPM_WORKSPACE_ARCHITECTURE.md#4-shared-packages).

| Package | Why it exists | Consumers |
|---|---|---|
| `@vp/domain` | Calculations that must give identical results on preview (frontend) and authority (backend): money, quantity, bill totals, price-from-cost, approval rule, salary status, number/date formatting | all 4 apps |
| `@vp/api-core` | Wire primitives both APIs share: error envelope & code registry, pagination, SSE event envelope & event schemas, Zod helpers | all 4 apps |
| `@vp/admin-contracts` | Zod request/response schemas of the Admin API | admin-web, admin-api |
| `@vp/pos-contracts` | Zod request/response schemas of the POS API | pos-web, pos-api |
| `@vp/database` | Migrations (single stream), generated Kysely types, connection factory, grants test | admin-api, pos-api |
| `@vp/server-core` | Fastify plumbing both backends must do identically: error handler emitting the envelope, request id, logger with redaction, env loader, SSE hub, outbox listener, GlitchTip init | admin-api, pos-api |
| `@vp/ui-tokens` | The single brand design-token set (CSS custom properties incl. a POS density/motion override, TS constants), self-hosted font declarations, the icon set (Lucide-style, 1.75 stroke) and the Logo component — Admin and POS use the identical palette, fonts, status colours and icons [Confirmed by design extraction] | admin-web, pos-web |
| `@vp/receipt` | The thermal receipt renderer (80 mm / 58 mm, BILL / TAX INVOICE title, DUPLICATE / REVISED / VOIDED marks) and its `ReceiptModel` type. Shared because the bill **printed** by POS and the **preview** in Admin Invoices must be byte-for-byte the same document | admin-web, pos-web |
| `@vp/tsconfig`, `@vp/eslint-config` | Tooling configuration | all |

**Not shared (deliberately):** UI primitives such as Button, Chip, Modal, Toast, Table, Keypad. The palette is identical, but density, motion and input model differ by design — Admin uses 40 px controls, 200–280 ms decelerate motion, mouse/keyboard and bottom-right toasts; POS uses 44–96 px touch targets, ≤ 120 ms linear motion, function-key shortcuts and top-centre toasts. Sharing them would force one team's interaction model on the other or grow variant flags; shared **tokens** already guarantee visual consistency ([ADR-011](decisions/README.md)). Also not shared: API clients (each frontend owns its client) and business services (each backend owns its own).

---

## 12. Deployment topology (MilesPay VPS SM-L2)

Minimum production-ready setup, deliberately simple [Decision — ADR-012]. Full steps in [12 §8](12_DEVELOPMENT_WORKFLOW.md#8-release-and-deployment).

| Component | How it runs |
|---|---|
| nginx | Docker container; TLS via Let's Encrypt (certbot); serves `admin-web` and `pos-web` static builds; proxies `/api/admin/` and `/api/pos/` (SSE: `proxy_buffering off`, `proxy_read_timeout 1h`) |
| admin-api, pos-api | One Docker container each (`node:24-alpine`), `restart: unless-stopped`, health check `GET /healthz` (liveness) and `GET /readyz` (DB reachable) |
| PostgreSQL 17 | Docker container with a named volume; not exposed publicly; nightly `pg_dump` **plus an archive of the files volume** to `/var/backups/veggiepoint` kept 14 days plus weekly copy off the VPS ([Open] OD-21 destination) |
| Migrations | Run as a one-off container (`pnpm --filter @vp/database migrate:latest`) **before** new API containers start |
| Files | Expense bill photos on a host volume `/var/lib/veggiepoint/files`, served only through the Admin Backend with authorization |
| Release window | Deploy outside shop hours ([Open] OD-22 confirms hours). Rollback = redeploy previous image tag; migrations must be backward-compatible for one release (expand → migrate → contract). |

> **Blocker to verify:** the CPU/RAM/disk of plan SM-L2 is not in the documentation. The topology above needs ≈ 2 vCPU / 4 GB RAM / 40 GB SSD. If SM-L2 is smaller, PostgreSQL memory settings in [14 §9](14_DATABASE_ARCHITECTURE.md) must be reduced — tracked as [Open] OD-23.

---

## 13. Observability (GlitchTip)

GlitchTip is Sentry-API compatible, so the official Sentry SDKs are used [Decision — ADR-012]:

| App | SDK | GlitchTip project | Notes |
|---|---|---|---|
| admin-web | `@sentry/react` | `vp-admin-web` | Error boundary per route; source maps uploaded at build, not served publicly |
| pos-web | `@sentry/react` | `vp-pos-web` | Tag `terminal` (POS-NN), `cashier` id; never PINs or customer mobiles |
| admin-api | `@sentry/node` | `vp-admin-api` | Initialised in `@vp/server-core`; only 5xx/unexpected errors |
| pos-api | `@sentry/node` | `vp-pos-api` | Same |

`beforeSend` scrubs: `pin`, `approvalPin`, `pairingCode`, cookies, `Authorization`, mobile numbers (`\+?91[ -]?\d{5}[ -]?\d{5}` → `+91 XXXXX XXXXX`). Performance tracing is **off** in v1 (sample rate 0) to keep GlitchTip load trivial. Structured JSON logs (pino) go to container stdout; `docker logs` is sufficient for v1 — no log aggregation stack.

---

## 14. Explicitly out of scope

| Item | Status | Where it would attach later |
|---|---|---|
| WhatsApp bill sending (POS "Print + WhatsApp", "WhatsApp only", test message; Admin Invoices "WhatsApp") | **Excluded by project constraint.** v1 POS offers **Print** only; the customer mobile is still captured (confirmed business requirement). | A future `notifications` module in POS BE consuming `bill.completed` from the outbox — no other change needed. |
| Online store / online orders / online prices UI | Out of scope ([Confirmed] README) | `catalog.products.online_*` columns are **not** created in v1 (ADR-001 note) |
| Offline billing at the counter | Not designed ([Confirmed]); v1 requires connectivity ([Decision] ADR-007) | `txn` idempotency + server numbering already make an outbox-based offline mode addable |
| Discounts, hold bill (F8), card payments, cash drawer, barcode scanner | "next build" / absent ([Confirmed]) | — |
| GST tax computation | [Open] OD-14 | `settings.gst_mode` is stored; the receipt title switches "BILL"/"TAX INVOICE" (with the GSTIN line) in **both** the Admin preview and the POS printed bill, because both render `@vp/receipt` and the confirmed Admin toast says bills *print* as "Tax Invoice". No tax lines, HSN or tax split are computed. |
| UPI gateway / dynamic QR / auto-confirmation | Manual confirmation ([Confirmed]); QR payload [Open] OD-15 | — |
| PDF, Excel export/import | Placeholders ([Confirmed]); CSV export of expenses is in scope | — |
| Advance request/approval workflow | No v3 UI ([Confirmed]) | `staff.advances.status` already allows `requested` |

---

## 15. Future considerations

Recorded so v1 choices do not block them; **none are to be built now.**

- **WhatsApp:** event-driven sender off the outbox; needs provider choice, opt-in storage on `customers`, template management. Boundary impact: POS BE only.
- **Offline POS:** IndexedDB catalogue + outbox in POS FE; provisional numbers `VP-OFF-C{n}-NNNN` (Settings shows this series as fixed text [Confirmed]); server maps on sync.
- **Online store:** a fifth application with its own backend schema `online`; reuses `catalog` read grants and the outbox.
- **Scale-out:** not expected for one shop. If ever needed, LISTEN/NOTIFY + SSE works with multiple backend instances unchanged (each instance listens).
