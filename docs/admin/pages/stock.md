# Stock & wastage

The "Stock & wastage" page tracks on-hand quantities for products whose stock is tracked. It has three tabs: **"Overview"** (levels with an **"Add stock"** action for goods received), **"Wastage"** (record spoiled/damaged/free/self-use quantities and see the wastage log at cost) and **"Mismatches"** (products the POS sold below zero, to be physically counted and corrected). Four KPI cards summarise stock value, low items, wastage and mismatches.

Source: Admin v3 template L165–196 (page), L613–621 (Add stock modal); logic `more()` L772–791; store `addStock()`, `addWastage()`, `correctStock()`, `posSale()` (sets mismatches), `reserved()`, `onlineAvail()`.

Related pages: [Prices & stock](prices.md) (availability toggle for untracked items, Stock column) · [Products](products.md) ("Track stock" and stock edits in the product form) · [Dashboard](dashboard.md) (stock tiles and attention rows) · [Reports](reports.md) ("Wastage" report) · [Staff & roles](staff-and-roles.md) (matrix "Stock & wastage") · POS: [Billing](../../pos/pages/billing.md) and [Weight entry](../../pos/pages/weight-entry.md) (oversell warning that creates mismatches).

## Page summary

| Row | Detail |
|---|---|
| Page Name | Sidebar label and header title **"Stock & wastage"** **[Confirmed]** L1330, L1411 (the Dashboard quick action uses the same words). Internal page key `stock`. |
| Purpose | Keep counted stock right: receive stock, write off wastage, reconcile oversold items. |
| Route | Unspecified (internal page key `stock`; sub-tab in state `stockTab` = `overview` / `wastage` / `mismatch`). |
| Layout | 4 KPI cards in a row → 3-way segmented tab control (420 px) → tab body. Wastage tab is two columns (380 px form + log). |
| Dependencies | Store `products` (`track`, `stock`, `cost`, `unit`, `mismatch`), `wastage`; POS sales decrement stock and raise mismatches; [Dashboard](dashboard.md) links into specific tabs. |

## Sections
1. **KPI cards** (labels rendered uppercase) **[Confirmed]** L775:

| Label | Value | Sub-text | Colour |
|---|---|---|---|
| "Stock value at cost" | Σ max(0, stock) × cost over tracked products | "{n} tracked items" | default |
| "Running low" | count of tracked products with stock ≤ 3 (includes 0 and negative) | product names joined by ", " or **"Nothing low"** | amber if any |
| "Wastage today" | Σ cost of all wastage entries (2 dp) | "{n} entries at cost price" | red |
| "Count mismatches" | count of products flagged `mismatch` | **"Count & correct below"** or **"All counts match"** | amber if any, else green |

2. **Tabs** — **"Overview"**, **"Wastage"**, **"Mismatches"** (label becomes **"Mismatches · {n}"** when n > 0) **[Confirmed]** L776. Sliding white indicator.
3. Tab body (below).

## Components & interactions

### Tab control
- Click → `state.stockTab`. Also set by Dashboard links (`stockTab: 'overview' | 'wastage' | 'mismatch'`). Default `overview` **[Confirmed]** L680.

### Overview table
- **Columns:** **"Product"**, **"Stock"**, **"Level"**, (action).
- **Rows:** tracked products only, catalogue order **[Confirmed]** L779. Product = icon + full name ("Tomato (Tamatar)"); Stock = quantity label ("18.5 kg", "250 g", "12 pkt"; negative values shown as-is); Level = bar width `stock ÷ 50` (kg/g items) or `stock ÷ 30` (others) as %, clamped 2–100 %, amber when stock ≤ 3 else green.
- **Action:** **"Add stock"** button → opens Add stock modal.
- Computed but not rendered: reserved for online orders, online availability, buffer **[Confirmed]** L779.
- Untracked products do not appear on this page at all.

### Add stock modal
- **Does:** records goods received for one product.
- **Appears when:** `asOpen = !!state.addStock` after "Add stock" **[Confirmed]** L780.
- **Content [Confirmed]** L616–619: title **"Add stock · {product name}"**; sub **"Now {current qty}"**; large number input, placeholder **"Quantity received ({unit})"**; chips **"+5 {unit}"**, **"+10 {unit}"**, **"+25 {unit}"** (they **set** the field to 5/10/25, they do not add to it); buttons **"Cancel"**, **"Add to stock"**.
- **Interaction:** "Add to stock" → `n = +qty`; if `n` is 0/blank nothing happens (no message); else `VP.addStock(pid, n)` → stock += n, event **"Stock added: {name} +{n}"** → modal closes → toast **"{name} +{qty label} added"** (e.g. "Tomato +5 kg added") **[Confirmed]** L781; store `addStock`.
- **Reads:** product name, stock, unit.
- **Changes:** `product.stock`.
- **Validation:** none beyond non-zero. A negative number reduces stock **[Confirmed — no guard]**.
- **After failure:** none defined. Cancel/backdrop close without change.
- Supplier, cost of goods received and purchase reference are **not captured** **[Confirmed absent]**.

