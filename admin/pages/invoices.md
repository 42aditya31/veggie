# Invoices

The Invoices page is the back-office list of every Counter Bill (`bills`) with a live thermal-receipt preview of the selected bill. From here the owner or manager searches bills by number or customer, filters to edited bills, previews the receipt at 80 mm or 58 mm paper width, and triggers Reprint / PDF / WhatsApp / Return / Cancel. In the prototype only Reprint changes anything on screen (a "DUPLICATE" watermark); the other four actions only show a toast and write nothing to the store.

Source: Admin v3 template L211–243; logic `more()` L816–838 (`invs`, `invRows`, `inv`, `paperTabs`, `invActions`); store `vp-store-v2.js` `bills`, `cashier()`, `roundOff()`.

Related pages: [Cashiers & POS](cashiers-and-pos-terminals.md) ("Billing history" rows open a bill here) · [Settings](settings.md) (GST mode → receipt title) · [Customers](customers.md) · [Dashboard](dashboard.md) ("Average bill" tile) · POS: [Bill history](../../pos/pages/bill-history.md) (where bills are edited/voided) and [Sale complete](../../pos/pages/sale-complete.md).

> **Page label [Confirmed].** Sidebar label and header title **"Invoices"** (`['invoices', 'Invoices', 'receipt']`, `pageTitle = titles[s.page]`) — `renderVals()` L1330, L1408, L1411. Bills also open here from the [Cashiers & POS](cashiers-and-pos-terminals.md) "Billing history" tab: a row click sets `page: 'invoices', inv: <bill no>, invF: 'All', invQ: ''` (L1298), so that bill is selected in the receipt preview.

## Page summary

