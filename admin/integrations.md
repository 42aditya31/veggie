# Admin Panel v3 — Integrations

This document covers only the external services, file formats and hardware that the Admin Panel v3 design explicitly shows or clearly implies: UPI, WhatsApp sharing, thermal printing (80/58 mm), PDF, CSV and Excel export, bank references, GST, and photo upload, plus the shared data link to POS. Each item is marked confirmed or inferred. The design names no provider, API, gateway or SDK; none is invented here.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `ui-refrence/Admin v3.dc.html` line, `S` = `ui-refrence/vp-store-v2.js` line.

## Summary

| Integration | What the design shows | Real behaviour in v3 | Status |
|---|---|---|---|
| UPI ID / QR | ID `veggiepoint@okaxis` on Payments KPI, receipt footer, Settings, wizard; "Test QR for ₹1" | Display only; QR is a generated pattern | Confirmed display; payment provider **[Unknown]** |
| UPI reconciliation | "UPI received today", "{n} of 6 matched with the bank app" | Manual ticks on hard-coded refs | Confirmed manual; bank feed **[Unknown]** |
| WhatsApp sharing | Invoices "WhatsApp"; wizard "Share bills on WhatsApp instead" | Toast "Opened in WhatsApp" only | Placeholder; mechanism **[Unknown]** |
| Thermal printing | "Reprint", "80 mm"/"58 mm", "Thermal preview · 1-bit", terminal devices, wizard printer step | Screen preview and DUPLICATE flag only | Inferred intent; driver/protocol **[Unknown]** |
| PDF | Invoices "PDF" | Toast "PDF downloaded (demo)" | Placeholder |
| CSV export | Expenses "Export CSV" | Real client-side file download | **Confirmed** |
| Excel | Reports "Export Excel"; wizard "Import from Excel" | Toast "Excel exported (demo)"; wizard label only | Placeholder |
| Bank references | NEFT/IMPS/UPI refs, masked accounts | Free-text fields | Confirmed (text only) |
| GST | "Not registered"/"Regular GST", GSTIN, "TAX INVOICE" | Changes receipt title and GSTIN line | Confirmed partial; tax maths/filing **[Unknown]** |
| Photo upload | Expense "Bill photo"; product "Drop photo" | Expense: real file read + resize; product: no handler | Confirmed / Placeholder |
| Day-close summary | "Day closed · summary sent to owner" | Toast only | **[Unknown]** channel |
| POS data link | Live prices, stock, terminals, cashiers, bills | Shared prototype store | Confirmed (prototype mechanics) |

## 1. UPI

- **Confirmed**: the UPI ID `veggiepoint@okaxis` appears as the "UPI" KPI sub-text on Payments & day close (L861), the receipt footer "Thank you · Fresh Everyday / veggiepoint@okaxis" (L237), Settings "UPI ID shown on QR" (L448) and wizard step "How do customers pay?" ("Use this UPI ID for the QR", "Add another UPI ID" — "For a second bank account") (L911).
- **Confirmed**: Settings "Test QR for ₹1. Scan it with your phone to check the ID." renders `VP.qr()`, a seeded random pattern with finder squares — it does not encode a UPI payment URI (L909, S493–499). The UPI ID input has no change handler and is not stored.
- **Confirmed**: Payments "UPI received today" lists six hard-coded references ("UPI 482913" …) with ticks and "{n} of 6 matched with the bank app" (L857–859). Matching is manual and screen-only.
- **Inferred**: the shop uses a static UPI ID/QR collected outside the system and reconciled by eye against a bank app.
- **Unknown**: payment provider, dynamic QR, payment confirmation callbacks, multiple accounts.

## 2. WhatsApp sharing

- **Confirmed**: Invoices action "WhatsApp" → toast "Opened in WhatsApp" (L838); wizard printer option "No printer yet · Share bills on WhatsApp instead" (L911). Unreachable online-order code has "Notify on WhatsApp" (L1424, not rendered).
- POS v3 has its own WhatsApp bill flow ([../pos/integrations.md](../pos/integrations.md)).
- **Unknown**: click-to-chat link vs business API, message template, opt-in, delivery status.

## 3. Thermal printing (80 mm / 58 mm)

- **Confirmed**: Invoices receipt preview with paper switch "80 mm" (302 px, 11 px font) / "58 mm" (219 px, 9.5 px) and label "Thermal preview · 1-bit" (L221, L832); "Reprint" marks the preview "DUPLICATE" (L838).
- **Confirmed**: terminal `device` text "Windows PC · 80 mm USB printer", "Android tablet · 58 mm Bluetooth printer" (S111–112) shown on terminal cards and editable when adding a terminal ("e.g. Android tablet · 58 mm printer") (L609).
- **Confirmed**: wizard step "Connect the bill printer" — "Thermal printers with USB or Bluetooth.", "80 mm printer found · USB" / "Print a test bill", "58 mm Bluetooth printer" / "Pair from this PC" (L911). Nothing is detected or saved.
- **Inferred**: Admin reprints are meant to reach a thermal printer, likely the shop's counter printer.
- **Unknown**: which printer Admin prints to, print protocol (ESC/POS or other), reprint audit.