### Wastage tab — "Record wastage" form
- **Fields [Confirmed]** L179–184, L782–787:
  - **"Product"** — select of **all** products (tracked and untracked), shown as full name; default product ID 1 (Tomato).
  - **"Quantity ({unit})"** — number, placeholder **"e.g. 1.5"**.
  - **"Reason"** — chips **"Spoiled"** (default), **"Damaged"**, **"Free sample"**, **"Count correction"**, **"Self use"**.
  - Preview line: **"≈ ₹{qty × cost} at cost · stock goes down"** when a quantity is entered, otherwise **"Cost is worked out from the cost price"**.
  - **"Save wastage"** — disabled and grey until quantity is a non-zero number.
- **Save:** `VP.addWastage(pid, qty, reason)` → if tracked, stock −= qty; new entry `{pid, qty, reason, at: now, cost: round2(qty × cost)}` added at the top; event **"Wastage: {name} {qty} · {reason}"** → quantity cleared (product and reason kept) → newest log row flashes → toast **"Wastage saved · {name}"** **[Confirmed]**.
- **Validation:** only "quantity is a non-zero number". Negative quantities are accepted (would increase stock and log a negative cost) **[Confirmed — no guard]**. No maximum (wastage can exceed stock and drive stock negative without raising a mismatch).
- **Units:** for gram-sold items the unit label is "kg" and quantity is in kg **[Confirmed]**.

### Wastage tab — "Today's wastage" log
- Header **"Today's wastage"** with total **"{₹} at cost"** (red).
- Rows: icon, product full name, quantity label, reason chip (red), cost (2 dp), time ("3:42 PM") **[Confirmed]** L788.
- Shows every entry in the store — no date filter in the prototype **[Confirmed]**. No empty-state text **[Confirmed absent]**. Entries cannot be edited or deleted **[Confirmed absent]**.

### Mismatches tab
- **Empty state [Confirmed]** L192: check-circle illustration, **"All counts match"**, **"Mismatches appear when the counter sells more than the system shows."**
- **Row per flagged product [Confirmed]** L193, L791: full name; amber note **"Counter sold more than stock on 16-11-2026. Count the shelf and correct."** (date hard-coded — prototype); **"System shows"** {current qty, may be negative}; **"Counted now ({unit})"** number input, placeholder **"Count on shelf"**; button **"Count & correct"**.
- **Interaction:** "Count & correct" with blank input → toast **"Enter the counted quantity"** (alert). Otherwise `VP.correctStock(pid, counted)` → stock = counted, `mismatch = false`, event **"{name} counted & corrected"** → row disappears → toast **"{name} corrected to {qty label}"**.
- **Validation:** non-blank only; 0 and negative values accepted **[Confirmed]**.
- The correction does not create a wastage/adjustment record of the difference **[Confirmed absent]**.

## How mismatches arise
- The POS warns when a tracked item is sold beyond stock: **"Stock shows {qty}. Sell anyway? Enter adds it and flags a count check."** **[Confirmed]** pos-v3 L626.
- On sale, `posSale` deducts quantity from tracked stock and sets `mismatch = true` if stock drops below 0 **[Confirmed]** store L311.
- Seed sample: Onion starts flagged **[Confirmed]**.
- Bill edits, online order packing and wastage can also drive stock negative but do **not** set the flag **[Confirmed]**.

## Actions

| Control | Label | Result |
|---|---|---|
| Tabs | "Overview", "Wastage", "Mismatches[ · n]" | Switch tab |
| Button | "Add stock" | Open modal |
| Chips | "+5/+10/+25 {unit}" | Set quantity |
| Button | "Add to stock" / "Cancel" | Save / close |
| Select / input / chips | "Product", "Quantity ({unit})", reason chips | Wastage draft |
| Button | "Save wastage" | Save wastage |
| Input / button | "Counted now ({unit})", "Count & correct" | Correct stock |

## Inputs
Add stock quantity (number, non-zero); wastage product, quantity (number, non-zero), reason (5 values); counted quantity (number, required).

## Filters / Search
None.

## States

| State | Behaviour |
|---|---|
| No mismatches | "All counts match" empty state |
| No wastage | Empty list, no text (not shown in design) |
| Save wastage disabled | Grey button until quantity entered |
| Saved | Toast + row flash |
| Loading / error | Not shown in design |

## Validation messages
- **"Enter the counted quantity"** (toast, alert icon) — Count & correct with blank value.
- No other messages; Add stock and Save wastage silently ignore zero/blank.

## Owner vs non-owner
No role checks on this page **[Confirmed]** — including "Stock value at cost", which the Dashboard hides from non-owners (inconsistency). The Staff-page matrix says "Stock & wastage": Owner ✓, Manager ✓, Cashier "view" **[Confirmed]** L903, but this is not enforced here: the sidebar shows "Stock & wastage" to every role and there is no lock for `stock`, so a Cashier preview can add stock, record wastage and correct counts **[Confirmed]** (L1062, L1190, L1332).

## Business rules
- Only tracked products have stock; untracked products use the "In stock"/"Out" availability flag on [Prices & stock](prices.md).
- Wastage is valued at the product's current cost price **[Confirmed]**.
- Low-stock threshold is a fixed 3 units for every product **[Confirmed]**; per-product thresholds **[Unknown]**.

## Open questions
- Should Add stock capture supplier, cost and reference (link to Expenses "Mandi & suppliers")?
- Guard rails: negative quantities, wastage greater than stock?
- Should "Wastage today" and the log be date-filtered and support undo?
- Should correcting a mismatch log the variance (who counted, difference)?
- Should the "Mismatches" note show the actual date/bill that caused it?
- Who may record wastage / correct counts (Cashier view-only per matrix)?
