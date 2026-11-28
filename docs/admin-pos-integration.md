# Admin Panel ↔ POS Integration

This document explains how the **Admin Panel v3** (back office) and **POS v3** (counter billing terminals) work together as one Veggie Point system. It covers the shared data, which app owns what, every confirmed data flow in each direction, authentication across both apps, and the end-to-end business flows that cross the boundary. Where the designs do not specify technical behaviour (transport, sync, offline, APIs), this document gives a recommended approach that is clearly labelled **[Proposed]**.

> **Evidence tags** — **[Confirmed]** directly established by the design markup or logic · **[Inferred]** strongly implied · **[Proposed]** recommended implementation, not in the design · **[Unknown]** cannot be established.
>
> **Sources** — `ui-refrence/Admin v3.dc.html` (cited as *Admin L…*), `ui-refrence/POS v3.dc.html` (*POS L…*), `ui-refrence/vp-store-v2.js` (*Store L…*). Both apps load the same `vp-store-v2.js`, which acts as the shared prototype backend.

**Related:** [Documentation home](README.md) · [Admin docs](admin/README.md) · [POS docs](pos/README.md) · [Admin data model](admin/data-model.md) · [POS data model](pos/data-model.md)

---

## Contents

1. [System architecture](#1-system-architecture)
2. [Shared data entities](#2-shared-data-entities)
3. [Admin → POS data flow](#3-admin--pos-data-flow)
4. [POS → Admin data flow](#4-pos--admin-data-flow)
5. [Synchronization strategy](#5-synchronization-strategy)
6. [Authentication and authorization](#6-authentication-and-authorization)
7. [API and event contracts](#7-api-and-event-contracts)
8. [End-to-end business flows](#8-end-to-end-business-flows)
9. [Integration gaps and contradictions](#9-integration-gaps-and-contradictions)

---

## 1. System architecture

### 1.1 What the designs establish

**[Confirmed]** Veggie Point is a single shop (Andheri, Mumbai; prices in ₹) with three customer- or staff-facing surfaces sharing **one data store**:

| Surface | Who uses it | Role in the system |
|---|---|---|
| **Admin Panel** | Owner ("Anil Shah" in the prototype), Manager ("Sunita"); a Cashier view is previewable | Back office: prices, products, stock, customers/udhaar, invoices, payments & day close, reports, employees & salary, expenses & advances, cashiers & POS terminals, staff & roles, settings. |
| **POS** | Cashiers and Manager-role cashiers, one per counter ("Counter 1", "Counter 2", "Counter 3") | Counter billing: weigh/select items, take Cash / UPI / Cash + UPI, record the customer's mobile, print or WhatsApp the bill, view and edit bills. |
| **Online store (customer app)** — *out of scope* | Online customers | Places online Orders. Admin v3 no longer has an Orders page; its data still exists in the shared store (see [§9](#9-integration-gaps-and-contradictions)). |

**[Confirmed]** In the prototype, both apps call the same functions on a shared `window.VP` object (Store L261–424). Every write goes through `commit(mutation, event)` (Store L213–222), which re-reads the latest copy, applies the change, increments a global revision number `rev`, prepends an **Activity Event** (last 40 kept), persists, and notifies all subscribers. Both apps subscribe (`VP.subscribe`) and re-render on every change, so a price saved in Admin appears on POS tiles immediately, and a bill completed on POS updates Admin's Dashboard KPIs with a count-up animation.

**[Confirmed — prototype mechanics, not production architecture]** Persistence is `localStorage['vp-proto-v1']`; cross-tab propagation is `BroadcastChannel('vp-proto')` plus the `storage` event (Store L204–211). This proves the *intended behaviour* ("live" sync across counters and the back office) but is not a production design.

### 1.2 Responsibilities

| Area | Admin Panel | POS |
|---|---|---|
| Catalogue & pricing | **Owns.** Creates/edits products, cost, margin, selling price, availability, stock tracking. | Reads; sells at the current price. |
| Stock | **Owns** adjustments: Add stock, Wastage, count correction (clears Mismatch). | Decrements stock on sale and adjusts it on bill edits; can drive stock below zero (raises Mismatch). |
| Counter bills | Reads (Invoices, Cashiers & POS → Billing history, Reports, Dashboard). No edit function in Admin. | **Owns.** Creates bills, edits/voids them, issues credit notes. |
| Customers & udhaar | **Owns** udhaar collections ("Receive payment"), ledger view. | Creates/updates customers from the mobile number on each bill; shows udhaar due. |
| Cashier identities & PINs | **Owns.** Create cashier, disable/enable, Reset PIN, link to employee. | Authenticates against them. |
| Terminals (counters) | **Owns.** Add terminal, assign/clear cashier, Lock/Unlock, Sign out. | Signs in/out; obeys locks and back-office sign-outs. |
| Bill-edit policy | Owns `settings.editLimit` / `settings.mgrPin` *in data* — but **no Admin v3 screen edits them**. | Enforces the policy client-side. |
| Employees, salary, expenses, advances | **Owns** (Admin-only). | Not involved. |
| Day close / cash reconciliation | **Owns** (Payments & day close). | No shift/day-close function. |
| GST mode | **Owns** (`settings.gst`). | **Does not read it** (see [§9](#9-integration-gaps-and-contradictions)). |

### 1.3 Architecture diagram

The first diagram is what the design confirms; the second is the recommended production shape.

```mermaid
flowchart LR
    subgraph Confirmed["Confirmed by design - shared prototype store"]
        ADMIN["Admin Panel v3"]
        POS1["POS - Counter 1"]
        POS2["POS - Counter 2"]
        APP["Online store app - out of scope"]
        STORE[("Shared store vp-store-v2.js")]
        EVENTS["Activity events - last 40"]
        ADMIN <-->|"read and commit"| STORE
        POS1 <-->|"read and commit"| STORE
        POS2 <-->|"read and commit"| STORE
        APP <-->|"orders and cart"| STORE
        STORE --> EVENTS
        EVENTS -->|"bell and live feeds"| ADMIN
    end
```

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        ADM["Admin Panel - web"]
        P1["POS terminal - local DB and outbox"]
        P2["POS terminal - local DB and outbox"]
    end
    subgraph Backend["Proposed backend"]
        API["Application API"]
        DB[("Primary database")]
        BUS["Event stream"]
        AUTH["Auth service"]
    end
    HW["Scale and thermal printer"]
    ADM -->|"commands"| API
    P1 -->|"sales and edits via outbox"| API
    P2 -->|"sales and edits via outbox"| API
    API --> DB
    API --> BUS
    BUS -->|"catalogue, cashier, terminal changes"| P1
    BUS -->|"catalogue, cashier, terminal changes"| P2
    BUS -->|"sales, edits, sign-ins"| ADM
    AUTH --- API
    P1 --- HW
```

**[Proposed]** A central API + database as the source of truth, with each POS terminal holding a local copy of the catalogue and cashier list plus an outbox of unsynced sales, and a push channel (WebSocket/SSE or similar) for change events. No provider or technology is specified by the design.

---

## 2. Shared data entities

Entity names follow the [Admin data model](admin/data-model.md) and [POS data model](pos/data-model.md).

| Entity | Created / owned by | Consumed by | Updated by | Notes |
|---|---|---|---|---|
| **Product** (`products[]`) | Admin (Prices & stock, Products) | POS (tiles, search, keypad, bill history) | Admin (price, cost, margin, availability, stock adjustments); POS (stock decrement on sale/edit; sets `mismatch`) | Source of truth: **Admin**. POS never changes price. "Add product" in Admin v3 is **Placeholder** ("Demo only: new product not added"). |
| **Category** (`CATS`) | Design constant: Vegetables, Leafy, Fruits, Dairy, Staples, Oil & Ghee, Snacks | Both | Nobody | Not editable in either app. |
| **Price-change mark** (`priceAt{pid}`) | Admin price/cost/margin saves | POS | Admin | POS tile flashes if the price changed < 2.5 s ago (POS L612). |
| **Counter Bill** (`bills[]`, `VP-C-2627-NNNNNN`) | POS (`posSale`) | Admin (Invoices, Billing history, Reports, Dashboard, Cashiers & POS KPIs) | POS (`editBill`, `setBillCustomer`) | Source of truth: **POS**. Statuses `Completed` / `Edited` / `Voided`. |
| **Bill Edit Log entry** (`bill.log[]`) | POS (`editBill`) | Admin (Invoices revision note, Billing history, "Bill edits today" KPI) | — (append-only) | Holds `by`, `terminal`, `approvedBy`, `reason`, `from`, `to`, `delta`, `removed`, `added`, `cn`, `refunds`, `prevLines`. |
| **Credit Note** (`VP-R-2627-NNNNNN`) | POS (edit that lowers the total) | Admin (Invoices) | — | Number only, stored on the log entry; no separate document entity. |
| **Daily Sales Summary** (`sales{cash, upi, credit, bills}`, `hourly[]`) | Store | Admin (Dashboard, Payments & day close, Reports "Today") | POS (`posSale`, `editBill`); Admin (`receivePayment` adds to cash) | No date boundary in the design — see [§9](#9-integration-gaps-and-contradictions). |
| **Customer** (`customers[]`) | Both: online app/seed and POS (`saveCustomer`, tag "Counter") | Admin (Customers), POS (mobile lookup, "Udhaar ₹…" chip) | POS (`visits`, `last`, `name` if blank); Admin (`receivePayment` → `due`) | Matched by the **last 10 digits of the mobile number**. |
| **Udhaar Ledger Entry** (`customer.ledger[]`) | POS credit sale / credit-mode edit; Admin "Receive payment" | Admin (customer drawer) | — | POS v3 has **no Udhaar payment mode**; credit lines only arise from seed data or credit-mode bill edits. |
| **Cashier** (`cashiers[]`, `CSH-NNN`) | Admin (Create cashier, Add employee with "POS login") | POS (sign-in grid, PIN check, Manager approvals, names in history) | Admin (enable/disable, Reset PIN) | Source of truth: **Admin**. Role `Cashier` or `Manager`. Optional link `emp` → Employee. |
| **Terminal** (`terminals[]`, `POS-NN`) | Admin (Add POS terminal) | POS (sign-in, top bar, menu), Admin (Live terminals) | Admin (assign/clear cashier, Lock/Unlock, Sign out); POS (`posSignIn`/`posSignOut`, `lastBill`) | Shared, two-writer entity. `device` is **not** read by POS. |
| **Employee** (`employees[]`, `EMP-NNN`) | Admin | Admin only (POS sees the linked Cashier) | Admin | Deactivating an employee also disables the linked cashier (Admin L1242). |
| **Store Settings** (`settings`) | Store defaults | POS reads `editLimit` (₹500) and `mgrPin`; Admin reads `gst`, `paused` | Admin (`setGst`, `setPaused`) | `editLimit` and `mgrPin` have no editing UI in Admin v3. |
| **Activity Event** (`events[]`) | Every `commit` with an event | Admin (bell panel, "Live counter activity" feed) | — | POS emits `sale`, `edit`, `pos` events. |

```mermaid
erDiagram
    EMPLOYEE ||--o| CASHIER : "may have POS login"
    CASHIER ||--o| TERMINAL : "signed in on"
    TERMINAL ||--o{ COUNTER_BILL : "rings up"
    CASHIER ||--o{ COUNTER_BILL : "bills"
    COUNTER_BILL ||--|{ BILL_LINE : contains
    BILL_LINE }o--|| PRODUCT : "sells"
    COUNTER_BILL ||--o{ BILL_EDIT_LOG : "revised by"
    BILL_EDIT_LOG |o--o| CREDIT_NOTE : "issues"
    CUSTOMER ||--o{ COUNTER_BILL : "mobile on bill"
    CUSTOMER ||--o{ UDHAAR_LEDGER_ENTRY : "owes or pays"
    PRODUCT }o--|| CATEGORY : "in"
```

**[Inferred]** A Counter Bill links to a Customer only by name and formatted mobile (`cust`, `mobile`), not by customer ID (Store L315, L333).

---

## 3. Admin → POS data flow

Each row is a confirmed relationship. "Sync urgency" is a **[Proposed]** classification.

| # | What Admin creates/updates | Admin screen & handler | Data affected | How POS uses it | When it changes | Sync urgency |
|---|---|---|---|---|---|---|
| A1 | **Selling price** (manual) | Prices & stock → edit grid → "Review" → save. `V.setPrices(map)` (Admin L1428). Toast: "N prices saved · live on POS and app". | `product.price`, `priceAt` | Tile price, new cart lines, keypad totals. | **[Confirmed]** POS re-renders at once; tile flashes. **Lines already in a cart keep the price captured when they were added** (POS L335). | Immediate |
| A2 | **Today's cost → price** | Prices & stock cost entry: `V.setDailyCosts(map)` (Admin L962; Store L338–341) — price = round(cost × (1 + margin%)) | `cost`, `price`, `onPrice`, `yday`, `ycost`, `priceAt` | Same as A1 (POS reads only `price`). | Same as A1. | Immediate |
| A3 | **Margins** | "Update margins" drawer: `V.setMargins` (Admin L991) | `margin`, `onMargin`, `price`, `onPrice` | Same as A1. | Same as A1. | Immediate |
| A4 | **Product details** | Products → product form: `V.updateProduct(pid, patch)` (Admin L770) | `name`, `hi`, `cat`, `unit`, `mrp`, `track`, `stock`, `buffer`, `online` … | Tile name, local name, unit (weighed vs counted), stock label. | Immediate re-render. | Immediate |
| A5 | **Availability** (untracked items) | Prices & stock "Available / Out of stock" toggle and Products: `V.toggleAvail` (Admin L951, L1402) | `avail` | Untracked + unavailable → tile shows "OUT" and is disabled (POS L611, L348). Tracked products ignore `avail`. | Immediate. | Immediate |
| A6 | **Stock adjustments** | Stock & wastage: "Add stock" `V.addStock`, Wastage `V.addWastage`, count correction `V.correctStock` (Admin L779–791) | `stock`, `mismatch` | Tile stock label (amber at ≤ 2), oversell warning in keypad. | Immediate. | Near-real-time |
| A7 | **Create cashier** | Cashiers & POS → "Create cashier": `V.addCashier`, optional `V.updateTerminal(term, {cashier, online:true})` (Admin L1310). Validation: "Enter a name or link an employee." · "PIN must be 4 digits." · "An active cashier with this name already exists." · "Pick a different PIN. Another cashier uses it." | new `cashiers[]` row (`CSH-NNN`, `pin`, `role`, `emp`) | Appears on the POS sign-in grid immediately. If assigned to a counter, any cashier signed in there is replaced and force-signed-out. | Immediate. | Immediate |
| A8 | **Add employee with POS login** | Employees & salary → "Add employee", role Cashier or Store manager, "POS login" on: `V.addEmployee` + `V.addCashier` with a random 4-digit PIN (Admin L1246–1259). Toast shows "· POS CSH-NNN · PIN NNNN". | Employee + Cashier (`role` Manager if Store manager) | New cashier on POS sign-in grid. | Immediate. | Immediate |
| A9 | **Disable / enable cashier** | Cashiers tab toggle: `V.updateCashier(id, {active})` (Admin L1283). Toast "… disabled · signed out of all counters". Also triggered by deactivating the linked employee (Admin L1242). | `cashier.active`; store clears the cashier from all terminals (Store L388) | Hidden from sign-in; **if signed in, POS force-signs-out** with "You were signed out from the back office" (POS L275). | Immediate. | Immediate (security) |
| A10 | **Reset PIN** | Cashiers tab "Reset PIN": random 4-digit PIN, shown in toast "New PIN for … : NNNN" (Admin L1284) | `cashier.pin` | Next sign-in and next Manager approval use the new PIN. Current session is **not** ended. No uniqueness check against other cashiers' PINs; the PIN is visible only in the 2.5 s toast. | Immediate. | Immediate (security) |
| A11 | **Assign / clear cashier on a counter** | Live terminals → cashier dropdown (`— No cashier —`): `V.updateTerminal(id, {cashier, online:true} or {cashier:null})` (Admin L1276) | `terminal.cashier`, `since`; the cashier is removed from any other terminal | The previously signed-in cashier on that counter is force-signed-out, and the assigned cashier's session on any other counter ends too. **[Confirmed]** Assigning does **not** sign the cashier in on the device; they still sign in with their PIN. | Immediate. | Immediate |
| A12 | **Lock / Unlock counter** | Live terminals "Lock"/"Unlock": `V.updateTerminal(id, {locked})` (Admin L1277). Toast "Counter 1 locked · cashier signed out". | `terminal.locked` | Locked counter is disabled on sign-in ("This counter is locked by the owner"); an active session ends with "Counter locked from the back office" (POS L275, L284). **[Confirmed]** Lock does **not** clear `terminal.cashier`, so after Unlock Admin shows the old cashier as "Billing" again although their POS session has ended. | Immediate. | Immediate (security) |
| A13 | **Sign out a counter** | Live terminals "Sign out": `V.posSignOut(id, 'admin')` (Admin L1278) | `terminal.cashier = null`, `since = null`; event "… signed out of Counter 1 by admin" | POS session ends: "You were signed out from the back office". | Immediate. | Immediate |
| A14 | **Add POS terminal** | Cashiers & POS → "Add POS terminal": `V.addTerminal({name, location, device})` (Admin L1318). Validation: "Name the counter." · "A counter with this name already exists." | new `terminals[]` row (`POS-NN`, `device` default "Not paired yet", `online:false`) | Appears in the POS "Pick a counter" list. | Immediate. | Immediate |
| A15 | **Udhaar payment received** | Customers → customer drawer → "Receive payment": `V.receivePayment(cid, amt)` (Admin L814) → receipt `VP-P-2627-NNNNNN` | `customer.due`, `ledger`, `sales.cash` | POS mobile lookup shows the reduced "Udhaar ₹…" chip. | Immediate. | Near-real-time |
| A16 | **Bill-edit policy** | **No Admin v3 UI.** Store defaults `settings.editLimit = 500`, `settings.mgrPin = '1234'` (Store L92). | — | POS reads both live at each edit (POS L310–313). | — | Immediate (if made editable) |
| A17 | **GST mode** | Settings → "Not registered" / "Regular GST": `V.setGst` (Admin L906). Toast "Bills now print as “Tax Invoice”". | `settings.gst` | **[Confirmed] Not read by POS v3** — bills are unaffected. | — | See [§9](#9-integration-gaps-and-contradictions) |

```mermaid
sequenceDiagram
    actor Owner
    participant Admin as Admin Panel
    participant Store as Shared store
    participant POS as POS Counter 1
    Owner->>Admin: Lock on Counter 1
    Admin->>Store: updateTerminal POS-01 locked true
    Store-->>Admin: rev+1, toast Counter 1 locked
    Store-->>POS: change notification
    POS->>POS: onStore checks terminal locked
    POS-->>POS: end session, show Counter locked from the back office
    Note over POS: Sign-in screen shows Counter 1 as Locked and disabled
```

---

## 4. POS → Admin data flow

| # | What POS generates | Trigger & store call | Data written | Admin module that shows it | If sync fails **[Proposed]** |
|---|---|---|---|---|---|
| P1 | **Counter Bill** | "Cash received · Complete" / "Payment received" / "Both received · Complete" → `VP.posSale(lines, pays, meta)` (POS L360; Store L305–319) | New bill (`no`, `lines`, `sub`, `total`, `off`, `pays`, `at`, `cashier`, `terminal`, `cust`, `mobile`, `txn`, `rev:1`, `status:'Completed'`) | Invoices; Cashiers & POS → Billing history, per-cashier and per-terminal KPIs; Dashboard; Reports "Today" | Keep the bill locally with its `txn`, print normally, retry; the server dedupes on `txn`. |
| P2 | **Stock decrement** | Same `posSale` | `stock -= qty` for tracked products; `mismatch = true` if stock goes below zero | Stock & wastage (Mismatches tab), Dashboard "Needs attention" ("1 stock mismatch · Onion sold below zero"), Prices & stock stock column | Recompute from bills on the server; Mismatch raised server-side. |
| P3 | **Sales totals** | Same `posSale` | `sales.cash/upi/credit += …`, `sales.bills++`, `hourly[…] += total` | Dashboard KPIs ("Sales today", "Bills & orders", "Cash", "UPI", "Payment split", "Sales by hour"), Payments & day close, Reports | Derive totals from bills, not from counters. |
| P4 | **Customer record** | After the sale, `VP.saveCustomer` (POS L361); also via WhatsApp send | New customer (`tags:['Counter']`, `visits:1`) or existing `visits++`, `last` | Customers page | Upsert by mobile on the server. |
| P5 | **Bill customer mobile** | "Add number & send" / Bill history WhatsApp → `VP.setBillCustomer` | `bill.mobile`, `bill.cust` if Walk-in | Invoices | Idempotent upsert. |
| P6 | **Bill edit / void** | Bill history → "Edit bill" → save → `VP.editBill(no, lines, {by, terminal, reason, mode, expectRev, approvedBy})` (POS L321; Store L349–381) | New lines, `total`, `pays` (net per mode), `rev+1`, `status` Edited/Voided, log entry, credit note `VP-R-2627-…` when the total falls, stock returned/taken, `sales` and `hourly` adjusted, `sales.bills-1` on void | Invoices (revision note), Billing history (status chips "Completed / Edited / Voided"), "Bill edits today" KPI and refunds, Live counter activity feed, bell | Must not be blindly retried: send with `expectRev`; on conflict, show "This bill changed on another counter. Showing the latest." (already designed). |
| P7 | **Udhaar change from an edit** | `editBill` in credit mode | `customer.due += delta`, ledger "Bill edited … · udhaar reduced/added" (prototype posts to Mr. Khan) | Customers drawer | As P6. |
| P8 | **Sign-in / sign-out** | `VP.posSignIn` / `VP.posSignOut` (POS L291, L293) | `terminal.cashier`, `since`, `online:true`; events "Ramesh signed in on Counter 1" | Live terminals (status Billing / Idle / Offline / Locked, "since 9:12 AM"), Cashier accounts KPI "on duty", Dashboard, bell | Sign-in requires the server **[Proposed]** (PIN check); see §6. |
| P9 | **Activity events** | Every POS commit with an event: `sale`, `edit`, `pos` | `events[]` | Bell panel; Cashiers & POS "Live counter activity" (filters `sale`/`edit`/`pos`, last 8) | Server-generated **[Proposed]**. |

**[Confirmed] Not sent by POS** (so Admin cannot show it): reprint count / "DUPLICATE" copies, change given on cash, print-vs-WhatsApp choice and send status, customer `spend`, any shift or day close, discounts, card payments, `terminal.online = false`.

```mermaid
sequenceDiagram
    actor Cashier
    participant POS as POS Counter 1
    participant Store as Shared store
    participant Admin as Admin Panel
    Cashier->>POS: Pay, Cash received Complete
    POS->>Store: posSale lines, pays, meta with txn
    alt txn already recorded
        Store-->>POS: existing bill number, no writes
    else new sale
        Store->>Store: bill VP-C-2627-NNNNNN, stock minus qty, mismatch if below zero
        Store->>Store: sales and hourly updated, event Counter bill
        Store-->>POS: bill number
    end
    POS->>Store: saveCustomer mobile
    Store-->>Admin: change notification
    Admin->>Admin: KPIs count up, invoice listed, bell event, mismatch in Needs attention
```

---

## 5. Synchronization strategy

### 5.1 Confirmed from design

| Behaviour | Evidence |
|---|---|
| Changes are expected to appear **live** on the other app without refresh: Admin price save says "live on POS and app"; POS tiles flash on price change; Admin KPIs animate when sales arrive; Admin "Live terminals" and "Live counter activity". | Admin L1428, POS L612, Admin `onStore()` L705–720, Admin L1280 |
| **Duplicate-sale prevention:** each opening of the payment panel creates a transaction id `txn` = `{terminal}-{time base36}-{random}`; `posSale` returns the existing bill if that `txn` was already recorded. | POS L294; Store L306, L309 |
| **Optimistic concurrency on bill edits:** the edit carries `expectRev`; a mismatch returns `conflict` and POS shows "This bill changed on another counter. Showing the latest." | Store L353, L357; POS L321 |
| **Back-office control is enforced on the next change notification:** POS re-validates its session (terminal exists, not locked, still assigned to this cashier, cashier active) every time the store changes. | POS L271–278 |
| A global revision counter `rev` increments on every write; the prototype re-reads the latest copy before writing so two counters "never overwrite each other". | Store L213–222 |
| **Offline is not designed.** There is no offline banner, queue or sync indicator; an `offlineTop` binding is fixed to `'0'`. Admin shows a terminal status "Offline", but POS never sets `online = false`. | POS L640; Store L385–386; Admin L1273 |

### 5.2 Proposed

| Concern | Recommendation **[Proposed]** |
|---|---|
| **Transport** | Server-authoritative API for commands. Push channel (WebSocket/SSE) for change events to Admin and to every POS terminal. Scheduled polling is a fallback only. |
| **Event-driven updates** | Emit domain events matching the prototype's event types (`price`, `stock`, `sale`, `edit`, `pos`, `staff`, `expense`, `store`). Clients patch local state from events and re-fetch on gaps (event sequence number ≈ prototype `rev`). |
| **Offline POS** | Keep a local catalogue, cashier list (PIN hashes) and terminal state on each counter. Allow billing offline: assign a provisional local bill number, queue `posSale` commands in an outbox, print normally, and mark the bill "pending sync" in Bill history. Block **bill edits** while offline (they need the latest `rev`), or allow only own-bill edits with server re-validation on reconnect. |
| **Local persistence** | Durable local store (e.g. IndexedDB/SQLite) for catalogue, outbox and recent bills. |
| **Retries** | Exponential backoff with jitter. The outbox is replayed in order per terminal. |
| **Duplicate prevention & idempotency** | Keep the designed `txn` as the idempotency key for sales. Add idempotency keys to every mutating command (edits, receive payment, stock). |
| **Bill numbering** | Server allocates the final `VP-C-2627-NNNNNN` (the POS top bar's "next bill" is only a preview, POS L642). For offline bills, use a per-terminal provisional series, mapped on sync. |
| **Conflict resolution** | Bills: optimistic concurrency (`expectRev`) as designed. Stock: server applies deltas (never absolute values from POS), so concurrent sales and Admin adjustments commute; negative stock raises Mismatch rather than rejecting a sale. Prices: last-write-wins from Admin, and a sale is priced at the time the line was added. |
| **Security-critical changes** | Lock, sign-out, disable cashier and Reset PIN must take effect on the server at once (reject further commands from that session) and be pushed to the terminal. An offline terminal applies them on reconnect. |
| **Consistency & recovery** | Derive Daily Sales Summary, hourly figures and stock movement from bills and adjustments server-side, rather than incrementing counters as the prototype does. This also fixes the day-boundary and "1 PM slot" prototype artefacts. |
| **Sync status visibility** | Use the existing Admin "Live terminals" statuses (Billing / Idle / Offline / Locked) driven by heartbeats. Add an outbox count and "last synced" time to the POS "Counter devices" popover. |

```mermaid
flowchart TD
    SALE["Cashier completes payment"] --> LOCAL["Write bill to local store with txn"]
    LOCAL --> PRINT["Print or WhatsApp bill"]
    LOCAL --> OUTBOX["Add posSale command to outbox"]
    OUTBOX --> ONLINE{"Server reachable?"}
    ONLINE -->|"Yes"| SEND["Send command with txn"]
    ONLINE -->|"No"| WAIT["Keep queued, show pending sync"]
    WAIT --> RETRY["Retry with backoff"]
    RETRY --> ONLINE
    SEND --> DEDUPE{"txn already recorded?"}
    DEDUPE -->|"Yes"| ACK["Return existing bill number"]
    DEDUPE -->|"No"| COMMIT["Server commits bill, stock delta, totals"]
    COMMIT --> EVENT["Publish sale event"]
    EVENT --> ADMINUP["Admin dashboard and invoices update"]
    ACK --> CLEAR["Remove from outbox, store final number"]
    COMMIT --> CLEAR
```

*(The whole diagram is **[Proposed]**, except the `txn` dedupe step, which is confirmed.)*

---

## 6. Authentication and authorization

### 6.1 Confirmed from design

| Topic | Admin Panel | POS |
|---|---|---|
| **Sign-in** | A sign-in form followed by a short welcome intro. The prototype marks the session in `sessionStorage['vp-admin-auth']`; the credential check is not designed (sign-in succeeds after a delay; Admin L735). See [App shell & login](admin/pages/app-shell-and-login.md). | "Pick a counter" → "Pick your name" → 4-digit PIN (Admin-managed `cashier.pin`). Errors: "Pick a counter", "This counter is locked by the owner", "Pick your name", "Enter your 4-digit PIN", "Wrong PIN. Try again." (POS L280–291). See [Sign in to a counter](pos/pages/sign-in-to-a-counter.md). |
| **Identity** | The prototype user is "Anil Shah · Owner". | A **Cashier** record (`CSH-NNN`), optionally linked to an **Employee** (`EMP-NNN`). The Owner is not a cashier; the Owner's approval PIN is `settings.mgrPin`. |
| **Roles** | `Owner`, `Manager`, `Cashier`. Staff & roles has a **"Viewing as"** switch (toast "Viewing as Manager · cost and profit hidden") that previews the panel per role. Most checks are `role === 'Owner'` (cost/profit shown as a lock icon for others). | `Cashier` or `Manager` (on the cashier record). A Manager can edit any bill without a PIN; a Cashier needs a Manager/Owner PIN to edit another cashier's bill, to void, or to refund more than `editLimit` (₹500). |
| **Session** | Per browser session (`sessionStorage`). | Per browser session (`sessionStorage['vp-pos-v3-session']` = `{term, csh}`). Re-validated on every store change. One cashier can be signed in on only one counter: signing in elsewhere ends the other session (Store L385). |
| **Store-level / staff access** | Single shop. Admin controls who can bill (enable/disable cashier), where (assign, lock) and with which PIN. **[Confirmed]** The sidebar is not filtered by role; only Employees & salary, Expenses & advances and Cashiers & POS show a lock card to the Cashier view. Cashiers & POS has no Owner check, so a Manager can also lock counters, disable cashiers and reset PINs. | Obeys these controls immediately (§3 A9–A13). |
| **Logout** | **[Unknown]** — no Admin sign-out action is defined in v3. | Cashier menu → sign out (`posSignOut`). Forced sign-out by the back office, with messages "Counter locked from the back office" or "You were signed out from the back office". |
| **Session expiry / PIN lockout** | **[Unknown]** | **[Unknown]** — no timeout, no attempt limit (a wrong PIN shakes the dots and clears the input). |

The in-app "Staff & roles" permission matrix (Admin L903) declares, for Owner / Manager / Cashier: Bill at the counter ✓/✓/✓ · Discount up to 5% or ₹50 ✓/✓/✓ · Bigger discounts ✓/✓/PIN · Cancel or return a bill ✓/✓/PIN · Edit a completed bill ✓/✓/"own · PIN" · Cashiers & POS terminals ✓/✓/— · Employees & salary ✓/view/— · Change prices ✓/✓/— · See cost & profit ✓/—/— · Stock & wastage ✓/✓/view · Approve day close ✓/reopen/— · Staff & settings ✓/—/—. Where this matrix disagrees with the enforced logic, see [§9](#9-integration-gaps-and-contradictions) and the role docs ([Admin](admin/roles-permissions.md), [POS](pos/roles-permissions.md)).

```mermaid
sequenceDiagram
    actor C as Cashier
    participant POS
    participant Store as Shared store
    participant Admin
    C->>POS: Pick counter, pick name, enter PIN
    POS->>Store: read terminal and cashier
    alt locked, inactive or wrong PIN
        POS-->>C: error message, PIN cleared
    else valid
        POS->>Store: posSignIn terminal, cashier
        Store-->>Admin: terminal shows Billing since time
        POS-->>C: billing screen, toast signed in
    end
    Admin->>Store: Lock, Sign out, disable cashier or reassign
    Store-->>POS: change notification
    POS-->>C: session ended with back-office message
```

### 6.2 Proposed

- **[Proposed]** A single identity service for back-office users (Owner, Manager) with password or OTP login, server-side sessions/tokens, idle timeout and explicit sign-out. The design specifies none of these.
- **[Proposed]** Cashier PINs stored hashed and verified server-side (with an offline-capable cached hash on the terminal). Rate-limit failed attempts per cashier and terminal. Show Reset PIN results only to the Owner.
- **[Proposed]** Enforce bill-edit permissions **server-side** as well (POS enforces them client-side only; the store does not re-check). Record `approvedBy` from a verified PIN.
- **[Proposed]** Bind each terminal to a registered device (the design's `device` field and "Not paired yet" default suggest pairing), so a terminal token is needed in addition to the cashier PIN.

---

## 7. API and event contracts

The design contains **no API endpoints**. The contracts below are named after the confirmed store functions. Every row's *transport* is **[Proposed]**; the **Status** column says whether the operation and payload themselves are confirmed by the design. No URLs are given on purpose.

| Event / operation | Direction | Trigger | Payload (from design) | Response | Failure handling | Status |
|---|---|---|---|---|---|---|
| `posSale` | POS → Admin | Payment completion | `lines[{pid, qty, price}]`, `pays{cash?, upi?, credit?}`, `meta{cashier, terminal, txn, cust?, mobile?}` | Bill number `VP-C-2627-NNNNNN` | Duplicate `txn` → existing number (confirmed). Network failure → outbox retry (proposed). | Operation **Confirmed**; transport **Proposed** |
| `editBill` | POS → Admin | Save in Bill history edit mode | `no`, `newLines[{pid, qty, price}]`, `{by, terminal, reason, mode: cash/upi/credit, expectRev, approvedBy}` | `{ok, delta, cn, total, voided, refunds}` | `Bill not found` · `This bill is already voided` · `conflict` (confirmed) | Operation **Confirmed**; transport **Proposed** |
| `saveCustomer` | POS → Admin | After a sale / WhatsApp send | `{mobile, name?}` | customer id | Invalid mobile (≠ 10 digits) → null (confirmed) | Operation **Confirmed** |
| `setBillCustomer` | POS → Admin | "Add number & send" | `no`, `{mobile, name?}` | — | — | Operation **Confirmed** |
| `posSignIn` / `posSignOut` | POS → Admin (and Admin → POS for sign-out) | Sign-in, cashier sign-out, Admin "Sign out" (`by: 'admin'`) | `{terminal, cashier}` / `{terminal, by?}` | — | Sign-in validation messages (confirmed) | Operation **Confirmed** |
| `product.changed` (`setPrices`, `setDailyCosts`, `setMargins`, `updateProduct`, `toggleAvail`) | Admin → POS | Admin saves | `{pid, price, name, unit, track, avail, stock …}`, `priceAt` | — | POS keeps last known catalogue (proposed) | Operations **Confirmed**; event **Proposed** |
| `stock.changed` (`addStock`, `addWastage`, `correctStock`) | Admin → POS | Stock & wastage actions | `{pid, qty, reason?}` / `{pid, actual}` | — | Apply as deltas (proposed) | Operations **Confirmed**; event **Proposed** |
| `cashier.changed` (`addCashier`, `updateCashier`) | Admin → POS | Create cashier, enable/disable, Reset PIN, employee deactivation | `{id, name, short, role, pin, active, emp}` | new id `CSH-NNN` | Validation messages listed in §3 A7 (confirmed) | Operations **Confirmed**; event **Proposed** |
| `terminal.changed` (`addTerminal`, `updateTerminal`) | Admin → POS | Add terminal, assign/clear, Lock/Unlock | `{id, name, location, device, cashier, locked, online}` | new id `POS-NN` | "Name the counter." · "A counter with this name already exists." (confirmed) | Operations **Confirmed**; event **Proposed** |
| `customer.paymentReceived` (`receivePayment`) | Admin → POS | Customers "Receive payment" | `{cid, amt}` | receipt `VP-P-2627-NNNNNN` | Not validated in design (negative amounts accepted — see [§9](#9-integration-gaps-and-contradictions)) | Operation **Confirmed** |
| `settings.changed` (`setGst`, `setPaused`; `editLimit`, `mgrPin`) | Admin → POS | Settings / top bar | `{gst}` / `{paused}` / `{editLimit, mgrPin}` | — | — | `setGst`/`setPaused` **Confirmed**; editLimit/mgrPin editing **Proposed** |
| `activity.event` | Both → Admin | Any commit with an event | `{type, text, n, at, …}` | — | Server-generated (proposed) | Shape **Confirmed** (prototype); transport **Proposed** |
| `terminal.heartbeat` | POS → Admin | Periodic | `{terminal, cashier, appVersion, outboxSize}` | — | Missed heartbeats → "Offline" in Live terminals | **Proposed** |

---

## 8. End-to-end business flows

### 8.1 Product & price lifecycle (Admin → POS → Admin)

1. **[Confirmed]** Owner/Manager maintains a product in **Products** (the product form edits name, local name, category, unit, MRP, cost, margins, stock tracking, buffer, "Show in app"). Creating a new product is a **Placeholder** in v3 ("Demo only: new product not added").
2. **[Confirmed]** Each morning, today's cost is entered in **Prices & stock**; prices recompute from margin (or are typed directly and confirmed in the price-review modal).
3. **[Confirmed]** POS tiles show the new price at once and flash; new cart lines use it.
4. **[Confirmed]** The cashier weighs or counts the item and completes payment (Cash / UPI / Cash + UPI).
5. **[Confirmed]** `posSale` records the bill, decrements tracked stock, and raises Mismatch if stock goes negative.
6. **[Confirmed]** Admin Dashboard KPIs, Invoices, Billing history and Reports "Today" update. A Mismatch appears in "Needs attention" and in Stock & wastage → Mismatches until the stock is counted and corrected.
7. **[Proposed]** In production, steps 3 and 6 happen via pushed events; reports derive from stored bills.

```mermaid
sequenceDiagram
    actor Owner
    participant Admin
    participant Store as Shared store
    participant POS
    actor Cashier
    Owner->>Admin: Enter today's cost, review, save
    Admin->>Store: setDailyCosts or setPrices
    Store-->>POS: price changed, tile flashes
    Cashier->>POS: Tap Tomato, weigh 1.5 kg, pay by UPI
    POS->>Store: posSale with txn
    Store->>Store: stock minus 1.5, sales.upi plus total
    Store-->>Admin: sale event
    Admin-->>Owner: Sales today and UPI count up, invoice listed
    opt stock below zero
        Admin-->>Owner: Needs attention, stock mismatch
        Owner->>Admin: Count and correct on Stock and wastage
        Admin->>Store: correctStock, mismatch cleared
    end
```

### 8.2 Staff onboarding to counter billing

1. **[Confirmed]** Owner adds an employee (Employees & salary → "Add employee"; roles Cashier, Store manager, Delivery rider, Packer & helper, Cleaner). For Cashier/Store manager, "POS login" creates a cashier with a random PIN shown in the toast ("New ID CSH-NNN with a 4-digit PIN · can bill on any counter").
2. **[Confirmed]** Alternatively, Cashiers & POS → "Create cashier" (link an employee or "Not on staff list"; role "Cashier" or "Manager · can approve edits"; choose a counter or "Not now").
3. **[Confirmed]** The new cashier appears on the POS sign-in grid and signs in with the PIN.
4. **[Confirmed]** When the employee leaves, setting them inactive ("Inactive · left the shop") disables the linked cashier, who is signed out of all counters.

```mermaid
flowchart LR
    ADD["Admin: Add employee or Create cashier"] --> CSH["Cashier CSH-NNN with 4-digit PIN"]
    CSH --> GRID["POS sign-in grid shows name"]
    GRID --> SIGN["Cashier signs in on a counter"]
    SIGN --> LIVE["Admin Live terminals: Billing since time"]
    LEAVE["Admin: employee set inactive"] --> DIS["Linked cashier disabled"]
    DIS --> OUT["POS: You were signed out from the back office"]
```

### 8.3 Counter control during the day

**[Confirmed]** From **Cashiers & POS → Live terminals**, the owner sees each counter's status (Billing / Idle / Offline / Locked), cashier, bills, sales and last bill time, and can **assign** a cashier, **Lock/Unlock**, **Sign out**, or **View bills** (jumps to Billing history filtered to that counter). Every action is reflected on the POS immediately (see the sequence diagram in [§3](#3-admin--pos-data-flow)).

### 8.4 Bill edit, refund and void (POS → Admin)

1. **[Confirmed]** On POS, Bill history → select bill → "Edit bill" → change quantities or remove lines → choose a reason (and refund/collect mode where offered).
2. **[Confirmed]** If required (another cashier's bill, a void, or a refund > ₹500 for a non-Manager), a Manager or the Owner enters their PIN on the 11-key pad.
3. **[Confirmed]** `editBill` saves a new revision: the stock difference is returned/taken, money is adjusted per mode, a credit note `VP-R-2627-NNNNNN` is issued when the total falls, and the status becomes Edited or Voided.
4. **[Confirmed]** Admin shows the change: Invoices revision note, Billing history status, "Bill edits today" KPI ("₹X refunded to customers"), Live counter activity ("Bill VP-C-2627-000205 edited · refund ₹60"), Dashboard and Reports totals adjusted.
5. **[Confirmed]** Admin Invoices' own "Return"/"Cancel" buttons are **Placeholders** (toast only). All real edits happen on POS.

```mermaid
sequenceDiagram
    actor Cashier
    participant POS
    actor Manager
    participant Store as Shared store
    participant Admin
    Cashier->>POS: Bill history, Edit bill, remove item
    POS->>POS: edCalc decides if PIN is needed
    opt other cashier's bill, void, or refund above limit
        Manager->>POS: Enter Manager or Owner PIN
    end
    POS->>Store: editBill with expectRev
    alt rev changed elsewhere
        Store-->>POS: conflict
        POS-->>Cashier: This bill changed on another counter. Showing the latest.
    else ok
        Store->>Store: new revision, stock back, refund by mode, credit note
        Store-->>Admin: edit event
        Admin-->>Admin: Invoices revision, Billing history Edited, Bill edits today
    end
```

### 8.5 Udhaar (customer credit) cycle

1. **[Confirmed]** POS v3 has **no Udhaar payment mode**; udhaar balances come from seed data and from credit-mode bill edits.
2. **[Confirmed]** On POS, typing a known customer's mobile shows their "Udhaar ₹1,200" chip.
3. **[Confirmed]** In Admin → Customers → customer drawer, "Receive payment" reduces `due`, adds a ledger line ("Payment received VP-P-2627-NNNNNN"), and adds the amount to the day's cash.
4. **[Confirmed]** POS shows the reduced due on the next lookup.

### 8.6 Day close (Admin only)

**[Confirmed]** Payments & day close reads the day's cash/UPI totals that POS sales produced and lets the owner count the cash drawer by denomination and close the day. POS has **no** shift or day-close step, and the close state is not shared back to POS. Details: [Payments & day close](admin/pages/payments.md). **[Proposed]** Add a per-counter shift record (opening float, sign-in/out times, cash sales, refunds) so day close can reconcile per counter. Today the drawer is labelled "Counter 1 · Ramesh" and the expected-cash figure is fixed in the prototype.

---

## 9. Integration gaps and contradictions

These are confirmed inconsistencies between the two designs, or gaps at the boundary. Each is also listed in the app-specific open questions ([Admin](admin/open-questions.md), [POS](pos/open-questions.md)).

| # | Gap | Evidence | Question for product |
|---|---|---|---|
| G1 | **GST mode is not applied on POS.** Admin says "Bills now print as “Tax Invoice”", but POS never reads `settings.gst`. | Admin L906; POS (no reads) | How should GST change the counter bill (labels, tax lines, GSTIN)? |
| G2 | **Bill-edit permissions differ.** The Admin matrix says a Cashier needs a PIN to "Cancel or return a bill" and may edit only their "own" bill with a PIN. POS lets a Cashier refund up to ₹500 on their own bill with no PIN, and edit others' bills with a PIN. | Admin L903; POS L310–313 | Which rule is correct? |
| G3 | **Discounts are in the Admin matrix but not in POS** (POS F9 "Discount" only shows the toast "Discount: next build"). | Admin L903; POS | Are discounts in scope? |
| G4 | **`editLimit` (₹500) and owner `mgrPin` have no Admin UI.** | Store L92 | Where does the owner change them? |
| G5 | **Printer type.** Terminal `device` says "58 mm Bluetooth printer" for Counter 2, but POS "Counter devices" always shows "80 mm thermal · USB". | Store L112; POS L548 | Should POS read the terminal's device? |
| G6 | **Terminal "Offline" never happens.** POS never sets `online = false`. | Store L385–386; Admin L1273 | Define heartbeat/offline rules. |
| G7 | **No Udhaar sale at the counter,** although Admin Dashboard "Payment split" and Reports show "Credit". In the prototype, credit always posts to Mr. Khan. | POS payment modes; Store L313 | Should POS support credit sales, and to which customer? |
| G8 | **Day boundary undefined.** `sales`/`hourly` are running counters with no date. POS "My bills today" has no date filter. | Store L76–77; POS L299 | When does "today" reset? |
| G9 | **Customer metrics.** POS updates `visits` and `last` but never `spend`, so Customers "spend" excludes counter sales. | Store L330 | Should counter bills add to spend? |
| G10 | **Online orders / Online store.** Admin v3 has no Orders or Online Store page, but the store still models orders, stock reservations (`reserved()`), the "Store open / Store paused" toggle and the online price (`onPrice`). POS ignores reservations, so it can sell stock reserved for online orders. | Admin L1330–1332; Store L229–230 | Is the online channel in scope for this release? |
| G11 | **Reset PIN does not end the current session**, and a PIN is shown in plain text in a toast. | Admin L1284 | Should Reset PIN force sign-out? Who may see PINs? |
| G12 | **Negative / unchecked amounts:** Receive payment accepts negative amounts; the udhaar limit (`limit`) is displayed but never enforced. | Admin L814; Store L71 | Validation rules? |
| G13 | **Admin role gating contradicts the in-app matrix.** The matrix says a Cashier has no access to prices and only views stock, and that only the Owner sees Staff & settings. But a Cashier view can use Prices & stock, Stock & wastage and Settings, and a Manager has full control of Cashiers & POS and can pay advances. | Admin L903; page docs | Which is intended? |
| G14 | **Permission enforcement is client-side only.** The store does not re-check edit approvals or Admin roles. | Store L349–381 | Confirms the need for server-side checks ([§6.2](#62-proposed)). |
| G15 | **A cashier PIN can equal the owner approval PIN.** Create cashier, Add employee and Reset PIN never exclude `settings.mgrPin` (1234), and POS treats any typed PIN equal to it as "Anil Shah (owner)" approval. A cashier whose own PIN is 1234 could approve their own restricted edits. Reset PIN and Add employee also don't check other cashiers' PINs. | POS L312–313; Admin L1259, L1284, L1305 | Should PINs be unique, including against the owner PIN? |
| G16 | **The Owner has no Cashier record**, so although the matrix gives the Owner "Bill at the counter", the Owner cannot sign in to POS. The owner PIN works only as an approval. | Store L104–109; Admin L903 | Should the Owner be able to bill? |
