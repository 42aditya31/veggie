# POS v3 — Integrations

This document covers everything POS v3 connects to outside its own screen: counter hardware (weighing scale, bill printer), external services (UPI, WhatsApp) and the shared data store it has in common with the Admin Panel. Each integration is classified as confirmed by the design, inferred, proposed or unknown. The design is a clickable prototype, so most device and service behaviour is simulated; those simulations are labelled "prototype behaviour".

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `pos-v3.html` logic line; `T` = template line; `S` = `vp-store-v2.js` line.

## Summary

| Integration | What the design establishes | Real or simulated in prototype | Status |
|---|---|---|---|
| Weighing scale (USB serial) | Web Serial API, 9600 baud, text line parsing, stability rule | Real browser API when connected; demo scale otherwise | [Confirmed] |
| Bill printer | "80 mm thermal · USB · paper OK", print/reprint/test actions | Simulated (1.2 s animation) | Device type [Confirmed]; driver/format [Unknown] |
| UPI collection | Static VPA "veggiepoint@okaxis", QR on screen, manual confirmation | QR is a decorative pattern | VPA/UX [Confirmed]; QR payload [Unknown] |
| WhatsApp bills | Sender "+91 98200 12345 (Veggie Point)", automatic send states, `wa.me` "Open chat" link, bill text format | Automatic send simulated; `wa.me` link real | Partly [Confirmed]; sending service [Unknown] |
| Shared store with Admin | Same data model; live updates; forced sign-out; idempotent sale; revision-checked edits | `localStorage` + `BroadcastChannel` (prototype) | Behaviour [Confirmed]; transport [Unknown] |
| Cash drawer, barcode scanner, card terminal, customer display | — | — | Not present in POS v3 |

## 1. Weighing scale

**Confirmed behaviour** (L372–390, L546–547, L552–559):
- Connection via the browser **Web Serial API** (`navigator.serial.requestPort()`), opened at **9600 baud**, started from "Counter devices" → "Connect USB scale".
- Each received text line is matched with `(-?\d+(?:\.\d+)?)\s*(kg|g)?` (case-insensitive). Values with unit "g" are divided by 1000; no unit = kg.
- **Stable** when the line contains the token "ST" (common "ST,GS" scale output) **or** the last 3 readings are all within 0.002 kg of the newest.
- Displayed to 3 decimals ("1.235 kg"); net = max(0, gross − tare).
- Status chip "EMPTY" (net ≤ 0), "SETTLING", "STEADY"; add allowed only when steady and > 0.
- Tare captures the current gross weight ("Tare (zero the bag)", key T); "Clear tare" resets it.
- Errors/messages: "This browser can’t open USB scales. Use Chrome or Edge on the counter PC." · "Scale connected over USB" · "Scale not connected" · "Using the demo scale" (after "Disconnect").
- "Turn off · type weights" disables the scale; weighed products then open on "Type weight"; choosing "From scale" shows "Scale is off. Turn it on from the scale button at the top."

**Prototype behaviour**: when no USB scale is connected, a **demo scale** simulates placing an item: target weight random 0.3–2.5 kg (5 g steps), settling over 12 ticks of 90 ms with noise **[Confirmed]** L375–377.

**Inferred / unknown**:
- Counter 2 is an "Android tablet" (Terminal `device`, S112); Web Serial is not available on Android browsers, so the scale would need another path there **[Inferred]**; how Counter 2 weighs items **[Unknown]**.
- Scale protocol variants (continuous vs on-demand, other baud rates, negative weights) **[Unknown]**.
- Legal-metrology requirements: an expense "Weighing scale calibration · Legal Metrology stamp" exists in sample data (S176), but POS has no calibration feature **[Confirmed absent]**.

## 2. Bill printer

**Confirmed** (L548, L366, L513, L589, T39):
- "Counter devices" lists "Bill printer · 80 mm thermal · USB · paper OK" with "Print test bill" → toast "Test bill printed".
- Printing occurs: after a sale when delivery is "Print + WhatsApp" or "Print only" ("Bill printed · 80 mm printer"); "Print again"/"Print bill" on the success overlay; "Reprint" in Bill history (toast "… · marked DUPLICATE"); after a bill edit is saved (print animation only).
- Top-bar printer chip shows "Ready" / "Printing".

**Prototype behaviour**: every print is a 1.2 s animation; nothing is sent to a device **[Confirmed]**.

