# Prices & stock

The "Prices & stock" page is the owner's morning routine: type **today's cost** (what was paid at the mandi or to the supplier) for each product and the selling price is worked out automatically from that product's saved **margin**, then pushed live to the POS after a review step. It also lets staff flip untracked (loose) items between "In stock" and "Out", and links to the margin editor. Header copy: **"Enter today's cost. Prices update themselves."**

Source: Admin v3 template L125–147 (page), L457–466 (review modal); logic `v4()` L937–966; `renderVals()` L1330 (nav label), L1411 (`pageTitle`, `pgPrices`), L1425 (`priceCats`), L1426–1427 (`gridRef`, `openReview`, `closeReview`, `reviewOpen`); store `vp-store-v2.js` `margins()`, `priceFrom()`, `onPrice()`, `setDailyCosts()`, `toggleAvail()`.

Related pages: [Products](products.md) (margins) · [Stock & wastage](stock.md) · [Dashboard](dashboard.md) ("Enter today's costs") · [Staff & roles](staff-and-roles.md) (matrix "Change prices", "See cost & profit") · POS: [Billing](../../pos/pages/billing.md) (tiles show the new price and flash).

> **Merge note [Confirmed].** `renderVals()` also defines an older price grid (`priceRows`, `editsLabel` "{n} price(s) changed", `reviewRows` with % change, `savePrices` → `setPrices` with toast "{n} price(s) saved · live on POS and app") at L1392–1406, L1426–1428. `v4()` is spread last (L1430) and overrides all of these, so the cost-entry behaviour below is what v3 shows; the older direct-price editing is never reachable.

## Page summary

| Row | Detail |
|---|---|
| Page Name | Sidebar label and header title **"Prices & stock"** **[Confirmed]** L1330, L1411; page card heading "Enter today's cost. Prices update themselves." Internal page key `prices`. Dashboard links call it "Enter today's costs". The "stock" part of the name is the read-only Stock column and the availability toggle; stock receiving, wastage and counts are on [Stock & wastage](stock.md). |
| Purpose | Daily cost entry → automatic selling-price update for all products; quick availability toggle for untracked items. |
| Route | Unspecified (internal page key `prices`; also selectable via the component prop `page: 'prices'`). |
| Layout | Header card (title, 3 step pills, progress bar, "Edit margins" button) → toolbar (search, category chips, hint) → wide grid table (min-width 980 px, horizontal scroll) → sticky bottom action bar when there are unsaved costs. Review modal overlays the page. |
| Dependencies | Store products (`cost`, `price`, `margin`, `onMargin`, `track`, `stock`, `avail`, `hi`, `dev`, `unit`, `ic`), `priceAt`; POS (consumes new prices). Margin editor lives on [Products](products.md). |

## Sections
1. **Header card** — heading; step pills **"1 Type today's cost"**, **"2 Your margin is added"**, **"3 New price goes live on the POS"**; progress bar + text **"{done} of {N} products updated today"** (done = products with a `priceAt` timestamp, N = all products) **[Confirmed]** L953–955; button **"Edit margins"** (percent icon).
2. **Toolbar** — search **"Find a product"**; category chips **"All"**, **"Vegetables"**, **"Leafy"**, **"Fruits"**, **"Dairy"**, **"Staples"**, **"Oil & Ghee"**, **"Snacks"**; right-aligned hint **"Type the cost, Enter moves down"**.
3. **Cost grid** — columns **"Product"**, **"Last cost"**, **"Today's cost"**, **"Margin"**, **"Selling price"**, **"Stock"** (headers rendered uppercase).
4. **Sticky action bar** — appears with unsaved edits.
5. **Review modal** — "Review {n} cost(s) entered · {k} prices change".

## Components & interactions

### Cost grid rows
One row per product matching the category chip and search **[Confirmed]** L943–952.

| Column | Content |
|---|---|
| Product | Category/product icon; name as "English (Hindi transliteration)", e.g. "Tomato (Tamatar)"; second line "{Devanagari or transliteration} · per {unit}", e.g. "टमाटर · per kg" |
| Last cost | Current saved cost, 2 decimals, e.g. "₹28.00" |
| Today's cost | ₹ number input (`inputmode=decimal`), placeholder = current cost (e.g. "28"); value = draft edit |
| Margin | "{m}%" — the product's current margin |
| Selling price | Current price; when the draft cost changes the price, shows the new price in green with the old price struck through below |
| Stock | Tracked: quantity (e.g. "18.5 kg"), amber when ≤ 3. Untracked: an on/off toggle labelled **"In stock"** / **"Out"** |

