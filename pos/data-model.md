# POS v3 — Data Model

This document lists every entity POS v3 reads or writes, with field tables, enumerations and statuses, the Counter Bill lifecycle, relationships and data ownership. Field names, ID formats and defaults come from the shared prototype store `vp-store-v2.js` and the POS logic. The first part records the **visible data requirements** established by the design; the last section is a clearly separated **proposed structure** for a production build.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. "Sample data" = seed records in the store, used only as format examples. `S` = `vp-store-v2.js` line, `L` = `pos-v3.html` logic line.

## Entity overview

| Entity (canonical name) | Store key | POS access | Owner | Source |
|---|---|---|---|---|
| Product (incl. Stock fields) | `products[]` | Read; writes `stock`, `mismatch` | Admin | S11–41 |
| Category | `CATS` constant | Read | Design constant | S5 |
| Counter Bill | `bills[]` | Create, read, update (edit) | POS | S305–319, S349–381 |
| Bill Line | `bills[].lines[]` | Create, update | POS | S315 |
| Bill Edit Log entry | `bills[].log[]` | Create, read | POS | S375 |
| Credit Note | `bills[].log[].cn` (number only) | Create (number) | POS | S370 |
| Customer | `customers[]` | Read, create, update | Shared (Admin + POS + online store) | S67–74, S328–333 |
| Udhaar Ledger Entry | `customers[].ledger[]` | Create (credit edits / credit sales) | Admin (POS appends) | S313, S369 |
| Cashier | `cashiers[]` | Read | Admin | S104–109 |
| Terminal | `terminals[]` | Read; writes `cashier`, `since`, `online`, `lastBill` | Admin (POS writes session fields) | S110–114, S385–386 |
| Store Settings | `settings` | Read `editLimit`, `mgrPin` | Admin | S78, S92 |
| Daily Sales Summary | `sales`, `hourly` | Update | POS writes, Admin reads | S76–77 |
| Activity Event | `events[]` (last 40) | Create | Shared | S218 |
| Number sequences | `counters` | Read `cnt`; increment `cnt`, `cn` | Shared | S66, S93 |
| Price change marks | `priceAt{pid: timestamp}` | Read | Admin | S301, S346 |