**Unknown**:
- Receipt layout and fields, store header, GSTIN/"Tax Invoice" wording (Admin's GST setting is not read by POS), footer — the only defined text format is the WhatsApp text (see §4).
- Printer status detection (the "paper OK" text is static).
- Terminal-specific printers: Terminal records say "80 mm USB printer" (POS-01, POS-03) and "58 mm Bluetooth printer" (POS-02) (S111–113) but POS v3 always displays "80 mm" **[Confirmed]** — open question.
- Whether edits print a revised bill or a credit note.

## 3. UPI collection

**Confirmed** (T65–68):
- UPI mode shows the amount, a 240 × 240 QR image labelled "UPI QR for ₹X", "veggiepoint@okaxis · Scan with any UPI app" and "GPay PhonePe Paytm BHIM".
- Instruction "Wait for the customer's payment screen to show success, then confirm." and button "Payment received" — confirmation is **manual**.

**Prototype behaviour**: the QR is a pseudo-random pattern seeded from the total (S493–499); it does not encode a payment request **[Confirmed]**.

**Proposed**: a dynamic UPI QR encoding the store VPA, payee name and exact amount (standard `upi://pay` intent) so the customer cannot mistype the amount **[Proposed]**. Automatic payment confirmation (PSP webhook / soundbox) is **[Unknown]** — the design deliberately relies on the cashier checking the customer's screen.

## 4. WhatsApp bills

**Confirmed**:
- "Counter devices" → "WhatsApp bills · Sent from +91 98200 12345 (Veggie Point)" with "Send test message" → toast "Test message sent to +91 98200 12345" (L549).
- After sale with WhatsApp delivery and a mobile: status "SENDING…" → "SENT" (simulated, 0.9 s) (L367).
- "Open chat" (after SENT) opens `https://wa.me/91{10 digits}?text={bill text}` in a new tab — a real click-to-chat link (L392).
- Bill text format (L391):
  ```text
  Veggie Point · Bill VP-C-2627-000213
  Tomato 1.250 kg = ₹50.00
  Amul Taaza Milk 1 L 2 pkt = ₹136.00
  Total ₹186
  Thank you · Fresh Everyday
  ```
- Bill history "WhatsApp" → toast "Bill {no} sent on WhatsApp to {mobile}" (simulated) or collects a number first (L515).

**Unknown**: the automatic sending service (WhatsApp Business API provider, templates, opt-in), delivery receipts, failures/retries. The design shows no failure state for WhatsApp **[Confirmed absent]**.

## 5. Shared store with the Admin Panel

**Confirmed behaviour** (POS logic L256, L271–278; store S204–222):
- POS subscribes to the store and re-renders on every change; it re-validates its session on every change (forced sign-out).
- Writes are atomic per action (`commit`): POS re-reads the latest copy before mutating so two counters writing at once do not overwrite each other, increments `rev`, appends an event, saves and broadcasts **[Confirmed]** S213–222.
- **Idempotent sale**: `posSale` ignores a repeated `txn` and returns the existing bill number **[Confirmed]** S306, S309.
- **Optimistic concurrency for edits**: `editBill` requires `expectRev` to match the bill's `rev`, otherwise returns `conflict` **[Confirmed]** S353, S357.

**Prototype behaviour**: persistence in `localStorage` key `vp-proto-v1`, cross-tab notification via `BroadcastChannel('vp-proto')` and the `storage` event; session in `sessionStorage` `vp-pos-v3-session` **[Confirmed]**. Production API, authentication, server, database and network model are **[Unknown]** — no endpoints are defined by the design.

**Offline**: not designed. The template reserves an `offlineTop` border that is always `'0'` (L640); `terminals[].online` is set `true` at sign-in and never set `false` by POS; icons `wifi`/`wifiOff` exist in the store but are unused by POS **[Confirmed]**. Offline queueing/sync **[Unknown]**.

### Data exchanged (summary)
| Direction | Data | Store function / field |
|---|---|---|
| Admin → POS | Products (name, `hi`, `dev`, `cat`, `unit`, `price`, `track`, `stock`, `avail`, `fav`), `priceAt` | read `products`, `priceAt` |
| Admin → POS | Cashiers (`name`, `short`, `role`, `pin`, `active`) | read `cashiers` |
| Admin → POS | Terminals (`name`, `location`, `locked`, `cashier`, `since`) | read `terminals` |
| Admin → POS | Settings `editLimit`, `mgrPin` | read `settings` |
| Shared → POS | Customers (`mobile`, `name`, `due`), bills from other counters, next bill counter | read `customers`, `bills`, `counters.cnt` |
| POS → Admin | Counter Bills, lines, edit logs, credit note numbers | `posSale`, `editBill`, `setBillCustomer` |
| POS → Admin | Stock decrements/returns, `mismatch` | `posSale`, `editBill` |
| POS → Admin | `sales` (cash/upi/credit/bills), `hourly` | `posSale`, `editBill` |
| POS → Admin | Udhaar due + ledger (credit bills / credit-mode edits) | `posSale`, `editBill` |
| POS → Admin | Customers created / visits | `saveCustomer` |
| POS → Admin | Terminal `cashier`, `since`, `online`, `lastBill`; events | `posSignIn`, `posSignOut`, `posSale` |

Full cross-application detail: [../admin-pos-integration.md](../admin-pos-integration.md).

## 6. Online store (customer app — out of scope)

POS does not show or process Online Orders. It shares product stock with them, but POS ignores online reservations (`reserved()`), the online `buffer` and the `online` flag — a counter sale can consume stock already promised to a placed/accepted online order **[Confirmed]** (no reference in POS logic; S229–230). Whether that is intended **[Unknown]**.

## 7. Browser and device assumptions

- Chrome or Edge on the counter PC for USB scales **[Confirmed]** L380.
- Physical keyboard expected for cash tendered and split amounts (no on-screen pad for these) **[Confirmed]**; touch for tiles and keypads **[Inferred]** from 44–104 px targets.
- 1366 × 768 layout, scaled down to fit **[Confirmed]** L261.
