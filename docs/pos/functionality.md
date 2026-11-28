# POS v3 — Functionality Reference

This document is the component-and-interaction reference for POS v3 plus the POS functionality checklist. Part 1 describes every meaningful interactive component using eight fixed points (what it does, when it appears, interaction result, data read, data changed, validation, after success, after failure). Part 2 is the keyboard map. Part 3 is the checklist of standard POS capabilities, stating for each what the design supports or that it is "Not present in POS v3".

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `T`/`L` = `pos-v3.html` template/logic lines; `S` = `vp-store-v2.js` lines. Store state ("data") means the shared store; "screen state" means local POS component state that is not shared.

## Part 1 — Component and interaction reference

### 1.1 Sign-in: counter cards
- **Does**: selects the terminal to sign in on. Card shows "Counter 1", "POS-01", location "Main counter · entrance", status "Free" (green) / "In use · Ramesh" (amber) / "Locked" (red, 55 % opacity).
- **Appears**: sign-in screen, "1 · Counter" column. Source: T182, L473.
- **Result**: card highlighted; error cleared. If another cashier is on it, the note "Signing in here ends Ramesh’s session on Counter 1." appears (L475).
- **Reads**: `terminals[]` (`name`, `id`, `location`, `locked`, `cashier`), `cashiers[]` for the short name.
- **Changes**: screen state `lg.term` only.
- **Validation**: locked cards are disabled.
- **After success / failure**: n/a (selection only).

### 1.2 Sign-in: cashier cards
- **Does**: selects who is signing in. Shows initials avatar (green for Manager, amber for Cashier), short name, "CSH-001 · Cashier".
- **Appears**: "2 · Cashier", only `active` cashiers (L476).
- **Result**: card highlighted, PIN cleared, hint becomes "Demo PIN for Ramesh: 1111" (prototype hint, L477).
- **Reads**: `cashiers[]` (`name`, `short`, `id`, `role`, `active`, `pin` for the demo hint).
- **Changes**: screen state `lg.csh`, `lg.pin = ''`.
- **Validation / success / failure**: none.

### 1.3 Sign-in: PIN pad and "Sign in" button
- **Does**: collects a 4-digit PIN and signs in. Keys 1–9, "C" (clear), 0, ⌫; physical digits/Backspace/Enter also work (L415).
- **Appears**: "3 · PIN".
- **Result**: each key fills a dot (max 4); button label "Sign in as Ramesh on Counter 1" turns dark green when counter + cashier + 4 digits are set; it is never disabled (L481–482).
- **Reads**: selected terminal (locked?) and cashier (`pin`).
- **Changes on success**: session saved (`sessionStorage` `vp-pos-v3-session`, prototype); cart lines cleared; store `posSignIn` → `terminal.cashier`, `since`, `online = true`; same cashier removed from other terminals; Activity Event (`type: 'pos'`).
- **Validation** (in order): "Pick a counter" · "This counter is locked by the owner" · "Pick your name" · "Enter your 4-digit PIN" · "Wrong PIN. Try again." (L283–287).
- **After success**: billing screen; toast "Ramesh signed in on Counter 1"; chime.
- **After failure**: red message beside the dots, PIN cleared, dots shake, error sound. Unlimited retries.

### 1.4 Top bar: counter/cashier button → cashier menu
- **Does**: toggles the cashier menu popover.
- **Appears**: always on the billing screen (T34). Shows "Counter 1 POS-01 ⌄" and "Ramesh · cashier · CSH-001" (or "Counter" / "Not signed in").
- **Result**: popover with name, counter/location/"since" time, "My bills today", "My sales", "Sign out · switch cashier". Click outside closes.
- **Reads**: session terminal & cashier, `bills[]` for stats.
- **Changes**: screen state `menu`.
- **After "Sign out"**: session cleared, cart/payment/history closed, store `posSignOut(term)`; sign-in screen with the same counter pre-selected (L293). No confirmation. See [pages/cashier-menu.md](pages/cashier-menu.md).

### 1.5 Top bar: product search
- **Does**: filters tiles across all categories by English or Hinglish name.
- **Appears**: always; focus with **F2** (T35, L442).
- **Result**: tile grid updates on every keystroke; tabs lose their highlight; Enter adds the first match and blurs the box (L448); Esc clears the text (L446).
- **Reads**: `products[]` (`name`, `hi`).
- **Changes**: screen state `search`.
- **Validation**: none. Empty result → "No product matches “xyz”." (T50).