POS-local screen state (not shared, lost on reload except the session): POS Session, Cart, Payment draft, Weight entry draft, Scale state, Edit draft, Sale result — see [POS-local state](#pos-local-state).

## Visible data requirements

### Product
Source: S11–41 (seed), S226–233 (helpers), L610–615 (tiles).

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | integer | Yes | — | unique | Product id (sample 1–24) | Bill Line `pid`, Edit Log `removed/added.pid` |
| `name` | string | Yes | — | — | English name, e.g. "Tomato", "Amul Taaza Milk 1 L" | — |
| `hi` | string | No | `''` | — | Hinglish name, e.g. "Tamatar", "Aloo"; searched and shown in brackets: "Potato (Aloo)" | — |
| `dev` | string | No | `''` | — | Devanagari name shown on tile, e.g. "टमाटर"; not searched | — |
| `cat` | enum | Yes | — | one of [Category](#category) | Category | Category |
| `unit` | enum | Yes | — | `kg`, `g`, `piece`, `bunch`, `dozen`, `packet` | Selling unit. `kg`/`g` = weighed (`isW`) | — |
| `price` | number (₹) | Yes | — | > 0 [Inferred] | Selling price per unit; **per kg** for both `kg` and `g` products | Copied into Bill Line `price` |
| `track` | boolean | Yes | `false` | — | Stock-tracked product | — |
| `stock` | number | When `track` | — | may go negative after sale | Stock in kg for weighed, count for others | Decremented by sales, adjusted by edits |
| `avail` | boolean | Yes | `true` | — | Availability flag; POS blocks only when `!track && !avail` ("OUT") | — |
| `fav` | boolean | Yes | `false` | — | Appears in "Favourites" tab | — |
| `mismatch` | boolean | Yes | `false` | — | Set `true` by POS when a sale drives stock below 0 ("flags a count check"); Admin clears via count correction | Admin stock view |
| `online`, `buffer`, `mrp`, `cost`, `yday`, `ycost`, `margin`, `onMargin`, `onPrice`, `ic` | various | No | see S39 | — | Online-store and pricing fields; **not read by POS v3** | Admin / online store |

Units and labels (S7, S252–254): `kg`→"kg", `g`→"kg" (price label), `piece`→"pc", `bunch`→"bunch", `dozen`→"dozen", `packet`→"pkt". Weighed quantities are stored in **kg** (e.g. 0.25 = "250 g"); POS shows `< 1` kg as grams ("250 g") and otherwise "1.250 kg".

### Category
`CATS = ['Vegetables', 'Leafy', 'Fruits', 'Dairy', 'Staples', 'Oil & Ghee', 'Snacks']` plus the virtual POS tab "Favourites" (products with `fav`) **[Confirmed]** S5, L608. Category management in production **[Unknown]**.

### Counter Bill (`bills[]`)
Source: S305–319 (create), S349–381 (edit), S116–138 (sample data).

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `no` | string | Yes | next from `counters.cnt` | format `VP-C-2627-NNNNNN` (6 digits) | Bill number, e.g. "VP-C-2627-000213". "2627" is probably the financial year 2026-27 **[Inferred]** | Edit Log, Credit Note |
| `lines` | Bill Line[] | Yes | — | each qty > 0 | Current lines (after edits) | Product |
| `sub` | number (₹) | Yes | computed | Σ round2(price × qty) | Sub-total | — |
| `total` | integer (₹) | Yes | computed | round(sub) | Payable total | — |
| `off` | number (₹) | Yes | computed | total − sub | "Round off" (+/−) | — |
| `pays` | object `{cash?, upi?, credit?}` | Yes | — | sale: parts sum to total | Net amount per mode; after refunds a mode can be **negative** ("UPI refund ₹60") | Daily Sales Summary |
| `at` | timestamp (ms) | Yes | now | — | Sale time | — |
| `cashier` | string | Yes [Inferred] | session cashier | Cashier id | Who billed | Cashier |
| `terminal` | string | Yes [Inferred] | session terminal | Terminal id | Where billed | Terminal |
| `cust` | string | Yes | `'Walk-in'` | — | Customer name; "Walk-in" when no name; forced to "Mr. Khan" when `pays.credit` (prototype) | Customer (by name, no id) |
| `mobile` | string | No | `null` | `+91 XXXXX XXXXX` | Customer mobile (always set by POS v3 sales) | Customer (by mobile) |
| `txn` | string | No | `null` | unique when present | Idempotency key `{terminal}-{base36 time}-{random4}` | — |
| `rev` | integer | Yes | `1` | +1 per edit | Revision, shown "Rev 2" | Edit Log `rev` |
| `status` | enum | Yes | `'Completed'` | see [Bill lifecycle](#counter-bill-lifecycle) | "Completed", "Edited", "Voided" | — |
| `log` | Bill Edit Log entry[] | Yes | `[]` | append-only | Edit history | — |
| `editedAt` | timestamp | No | — | — | Last edit time | — |

### Bill Line
| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `pid` | integer | Yes | — | existing product | Product | Product |
| `qty` | number | Yes | — | > 0; 3 decimals at sale (kg), 2 decimals after edit | Quantity in product unit (kg for weighed) | — |
| `price` | number (₹) | Yes | product price when added to cart | — | Unit price frozen on the line | — |

Line amount is **not stored**; it is recomputed as round2(price × qty) **[Confirmed]** S227. In the cart (screen state) a typed "₹ amount" line carries `amt`, but `amt` is **not** sent to `posSale` — the saved line amount is recomputed from qty and may differ by a few paise **[Confirmed]** L343, L360 (see [open-questions.md](open-questions.md)).

### Bill Edit Log entry (`bills[].log[]`)
Source: S375; sample S136.

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `rev` | integer | Yes | bill rev before edit | — | Revision that was replaced (UI shows "Rev {rev+1}") | Counter Bill |
| `at` | timestamp | Yes | now | — | Edit time | — |
| `by` | string | Yes [Inferred] | session cashier | Cashier id | Who edited | Cashier |
| `terminal` | string | No | session terminal | Terminal id | Where edited | Terminal |
| `approvedBy` | string | No | `null` | set only when a PIN was required | "Sunita Rao" or "Anil Shah (owner)" | Cashier (by name) / owner |
| `reason` | enum string | Yes | `'Customer changed mind'` | one of 4 reasons | "Customer changed mind", "Wrong quantity", "Wrong item billed", "Damaged / not fresh" | — |
| `from` / `to` | integer (₹) | Yes | — | — | Total before / after | — |
| `delta` | number (₹) | Yes | to − from | — | < 0 refund, > 0 collect | — |
| `removed` / `added` | `{pid, qty}[]` | Yes | `[]` | qty > 0 | Net quantity change per product | Product |
| `cn` | string | No | `null` | `VP-R-2627-NNNNNN` | Credit Note number, only when delta < 0 | Credit Note |
| `refunds` | `[mode, amount][]` | Yes | `[]` | mode ∈ cash/upi/credit | Money movement; amount = −delta (positive = paid out) | — |
| `prevLines` | Bill Line[] | Yes | — | — | Lines before this edit (used by search) | — |

### Credit Note
No separate record in the design: only the number `VP-R-2627-NNNNNN` from `counters.cn` stored on the edit log entry, shown as "credit note VP-R-2627-000044" **[Confirmed]** S370, L509. Printing/issuing of a credit-note document **[Unknown]**.

### Customer (`customers[]`)
Source: S67–74, S326–333.

| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | string | Yes | POS-created: `'c' + base36(time)` | unique | Sample: `ravi`, `khan` | Udhaar Ledger |
| `name` | string | Yes | `'Customer'` if not given | — | Name; POS fills a placeholder "Customer" name with a later-entered name | Bill `cust` (copied) |
| `mobile` | string | Yes | — | 10 digits starting 6–9 (POS entry rule); stored `+91 XXXXX XXXXX` | Lookup key (last 10 digits) | Bill `mobile` |
| `pin` | string | No | `''` | — | Postal PIN code (not used by POS) | — |
| `tags` | string[] | No | `['Counter']` | — | "Counter", "Online", "Udhaar", "Weekly" | — |
| `visits` | integer | No | 1 | — | +1 on each POS sale/WhatsApp send for this mobile | — |
| `last` | timestamp | No | now | — | Last visit | — |
| `spend` | number (₹) | No | 0 | — | Lifetime spend; **not updated by POS** **[Confirmed]** | — |
| `orders` | integer | No | 0 | — | Online orders count | Online Order |
| `due` | number (₹) | No | 0 | — | Udhaar balance; shown "Udhaar ₹1,200" in lookup | Udhaar Ledger |
| `limit` | number (₹) | No | — | — | Udhaar limit (sample Mr. Khan ₹5,000); not used by POS | — |
| `ledger` | Udhaar Ledger Entry[] | No | — | — | Credit history | — |

### Udhaar Ledger Entry
| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `d` | string `dd-mm-yyyy` | Yes | hard-coded `17-11-2026` in prototype | — | Date | — |
| `t` | string | Yes | — | — | e.g. "Credit bill VP-C-2627-000154", "Bill edited VP-C-2627-000202 · udhaar reduced" | Counter Bill (by text) |
| `amt` | number (₹) | Yes | — | — | + adds to due, − reduces | — |

### Cashier (`cashiers[]`)
| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | string | Yes | `CSH-NNN` | unique | e.g. "CSH-001" | Bill `cashier`, Terminal `cashier` |
| `name` | string | Yes | — | — | "Ramesh Yadav" | — |
| `short` | string | Yes | first word of name | — | "Ramesh" (used across POS) | — |
| `emp` | string | No | — | `EMP-NNN` | Linked Employee | Employee |
| `role` | enum | Yes | `'Cashier'` | `Cashier` \| `Manager` | Manager role unlocks unrestricted edits | — |
| `pin` | string | Yes | — | 4 digits | Login PIN; Manager PIN also approves edits. Stored in plain text in the prototype | — |
| `active` | boolean | Yes | `true` | — | Inactive cashiers are hidden at sign-in and force-signed-out | — |
| `created` | string `dd-mm-yyyy` | No | — | — | Created date | — |

### Terminal (`terminals[]`)
| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `id` | string | Yes | `POS-NN` | unique | "POS-01" | Bill `terminal` |
| `name` | string | Yes | — | — | "Counter 1" | — |
| `location` | string | Yes | — | — | "Main counter · entrance" | — |
| `device` | string | No | `'Not paired yet'` | — | "Windows PC · 80 mm USB printer", "Android tablet · 58 mm Bluetooth printer"; **not read by POS** | — |
| `cashier` | string \| null | No | `null` | Cashier id | Signed-in cashier | Cashier |
| `since` | timestamp \| null | No | `null` | — | Sign-in time ("since 7:15 AM") | — |
| `online` | boolean | No | `false` | — | Set `true` on POS sign-in; never set `false` by POS | — |
| `locked` | boolean | Yes | `false` | — | Locked by owner; blocks sign-in and forces sign-out | — |
| `lastBill` | timestamp | No | — | — | Time of last sale on this counter | — |

### Store Settings (`settings`) — fields POS uses
| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `editLimit` | number (₹) | Yes | `500` (POS falls back to 500) | — | Refunds above this need manager PIN for non-managers | — |
| `mgrPin` | string | Yes | `'1234'` (sample) | 4 digits | Owner PIN; approves as "Anil Shah (owner)" | — |
| `gst` | enum | — | `'none'` | `none` \| `regular` | **Not read by POS v3** | Admin |

### Daily Sales Summary (`sales`, `hourly`)
| Field Name | Data Type | Required | Default | Validation | Description | Relationships |
|---|---|---|---|---|---|---|
| `sales.cash` / `sales.upi` / `sales.credit` | number (₹) | Yes | sample 7900 / 10550 / 0 | — | Running totals by mode; + on sale, ± delta on edit | Counter Bill |
| `sales.bills` | integer | Yes | sample 112 | ≥ 0 | +1 per sale, −1 per void | — |
| `hourly` | `[label, amount][]` (14 slots "7 AM"…"8 PM") | Yes | sample | — | Hourly sales; POS always adds to index 6 = "1 PM" (prototype) | — |

Day boundaries / reset of these totals **[Unknown]**.

### Activity Event (`events[]`)
`{type, text, n, at, …}`; newest first; last 40 kept (prototype). POS-generated: `sale` "Counter bill ₹248 · POS-02"; `edit` "Bill VP-C-2627-000205 edited · refund ₹60" / "Bill … voided · refund ₹X" / "… collected ₹X" / "… no change in total"; `pos` "Ramesh signed in on Counter 1", "Ramesh signed out of Counter 1" **[Confirmed]** S317, S377, S385–386. `saveCustomer`/`setBillCustomer` commit **without** an event **[Confirmed]**.

### Number sequences (`counters`)
| Key | Format | Sample next | Used by POS |
|---|---|---|---|
| `cnt` | `VP-C-2627-` + 6 digits | 213 | Bill number (preview in top bar, assigned in `posSale`) |
| `cn` | `VP-R-2627-` + 6 digits | 45 | Credit note on refund edits |
| `pay`, `onl`, `order`, `csh`, `pos`, … | various | — | Not used by POS |

### POS-local state
Screen state in the POS component (L250–252); not in the shared store. **[Confirmed]**

| State | Fields | Lifetime |
|---|---|---|
| POS Session | `{term, csh}` | `sessionStorage` `vp-pos-v3-session` (prototype); cleared on sign-out / forced sign-out |
| Cart | `lines[{pid, qty, price, amt?}]`, `sel`, `cust {mobile (10 digits), name}`, `rc` (`both`/`wa`/`print`) | Until "Clear"/new bill/sign-in |
| Payment draft | `pay {mode: cash/upi/split, ten, split}`, `txn` | While the panel is open |
| Weight entry draft | `kp {pid, src: scale/manual, mode: kg/g/amt, val}` | While the modal is open |
| Scale state | `sc {on, kind: demo/usb, w, stable, tare}` | Until reload |
| Edit draft | `ed {no, rev, lines[{…, orig}], mode, reason, pin, err}` | While editing |
| Sale result | `ok {total, pays, no, ret, rc, print, wa, mobile, held}` | Until new bill |

## Enumerations and statuses

| Enum | Values (exact) | Source |
|---|---|---|
| Bill status | `Completed`, `Edited`, `Voided` | S315, S376 |
| Payment mode keys / labels | `cash` "Cash", `upi` "UPI", `credit` "Udhaar"; checkout mode `split` "Cash + UPI" | L461, L636 |
| Bill delivery (`rc`) | `both` "Print + WhatsApp", `wa` "WhatsApp only", `print` "Print only" | L567 |
| Edit reasons | "Customer changed mind", "Wrong quantity", "Wrong item billed", "Damaged / not fresh" | L526 |
| Cashier role | `Cashier`, `Manager` | S104–109 |
| Terminal status (derived) | "Free", "In use · {short}", "Locked" | L473 |
| Scale weight status (derived) | "EMPTY", "SETTLING", "STEADY" | L555 |
| Print status (sale) | `printing` "PRINTING…", `done` "PRINTED", `off` | L589 |
| WhatsApp status (sale) | `sending` "SENDING…", `sent` "SENT", `need` "ADD NUMBER", `off` | L590 |
| Weight entry source / mode | `scale` "From scale", `manual` "Type weight"; `kg` "kg", `g` "grams", `amt` "₹ amount" | L552, L628 |

## Counter Bill lifecycle

```mermaid
stateDiagram-v2
    [*] --> Completed : posSale on payment complete
    Completed --> Edited : editBill with lines left
    Edited --> Edited : further edit
    Completed --> Voided : editBill removes every line
    Edited --> Voided : editBill removes every line
    Voided --> [*]
    note right of Voided
        Cannot be edited again
        Reprint still allowed
    end note
```

- Each transition increments `rev` and appends a log entry **[Confirmed]** S375–376.
- An edit that changes quantities without changing the total still moves the bill to "Edited" **[Confirmed]**.
- There is no "Cancelled", "Held" or "Draft" bill status; unpaid carts are never stored **[Confirmed]**.

## Relationships

```mermaid
erDiagram
    TERMINAL ||--o| CASHIER : "signed in as"
    CASHIER ||--o{ COUNTER_BILL : "bills"
    TERMINAL ||--o{ COUNTER_BILL : "billed on"
    COUNTER_BILL ||--|{ BILL_LINE : "contains"
    PRODUCT ||--o{ BILL_LINE : "sold as"
    COUNTER_BILL ||--o{ BILL_EDIT_LOG : "has"
    BILL_EDIT_LOG ||--o| CREDIT_NOTE : "issues"
    CASHIER ||--o{ BILL_EDIT_LOG : "edited by"
    CUSTOMER |o--o{ COUNTER_BILL : "matched by mobile"
    CUSTOMER ||--o{ UDHAAR_LEDGER_ENTRY : "has"
    COUNTER_BILL ||--o{ UDHAAR_LEDGER_ENTRY : "referenced in text"
    COUNTER_BILL }o--|| DAILY_SALES_SUMMARY : "adds to"
    COUNTER_BILL {
        string no PK
        string cashier FK
        string terminal FK
        string mobile
        string cust
        int total
        string status
        int rev
        string txn
    }
    BILL_LINE {
        int pid FK
        float qty
        float price
    }
    BILL_EDIT_LOG {
        int rev
        string by FK
        string reason
        float delta
        string cn
        string approvedBy
    }
    PRODUCT {
        int id PK
        string unit
        float price
        bool track
        float stock
        bool mismatch
    }
    CUSTOMER {
        string id PK
        string mobile
        string name
        float due
    }
    CASHIER {
        string id PK
        string role
        string pin
        bool active
    }
    TERMINAL {
        string id PK
        string cashier FK
        bool locked
    }
```

Notes:
- Bills link to customers only by copied `cust` name and `mobile`, not by customer id **[Confirmed]**.
- Udhaar ledger entries reference bills only inside the text `t` **[Confirmed]**.
- Bill edit log `approvedBy` stores a display name, not an id **[Confirmed]**.

## Data ownership

| Data | Created/owned by | POS rights |
|---|---|---|
| Products, categories, prices, availability, favourites | Admin | Read; POS writes `stock` and `mismatch` as a side-effect of sales/edits |
| Cashiers (incl. PINs, roles, active) | Admin | Read only |
| Terminals (name, location, lock) | Admin | Read; POS writes `cashier`, `since`, `online`, `lastBill` |
| Settings (`editLimit`, `mgrPin`) | Admin | Read only |
| Counter Bills, lines, edit logs, credit note numbers | POS | Full (create, edit, void) |
| Customers | Shared | Create new, update `visits`, `last`, placeholder `name` |
| Udhaar ledger | Admin (payments) / POS (credit bills and credit-mode edits) | Append |
| Sales summary, hourly, events | Written by POS (and others), read by Admin | Update/append |

## Proposed structure (not in the design)

The following is a **[Proposed]** normalisation for a production build. None of it is established by the design.

- Store line amount on Bill Line (`amount`) so "₹ amount" sales persist exactly as charged **[Proposed]**.
- A separate `credit_notes` table (`no`, `bill_no`, `edit_rev`, `amount`, `mode`, `created_at`, `created_by`) **[Proposed]**.
- A `bill_payments` table (`bill_no`, `mode`, `amount`, `direction` sale/refund/collect, `edit_rev`) instead of netting into `pays` **[Proposed]**.
- Link bills to customers by `customer_id` in addition to the mobile snapshot **[Proposed]**.
- `approved_by_id` (cashier id or owner id) in addition to the display name **[Proposed]**.
- Store PIN hashes, not plain PINs **[Proposed]**.
- A server-issued bill number at commit time; keep the client `txn` as an idempotency key with a unique index **[Proposed]**.
- `terminal_sessions` table (terminal, cashier, signed_in_at, signed_out_at, signed_out_by, reason) to replace the `cashier`/`since` fields **[Proposed]**.