- **Changed-row styling:** a row whose draft cost is valid and different from the saved cost gets a pale green background, a dark left bar and a green input border.
- **After save:** saved rows play a green "leaf" flash, staggered 20 ms per row.
- Unit labels: kg → "kg", g → "kg" (gram-sold items are priced per kg), piece → "pc", bunch, dozen, packet → "pkt" **[Confirmed]** vp-store-v2.js `UNIT`.
- The online-store ("App") margin and price are computed per row (`onMargin: 'App {om}%'`, `on`, `onWas`) but **not rendered** in v3 **[Confirmed]** L947 vs L136–142.

### "Today's cost" input
- **Does:** records a draft cost per product in `state.edits[pid]` (not saved yet).
- **Interaction:** typing updates the draft; **Enter** moves focus to the next row's cost input and selects its text (`data-price-input` index; last row: nothing happens) **[Confirmed]** L949–950.
- **Counts as an edit when** the value is non-empty, > 0 and ≠ current cost **[Confirmed]** L938–939. Blank, 0 or negative values are silently ignored (no error shown).
- **"Big change"** when |new − old| / old > 50 % **[Confirmed]** L940 — warning only, never blocks.
- **Price preview:** `price = max(1, round(cost × (1 + m / 100)))` using the product's current margin `m` **[Confirmed]** `priceFrom()`.

### Availability toggle (untracked items only)
- **Does:** marks a loose item as available or out at the counter.
- **Appears when:** `track` is false for the product.
- **Interaction:** click → `VP.toggleAvail(pid)` immediately flips `avail` (no confirmation, no toast, no activity event) **[Confirmed]** L951; store `toggleAvail`.
- **Effect on POS:** untracked + `avail: false` → POS tile is greyed and cannot be tapped **[Confirmed]** pos-v3 L611–613. Online availability also becomes 0 **[Confirmed]** `onlineAvail()`.
- **Validation / failure:** none.
- **Role:** not role-checked **[Confirmed]**.

### Search "Find a product"
- Case-insensitive substring match on `name + ' ' + hi` (English name and Hindi transliteration; **not** the Devanagari name) **[Confirmed]** L942–943. Combined with the category chip (AND). No empty-state text when nothing matches **[Confirmed absent]**.

### Category chips
- Labels (exact, in order): **"All"**, **"Vegetables"**, **"Leafy"**, **"Fruits"**, **"Dairy"**, **"Staples"**, **"Oil & Ghee"**, **"Snacks"** (`['All', ...V.CATS]`) **[Confirmed]** L1425, store L5. Single select; selected chip dark green with white text. Click sets `state.pcat`; rows filter on `s.pcat === 'All' || p.cat === s.pcat` **[Confirmed]** L943. Default "All" (L678). Draft edits survive filter changes (state is keyed by product).

### "Edit margins" button
- **Owner:** switches to the [Products](products.md) page and opens the **"Update margins"** drawer (all products) **[Confirmed]** L964–965.
- **Non-owner:** toast **"Only the owner can change margins"** (lock icon); nothing opens **[Confirmed]** L964.

### Sticky action bar
- **Appears when:** at least one valid changed cost (`hasEdits`) **[Confirmed]** L957.
- **Text:** `"{n} cost(s) entered · {k} price(s) change"` — exact strings: "1 cost entered", "{n} costs entered"; "· 1 price changes" / "· {k} prices change" (k = rows where the new price differs from the current price; a cost change can leave the rounded price the same) **[Confirmed]** L956–958.
- **Big-change chip** (amber, alert icon): "{n} big change" / "{n} big changes" when any > 50 % change.
- **"Discard"** → clears all draft costs **[Confirmed]** L960.
- **"Review & save"** → opens the review modal (`openReview` sets `review: true`) **[Confirmed]** L1427.

