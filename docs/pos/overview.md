# POS v3 — Overview

POS v3 is the counter billing application of Veggie Point, a single neighbourhood vegetable and grocery shop in Andheri, Mumbai (prices in INR ₹). It runs on each billing counter ("Counter 1", "Counter 2", "Counter 3"), lets a signed-in cashier build a bill from product tiles or by weighing loose produce, take payment by "Cash", "UPI" or "Cash + UPI", print and/or WhatsApp the bill, and later find, reprint, edit, refund or void bills from "Bill history". It shares one store with the Admin Panel (back office) and the online store (customer app — out of scope). This document explains what POS is, who uses it, why, and how it relates to Admin.

Source: `pos-v3.html` (template L1–247, logic L248–667) and `vp-store-v2.js`. Evidence tags: **[Confirmed]** = visible in design markup/logic; **[Inferred]** = strongly implied; **[Proposed]** = recommendation; **[Unknown]** = not established by the design.

## What POS v3 is

- A single fixed-size counter screen designed at **1366 × 768 px**, scaled down to fit smaller windows (never scaled up) **[Confirmed]** (template L30; logic L261 `fit()`).
- Keyboard-first, touch-friendly: every primary action has a function key or Enter/Esc shortcut shown on the button (F2 search, F4 customer, F6 "Bill history", F12 pay, Esc, Enter, Alt+1/2/3, T, R, E, Delete) **[Confirmed]** (logic `key(e)` L403–449).
- One screen with stacked overlays rather than separate routes: sign-in screen, billing screen, payment panel, sale-complete overlay, weight entry modal, customer mobile modal, "Bill history" overlay (with edit mode), cashier menu popover, "Counter devices" popover and a toast **[Confirmed]**. There are no URL routes; screens are driven by component state (`sess`, `pay`, `ok`, `kp`, `cm`, `hist`, `ed`, `menu`, `dev`, `toast`) **[Confirmed]** (logic L250–252).

See [pages/README.md](pages/README.md) for the screen index.

## Who operates it

| Actor | How they appear in POS | Evidence |
|---|---|---|
| **Cashier** | A Cashier record (`CSH-NNN`) with role "Cashier" signs in with a 4-digit PIN on a counter. Sample data: Ramesh (`CSH-001`, PIN 1111), Pooja (`CSH-002`, 2222), Imran (`CSH-003`, 3333). | [Confirmed] store L104–109 |
| **Manager (as cashier)** | A Cashier record with role "Manager" — sample: Sunita (`CSH-004`, 4444). Bills like a cashier but can edit any bill, void and refund any amount without a PIN, and her PIN approves other cashiers' restricted edits. | [Confirmed] logic `isMgr()` L295, `edCalc()` L310–313 |
| **Owner** | Anil Shah. Not a POS login (no Cashier record). Appears only as an approver: the store-wide manager PIN `settings.mgrPin` ("1234" in sample data) approves restricted edits as "Anil Shah (owner)". | [Confirmed] logic L313; store L92 |
| **Customer** | Passive. Must give a 10-digit Indian mobile number for every bill; receives the bill on WhatsApp and/or printed. May have an "Udhaar" (store credit / customer tab) balance shown during lookup. | [Confirmed] logic L294, L397, L577 |
| **Back office (Admin Panel user)** | Not on the POS screen, but changes made in Admin (prices, availability, cashier active/inactive, terminal lock, sign-outs) are reflected live in POS. | [Confirmed] logic `onStore()` L271–278; tile price flash L612 |

## Business purpose

- **Fast, accurate counter billing** of loose produce sold by weight (kg / g) and packaged or counted goods (pc, bunch, dozen, pkt) **[Confirmed]**.
- **Accountability per cashier**: "Each cashier bills under their own ID. Bills and edits are logged to it." (login sub-title, template L180) — every bill stores `cashier` and `terminal`; every edit stores `by`, `terminal`, `reason`, `approvedBy` **[Confirmed]** (store `posSale` L315, `editBill` L375).
- **Customer capture**: a customer mobile number is mandatory before payment ("Customer mobile · required") so bills can be sent on WhatsApp and visits counted **[Confirmed]** (logic L294, L562; store `saveCustomer` L328–331).
- **Controlled after-sale corrections**: quantity reductions, removals and voids generate refunds and credit notes; restricted cases need a manager PIN **[Confirmed]** (logic `edCalc` L305–316).
- **Live stock and sales**: each sale and edit updates product stock, the day's sales by payment mode, the hourly chart and the activity feed that Admin reads **[Confirmed]** (store L311–317, L362–376).

## How it supports day-to-day operations