| Item | Detail |
|---|---|
| Page name | "Invoices" **[Confirmed]** L1330, L1411 (internal page key `invoices`, flag `pgInvoices`) |
| Purpose | Find any counter bill, view exactly what was printed (including edit/void revision notes), and reprint or share it **[Confirmed]** |
| Route | Unspecified. Internal page key `invoices` **[Confirmed]** |
| Layout | Two columns: left = search + filter chips + bill table; right (520 px, sticky) = paper-size switch, receipt preview, row of 5 action tiles **[Confirmed]** |
| Sections | 1. Search and filter bar · 2. Bill table · 3. Paper-width switch ("80 mm" / "58 mm") with caption "Thermal preview · 1-bit" · 4. Receipt preview · 5. Action tiles **[Confirmed]** |
| Components | Search input, filter chips, clickable table rows, segmented paper switch, receipt preview, 5 action buttons **[Confirmed]** |
| Actions | Row click (select bill); chips "All" / "Counter" / "Edited"; "80 mm" / "58 mm"; "Reprint"; "PDF"; "WhatsApp"; "Return"; "Cancel" **[Confirmed]** |
| Inputs | Search text (free text) **[Confirmed]** |
| Filters | Type chips: "All" (default), "Counter", "Edited" **[Confirmed]** |
| Search | Placeholder "Bill number or customer". Case-insensitive substring match on bill number + customer name joined (`(x.no + x.cust).toLowerCase().includes(q)`). Applied together with the chip filter. Updates on every keystroke **[Confirmed]** |
| States | Empty result: **Not shown in design** (no empty-state row; the table renders no rows). Loading: Not shown in design. Error: Not shown in design. Success: toasts per action (below) **[Confirmed]** |
| Validation | None on this page **[Confirmed]** |
| Business rules | See [Business rules](#business-rules) |
| Dependencies | Store `bills` (written by POS `posSale()` / `editBill()`), `cashiers` (for the cashier line), `settings.gst` (title / GSTIN), `counters.cn` (Return toast) **[Confirmed]** |

## Bill table

Columns (exact headers): **Number · Type · Customer · Payment · Amount · Time** **[Confirmed]** (L216).

| Column | Value | Evidence |
|---|---|---|
| Number | Bill number, e.g. `VP-C-2627-000208` (monospace) | **[Confirmed]** |
| Type | Pill: "Counter", "Edited", "Voided" (from `bill.status`), or "Online". Colours: Online green, Edited amber, Voided red, Counter grey | **[Confirmed]** |
| Customer | `bill.cust`, else "Mr. Khan" if the bill has an udhaar part, else "Walk-in" | **[Confirmed]** |
| Payment | Modes with a positive amount joined by " + ": "Cash", "UPI", "Udhaar" (e.g. "Cash + UPI"); "—" if none | **[Confirmed]** |
| Amount | Bill total recomputed from its current lines and rounded to the rupee (`roundOff`), shown as ₹ | **[Confirmed]** |
| Time | Clock time of `bill.at`, e.g. "12:52 PM" | **[Confirmed]** |

- Sort: newest first by `at` **[Confirmed]**.
- Online Invoices (`VP-O-2627-…`): the code has a branch for them, but it filters an empty array (`[].filter(x => x.invoice)`), so **no online invoice ever appears in the prototype** **[Confirmed]**. Whether production lists online invoices here is **[Unknown]** (the "Online" pill styling suggests it was intended **[Inferred]**).
- A constant `seedInv` (bills 000209–000212) is declared but never used **[Confirmed]**.
- Selected row: light-green background and a dark-green left bar **[Confirmed]**.

### Filter chips

| Chip | Shows | Evidence |
|---|---|---|
| "All" | Every bill | **[Confirmed]** |
| "Counter" | Every type except "Online", i.e. Counter + Edited + Voided | **[Confirmed]** |
| "Edited" | Only type "Edited". Voided bills are **not** included | **[Confirmed]** |

There is no "Voided" chip **[Confirmed]**.

## Receipt preview

Right column, white "paper" on a grey tray, max height 560 px with scroll **[Confirmed]**.

- Width: 302 px at "80 mm", 219 px at "58 mm"; font 11 px / 9.5 px **[Confirmed]**.
- Content, top to bottom **[Confirmed]** (L223–237):
  1. Logo (mono), "Shop 4, Green Market Road / Andheri West, Mumbai 400053 / +91 98200 12345".
  2. "GSTIN 27ABCDE1234F1Z5" — only when `settings.gst === 'regular'`.
  3. Title "TAX INVOICE" (GST regular) or "BILL" (not registered).
  4. Bill number.
  5. Cashier line (when the bill has a cashier): `Cashier {short name} {CSH-id} · {terminal id}`, e.g. "Cashier Ramesh CSH-001 · POS-01".
  6. Revision line (when the bill has an edit log): `REVISED BILL · REV {rev} · WAS ₹{first log "from" total}` plus ` · CN {credit note no.}` when the latest log entry issued a Credit Note. For voided bills the prefix is `VOIDED`. Example from sample data: "REVISED BILL · REV 2 · WAS ₹… · CN VP-R-2627-000044".
  7. Date + time: the date is hard-coded "17-11-2026" (prototype behaviour), followed by the clock time of the bill; customer name on the right.
  8. One block per Bill Line: product full name (e.g. "Tomato (Tamatar)"), then `{qty} x {rate}` and the line amount with 2 decimals. Quantity uses POS formatting (`posQty`): weighed items under 1 kg as grams ("250 g"), otherwise kg with 3 decimals ("2.500 kg"); counted items as number + unit ("6 pc", "1 pkt", "2 bunch", "1 dozen").
  9. "Items {n}" — **n = number of lines, not total quantity** — and subtotal.
  10. "Delivery" + fee — only for online invoices (never in prototype).
  11. "Round off" with sign (`+₹0.40` / `−₹0.25`).
  12. "TOTAL" (large) and the rounded total.
  13. "Paid: {payment string}".
  14. Footer "Thank you · Fresh Everyday" / "veggiepoint@okaxis".
- "DUPLICATE" diagonal watermark after "Reprint" was pressed for that bill **[Confirmed]**.
- Which bill is previewed: the bill clicked last (`state.inv`); if none, the first row of the current filtered list; if the list is empty, the newest bill overall **[Confirmed]**. Edge case: if the clicked bill is later filtered out of the list, the preview keeps showing it **[Confirmed]**.

## Business rules

- Amount and receipt totals are recomputed from the bill's current lines: `sub = Σ round2(price × qty)`, `total = Math.round(sub)`, `Round off = total − sub` **[Confirmed]** (store `roundOff`).
- An Edited bill shows its current (revised) lines and total; the original total is only shown in the "WAS" note **[Confirmed]**.
- Payment column ignores modes with zero or negative amounts. Because `editBill()` books refunds as negative amounts in the chosen mode (e.g. a cash refund on a UPI bill makes `pays.cash` negative), the column may not show the refund mode **[Confirmed]** (store L366–368).
- GST title/GSTIN follow the single store flag `settings.gst` set on the Settings page ([settings.md](settings.md)) **[Confirmed]**. HSN codes / tax split lines are mentioned in Settings copy but are **not drawn** on this preview **[Confirmed]**.
- No role checks exist on this page **[Confirmed]**: the sidebar shows "Invoices" to every role and there is no lock card for `invoices`, so a Cashier preview can open it (L1062, L1190, L1332).

## Components & interactions

### Search input
- **Does:** narrows the table. **Appears:** always. **Interaction:** typing updates `state.invQ`, table re-filters instantly. **Reads:** `bills.no`, `bills.cust`. **Changes:** UI state only. **Validation:** none. **Success:** filtered rows. **Failure / no match:** empty table, no message (Not shown in design) **[Confirmed]**.

### Filter chips ("All", "Counter", "Edited")
- **Does:** filters by bill type (rules above). **Appears:** always; "All" selected by default. **Interaction:** click sets `state.invF`; selected chip is dark green. **Reads:** `bills.status`. **Changes:** UI state. **Validation:** none. **Success:** filtered table. **Failure:** n/a **[Confirmed]**.

### Bill row
- **Does:** selects the bill for preview. **Appears:** one per bill. **Interaction:** click sets `state.inv = bill no`; row highlights; preview re-renders. **Reads:** `bills`, `cashiers`. **Changes:** UI state. **Validation / failure:** n/a **[Confirmed]**.

### Paper width switch ("80 mm" / "58 mm")
- **Does:** changes preview width/font. **Appears:** always; default "80 mm". **Interaction:** click moves the white thumb and resizes paper. **Reads/changes:** UI state `paper` only (not persisted, not linked to any terminal's printer) **[Confirmed]**. Relation to the terminal "Device" text (e.g. "58 mm Bluetooth printer") is **[Unknown]**.

### Action tiles

| Tile | Handler (exact) | Store write | Toast (exact) | Evidence |
|---|---|---|---|---|
| "Reprint" | sets `dup[billNo] = true` | none | "Reprinted · marked DUPLICATE" | **[Confirmed]** |
| "PDF" | toast only | none | "PDF downloaded (demo)" (info icon) — no file is produced | **[Confirmed]** |
| "WhatsApp" | toast only | none | "Opened in WhatsApp" — nothing is opened | **[Confirmed]** |
| "Return" | toast only | none — `counters.cn` is **not** incremented | "Credit note VP-R-2627-0000{counters.cn} created" (e.g. "…000045") | **[Confirmed]** |
| "Cancel" (red) | toast only | none | "Needs manager PIN · number kept as cancelled" (info icon) | **[Confirmed]** |

- After success: toast for 2.5 s. After failure: no failure paths exist **[Confirmed]**.
- The DUPLICATE flag is component state; it is lost on reload and is not shared with POS **[Confirmed]**. Production rule (persist reprint count, audit) **[Unknown]**.
- Real Return / Cancel behaviour from Admin is **[Unknown]**. The only working edit/void/refund flow in the designs is on the POS (`editBill()`), which needs a manager PIN for other cashiers' bills, voids, or refunds above `settings.editLimit` (₹500) **[Confirmed — POS v3 L306–313]**. The "Cancel" toast suggests the same PIN rule and that cancelled bill numbers are retained, not reused **[Inferred]**.

## Edge cases for QA

- Voided bill (all lines removed): type "Voided", amount ₹0, "VOIDED · REV n · WAS ₹x · CN …" **[Confirmed]**; visible under "All" and "Counter", not "Edited".
- Bill with `cashier: null` (POS sale without a session): no cashier line **[Confirmed]**.
- Credit (udhaar) sale from POS always has customer "Mr. Khan" in the prototype (`posSale`) — prototype behaviour; production rule **[Unknown]**.
- Timestamps: only time is real; the date is fixed "17-11-2026" **[Confirmed]**.