### Review modal
- **Does:** confirmation step before prices go live.
- **Appears when:** `reviewOpen` = `state.review` **[Confirmed]** L1427.
- **Content [Confirmed]** L459–464: title **"Review {editsLabel}"** (e.g. "Review 2 costs entered · 2 prices change"); columns **"Product"**, **"Cost"**, **"Selling price"**; one row per changed product: name, "₹old.00 → ₹new.00", "₹oldPrice → ₹newPrice"; big-change rows have an amber background and the line **"Big cost change. Check it is not a typo."**; explanatory text **"Prices are worked out from each product's margin and rounded up to the next rupee. They go live on the POS straight away. Bills already made keep their price."**; buttons **"Back to edit"** and **"Save & update prices"**. List scrolls after 340 px.
- **Interaction:** backdrop click or "Back to edit" → `closeReview` sets `review: false`, drafts kept **[Confirmed]** L1427. "Save & update prices" → `savePrices` **[Confirmed]** L962. Navigating to another page from the sidebar also closes the modal but keeps the drafts (L1332).
- **Reads:** draft edits, product cost/price/margins.
- **Changes (store `setDailyCosts(map)`) [Confirmed]:** for each product: freeze current margins (`margin = m`, `onMargin = om`), keep yesterday's values (`ycost = old cost`, `yday = old price`), set `cost = round2(new)`, `price = priceFrom(cost, m)`, `onPrice = priceFrom(cost, om)`, `priceAt[pid] = now`; set `costDay = '2026-11-17'`; activity event **"Today's cost entered for {n} item(s) · prices updated"**.
- **After success:** modal closes, drafts cleared, saved rows flash, toast **"{n} cost(s) saved · new prices live on the POS"** (e.g. "1 cost saved · …", "3 costs saved · …"). Progress "{done} of {N}" increases.
- **After failure:** no failure path in the design.
- **Copy vs logic mismatch:** the modal says prices are "rounded up to the next rupee" but `priceFrom` uses `Math.round` (nearest rupee, e.g. ₹42.40 → ₹42) **[Confirmed]**. Flag for product decision.

```mermaid
flowchart LR
  A["Type today's cost"] --> B["Row marked changed"]
  B --> C["Review & save"]
  C --> D["Review modal"]
  D -->|"Back to edit"| B
  D -->|"Save & update prices"| E["setDailyCosts"]
  E --> F["price = round of cost x 1 + m/100"]
  F --> G["POS tiles show new price"]
```

## Actions

| Control | Label | Result |
|---|---|---|
| Button | "Edit margins" | Owner: go to Products + open "Update margins"; others: lock toast |
| Input | "Find a product" | Filter rows |
| Chips | "All" + 7 categories | Filter rows **[Confirmed]** |
| Number input | "Today's cost" (per row) | Draft cost; Enter = next row |
| Toggle | "In stock" / "Out" | Flip availability immediately |
| Button | "Discard" | Clear drafts |
| Button | "Review & save" | Open review modal |
| Button | "Back to edit" | Close modal |
| Button | "Save & update prices" | Save costs + prices |

## Inputs
"Today's cost" per product: decimal rupees > 0. Search text.

## Filters
Category chips (single select).

## Search
"Find a product" — see above.

## States

| State | Behaviour |
|---|---|
| No drafts | No action bar |
| Drafts present | Changed rows highlighted; sticky bar |
| Big change | Amber chip in bar; amber rows + warning in modal |
| Saved | Toast + row flash |
| Empty search result | Not shown in design (table body empty) |
| Loading / error | Not shown in design |

## Validation
No error messages on this page. Invalid costs (blank, 0, negative, equal to current) are simply not counted as edits **[Confirmed]**.

## Owner vs non-owner
- "Edit margins": owner only (toast otherwise) **[Confirmed]**.
- The grid itself has **no role checks**: "Last cost" and "Margin" are visible and today's cost can be saved by any role **[Confirmed]** L945–962. This conflicts with the Staff-page permission matrix, which says "See cost & profit" is Owner-only and "Change prices" is Owner + Manager (Cashier "—") **[Confirmed]** L903. The page is **not** restricted for Cashier: there is no lock for `prices`, so a Cashier preview can enter costs and change prices **[Confirmed]** (L1062, L1190, L1411).

## Business rules
- Selling price is always derived: `price = max(1, round(cost × (1 + margin/100)))` **[Confirmed]**.
- Default margin when a product has none saved: `round((price / cost − 1) × 100)`; online margin defaults to margin + 5 **[Confirmed]** `margins()`.
- A saved price applies to new POS bills immediately; existing bills keep their line prices **[Confirmed copy + store]** (bill lines store `price`).
- "Updated today" = has any `priceAt` timestamp; the prototype never resets `priceAt` per day, and margin edits / product edits that change price also set it **[Confirmed]**.

## Open questions
- Round to nearest vs round up?
- Should Cashier/Manager see "Last cost"/"Margin" here, and who may save costs?
- How does "updated today" reset at day start?
- Should the online ("App") price be shown/editable here?