### 1.6 Top bar: "Bill history" button
- **Does**: toggles the Bill history overlay (also **F6**). Dark when open.
- **Result**: opens on the last used scope (initially "My bills") with the first bill of the list selected; closing cancels any edit in progress (L469).
- **Reads/changes**: screen state `hist`, `ed`, `hsel`, `menu`.

### 1.7 Top bar: scale chip and printer chip
- **Does**: show device status; both open "Counter devices".
- **Scale chip**: "Scale ready" / "Scale · USB" / "Scale off" / live net weight "0.865 kg" while the weight modal reads the scale (L542). Green when on, red when off.
- **Printer chip**: "Ready" / "Printing" with a paper animation for 1.2 s after any print action (L642).
- **Reads**: screen state `sc`, `printing`. **Changes**: `dev`.

### 1.8 Top bar: next bill number
- **Does**: displays "VP-C-2627-" + the shared bill counter padded to 6 digits (L642). Read-only. **Reads**: `counters.cnt`. Because the counter is shared, the number shown is a preview, not a reservation **[Confirmed]**.

### 1.9 Category tabs
- **Does**: filter tiles by category; "Favourites" (yellow dot) shows `fav` products (T45–47, L608).
- **Result**: selected tab dark; search cleared.
- **Reads**: `CATS`, `products[].cat/fav`. **Changes**: screen state `cat`, `search`.

### 1.10 Product tile
- **Does**: adds a product to the bill.
- **Appears**: tile grid (5 columns). Shows name, Devanagari name, "₹40 / kg", stock ("18.5 kg", "Stock 0", amber when ≤ 2), favourite dot, "OUT" ribbon.
- **Result**: counted unit → +1 on the cart (merging with an existing line); kg/g unit → opens the weight entry modal on "From scale" (scale on) or "Type weight" (scale off) (L347–351).
- **Reads**: `products[]` (`price`, `unit`, `track`, `stock`, `avail`, `fav`, `dev`), `priceAt` (yellow flash for 2.5 s after a price change).
- **Changes**: screen state `lines`, `sel`, or `kp`.
- **Validation**: untracked + unavailable products are disabled ("OUT") and ignore taps.
- **After success**: tick sound; new/updated line selected.

### 1.11 Cart: customer button
- **Does**: opens the "Customer mobile" modal (also **F4**).
- **Appears**: cart header; amber "Customer mobile · required" when empty, green "Asha Patil · 98333 44556" when set (L562–563).
- **Changes**: screen state `cm` (mode `bill`, pre-filled with the current customer).

### 1.12 Cart: line row and "Remove line" (×)
- **Does**: selects a line; × removes it.
- **Appears**: one row per line; × only on the selected row (T98–102).
- **Result**: selection bar; removal deletes the line and clears selection; **Delete** key removes the selected line (L447).
- **Reads**: `lines[]` and products. **Changes**: `lines`, `sel`.
- **Validation**: none; no undo **[Confirmed]**.

### 1.13 Cart: "Disc ₹0" (F9)
- **Does**: placeholder; toast "Next build" (button) or "Discount: next build" (F9) (L647, L445). No data read or changed.

### 1.14 Cart: "Clear" (Esc)
- **Does**: empties all lines immediately, no confirmation (L646). Esc does the same when the search box is empty (L446).
- **Changes**: `lines`, `sel`. The attached customer is kept **[Confirmed]**.

### 1.15 Cart: Pay button (F12)
- **Does**: starts payment.
- **Appears**: always; disabled when the cart is empty. Label "Pay ₹248" or, without a customer, "Add mobile · Pay ₹248" (L564).
- **Result**: without customer → "Customer mobile" modal in `pay` mode, then the payment panel opens automatically after saving; with customer → payment panel in "Cash" mode with a new `txn` id (L294).
- **Changes**: `pay = {mode: 'cash', ten: '', split: ''}`, `this.txn`.

### 1.16 Payment panel: mode buttons
- **Does**: choose "Cash" (Alt+1), "UPI" (Alt+2), "Cash + UPI" (Alt+3) (L636–637).
- **Appears**: payment panel; it overlays the product area while the cart stays visible on the right.
- **Changes**: `pay.mode`. The tendered and split values are kept when switching.

