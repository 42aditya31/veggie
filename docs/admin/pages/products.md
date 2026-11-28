# Products

The Products page is the product catalogue: a searchable, filterable table of every item the shop sells, with cost, margin, selling price and stock. Clicking a row opens the **product form** drawer ("Edit product") to change name, Hindi name, category, unit, cost, margin, MRP and stock tracking. The **"Update margins"** drawer sets margins in bulk per category. "Add product" opens a "New product" form, but in the prototype saving a new product only shows a demo toast. Cost and margin are visible and editable only by the Owner.

Source: Admin v3 template L150–163 (page), L469–496 (product form), L651–670 (margin drawer); logic `more()` L737–771 (filters, form), `v4()` L963–992 (rows override, margin editor); store `updateProduct()`, `setMargins()`, `margins()`, `priceFrom()`.

Related pages: [Prices & stock](prices.md) (daily cost entry; "Edit margins" opens the margin drawer here) · [Stock & wastage](stock.md) · [Staff & roles](staff-and-roles.md) (role preview) · POS: [Billing](../../pos/pages/billing.md) (product tiles that show these names, prices and stock).

## Page summary

| Row | Detail |
|---|---|
| Page Name | Sidebar label and header title **"Products"** **[Confirmed]** L1330, L1411. Internal page key `products`. |
| Purpose | Maintain the product master and per-product margins; see price and stock at a glance. |
| Route | Unspecified (internal page key `products`). |
| Layout | Toolbar (search, 3 filter chips with counts, "Update margins", "Add product") → table (min-width 1 100 px, horizontal scroll). Drawers slide in from the right over a dimmed backdrop. |
| Dependencies | Store `products`, `CATS`, `margins()`, `priceFrom()`, `onPrice()`, `updateProduct()`, `setMargins()`; POS consumes name, Devanagari name, unit, price, tracking and stock. |

## Sections
1. Toolbar.
2. Products table — columns **"Product"**, **"Category"**, **"Unit"**, **"Cost"**, **"Margin"**, **"Selling price"**, **"Stock"**, (chevron).
3. Product form drawer.
4. "Update margins" drawer.

## Components & interactions

### Search "Search products, Hindi names"
- Case-insensitive substring match on `name + ' ' + hi` (English + Hindi transliteration; the Devanagari `dev` name is **not** searched) **[Confirmed]** L968–970. Combined (AND) with the filter chip. No empty-state text **[Confirmed absent]**.

### Filter chips
| Chip | Rule | Count shown |
|---|---|---|
| "All" | every product | yes |
| "Out of stock" | tracked and stock ≤ 0, **or** untracked and `avail` false | yes |
| "Not tracked" | `track` false | yes |

Chips and counts come from `more()` **[Confirmed]** L739–740. `v4()` also defines an "Online" rule (`online !== false`) but no chip exposes it **[Confirmed]** L969.

### Products table rows
Rows come from `v4()`: `renderVals()` returns `{...more(), ...v2(), ...v3(), …, ...v4()}`, so `v4()`'s `prodRows` (the only version that supplies the `margin` field the template uses) overrides the one in `more()` **[Confirmed]** L1410, L1430.

| Column | Owner | Non-owner |
|---|---|---|
| Product | icon, name, sub-line "{Devanagari} · {transliteration}" (only when a Devanagari name exists, e.g. "टमाटर · Tamatar") | same |
| Category | e.g. "Vegetables" | same |
| Unit | "kg", "pc", "bunch", "dozen", "pkt" (gram items show "kg") | same |
| Cost | "₹28.00" | lock icon |
| Margin | green chip "{m}%" | lock icon (in chip) |
| Selling price | "₹40" | same |
| Stock | tracked: quantity ("18.5 kg", "250 g", "12 pkt"); untracked: "Available" / "Out of stock". Red when out of stock, amber when tracked and ≤ 3 | same |

- **Interaction:** click anywhere on a row → open product form for that product **[Confirmed]** L972.
- Computed but not rendered: MRP, online price, "Shown/Hidden" online label **[Confirmed]** L971–972.

### "Update margins" button (toolbar)
- Owner → opens the "Update margins" drawer with all products. Non-owner → toast **"Only the owner can change margins"** (lock icon) **[Confirmed]** L964–966.

### "Add product" button
- Opens the product form in "New product" mode with defaults: name "", Hindi "", category "Vegetables", unit "kg", cost "", margin "40", online margin "45", track on, stock "", buffer "0", online shown **[Confirmed]** L721.