| Moment in the day | POS support | Evidence |
|---|---|---|
| Opening a counter | "Sign in to a counter": pick counter → pick cashier → enter PIN. A counter in use by someone else shows "In use · Ramesh"; signing in there ends that session. | [Confirmed] template L177–194 |
| Serving a customer | Tap tiles or search (F2) in English or Hinglish ("aloo", "paneer"); weighed items open the weight entry modal reading the scale; counted items add 1 per tap. | [Confirmed] logic `tap()` L347–351, `filtered()` L450–455 |
| Taking payment | "Cash" with notes chips and change ("Return"), "UPI" with QR and manual "Payment received" confirmation, or "Cash + UPI" split. | [Confirmed] template L53–79 |
| Giving the bill | "Print + WhatsApp" (default), "WhatsApp only" or "Print only"; reprints are marked DUPLICATE. | [Confirmed] logic L567, L513 |
| Fixing mistakes / returns | "Bill history" → "Edit bill": reduce or remove items, refund by Cash/UPI (or Udhaar for credit bills), pick a reason, manager PIN where required. | [Confirmed] template L143–158 |
| Shift change | Cashier menu → "Sign out · switch cashier"; shows "My bills today" and "My sales". | [Confirmed] template L168–175 |
| Hardware checks | "Counter devices": connect/disconnect USB weighing scale, turn the scale off to type weights, print a test bill, send a WhatsApp test message. | [Confirmed] template L235–241; logic L545–549 |

Not supported in POS v3 (explicitly "next build" or absent): discounts ("Disc ₹0" → "Next build"), hold bill (F8), Udhaar/credit sales at checkout, card payments, GST/tax invoices, cash drawer and shift close, offline mode. See [functionality.md](functionality.md#part-3--pos-functionality-checklist).

## Relationship with Admin (from POS's side)

POS and Admin share one data store (in the prototype: `vp-store-v2.js`, persisted to `localStorage` key `vp-proto-v1` and synchronised across tabs with `BroadcastChannel('vp-proto')` — **prototype behaviour**; production transport **[Unknown]**).

- **POS reads, Admin owns**: products (name, Hinglish name, Devanagari name, category, unit, price, stock tracking, availability, favourites), price-change timestamps, cashiers (name, role, PIN, active), terminals (name, location, locked, current cashier), settings (`editLimit`, `mgrPin`), customers (mobile, name, Udhaar due).
- **POS writes, Admin consumes**: counter bills and their edit logs / credit notes, stock decrements and returns, the stock "mismatch" flag, daily sales totals by mode, hourly sales, Udhaar due and ledger lines (credit bills only), new customers and visit counts, terminal sign-in/sign-out and `lastBill`, activity events.
- **Live enforcement**: if Admin locks the counter or deactivates/moves the signed-in cashier, POS immediately signs the cashier out and shows "Counter locked from the back office" or "You were signed out from the back office" **[Confirmed]** (logic L271–278).

Full detail: [integrations.md](integrations.md), [data-model.md](data-model.md) and the cross-app document [../admin-pos-integration.md](../admin-pos-integration.md).

## Product structure (POS screen anatomy)

```mermaid
flowchart TD
    Login["Sign in to a counter"] --> Billing["Billing screen"]
    Billing --> TopBar["Top bar: counter menu, search, Bill history, scale chip, printer chip, next bill no."]
    Billing --> Catalog["Category tabs + product tiles"]
    Billing --> Cart["Cart panel: customer, lines, Round off, TOTAL, Clear, Pay"]
    Catalog --> Weight["Weight entry modal"]
    Cart --> Customer["Customer mobile modal"]
    Cart --> Payment["Payment panel"]
    Payment --> Done["Sale complete overlay"]
    TopBar --> History["Bill history overlay + Edit bill mode"]
    TopBar --> Menu["Cashier menu popover"]
    TopBar --> Devices["Counter devices popover"]
```

Sample catalogue (sample data, store L11–41): 24 products in 7 categories — "Vegetables", "Leafy", "Fruits", "Dairy", "Staples", "Oil & Ghee", "Snacks" — plus a virtual "Favourites" tab. Units: kg, g (priced per kg), piece ("pc"), bunch, dozen, packet ("pkt").

## Prototype mechanics (not product requirements)

- Session kept in `sessionStorage` key `vp-pos-v3-session` **[Confirmed]**; production session mechanism **[Unknown]**.
- Demo weighing scale that simulates a settling weight (0.3–2.5 kg) when no USB scale is connected **[Confirmed]** (logic L372–378).
- Printing and WhatsApp sending are simulated with timers (printing 1.2 s, WhatsApp 0.9 s) **[Confirmed]** (logic L366–367).
- Demo PIN hints on screen ("Demo PIN for Ramesh: 1111", "Demo PINs: Sunita 4444 · owner 1234") **[Confirmed]** — must not ship.
- Sounds (`tick`, `chime`, `bop`), shake animations, `embedded` prop (auto session on `POS-01`) **[Confirmed]**.
- Credit (Udhaar) amounts always post to "Mr. Khan" and hourly sales always go to the "1 PM" bucket inside the store **[Confirmed]** (store L313–314, L369, L372) — production rule **[Unknown]**.