### 1.17 Payment panel: "Bill" delivery chips and customer chip
- **Does**: choose "Print + WhatsApp" / "WhatsApp only" / "Print only"; customer chip reopens the customer modal ("Asha Patil · +91 98333 44556 · change").
- **Changes**: `rc`; `cm`.
- **Note**: the "Add customer mobile" (dashed) chip state exists in logic but cannot normally appear, because payment cannot open without a customer **[Confirmed]** L294, L568.

### 1.18 Payment panel: Cash
- **Does**: records cash tendered and shows change.
- **Inputs**: keyboard digits (max 6, leading zeros stripped), Backspace; chips "₹200", "₹500", "₹2,000", "Exact" set the value.
- **Result**: "Return ₹52" (green) when tendered ≥ total, else "Still due ₹48" (amber).
- **Validation**: "Cash received · Complete" disabled while short; Enter while short → error sound only (L356).
- **After success**: see 1.21.

### 1.19 Payment panel: UPI
- **Does**: shows a QR and the store VPA "veggiepoint@okaxis"; cashier confirms with "Payment received" (Enter) after seeing success on the customer's phone.
- **Validation**: none — confirmation is a manual judgement **[Confirmed]**.

### 1.20 Payment panel: Cash + UPI
- **Inputs**: keyboard digits for the cash part (max 6) or chips "Cash ₹100/₹200/₹300"; cash capped at the total; UPI = remainder.
- **Validation**: none beyond the cap; "Both received · Complete" always enabled.

### 1.21 Payment completion (any mode)
- **Does**: creates the Counter Bill.
- **Reads**: cart lines, customer, session, `txn`.
- **Changes (store)**: `posSale` → new bill, stock, mismatch flag, `sales`, `hourly`, `terminal.lastBill`, event; `saveCustomer` → customer created or `visits + 1`, `last` (S305–331).
- **Validation**: cart not empty; customer present (else opens the customer modal in `pay` mode); cash ≥ total.
- **After success**: chime; success overlay; printing/WhatsApp simulated; auto new bill after 3.2 s.
- **After failure**: only the cash-short case, which plays an error sound. No store-level failure path exists in `posSale` **[Confirmed]**.

### 1.22 Success overlay actions
- **Does**: "Print again" / "Print bill" (re-runs print simulation), "Send on WhatsApp" (simulated send) / "Open chat" (opens `wa.me` link with the bill text) / "Add number & send" (opens "Send bill on WhatsApp" modal), "New bill" (L594–597).
- **Result**: any action except "New bill" cancels the 3.2 s auto-reset ("held"); hint becomes "Press any key for a new bill".
- **Changes**: screen state `ok`; for "Add number & send": `setBillCustomer`, `saveCustomer` in the store.
- **New bill**: clears the cart, customer, search, payment, sets delivery back to "Print + WhatsApp" (L370).

### 1.23 Weight entry modal
See [pages/weight-entry.md](pages/weight-entry.md) for full detail.
- **Does**: captures weight from the scale or typed kg / grams / ₹ amount.
- **Appears**: after tapping a kg/g product. Backdrop click, × or Esc closes without adding.
- **Reads**: product (`price`, `unit`, `track`, `stock`), cart lines (qty already in the bill), scale state.
- **Changes**: screen state `kp`, `sc.tare`, `sc.w`; on add → `lines`.
- **Validation**: scale not steady → "Wait for the weight to settle"; no weight → "Put the item on the scale"; typed qty 0 → shake + error sound; over-stock → non-blocking warning.
- **After success**: new cart line, modal closes, tick sound.

### 1.24 Customer mobile modal
See [pages/customer-mobile.md](pages/customer-mobile.md).
- **Does**: captures a 10-digit mobile, shows matches and Udhaar due, optional name for new numbers.
- **Validation**: "Enter a 10-digit mobile number starting with 6, 7, 8 or 9."
- **After success**: `bill` → customer attached + toast; `pay` → attached + payment opens; `send` → bill updated, WhatsApp "SENDING…" → "SENT"; `hist` → bill updated + toast.
- **After failure**: red message, red border, shake, error sound.

### 1.25 Bill history: scope chips, search, rows
- **Does**: filter by "My bills" / "Counter N" / "All counters" (with counts) and by text; select a bill.
- **Reads**: `bills[]`, `cashiers[]`, `terminals[]`, `products[]`.
- **Changes**: `hscope` (also cancels an edit in progress), `hq`, `hsel`. Row clicks are ignored while editing (L495).