### Product form drawer ("Edit product" / "New product")
- **Does:** create (demo) or edit one product.
- **Appears when:** `pfOpen = !!state.pf` (row click or "Add product") **[Confirmed]** L744. Right-side drawer, 720 px.
- **Header:** product icon; title **"Edit product"** or **"New product"**; sub-text edit: "{category} · ID {id} · changes go live on the POS" (e.g. "Vegetables · ID 1 · changes go live on the POS"); new: **"Fill the basics. Photos can come later."**; close (X) **[Confirmed]** L755.
- **Card "Basic info":**
  - **"Name"** — text, no placeholder.
  - **"Local name (Hindi)"** — text, placeholder **"e.g. Tamatar"** (this is the transliteration `hi`; the Devanagari name `dev` is not editable here).
  - **"Category"** — chips: "Vegetables", "Leafy", "Fruits", "Dairy", "Staples", "Oil & Ghee", "Snacks" (single select).
  - **"Sold by"** — chips: "kg", "grams (per kg)", "piece", "bunch", "dozen", "packet" (unit codes `kg`, `g`, `piece`, `bunch`, `dozen`, `packet`).
- **Card "Photos":** large dashed drop zone with the product icon and **"Drop photo · 1:1 crop"** / **"off-white background"**, plus two small empty slots. **No upload handler — no behaviour defined in design** **[Confirmed]** L476.
- **Card "Pricing":** sub-text **"Set the margin once. Each morning you only enter the cost."**
  - Owner only (`canPrice`): **"Today's cost / {unit}"** ₹ input, placeholder **"What you paid"**; **"Margin"** % input; **"Quick"** chips **"20%"**, **"30%"**, **"40%"**, **"50%"** (set the margin field).
  - Non-owner (`priceLocked`): amber note with lock icon **"Only the owner can change cost and margin."**
  - **"Selling price"** box: computed price or "—".
  - Earnings line: owner & valid → **"You earn ₹{price − cost} per {unit}."** (2 decimals); owner & invalid → **"Enter the cost and margin to see the price."**; non-owner → **"Prices follow the owner’s margin on each day’s cost."**
  - **"MRP (packed items, optional)"** ₹ input; border turns red when price > MRP.
  - Error line (red, x-circle icon) showing the current validation message.
- **Card "Track stock"** — toggle with sub-text **"Off for loose items you never count"**; when on, field **"In stock ({unit})"** (number).
- **Footer:** **"Delete product"** (red text, `demoToast` → toast **"Demo only"** (info icon), nothing deleted, drawer stays open **[Confirmed]** L1416; no delete exists in the store), **"Cancel"**, **"Save product"** (disabled and grey while there is an error).
- **Price calculation [Confirmed]** L748–749: `ok` = cost > 0 and margin fields non-empty and ≥ 0. If editing and cost and margin are unchanged → keep the current price (avoids re-rounding). Else if `ok` → `priceFrom(cost, m)`. Else → current price (edit) or 0 ("—", new).
- **Validation (live, first failing rule shown) [Confirmed]** L751:
  1. Name empty → **"Add a name."**
  2. Non-owner → no further checks.
  3. Cost not > 0 → **"Add today's cost."**
  4. Margin blank or negative → **"Set the margin."**
  5. MRP set and price > MRP → **"Price goes above MRP ₹{mrp}. Lower the margin."**
  Errors show immediately, e.g. a blank "New product" form opens with "Add a name." and a disabled save button.
- **Save — edit [Confirmed]** L767–770: patch `{name, hi, cat, unit, mrp (number or null), track, stock (number, default 0), buffer, online}`; owner additionally `{cost (2 dp), margin, onMargin, price, onPrice}` → `VP.updateProduct(pid, patch)` → sets `priceAt[pid]` if the price changed, activity event **"{name} updated"** → drawer closes → toast **"Saved · selling at ₹{price}"**.
- **Save — new [Confirmed]** L767: toast **"Demo only: new product not added"** (info icon), drawer closes, nothing stored. Production create behaviour and new-ID rules **[Unknown]**.
- **Cancel / backdrop / X:** close without saving.
- **After failure:** save is blocked while an error is shown; there is no server failure path.
- **Edge cases [Confirmed]:**
  - Editing "In stock" overwrites stock directly — it does not create a stock-added or correction record and does not clear a mismatch flag.
  - For non-owners MRP is not validated (red border may still show, but saving is allowed and cost/price are not changed).
  - Switching "Track stock" off keeps the stored stock number.
  - Online margin (`om`), online visibility (`show`) and `buffer` are carried in form state but have no visible fields in v3.