## 4. PDF

- **Placeholder in v3**: Invoices "PDF" → toast "PDF downloaded (demo)" (L838). Settings copy "Bill title changes on every new receipt, invoice and PDF." (L444) implies PDF invoices **[Inferred]**. Generation method **[Unknown]**.

## 5. CSV and Excel export

- **Confirmed (real file)**: Expenses "Export CSV" builds a CSV in the browser (Blob + temporary link) named `veggie-point-expenses-{2026-11|2026-10|2026-09|all}.csv` with columns Date, Entry, Paid to, Category, Mode, Reference, Note, Amount, Status ("Paid"/"To pay"), Due date, Entered by, Bill photo ("Yes"/"No"); values containing commas, quotes or newlines are quoted (L1117–1123). Dates are DD-MM-YYYY; amounts are plain numbers.
- **Placeholder in v3**: Reports "Export Excel" → toast "Excel exported (demo)" (L865); wizard "Import from Excel" ("Name, unit, price columns") label only (L911).
- **Unknown**: Excel format, import template, accountant/Tally integration.

## 6. Bank references

- **Confirmed**: free-text references on Staff Payments and Expenses — samples "NEFT 88213", "IMPS 220931", "UPI 830112", "Cash voucher 118", "Inv SD/11/052", "Mandi slip 331" (S97–102, S160–186); placeholders "UPI ref, NEFT no., voucher", "Invoice, slip or UPI ref" (L526, L563, L582).
- **Confirmed**: masked identifiers stored as text — salary account "HDFC •••• 2207", ID proof "Aadhaar •••• 4821" — with the salary account shown as "••••" to non-owner (L1217).
- Payment modes recorded: Cash, UPI, Bank (+ Card for expenses). No bank connection, payout API or statement import **[Confirmed absent]**.

## 7. GST

- **Confirmed**: Settings "Not registered" / "Regular GST" → `settings.gst`; receipt preview title "BILL" / "TAX INVOICE" and line "GSTIN 27ABCDE1234F1Z5" (L225, L444, L834, L906–907).
- **Confirmed absent**: no HSN codes, tax rates or tax split are computed or printed, although the note says "Regular GST: GSTIN, HSN codes and tax split print on every invoice. GST summary report turns on." The "GST summary" report card is "next build" (L864). POS v3 does not read `settings.gst`.
- **Unknown**: GST rates per product, GSTIN storage, e-invoicing, return filing.

## 8. Photo upload

- **Confirmed (expense bill photo)**: "Take a photo or upload the bill" / "JPG or PNG · kept with this expense"; only `image/*` files accepted (else toast "Pick a photo (JPG or PNG)"); read with FileReader, drawn to a canvas scaled to ≤ 1,100 px on the longer side, saved as a JPEG data URL (quality 0.72) on the expense; "View" opens a full-screen "Bill photo" viewer; "Replace", "Remove" (L564–566, L672, L925–931). CSV export marks "Bill photo" Yes/No.
- **Placeholder in v3 (product photo)**: "Drop photo · 1:1 crop off-white background" has no handler (L476).
- **Unknown**: file storage service, size limits beyond the resize, retention, privacy.

## 9. Shared data with POS

- **Confirmed (prototype mechanics)**: Admin and POS load the same store; writes persist to `localStorage['vp-proto-v1']` and are broadcast with `BroadcastChannel('vp-proto')` and the `storage` event; each tab re-renders on change (S205–222). Production transport (server, API, sync) **[Unknown]**.
- What flows each way, with handler names, is in [../admin-pos-integration.md](../admin-pos-integration.md) and summarised in [overview.md](overview.md#relationship-with-pos).

## 10. Credentials and PINs

- **Confirmed**: cashier PINs are 4-digit strings generated in the browser (`1000 + random × 9000`) by "Add employee", "Create cashier" (pre-filled, editable) and "Reset PIN", stored in plain text, and shown only in a 2.5 s toast (L1259, L1284, L1301). No SMS/WhatsApp delivery to the cashier **[Confirmed absent]**.
- **Unknown**: PIN delivery, hashing, rotation, owner PIN (`settings.mgrPin`) management.

## 11. Online store (customer app — out of scope)

Store data for online orders, online prices (`onPrice`, `onMargin`), visibility (`online`), `buffer` and reservations exists, and Admin keeps computing online prices when costs or margins change, but Admin v3 renders no online-store UI **[Confirmed]** L945–962, S229–230.