### 1.26 Bill history: "Reprint", "WhatsApp", "Edit bill"
- **Reprint**: print simulation; toast "Reprinted {no} · marked DUPLICATE"; no data change.
- **WhatsApp**: toast if the bill has a mobile, else customer modal (`hist`).
- **Edit bill** (E): enters edit mode; disabled "Voided · cannot edit" for voided bills; label "Edit bill · manager PIN" when the bill belongs to another cashier and the user is not a manager.

### 1.27 Edit mode controls
See [pages/bill-history.md](pages/bill-history.md#edit-mode).
- **− / +**: change qty by the product step; **×**: set to 0; **Undo**: restore original.
- **"Refund by" / "Collect by"** chips: Cash, UPI (+ Udhaar for credit bills). Shown only when the total changes.
- **"Reason"** chips: four fixed reasons, one selected.
- **Manager PIN pad** (11 keys, no "C"): shown only when required.
- **Save** (Enter): runs `editBill`. **Cancel** (Esc): discards.
- **Validation**: unchanged → save disabled; PIN missing → "Enter the manager PIN to save"; wrong → "Wrong PIN"; conflict → toast "This bill changed on another counter. Showing the latest."
- **After success**: chime, print animation, toast with refund/collect summary, back to view mode showing the new revision and the "Edit history" card.

### 1.28 Counter devices popover
See [pages/counter-devices.md](pages/counter-devices.md). Actions: "Connect USB scale" / "Disconnect", "Turn off · type weights" / "Turn on", "Print test bill", "Send test message". Changes only screen state (`sc`, `printing`); nothing is written to the store **[Confirmed]**.

### 1.29 Toast
- **Does**: transient message at the top centre for 2.6 s; a new toast replaces the old one (L328).
- **Appears**: after sign-in, customer attach, scale events, test print/message, reprint, WhatsApp, edit save/failure, placeholders.

## Part 2 — Keyboard map

Handled by one global `keydown` listener; the first matching context wins (L403–449). **[Confirmed]**

| Context (priority order) | Key | Action |
|---|---|---|
| Customer modal open | Esc | Close modal |
| | Enter | Save ("Add to bill" / "Continue to payment" / "Send on WhatsApp") |
| | 0–9, Backspace | Type / delete mobile digits (ignored while the name field has focus) |
| Success overlay | any key except Shift/Ctrl/Alt/Meta | New bill (ignored while "ADD NUMBER" is pending and not held) |
| Not signed in | 0–9, Backspace | PIN entry |
| | Enter | Sign in |
| Bill history, editing | Esc | Cancel edit |
| | Enter | Save edit |
| | 0–9, Backspace | Manager PIN entry |
| Bill history, viewing | Esc or F6 | Close Bill history |
| | E (not in search box) | Edit selected bill |
| Billing (any) | F6 | Open Bill history (works even with the weight modal or payment panel open) |
| Weight modal | T | Tare / clear tare (From scale only) |
| | R | Weigh again (From scale only) |
| | 0–9, "." | Switch to typed entry and append |
| | Backspace | Delete last character |
| | Enter | Add to bill |
| | Esc | Close modal |
| Payment panel | Esc | Back to billing |
| | Enter | Complete |
| | Alt+1 / Alt+2 / Alt+3 | Cash / UPI / Cash + UPI |
| | 0–9, Backspace | Cash tendered (Cash) or cash part (Cash + UPI) |
| Billing screen | F2 | Focus search |
| | F4 | Customer mobile |
| | F8 | Toast "Hold bill: next build" |
| | F9 | Toast "Discount: next build" |
| | F12 | Pay (if the cart has lines) |
| | Esc | Clear search if any, otherwise clear the cart |
| | Delete | Remove the selected line (also fires while typing in the search box) |
| | Enter (search focused) | Add first search result |

## Part 3 — POS functionality checklist

| Capability | What POS v3 supports | Evidence |
|---|---|---|
| **Product discovery** | Category tabs incl. "Favourites"; search by English/Hinglish name across all categories; Enter adds first match; 5-column tile grid with price, unit, stock, OUT. No barcode scanning, no product images, no Devanagari search. | [Confirmed] L450–455, L608–615 |
| **Product selection** | Tap tile; counted units add 1; weighed units open the weight modal. Unavailable untracked products disabled. | [Confirmed] L347–351 |
| **Cart** | Line list, select, remove (× / Delete), Clear, line count, empty state. Counted lines merge; weighed lines never merge. No qty edit on existing lines, no line notes, no undo. | [Confirmed] L330–337, L616 |
| **Quantity adjustments — weighed** | Scale (demo or USB, tare, weigh again, steady detection) or typed kg / grams / ₹ amount; presets 250 g, 500 g, 1 kg, 2 kg, 5 kg; grams hint when kg ≥ 50; 1 g precision. | [Confirmed] L338–346, L623–630 |
| **Quantity adjustments — counted** | +1 per tap only. In bill edits: steps of 1 (counted), 0.5 kg (kg), 0.25 kg (g). Store helpers `presets()`/`initQty()` exist but are not used by POS v3. | [Confirmed] S231–233, L520 |
| **Discounts** | Not present in POS v3 ("Disc ₹0" / F9 → "next build"). | [Confirmed] L445, L647 |
| **Taxes (GST)** | Not present in POS v3. No tax lines; POS does not read `settings.gst` (Admin can set "Not registered" / "Regular GST"; Admin toast says bills print as "Bill" / "Tax Invoice"). | [Confirmed] S78; Admin v3 L905–906 |
| **Pricing** | Product price at time of adding the line; per-kg for kg and g products; line = price × qty rounded to paise; total rounded to the rupee with "Round off". No MRP display, no customer-specific or online pricing at the counter. | [Confirmed] L335, S227–228 |
| **Payment methods** | "Cash", "UPI", "Cash + UPI". Card is not offered (a dead "Card: demo only" branch exists in logic). Udhaar (credit) is not offered at checkout. | [Confirmed] L636 |
| **Payment processing** | Manual confirmation for UPI; cash change calculation; split auto-balances. No payment gateway, terminal or UPI callback. | [Confirmed] T65–76 |
| **Completion** | `posSale` with idempotent `txn`; success overlay; auto new bill after 3.2 s. | [Confirmed] L352–369 |
| **Receipts / printing** | Choice per bill: "Print + WhatsApp" / "WhatsApp only" / "Print only"; print simulated ("Bill printed · 80 mm printer"); reprint "marked DUPLICATE"; WhatsApp text format defined (`billText`). Printed receipt layout **[Unknown]**. | [Confirmed] L391, L513, L589 |
| **Cancellation (before payment)** | "Clear"/Esc empties the cart; payment "Back"/Esc returns to the cart. No "cancel sale" record kept. | [Confirmed] |
| **Refunds** | Via "Edit bill": reduce/remove items → refund by Cash, UPI or Udhaar; credit note `VP-R-2627-NNNNNN` created; manager PIN for other cashiers' bills or refunds above `editLimit` (₹500). | [Confirmed] L305–326, S349–381 |
| **Returns / bill edits / voids** | Returns are quantity reductions; increases collect money; removing all items voids the bill. Exchanges for a different product: Not present in POS v3. | [Confirmed] |
| **Inventory updates** | Sale decrements tracked stock; edits return/take stock; negative stock sets `mismatch` ("flags a count check"). Stock is not reserved for online orders at the counter. | [Confirmed] S311, S362 |
| **Customer selection** | Mandatory mobile per bill; lookup by ≥ 4 digits; Udhaar due shown; new customers created on sale with optional name. | [Confirmed] L393–402, S328–331 |
| **Cash management** | Not present in POS v3 (no opening float, cash drawer, cash in/out, cash count). Only per-bill change calculation. | [Confirmed absent] |
| **Shift management** | Partial: per-cashier sign-in/out with "since" time; "My bills today" / "My sales" stats. No shift close, X/Z report or day close at the counter. | [Confirmed] L465–467 |
| **Offline behaviour** | Not present in POS v3. A hook `offlineTop` (top border) is always `'0'`; no offline banner or queue. Concurrency guards exist: `txn` duplicate prevention and `expectRev` edit conflicts. | [Confirmed] L640, S306, S353 |
| **Hold / park bill** | Not present in POS v3 (F8 → "Hold bill: next build"). | [Confirmed] L445 |
| **Credit (Udhaar) sales** | Not present at checkout. Existing credit bills can be edited with the "Udhaar" refund/collect mode; Udhaar due is visible in customer lookup. | [Confirmed] L525, L577 |