### "Update margins" drawer
- **Does:** bulk and per-product margin editing; prices recompute from the current cost.
- **Appears when:** `mgOpen = !!state.mg`; opened by owner from "Update margins" (here) or "Edit margins" ([Prices & stock](prices.md), which first switches to this page) **[Confirmed]** L963–966, L974.
- **Header:** percent icon, **"Update margins"**, sub-text **"Set once. When you enter today's cost, the selling price follows this margin."**, close (X).
- **Category chips:** **"All products"**, "Vegetables", "Leafy", "Fruits", "Dairy", "Staples", "Oil & Ghee", "Snacks" — filter the list below.
- **Bulk box:** **"Same margin for {all products | category in lower case}"**, help **"Type a margin, then apply. You can still change single items below."**, **"Margin"** % input, button **"Apply to {n} products"** (n = products in the current category).
- **Table columns:** **"Product"**, **"Cost"**, **"Margin %"**, **"Selling price"**. Row: icon, full name, sub-line **"earns ₹{price − cost} / {unit}"** or **"fill the margin"**; cost (2 dp); margin % input (green border when different from saved); computed price or "—". Changed rows have a pale green background.
- **Footer status:** **"{n} product(s) missing a margin"** / **"{n} product(s) changed · prices update on save"** / **"No changes yet"**; buttons **"Cancel"**, **"Save margins"** (dark only when there are changes and no blanks).
- **Interactions [Confirmed]** L982–991:
  - "Apply to n products" with an empty margin → toast **"Type a margin first"** (alert). Otherwise sets the draft margin of every listed product → toast **"Applied to {n} products · review and save"**. Nothing is saved yet.
  - "Save margins": if any product (in **any** category, not only the visible one) has a blank or negative margin → toast **"Fill a margin for every product"** (alert). If nothing changed → drawer closes silently. Otherwise `VP.setMargins(map)` for changed products (`m` new, online margin unchanged) → each product `price = priceFrom(cost, m)`, `onPrice = priceFrom(cost, onMargin)`, `priceAt` set only when the price changed; event **"Margins updated for {n} product(s)"** → drawer closes → toast **"Margins saved for {n} products · prices updated"**.
  - "Cancel", backdrop, X → discard drafts.
- **Validation:** margin must be non-empty and ≥ 0. No upper limit, no MRP check here (unlike the product form) **[Confirmed]**.
- **Online margin:** state keeps `mgOm` / per-row `om` but no input is rendered; online margin is preserved on save **[Confirmed]**.

## Actions

| Control | Label | Result |
|---|---|---|
| Input | "Search products, Hindi names" | Filter |
| Chips | "All", "Out of stock", "Not tracked" | Filter |
| Button | "Update margins" | Open margin drawer (owner) / lock toast |
| Button | "Add product" | Open "New product" form |
| Row | product row | Open "Edit product" form |
| Form | category / unit chips, "Quick" margin chips, "Track stock" toggle | Update draft |
| Button | "Delete product" | `demoToast` → toast "Demo only" **[Confirmed]** L1416 |
| Button | "Cancel" / X / backdrop | Close form |
| Button | "Save product" | Save (edit) / demo toast (new) |
| Drawer | category chips, "Apply to n products", row margin inputs, "Cancel", "Save margins" | See above |

## Inputs

| Field | Type / accepted values |
|---|---|
| Name | text, required |
| Local name (Hindi) | text, optional |
| Category | one of 7 categories |
| Sold by | kg, g ("grams (per kg)"), piece, bunch, dozen, packet |
| Today's cost / unit | number > 0 (owner) |
| Margin | number ≥ 0 (owner) |
| MRP | number, optional; price must not exceed it (owner) |
| Track stock | on/off |
| In stock | number (when tracked); blank → 0 |
| Margin % (drawer) | number ≥ 0, required for every product |

## States

| State | Behaviour |
|---|---|
| Empty list / no matches | Not shown in design |
| Form with error | Red message, "Save product" disabled/grey |
| Saved | Toast; row updates live |
| Loading / server error | Not shown in design |

## Owner vs non-owner (`s.role === 'Owner'`)
| Element | Owner | Manager / Cashier |
|---|---|---|
| Cost, Margin columns | values | lock icons |
| "Update margins" | opens drawer | "Only the owner can change margins" |
| Form pricing fields | editable | hidden; "Only the owner can change cost and margin." |
| Form validation | all 5 rules | name only |
| Save patch | includes cost, margin, price | excludes them |
| Name, category, unit, MRP, tracking, stock | editable | editable (no role check) |

## Business rules
- Price is never typed directly; it is always `max(1, round(cost × (1 + margin/100)))` **[Confirmed]**.
- Product changes are live on the POS immediately (shared store) **[Confirmed copy + store]**.
- Gram-sold items are priced and stocked per kg ("grams (per kg)") **[Confirmed]**.

## Open questions
- Product creation, deletion, photo upload and the Devanagari name field are not implemented — required for v1?
- Should Managers be able to change stock and tracking from this form (bypassing the Stock & wastage page)?
- Should the online margin/price and "shown in app" toggle be editable in Admin v3?
- Product ID format for new products (seed uses integers 1–24).
