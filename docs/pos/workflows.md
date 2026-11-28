# POS v3 — Business Workflows

This document describes every business workflow POS v3 supports, from opening a counter to correcting a bill after the sale. Each workflow lists trigger, preconditions, actors, steps, data touched, result, success criteria and failure/exception handling, with a Mermaid flowchart. Exact on-screen strings are quoted from the design logic.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `pos-v3.html` logic line, `S` = `vp-store-v2.js` line.

## Workflow index

| # | Workflow | Primary actor |
|---|---|---|
| W1 | [Open a counter (sign in)](#w1--open-a-counter-sign-in) | Cashier / Manager |
| W2 | [Sign out / switch cashier](#w2--sign-out--switch-cashier) | Cashier / Manager |
| W3 | [Forced sign-out from the back office](#w3--forced-sign-out-from-the-back-office) | System (Admin action) |
| W4 | [Counter sale end-to-end](#w4--counter-sale-end-to-end) | Cashier |
| W5 | [Add a weighed item](#w5--add-a-weighed-item) | Cashier |
| W6 | [Attach the customer mobile](#w6--attach-the-customer-mobile) | Cashier, Customer |
| W7 | [Take payment](#w7--take-payment) | Cashier, Customer |
| W8 | [Deliver the bill after sale](#w8--deliver-the-bill-after-sale) | Cashier |
| W9 | [Find, reprint or WhatsApp a past bill](#w9--find-reprint-or-whatsapp-a-past-bill) | Cashier |
| W10 | [Edit a bill (return, refund, collect, void)](#w10--edit-a-bill-return-refund-collect-void) | Cashier, Manager, Owner |
| W11 | [Concurrent edit conflict](#w11--concurrent-edit-conflict) | System |
| W12 | [Set up the weighing scale](#w12--set-up-the-weighing-scale) | Cashier |
| W13 | [Price or availability change during billing](#w13--price-or-availability-change-during-billing) | Admin user, Cashier |

---

## W1 — Open a counter (sign in)
- **Trigger**: POS loads with no valid session, or after a sign-out.
- **Preconditions**: at least one unlocked Terminal and one active Cashier exist (Admin).
- **Actors**: Cashier or Manager.
- **Steps**:
  1. POS pre-selects the first free, unlocked counter (fallback: first counter) **[Confirmed]** L269.
  2. Cashier picks a counter under "1 · Counter" (locked counters are disabled). If it is "In use · Pooja", a note warns "Signing in here ends Pooja’s session on Counter 2."
  3. Cashier picks their name under "2 · Cashier".
  4. Cashier types the 4-digit PIN (on-screen pad or keyboard).
  5. Cashier presses "Sign in as Ramesh on Counter 1" or Enter.
- **Data**: reads Terminal (`locked`, `cashier`), Cashier (`active`, `pin`); writes Terminal `cashier`, `since`, `online`; clears the same cashier from any other terminal; event `pos` **[Confirmed]** S385.
- **Result**: billing screen with an empty cart; toast "Ramesh signed in on Counter 1".
- **Success**: terminal shows the cashier in Admin; bills now carry this cashier/terminal.
- **Failure/exception**: "Pick a counter", "This counter is locked by the owner", "Pick your name", "Enter your 4-digit PIN", "Wrong PIN. Try again." — PIN cleared, retry allowed indefinitely. Another POS showing the replaced cashier is force-signed-out (W3).

```mermaid
flowchart TD
    A["POS opens without session"] --> B["Pick counter"]
    B --> C{"Counter locked?"}
    C -- Yes --> E1["This counter is locked by the owner"]
    C -- No --> D["Pick cashier"]
    D --> F["Enter 4-digit PIN"]
    F --> G{"PIN length 4?"}
    G -- No --> E2["Enter your 4-digit PIN"]
    G -- Yes --> H{"PIN matches cashier?"}
    H -- No --> E3["Wrong PIN. Try again."]
    H -- Yes --> I["posSignIn: terminal.cashier set, old sessions of this cashier cleared"]
    I --> J["Billing screen, empty cart, toast"]
    E1 --> B
    E2 --> F
    E3 --> F
```

## W2 — Sign out / switch cashier
- **Trigger**: "Sign out · switch cashier" in the cashier menu.
- **Preconditions**: signed in.
- **Actors**: Cashier/Manager.
- **Steps**: open the menu (counter button) → read "My bills today" / "My sales" → "Sign out · switch cashier".
- **Data**: `posSignOut(term)` sets Terminal `cashier = null`, `since = null`; event "Ramesh signed out of Counter 1" **[Confirmed]** S386.
- **Result**: sign-in screen with the same counter selected; cart and payment cleared.
- **Failure/exception**: none; no confirmation, no check for an unpaid cart (it is discarded) **[Confirmed]** L293.

## W3 — Forced sign-out from the back office
- **Trigger**: any store change after which the session is invalid: terminal locked, cashier deactivated, a different cashier now assigned to the terminal (Admin reassignment or another POS sign-in), terminal or cashier deleted **[Confirmed]** L271–276.
- **Actors**: Admin user (owner/manager) or another POS; POS reacts automatically.
- **Steps**: POS detects mismatch → clears stored session → closes Bill history, edit, payment, menu → sign-in screen with message pill.
- **Data**: none written by POS.
- **Result**: "Counter locked from the back office" (lock) or "You were signed out from the back office" (all other causes).
- **Exception**: cart lines and attached customer are kept in memory until the next sign-in/sale **[Confirmed]**; an in-progress edit is lost without saving.

```mermaid
flowchart LR
    S["Store change event"] --> C{"Session still valid?"}
    C -- Yes --> R["Re-render with new data"]
    C -- No --> L{"Terminal locked?"}
    L -- Yes --> M1["Sign-in screen: Counter locked from the back office"]
    L -- No --> M2["Sign-in screen: You were signed out from the back office"]
```

## W4 — Counter sale end-to-end
- **Trigger**: customer at the counter with goods.
- **Preconditions**: signed in; products exist.
- **Actors**: Cashier, Customer.
- **Steps**:
  1. Add items: tap tiles / search (F2, Enter adds first match). Counted items add 1 per tap; weighed items go through W5.
  2. Review cart: lines, "Items N", "Round off", "TOTAL"; remove wrong lines (× or Delete).
  3. Attach customer mobile (W6) — mandatory; may be done before or at payment.
  4. "Pay ₹X" / F12 → payment panel (W7).
  5. Choose bill delivery: "Print + WhatsApp" / "WhatsApp only" / "Print only".
  6. Complete → success overlay (W8) → new bill after 3.2 s or any key.
- **Data written**: Counter Bill (`VP-C-2627-NNNNNN`), stock decrement and `mismatch`, `sales`, `hourly`, `terminal.lastBill`, event, Customer create/visit **[Confirmed]** S305–331.
- **Result**: bill appears in "Bill history" on every counter and in Admin.
- **Success**: overlay "{₹X} received" with bill number.
- **Failure/exception**: empty cart → Pay disabled; no customer → customer modal opens; cash short → completion blocked; double submit → same bill returned (`txn`). Network/store failure handling **[Unknown]**.

```mermaid
flowchart TD
    A["Add items"] --> B{"Cart empty?"}
    B -- Yes --> A
    B -- No --> C["Pay or F12"]
    C --> D{"Customer attached?"}
    D -- No --> E["Customer mobile modal, pay mode"]
    E --> F["Payment panel"]
    D -- Yes --> F
    F --> G{"Mode"}
    G -- Cash --> H{"Tendered at least total?"}
    H -- No --> H2["Blocked, error sound"]
    H2 --> F
    H -- Yes --> I["posSale"]
    G -- UPI --> I
    G -- "Cash + UPI" --> I
    I --> J["saveCustomer"]
    J --> K["Success overlay"]
    K --> L["New bill: cart and customer cleared"]
```

## W5 — Add a weighed item
- **Trigger**: tap a product with unit kg or g.
- **Preconditions**: product not "OUT".
- **Steps (From scale)**: modal opens on "From scale" (if scale on) → place item → status "SETTLING" → "STEADY" → optional "Tare (zero the bag)" (T) or "Weigh again" (R) → "Add to bill · 1.235 kg · ₹49.40" or Enter.
- **Steps (Type weight)**: choose "kg" / "grams" / "₹ amount" → type value or use chip "250 g" … "5 kg" → review "→ 1.250 kg · ₹50.00" → Add.
- **Data**: reads product price/stock, cart qty; writes a new cart line (screen state only).
- **Result**: new line; modal closes.
- **Failure/exception**: not steady → "Wait for the weight to settle"; empty scale → "Put the item on the scale"; typed 0 → shake; kg ≥ 50 → hint "Did you mean 50 g? Tap to switch to grams."; over stock → "Stock shows 3.2 kg. Sell anyway? Enter adds it and flags a count check." (allowed; at sale the product's `mismatch` becomes true if stock goes negative) **[Confirmed]** L346, L622–626, S311.

```mermaid
flowchart TD
    T["Tap kg or g product"] --> S{"Scale on?"}
    S -- Yes --> FS["From scale"]
    S -- No --> TW["Type weight"]
    FS --> W{"Weight steady and above 0?"}
    W -- No --> WT["Wait or Weigh again"]
    WT --> W
    FS -- "Digit typed" --> TW
    W -- Yes --> ST{"Exceeds stock?"}
    TW --> Q{"Quantity above 0?"}
    Q -- No --> SH["Shake, error sound"]
    SH --> TW
    Q -- Yes --> ST
    ST -- Yes --> WN["Warning shown, sale allowed"]
    WN --> ADD["Add new cart line"]
    ST -- No --> ADD
```

## W6 — Attach the customer mobile
- **Trigger**: cart customer button, F4, payment-panel customer chip, or Pay without customer.
- **Actors**: Cashier, Customer (gives number).
- **Steps**: type digits (matches appear from 4 digits) → pick a match, or finish 10 digits → if unknown, optionally type a name ("New customer · name (optional)") → "Use Asha" / "Add to bill" / "Continue to payment" or Enter.
- **Data**: reads `customers[]`; writes screen state `cust`. The Customer record is created/updated at sale completion.
- **Result**: toast "Asha Patil · +91 98333 44556 added to the bill" (or "… · now take payment" and the payment panel opens).
- **Failure**: "Enter a 10-digit mobile number starting with 6, 7, 8 or 9." "Cancel"/Esc closes without change; payment cannot proceed without a customer.

## W7 — Take payment
- **Trigger**: payment panel open.
- **Steps**:
  - **Cash**: type tendered amount on the keyboard or tap "₹200"/"₹500"/"₹2,000"/"Exact" → "Return ₹X" shown → "Cash received · Complete" / Enter.
  - **UPI**: customer scans the QR (VPA "veggiepoint@okaxis") → cashier sees success on the customer's phone → "Payment received" / Enter.
  - **Cash + UPI**: type the cash part or tap "Cash ₹100/₹200/₹300" → UPI remainder shown → "Both received · Complete" / Enter.
- **Data**: `pays` = `{cash}`, `{upi}` or `{cash, upi}`; `txn` for idempotency.
- **Result**: W4 completion.
- **Failure/exception**: cash short → disabled/error sound. UPI failure/timeout handling: none — the cashier simply does not confirm; "Back" (Esc) returns to the cart **[Confirmed]**. Partial UPI received: not handled **[Unknown]**.

## W8 — Deliver the bill after sale
- **Trigger**: sale completed.
- **Steps**: overlay shows "Bill printed · 80 mm printer" (PRINTING… → PRINTED after 1.2 s) and/or "WhatsApp bill to +91 98333 44556" (SENDING… → SENT after 0.9 s). Optional actions: "Print again"/"Print bill", "Open chat" (opens `wa.me` with the bill text), "Send on WhatsApp", "Add number & send" → "Send bill on WhatsApp" modal.
- **Data**: "Add number & send" writes `setBillCustomer` (bill `mobile`, and `cust` if "Walk-in") and `saveCustomer`.
- **Result**: next key/click starts a new bill; using any action holds the overlay ("Press any key for a new bill").
- **Exception**: "ADD NUMBER" state ("WhatsApp bill · no number yet") blocks auto-advance until held or "New bill" — reachable in logic but not in normal flow because a mobile is mandatory **[Confirmed]** L365, L414.

## W9 — Find, reprint or WhatsApp a past bill
- **Trigger**: customer returns or asks for a copy.
- **Steps**: "Bill history" / F6 → scope "My bills" / "Counter 1" / "All counters" → search "Bill number, customer or item" → select row → "Reprint" or "WhatsApp".
- **Data**: reads `bills[]`. WhatsApp without mobile → modal → `setBillCustomer`, `saveCustomer`.
- **Result**: toast "Reprinted VP-C-2627-000208 · marked DUPLICATE" or "Bill VP-C-2627-000208 sent on WhatsApp to +91 98333 44556".
- **Exception**: "No bills here yet." when the filter finds nothing.

## W10 — Edit a bill (return, refund, collect, void)
- **Trigger**: wrong quantity/item, customer returns goods or changes mind, damaged produce.
- **Preconditions**: bill not "Voided".
- **Actors**: Cashier (own bill), Manager, Owner (PIN only).
- **Steps**:
  1. In Bill history select the bill → "Edit bill" (E).
  2. Use − / + / × per line; "Undo" restores a removed line.
  3. Delta panel shows "Refund to customer ₹60" / "Collect from customer ₹30" / "Void bill · refund ₹248" / "No money change".
  4. If money changes, choose "Refund by" / "Collect by": Cash, UPI (and Udhaar for credit bills).
  5. Choose "Reason".
  6. If "Manager PIN needed" shows, the manager/owner types their PIN → "Approved · Sunita Rao".
  7. Save ("Save · refund ₹60", "Save · collect ₹30", "Void bill · refund ₹248", "Save changes") or Enter.
- **Data written** (store `editBill`): bill lines/totals/`pays`/`rev`/status, stock ±, `sales[mode]` ± delta, `sales.bills` −1 on void, `hourly`, credit note number on refund, Udhaar due + ledger line for credit mode, edit log entry with `by`, `terminal`, `reason`, `approvedBy`, event **[Confirmed]** S349–381.
- **Result**: toast "Saved · refund ₹60 by UPI · VP-R-2627-000045" / "Saved · collect ₹30 in cash" / "Bill voided · refund ₹248 in cash" / "Saved · total unchanged"; print animation; bill shows new "Rev" and an "Edit history" card.
- **Failure/exception**: no change → save disabled; PIN required but empty → "Enter the manager PIN to save"; wrong PIN → "Wrong PIN"; revision conflict → W11; store errors "Bill not found", "This bill is already voided".

```mermaid
flowchart TD
    A["Select bill in Bill history"] --> B{"Status Voided?"}
    B -- Yes --> X["Voided · cannot edit"]
    B -- No --> C["Edit bill"]
    C --> D["Change quantities, remove, undo"]
    D --> E{"Any change?"}
    E -- No --> D
    E -- Yes --> F{"Total changed?"}
    F -- Yes --> G["Pick Refund by or Collect by mode"]
    F -- No --> H["Pick reason"]
    G --> H
    H --> I{"User is Manager?"}
    I -- Yes --> S["Save"]
    I -- No --> J{"Other cashier bill, void, or refund above edit limit?"}
    J -- No --> S
    J -- Yes --> K["Manager PIN needed"]
    K --> L{"PIN is owner PIN or active Manager PIN?"}
    L -- No --> K2["Wrong PIN or Enter the manager PIN to save"]
    K2 --> K
    L -- Yes --> S
    S --> M{"Bill rev unchanged?"}
    M -- No --> N["Toast: This bill changed on another counter. Showing the latest."]
    M -- Yes --> O["editBill: stock, sales, credit note, log"]
    O --> P["Toast and print animation"]
```

## W11 — Concurrent edit conflict
- **Trigger**: two counters edit the same bill; the second saves after the first.
- **Mechanism**: edit draft stores `rev` at start; `editBill` rejects if `bill.rev !== expectRev` **[Confirmed]** S353, S357.
- **Result**: error sound, edit mode closed, toast "This bill changed on another counter. Showing the latest."; the cashier re-opens the edit on the latest revision.

## W12 — Set up the weighing scale
- **Trigger**: new counter PC, scale not reading, or scale broken.
- **Steps**: tap the scale chip → "Counter devices" → "Connect USB scale" → browser port picker → toast "Scale connected over USB"; or "Turn off · type weights" to force typed weights; "Disconnect" → "Using the demo scale".
- **Data**: screen state only (`sc`); nothing stored.
- **Failure**: "This browser can’t open USB scales. Use Chrome or Edge on the counter PC." (no Web Serial) or "Scale not connected" (picker cancelled / port error) **[Confirmed]** L380–388.

## W13 — Price or availability change during billing
- **Trigger**: Admin changes a price or availability while POS is open.
- **Behaviour**: tile price updates and flashes yellow (≤ 2.5 s after change); lines **already in the cart keep their old price**; an untracked product made unavailable shows "OUT" and cannot be added **[Confirmed]** L612, L335, L611.
- **Exception**: a weighed item already in the weight modal uses the new price at add time (price read when the line is created) **[Confirmed]** L335.
