# POS v3 — Features

This document lists every feature found in the POS v3 design, grouped by functional area. Each feature records its purpose, users, entry point, main components, actions, inputs/outputs, business rules, validation (with exact on-screen strings), dependencies and related screens. Features marked "next build" are visible placeholders with no behaviour beyond a toast.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]** (see [overview.md](overview.md)). Line numbers: `T` = `pos-v3.html` template, `L` = `pos-v3.html` logic, `S` = `vp-store-v2.js`.

## Feature index

| # | Area | Feature | Page |
|---|---|---|---|
| F1 | Session & access | Counter sign-in | [Sign in to a counter](pages/sign-in-to-a-counter.md) |
| F2 | Session & access | Session restore and forced sign-out | [Sign in to a counter](pages/sign-in-to-a-counter.md) |
| F3 | Session & access | Cashier menu, stats and sign-out | [Cashier menu](pages/cashier-menu.md) |
| F4 | Product discovery | Category tabs and "Favourites" | [Billing](pages/billing.md) |
| F5 | Product discovery | Product search | [Billing](pages/billing.md) |
| F6 | Product discovery | Product tiles (price, stock, OUT, price flash) | [Billing](pages/billing.md) |
| F7 | Cart | Add counted items | [Billing](pages/billing.md) |
| F8 | Cart | Weigh from scale ("From scale") | [Weight entry](pages/weight-entry.md) |
| F9 | Cart | Type weight ("Type weight": kg / grams / ₹ amount) | [Weight entry](pages/weight-entry.md) |
| F10 | Cart | Cart lines, remove line, "Clear" | [Billing](pages/billing.md) |
| F11 | Cart | Totals and "Round off" | [Billing](pages/billing.md) |
| F12 | Customer | Customer mobile (mandatory) and lookup | [Customer mobile](pages/customer-mobile.md) |
| F13 | Checkout | "Cash" payment with tendered and "Return" | [Payment](pages/payment.md) |
| F14 | Checkout | "UPI" payment with QR | [Payment](pages/payment.md) |
| F15 | Checkout | "Cash + UPI" split payment | [Payment](pages/payment.md) |
| F16 | Checkout | Bill delivery choice ("Print + WhatsApp" / "WhatsApp only" / "Print only") | [Payment](pages/payment.md) |
| F17 | Checkout | Sale completion and success overlay | [Sale complete](pages/sale-complete.md) |
| F18 | Checkout | Duplicate-sale protection (`txn`) | [Payment](pages/payment.md) |
| F19 | Bill history | Bill list with scopes, search and summary | [Bill history](pages/bill-history.md) |
| F20 | Bill history | Bill detail and "Edit history" | [Bill history](pages/bill-history.md) |
| F21 | Bill history | "Reprint" (marked DUPLICATE) | [Bill history](pages/bill-history.md) |
| F22 | Bill history | "WhatsApp" a past bill | [Bill history](pages/bill-history.md) |
| F23 | After-sale | "Edit bill" (change qty, remove, undo, reason, refund/collect mode) | [Bill history](pages/bill-history.md#edit-mode) |
| F24 | After-sale | Void bill | [Bill history](pages/bill-history.md#edit-mode) |
| F25 | After-sale | "Manager PIN needed" approval | [Bill history](pages/bill-history.md#edit-mode) |
| F26 | After-sale | Concurrent edit conflict protection | [Bill history](pages/bill-history.md#edit-mode) |
| F27 | Devices | Weighing scale management | [Counter devices](pages/counter-devices.md) |
| F28 | Devices | Bill printer status and "Print test bill" | [Counter devices](pages/counter-devices.md) |
| F29 | Devices | "WhatsApp bills" sender test | [Counter devices](pages/counter-devices.md) |
| F30 | Devices | Top bar status (scale chip, printer chip, next bill number) | [Billing](pages/billing.md) |
| F31 | Cross-cutting | Keyboard shortcuts | [functionality.md](functionality.md#part-2--keyboard-map) |
| F32 | Cross-cutting | Toasts and audio feedback | [functionality.md](functionality.md#129-toast) |
| F33 | Cross-cutting | Live sync with Admin | [integrations.md](integrations.md) |
| F34 | Placeholder | Discount ("Disc ₹0", F9) — next build | [Billing](pages/billing.md) |
| F35 | Placeholder | Hold bill (F8) — next build | [Billing](pages/billing.md) |

---

## A. Session and access

### F1 — Counter sign-in
- **Purpose**: bind a cashier identity to a physical counter so every bill and edit is attributed ("Each cashier bills under their own ID. Bills and edits are logged to it.") **[Confirmed]** T180.
- **Users**: Cashier, Manager (any active Cashier record).
- **Entry point**: shown whenever there is no session (first load, after sign-out, after forced sign-out) **[Confirmed]** L472 `loginOpen = !sess`.
- **Main components**: "1 · Counter" list, "2 · Cashier" grid, "3 · PIN" dots + 12-key pad, sign-in button, message pill, takeover note.
- **Actions**: pick counter; pick cashier; type PIN (keypad or keyboard digits, "C" clears, ⌫ deletes); "Sign in as {short} on {Counter}" or Enter.
- **Inputs**: terminal id, cashier id, 4-digit PIN (keys 0–9 only, max 4).
- **Outputs**: session `{term, csh}` saved in `sessionStorage` `vp-pos-v3-session` (prototype); store `posSignIn(term, csh)` sets `terminal.cashier`, `since = now`, `online = true`, and clears this cashier from any other terminal; Activity Event "Ramesh signed in on Counter 1"; toast "{short} signed in on {Counter}" **[Confirmed]** L280–292, S385.
- **Business rules**: locked counters cannot be picked (button disabled) **[Confirmed]** T182; only `active` cashiers are listed **[Confirmed]** L476; signing in on a counter used by another cashier ends their session — note "Signing in here ends Pooja’s session on Counter 2." **[Confirmed]** L474–475; a cashier can be signed in on only one counter at a time **[Confirmed]** S385; the cart is emptied on successful sign-in **[Confirmed]** L290.
- **Validation** (checked in this order, PIN cleared and dots shake on each): "Pick a counter" · "This counter is locked by the owner" · "Pick your name" · "Enter your 4-digit PIN" · "Wrong PIN. Try again." **[Confirmed]** L283–287. No attempt limit or lockout **[Confirmed absent]**.
- **Dependencies**: Terminal and Cashier records (Admin-owned); store `posSignIn`.
- **Related screens**: [Sign in to a counter](pages/sign-in-to-a-counter.md).

### F2 — Session restore and forced sign-out
- **Purpose**: survive a page reload on the same counter and enforce back-office decisions instantly.
- **Users**: system; triggered by Admin actions.
- **Entry point**: app load (`initSession`) and every store change (`onStore`) **[Confirmed]** L264–278.
- **Behaviour**: on load, the saved session is reused only if the terminal still shows that cashier and is not locked; otherwise the sign-in screen opens with the first free, unlocked counter pre-selected (falls back to the first counter) **[Confirmed]** L266–269. On any store change, if the terminal is missing, locked, now has a different cashier, or the cashier is missing/inactive, POS clears the session and closes "Bill history", edit mode, payment and menu, and shows the pill "Counter locked from the back office" (locked) or "You were signed out from the back office" (all other cases) **[Confirmed]** L275.
- **Business rules**: the cart lines and attached customer are **not** cleared at forced sign-out; they are cleared on the next successful sign-in (lines) or next sale (customer) **[Confirmed]** L275, L290, L370 — see [open-questions.md](open-questions.md).
- **Validation**: none.
- **Dependencies**: Admin terminal lock / cashier deactivation / another POS sign-in (store `updateTerminal`, `updateCashier`, `posSignOut`, `posSignIn`).
- **Related screens**: [Sign in to a counter](pages/sign-in-to-a-counter.md).

### F3 — Cashier menu, stats and sign-out
- **Purpose**: show who is billing where, give quick personal totals, and switch cashier.
- **Users**: signed-in cashier/manager.
- **Entry point**: counter/cashier button at top-left (e.g. "Counter 1 POS-01 ⌄ / Ramesh · cashier · CSH-001") **[Confirmed]** T34.
- **Main components**: name line "Ramesh Yadav · CSH-001", sub-line "Counter 1 (POS-01) · Main counter · entrance · since 7:15 AM", stats "My bills today" and "My sales", button "Sign out · switch cashier" **[Confirmed]** T168–175, L465–467.
- **Actions**: open/close (click button or outside); sign out.
- **Outputs**: sign-out clears session, cart, payment, history; store `posSignOut(term)` clears `terminal.cashier`/`since`; event "Ramesh signed out of Counter 1" **[Confirmed]** L293, S386.
- **Business rules**: stats count this cashier's non-"Voided" bills and their total; the filter is **not** restricted to today despite the label **[Confirmed]** L464 — see open questions.
- **Validation**: none (no confirmation on sign-out) **[Confirmed]**.
- **Related screens**: [Cashier menu](pages/cashier-menu.md).

## B. Product discovery

### F4 — Category tabs and "Favourites"
- **Purpose**: browse the catalogue by category.
- **Users**: cashier.
- **Entry point**: tab strip above the tile grid **[Confirmed]** T45–47.
- **Components**: "Favourites" (yellow dot, default) then "Vegetables", "Leafy", "Fruits", "Dairy", "Staples", "Oil & Ghee", "Snacks" **[Confirmed]** L608, S5.
- **Actions**: tap a tab → shows products of that category (Favourites = products with `fav: true`) and clears the search **[Confirmed]** L608, L453–454.
- **Rules**: while a search is active, no tab is highlighted **[Confirmed]** L608.
- **Dependencies**: Product `cat`, `fav` (Admin-owned).

### F5 — Product search
- **Purpose**: find any product quickly by English or Hinglish name.
- **Entry point**: search box "Search product… (aloo, paneer)" or **F2** **[Confirmed]** T35, L442.
- **Behaviour**: case-insensitive substring match on `name + ' ' + hi` across **all** categories (Devanagari `dev` is not searched) **[Confirmed]** L452. Pressing **Enter** in the box adds the first match (same as tapping it) and leaves the box **[Confirmed]** L448. **Esc** clears a non-empty search (second Esc clears the cart) **[Confirmed]** L446.
- **Empty state**: "No product matches “{search}”." **[Confirmed]** T50.
- **Dependencies**: Product `name`, `hi`.

### F6 — Product tiles
- **Purpose**: one-tap product entry with price and stock at a glance.
- **Components** (5-column grid): name, Devanagari name, price "₹40 / kg", stock label, favourite dot, "OUT" ribbon **[Confirmed]** T49, L610–615.
- **Rules**:
  - Unit label: kg and g products both show "/ kg" (g-unit prices are per kg); piece "pc", bunch, dozen, packet "pkt" **[Confirmed]** S7.
  - Stock label only for stock-tracked products: "Stock 0" when ≤ 0, else e.g. "18.5 kg", "500 g", "20 dozen", "3 pkt"; shown amber when stock ≤ 2 **[Confirmed]** L614.
  - "OUT" ribbon + disabled + 50 % opacity only when the product is **not** stock-tracked and marked unavailable (`!track && !avail`, e.g. Drumstick). Tracked products at "Stock 0" remain sellable **[Confirmed]** L611, L348.
  - A tile flashes yellow for ~1 s when its price changed in the last 2.5 s (Admin price update) **[Confirmed]** L612.
  - Online-only flags (`online`, `buffer`, online reservations) are not used by POS **[Confirmed]** (no reference in POS logic).
- **Dependencies**: Product, `priceAt` (Admin-owned).

## C. Cart building

### F7 — Add counted items
- **Purpose**: add non-weighed items (pc, bunch, dozen, pkt).
- **Entry point**: tap tile (or Enter on search) **[Confirmed]** L350.
- **Behaviour**: adds quantity 1; if the product is already in the cart, increments that line by 1 instead of adding a new line; selects the line; plays a tick **[Confirmed]** L330–336.
- **Rules**: the line price is the product price **at the time it was first added**; later Admin price changes do not reprice existing cart lines **[Confirmed]** L335. No stock warning for counted items **[Confirmed]** (warning exists only in the weight modal).

### F8 — Weigh from scale ("From scale")
- **Purpose**: capture weight of loose produce from the counter scale.
- **Entry point**: tapping a kg/g product while the scale is on **[Confirmed]** L349.
- **Components**: source tabs "From scale" / "Type weight"; dark weight panel (source "Demo scale · live" / "USB scale · live", status "EMPTY" / "SETTLING" / "STEADY", net weight to 3 decimals "kg", tare line "Tare 0.120 kg (bag)" / "No tare", amount "→ ₹50.00"); buttons "Tare (zero the bag)" / "Clear tare" (T) and "Weigh again" (R); help text; add button **[Confirmed]** T201–209, L555–559.
- **Rules**: net = max(0, gross − tare); add enabled only when the weight is steady and net > 0; amount = price × net rounded to paise **[Confirmed]** L341–344. Tare is stored with the scale state and persists across items until cleared **[Confirmed]** L558 (see open questions).
- **Validation**: Enter/Add when not ready → toast "Wait for the weight to settle" (weight > 0) or "Put the item on the scale" (no weight) **[Confirmed]** L346. Button label shows "Waiting for a steady weight…" / "Put the item on the scale" **[Confirmed]** L627.
- **Outputs**: a **new** cart line every time (weighed lines never merge) **[Confirmed]** L333.
- **Dependencies**: scale state (F27); demo scale simulation is prototype behaviour.

### F9 — Type weight
- **Purpose**: enter weight by hand, or sell "₹ worth" of produce.
- **Entry point**: "Type weight" tab, typing any digit while on "From scale", or tapping a weighed product when the scale is off **[Confirmed]** L349, L427, L552.
- **Components**: mode tabs "kg" / "grams" / "₹ amount"; entry display ("0 kg" → result "→ 1.250 kg · ₹50.00"); chips "250 g", "500 g", "1 kg", "2 kg", "5 kg"; 12-key pad (1–9, ".", 0, ⌫) **[Confirmed]** T210–215, L624–630.
- **Rules**: default mode = "grams" for g-unit products, "kg" otherwise; entry max 7 characters; chips switch to kg and set the value; qty = kg value, grams ÷ 1000, or ₹ ÷ price; qty rounded to 3 decimals (1 g) **[Confirmed]** L341–342, L629. In ₹ amount mode the cart line keeps the typed amount as the line amount **[Confirmed]** L343, L346.
- **Hints and warnings**:
  - kg mode and value ≥ 50 → tappable hint "Did you mean {v} g? Tap to switch to grams." **[Confirmed]** L623–625.
  - Tracked product and requested qty exceeds stock left after what is already in the cart → "Stock shows {qty}. Sell anyway? Enter adds it and flags a count check." (non-blocking) **[Confirmed]** L622, L626.
- **Validation**: qty ≤ 0 → Add disabled; Enter shakes the entry and plays an error sound (no text) **[Confirmed]** L346.

### F10 — Cart lines, remove line, "Clear"
- **Components**: line = full name "Potato (Aloo)", rate "₹30 / kg", qty "1.250 kg" / "250 g" / "2 pc", amount "₹37.50" **[Confirmed]** L616.
- **Actions**: tap line → selects it (green bar) and shows a red × "Remove line" button; × or **Delete** removes the selected line; "Clear" (or Esc with empty search) empties all lines **[Confirmed]** T98–110, L446–447, L646.
- **Rules**: no quantity edit on an existing cart line (remove and re-add) **[Confirmed]**; "Clear" has no confirmation and does **not** remove the attached customer **[Confirmed]** L646.
- **Empty state**: "Tap a product, or press F2 to search." **[Confirmed]** T97.

### F11 — Totals and "Round off"
- **Rules**: line amount = price × qty rounded to 2 decimals (or typed ₹ amount); sub-total = sum; TOTAL = sub-total rounded to the nearest rupee; "Round off" = TOTAL − sub-total shown "+₹0.40" / "−₹0.25" **[Confirmed]** L329, S227–228. Header count "3 lines"; footer "Items 3" counts lines, not units **[Confirmed]** L644. No tax line **[Confirmed]**.

## C2. Customer

### F12 — Customer mobile (mandatory) and lookup
- **Purpose**: attach a customer to every bill so it can be sent on WhatsApp and visits recorded.
- **Users**: cashier (customer dictates the number).
- **Entry points**: cart header button "Customer mobile · required" (amber) / "Asha Patil · 98333 44556" (green), **F4**, the payment panel's customer chip, or automatically when paying without a customer ("Add mobile · Pay ₹248") **[Confirmed]** T95, L294, L444, L562–564.
- **Components**: "+91" display grouped 5+5 with "n/10" counter; up to 3 matching customers (with "Udhaar ₹1,200" chip when due > 0); "New customer · name (optional)" field for unknown numbers; 12-key pad; "Cancel" and context button **[Confirmed]** T222–233.
- **Rules**: digits only, leading zeros dropped, max 10; matches appear from 4 digits (substring anywhere in the stored mobile); a known number uses the stored name; the save label is "Use Asha" / "Add to bill" (bill) or "Use Asha · go to payment" / "Continue to payment" (pay) **[Confirmed]** L394, L573, L581. Customer record is created/updated only when the sale completes (`saveCustomer`), not when attached **[Confirmed]** L361.
- **Validation**: "Enter a 10-digit mobile number starting with 6, 7, 8 or 9." **[Confirmed]** L397.
- **Outputs**: toast "{name or Customer} · +91 98333 44556 added to the bill" or "… · now take payment" then the payment panel opens **[Confirmed]** L399.
- **Dependencies**: Customer list (`mobile`, `name`, `due`).

## D. Checkout

### F13 — "Cash" payment
- **Entry point**: "Pay ₹X" / F12 (default mode), Alt+1 **[Confirmed]** L294, L437.
- **Components**: "Cash tendered" display; note chips "₹200", "₹500", "₹2,000", "Exact"; hint "Type the amount on the keyboard · Enter to complete"; result panel "Return ₹X" (green) or "Still due ₹X" (amber); "Cash received · Complete" button **[Confirmed]** T61–64, T76.
- **Rules**: tendered is typed on the physical keyboard (max 6 digits, whole rupees) or set by a chip (chips replace, not add); completion requires tendered ≥ TOTAL **[Confirmed]** L438, L651–653, L356. There is no on-screen numeric keypad for cash **[Confirmed]**.
- **Validation**: button disabled while short; Enter while short only plays an error sound **[Confirmed]** L356.
- **Outputs**: `pays = {cash: TOTAL}`; change shown on success "· Return ₹X" **[Confirmed]** L356, L638.

### F14 — "UPI" payment
- **Components**: amount, QR image (labelled "UPI QR for ₹X"), "veggiepoint@okaxis · Scan with any UPI app", app names "GPay PhonePe Paytm BHIM", instruction "Wait for the customer's payment screen to show success, then confirm.", button "Payment received" (Enter) **[Confirmed]** T65–68.
- **Rules**: confirmation is manual — the cashier checks the customer's phone; no gateway callback **[Confirmed]**. The QR is a decorative pattern seeded from the amount (prototype); real UPI payload **[Unknown]** S493–499.
- **Outputs**: `pays = {upi: TOTAL}`.

### F15 — "Cash + UPI" split
- **Components**: "Cash" amount (editable), "UPI" amount (computed), chips "Cash ₹100", "Cash ₹200", "Cash ₹300", proportion bar, "Balanced · cash + UPI = ₹X", "Both received · Complete" **[Confirmed]** T69–75.
- **Rules**: cash part typed on keyboard (max 6 digits) or chip; cash is capped at TOTAL; UPI = TOTAL − cash; always balanced by construction; no change-giving in split mode **[Confirmed]** L358, L635.
- **Outputs**: `pays = {cash: c, upi: TOTAL − c}` (either may be 0) **[Confirmed]** L358.

### F16 — Bill delivery choice
- **Components**: "Bill" chips "Print + WhatsApp" (default), "WhatsApp only", "Print only"; customer chip "{name} · +91 … · change" **[Confirmed]** T57, L567–569.
- **Rules**: choice resets to "Print + WhatsApp" for each new bill **[Confirmed]** L370.

### F17 — Sale completion and success overlay
- **Trigger**: complete button or Enter in the payment panel **[Confirmed]** L352–369.
- **Outputs**: store `posSale` creates Counter Bill `VP-C-2627-NNNNNN` (status "Completed", rev 1), decrements tracked stock, sets mismatch when stock goes negative, adds to day sales and hourly sales, sets `terminal.lastBill`, logs event "Counter bill ₹248 · POS-02"; `saveCustomer` creates or updates the customer (visits + 1, last visit) **[Confirmed]** S305–319, S328–331.
- **Overlay**: "{₹X} received", payment split text, bill number, status rows ("Bill printed · 80 mm printer" PRINTING… → PRINTED; "WhatsApp bill to +91 …" SENDING… → SENT), actions "Print again"/"Print bill", "Send on WhatsApp"/"Open chat"/"Add number & send", "New bill" **[Confirmed]** T81–91, L586–599.
- **Rules**: returns to an empty bill after 3.2 s, on any key, or on click — unless an action was used ("held") in which case it waits for a key/click ("Press any key for a new bill") **[Confirmed]** L368, L371, L598. "Open chat" opens `https://wa.me/91{mobile}?text={bill text}` **[Confirmed]** L392.

### F18 — Duplicate-sale protection
- **Rule**: a transaction id `{terminal}-{time base36}-{random}` is generated each time the payment panel opens; `posSale` returns the existing bill number if a bill with the same `txn` already exists, so a double Enter/click cannot create two bills **[Confirmed]** L294, S306–309. Re-opening the panel after "Back" creates a new id **[Confirmed]**.

## E. Bill history and after-sale

### F19 — Bill list
- **Entry point**: "Bill history" button or **F6** (toggle) **[Confirmed]** T37, L423.
- **Components**: "Billing" back button (Esc), scope chips "My bills" · "{Counter N}" · "All counters" with counts, search "Bill number, customer or item", summary "{n} bills · ₹X", table "Bill · Time · Cashier · counter · Items · Payment · Amount" **[Confirmed]** T116–126.
- **Rules**: default scope "My bills"; search matches bill number, customer name and product names on the bill **including items removed by earlier edits** (not mobile numbers) **[Confirmed]** L296–301; summary total excludes voided bills **[Confirmed]** L490–491; rows show "Edited"/"Voided" chips (no chip for Completed), date prefix "dd/mm" for bills not from today, "Walk-in" when no name **[Confirmed]** L495. Not date-limited — all bills in the store are listed **[Confirmed]**.
- **Empty state**: "No bills here yet." **[Confirmed]** T125.

### F20 — Bill detail and "Edit history"
- **Components**: bill number, status chip, "Rev N", meta "7:42 PM · Ramesh (CSH-001) · Counter 1 · Asha Patil · +91 98333 44556", total (with struck-through original total if edited), payment "Cash ₹500 · UPI refund ₹60", lines, void message "All items were returned. This bill is void.", "Items N", sub-total, "Round off", "Edit history" cards **[Confirmed]** T128–142, L499–511.
- **Edit history card**: "Rev 2 · 4:16 PM · Pooja · Counter 2", "₹308 → ₹248", "Removed Tomato 1.5 kg · Customer changed mind · approved by Sunita Rao", "Refund ₹60 · UPI · credit note VP-R-2627-000044" / "Collected ₹X · Cash" / "Total unchanged" **[Confirmed]** L507–509.

### F21 — "Reprint"
- **Behaviour**: printer animation 1.2 s; toast "Reprinted VP-C-2627-000208 · marked DUPLICATE" **[Confirmed]** L513. Allowed for any bill including voided **[Confirmed]**. Not logged to the store **[Confirmed]**.

### F22 — "WhatsApp" a past bill
- **Behaviour**: if the bill has a mobile → toast "Bill {no} sent on WhatsApp to {mobile}" (simulated); otherwise opens the "Send bill on WhatsApp" modal; saving attaches the mobile (and name if bill was "Walk-in") to the bill (`setBillCustomer`), creates/updates the customer and toasts the same message **[Confirmed]** L515, L401, S333.

### F23 — "Edit bill"
- **Entry point**: "Edit bill" / "Edit bill · manager PIN" button or **E** on the selected bill; unavailable for voided bills ("Voided · cannot edit") **[Confirmed]** T161, L510, L420.
- **Components**: info note, editable lines with − / + / × / "Undo", delta panel, "Refund by" / "Collect by" mode chips, "Reason" chips, manager PIN block, "Cancel" and save button **[Confirmed]** T143–162.
- **Rules**: − / + step = 0.5 kg for kg products, 0.25 kg (250 g) for g products, 1 for others; quantities never below 0; × sets 0 (removed); "Undo" restores the original; new items cannot be added; quantity may be raised above the original (customer pays more) **[Confirmed]** L518–520, S231. Default refund/collect mode = "Udhaar" if the bill had credit, "UPI" if paid only by UPI, otherwise "Cash" **[Confirmed]** L314. Reasons: "Customer changed mind" (default), "Wrong quantity", "Wrong item billed", "Damaged / not fresh" **[Confirmed]** L526.
- **Outputs (store `editBill`)**: new lines, totals, `rev + 1`, status "Edited"; stock returned for reductions and taken for increases (tracked products); payment mode amount adjusted by the delta (can go negative = refund); day sales adjusted; credit note `VP-R-2627-NNNNNN` when money is refunded; Udhaar due/ledger adjusted for "Udhaar" mode; log entry; event "Bill VP-C-… edited · refund ₹60" **[Confirmed]** S349–381. A print animation follows a successful save **[Confirmed]** L323 (what is printed **[Unknown]**).
- **Toasts**: "Saved · refund ₹60 by UPI · VP-R-2627-000045", "Saved · collect ₹30 in cash", "Saved · total unchanged" **[Confirmed]** L324–325.

### F24 — Void bill
- **Rule**: removing every item voids the bill (status "Voided", sales bill count − 1); save button turns red "Void bill · refund ₹X"; toast "Bill voided · refund ₹X in cash" **[Confirmed]** L532, L325, S373. A cashier always needs the manager PIN to void, even their own bill **[Confirmed]** L311. Voided bills cannot be edited again **[Confirmed]** L303, S352.

### F25 — "Manager PIN needed"
- **When required** (only for non-manager cashiers, in this priority): bill billed by someone else → "Billed by Pooja. Ask Sunita or Anil."; removing all items → "Removing every item voids the bill. Ask Sunita or Anil."; refund above the edit limit → "Refund above ₹500. Ask Sunita or Anil." **[Confirmed]** L311, L527.
- **Approvers**: the store manager PIN `settings.mgrPin` → "Anil Shah (owner)"; or the PIN of any active Cashier with role "Manager" → their full name (e.g. "Sunita Rao") **[Confirmed]** L312–313.
- **Messages**: "Approved · Sunita Rao" (green), "Wrong PIN", "Enter the manager PIN to save", demo hint "Demo PINs: Sunita 4444 · owner 1234" **[Confirmed]** L319, L529.
- **Output**: `approvedBy` recorded on the edit log only when a PIN was required **[Confirmed]** L321.

### F26 — Concurrent edit conflict protection
- **Rule**: the edit carries the bill revision it started from (`expectRev`); if the bill changed meanwhile, save is rejected and POS shows "This bill changed on another counter. Showing the latest." and leaves edit mode **[Confirmed]** L321–322, S353. Other store errors are shown verbatim: "Bill not found", "This bill is already voided" **[Confirmed]** S351–352.

## F. Devices

### F27 — Weighing scale management
- **Components**: "Weighing scale" card in "Counter devices" with sub-text "Demo scale · connect the real one over USB" / "Connected over USB · weight comes in by itself" / "Off · weights are typed by hand"; actions "Connect USB scale" / "Disconnect", "Turn off · type weights" / "Turn on" **[Confirmed]** L546–547.
- **Rules**: USB connection uses the browser Web Serial API at 9600 baud; each text line is parsed for a number with optional "kg"/"g"; stable when the line contains "ST" or the last 3 readings differ by < 2 g **[Confirmed]** L379–389. Choosing "From scale" while off → toast "Scale is off. Turn it on from the scale button at the top." **[Confirmed]** L552.
- **Messages**: "This browser can’t open USB scales. Use Chrome or Edge on the counter PC.", "Scale connected over USB", "Scale not connected", "Using the demo scale" **[Confirmed]** L380–390.
- Scale state is local to the POS screen, not saved in the store **[Confirmed]** L252.

### F28 — Bill printer
- **Components**: "Bill printer · 80 mm thermal · USB · paper OK" (static text), "Print test bill" → toast "Test bill printed" **[Confirmed]** L548. Printer chip in the top bar shows "Ready" / "Printing" **[Confirmed]** L642. Real printer status/driver **[Unknown]**.

### F29 — "WhatsApp bills"
- **Components**: "Sent from +91 98200 12345 (Veggie Point)", "Send test message" → toast "Test message sent to +91 98200 12345" **[Confirmed]** L549. Sending mechanism **[Unknown]**.

### F30 — Top bar status
- Scale chip: "Scale ready" / "Scale · USB" / "Scale off" / live net weight "1.235 kg" while weighing; green when on, red when off **[Confirmed]** L542–543. Printer chip: "Ready" / "Printing" with paper animation **[Confirmed]** T39. Next bill number "VP-C-2627-000213" = the shared counter, so it can change if another counter completes a sale first **[Confirmed]** L642. Both chips open "Counter devices" **[Confirmed]** T38–39.

## G. Cross-cutting

### F31 — Keyboard shortcuts
Full map in [functionality.md](functionality.md#part-2--keyboard-map) **[Confirmed]** L403–449.

### F32 — Toasts and audio feedback
Dark toast at the top centre for 2.6 s; sounds `tick` (add), `chime` (success), `bop` (error) **[Confirmed]** L328, S510–518. Sounds are prototype feedback; production audio **[Unknown]**.

### F33 — Live sync with Admin
POS re-renders on every store change: new prices (tile flash), availability, stock labels, new cashiers/terminals, bills from other counters, forced sign-out **[Confirmed]** L256, L271–278. Prototype transport only; see [integrations.md](integrations.md).

## H. Placeholders (next build)

### F34 — Discount
"Disc ₹0 F9" in the cart footer → toast "Next build"; **F9** → "Discount: next build" **[Confirmed]** T105, L445, L647. Admin's role matrix lists discount limits ("Discount up to 5% or ₹50", "Bigger discounts" with PIN — Admin v3 logic L903) but POS v3 implements none **[Confirmed]**.

### F35 — Hold bill
**F8** → toast "Hold bill: next build" **[Confirmed]** L445. No parked-bill storage exists.
