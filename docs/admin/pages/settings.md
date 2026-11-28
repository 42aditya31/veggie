# Settings

The Settings page (internal page key `settings`) holds the shop's configuration: shop profile (name, phone, address printed on bills), the GST mode that switches every bill between "BILL" and "TAX INVOICE", the bill/receipt number series, the UPI ID shown on payment QR codes with a test QR, and a "First-time setup" card that launches a six-step setup wizard. In the prototype only the GST switch actually changes stored data; the profile and UPI fields are display-only, and the wizard's choices are not saved.

Source: Admin v3 template L439–453 (page), L623–636 (setup wizard); logic `more()` L904–918 (`gstTabs`, `gstNote`, `series`, `testQr`, wizard); store `setGst()`, `settings`, `counters`, `qr()`, `burst()`.

Related pages: [Invoices](invoices.md) (receipt title and GSTIN follow the GST mode) · [Reports](reports.md) ("GST summary") · [Staff & roles](staff-and-roles.md) (matrix "Staff & settings") · [Cashiers & POS](cashiers-and-pos-terminals.md) (POS logins and counters are managed there, not here; the POS approval PIN `settings.mgrPin` and edit limit `settings.editLimit` have no Admin control) · POS: [Bill history](../../pos/pages/bill-history.md) (uses those two settings for edit approval).

> **Page label [Confirmed].** Sidebar label and header title **"Settings"** (`['settings', 'Settings', 'sliders']`) — `renderVals()` L1330, L1408, L1411. The wizard copy "You can change this later in Settings." (L911) uses the same name.

## Page summary

| Item | Detail |
|---|---|
| Page name | "Settings" **[Confirmed]** L1330, L1411; internal page key `settings`, flag `pgSettings` **[Confirmed]** |
| Purpose | Configure what prints on bills (shop details, GST title), see numbering series, check the UPI ID, run first-time setup **[Confirmed]** |
| Route | Unspecified; internal page key `settings` **[Confirmed]** |
| Layout | Two columns. Left: "Shop profile", "GST", "Invoice series". Right: "UPI", "First-time setup" **[Confirmed]** |
| Sections | "Shop profile" · "GST" · "Invoice series" · "UPI" · "First-time setup" (+ wizard overlay) **[Confirmed]** |
| Components | Text inputs, 2-way segmented GST switch, mini receipt preview, series list, QR image, button, full-screen wizard **[Confirmed]** |
| Actions | GST "Not registered" / "Regular GST"; "Run setup wizard"; wizard option cards, "Back", "Continue" / "Finish setup", "Skip for now", "Go to dashboard" **[Confirmed]** |
| Inputs | "Shop name", "Phone", "Address on bills", "UPI ID shown on QR" — no change handlers (see rules) **[Confirmed]** |
| Filters / Search | None **[Confirmed]** |
| States | GST on/off variants. Empty/loading/error: Not shown in design **[Confirmed]** |
| Validation | None **[Confirmed]** |
| Business rules | Below |
| Dependencies | Store `settings.gst`, `counters.cnt`, `counters.cn`, `counters.pay` **[Confirmed]**. GST mode is read by Invoices (receipt title/GSTIN) **[Confirmed]** |

## Access by role

No role check exists in the Settings logic **[Confirmed]**. The permission matrix row "Staff & settings" is Owner ✓, Manager —, Cashier — ([staff-and-roles.md](staff-and-roles.md)) **[Confirmed]**; that rule is not enforced in the prototype; Settings is **not** hidden from non-owners: the nav shows all 13 items to every role and there is no lock for `settings`, so a Manager or Cashier preview can open it and switch GST mode **[Confirmed]** (L1332, L1062, L1190).

## Shop profile

| Field (exact) | Shown value (sample) | Evidence |
|---|---|---|
| "Shop name" | "Veggie Point" | **[Confirmed]** |
| "Phone" | "+91 98200 12345" | **[Confirmed]** |
| "Address on bills" (full width) | "Shop 4, Green Market Road, Andheri West, Mumbai 400053" | **[Confirmed]** |

- Inputs have fixed values and no change handler, and there is no Save button: edits are not saved anywhere **[Confirmed]**. These values are also hard-coded in the receipt preview on [Invoices](invoices.md) **[Confirmed]**. No store field exists for them **[Confirmed]**. Editing and persistence rules in production **[Unknown]**.

## GST

- Header "GST" with a 2-way switch: "Not registered" | "Regular GST" — reflects `settings.gst` (`'none'` / `'regular'`; seed `'none'`) **[Confirmed]**.
- Click → `setGst(mode)` (store, persisted, shared with POS); toast "Bills now print as “Tax Invoice”" (Regular) or "Bills now print as “Bill”" (Not registered) **[Confirmed]**. No confirmation step, no role check, no GSTIN entry field **[Confirmed]**.
- Explanatory text (exact) **[Confirmed]**:
  - Regular: "Regular GST: GSTIN, HSN codes and tax split print on every invoice. GST summary report turns on."
  - Not registered: "Not registered: bills print as “Bill” with no tax lines. Switch any time when you register."
- Mini receipt preview: "VEGGIE POINT", "Andheri West 400053", "GSTIN 27ABCDE1234F1Z5" (Regular only), title "TAX INVOICE" or "BILL"; caption "Bill title changes on every new receipt, invoice and PDF." **[Confirmed]**.
- What actually changes in the designs: the title and the GSTIN line on the Invoices receipt preview **[Confirmed]**. HSN codes, tax split and tax rates are not modelled anywhere (products have no HSN/tax fields) **[Confirmed]**; the "GST summary" report does not turn on (it is a "next build" card either way, see [reports.md](reports.md)) **[Confirmed]**. GSTIN "27ABCDE1234F1Z5" is sample data **[Confirmed]**. Effect on the POS receipt: see POS documentation (out of part B scope).

## Invoice series

List of number series with the **next** number to be issued **[Confirmed]** (L908):

| Series (exact) | Value | Source |
|---|---|---|
| "Counter bills" | `VP-C-2627-` + `counters.cnt` padded to 6 digits (sample "VP-C-2627-000213") | **[Confirmed]** |
| "Credit notes" | `VP-R-2627-0000` + `counters.cn` (sample "VP-R-2627-000045") | **[Confirmed]** |
| "Udhaar receipts" | `VP-P-2627-` + `counters.pay` padded to 6 (sample "VP-P-2627-000019") | **[Confirmed]** |
| "Offline bills (Counter 1)" | "VP-OFF-C1-0001" — hard-coded | **[Confirmed]** |

- Read-only; the values update live as bills, credit notes and receipts are issued **[Confirmed]**.
- Credit-note display concatenates "0000" with the counter instead of padding, so it shows 6 digits only while the counter has 2 digits (edge case) **[Confirmed]**.
- Online invoices (`VP-O-2627-…`, `counters.onl`) are not listed **[Confirmed]**.
- "2627" reads as financial year 2026–27 **[Inferred]**; year rollover rules **[Unknown]**. The offline-bill series implies per-counter offline numbering **[Inferred]**; no offline billing logic exists in the Admin design **[Confirmed]**.

## UPI

- "UPI ID shown on QR": "veggiepoint@okaxis" (monospace) — fixed value, no change handler, not stored **[Confirmed]**.
- 180 px QR image `testQr`: a decorative pseudo-random pattern generated by `VP.qr()` (not a real UPI QR; it does not encode the ID or amount) **[Confirmed]**.
- Caption "Test QR for ₹1. Scan it with your phone to check the ID." **[Confirmed]** — intended behaviour is a scannable ₹1 UPI payment request **[Inferred]**; no UPI/payment provider is named **[Confirmed]**.
- The same UPI ID is printed on receipts and shown as the Payments "UPI" KPI sub-text **[Confirmed]**.

## First-time setup

- Text "Six short steps: shop, GST, UPI, products, staff and printer."; button "Run setup wizard" → opens the wizard at step 1 **[Confirmed]**.

## Setup wizard (`wizOpen`)

Full-screen overlay with logo and "Skip for now" (closes) **[Confirmed]** L623–636. Progress: six labelled bars "Shop", "GST", "UPI", "Products", "Staff", "Printer"; bars up to the current step are filled **[Confirmed]**.

| # | Pill | Title (exact) | Description (exact) | Options (title — sub-text) |
|---|---|---|---|---|
| 1 | Shop | "Your shop details" | "Name, address and phone print on every bill." | "Veggie Point" — "Shop 4, Green Market Road, Andheri West 400053"; "Edit details" — "Change name, address or phone" |
| 2 | GST | "Are you GST registered?" | "You can change this later in Settings." | "Not registered" — "Bills print as “Bill”"; "Regular GST" — "Bills print as “Tax Invoice” with GSTIN" |
| 3 | UPI | "How do customers pay?" | "We show your UPI QR at the counter and on delivery." | "veggiepoint@okaxis" — "Use this UPI ID for the QR"; "Add another UPI ID" — "For a second bank account" |
| 4 | Products | "Add your products" | "Start fast. You can edit prices every morning." | "Start with 24 common items" — "Vegetables, fruits, dairy and staples, with Hindi names"; "Import from Excel" — "Name, unit, price columns"; "Add one by one" — "Start with an empty list" |
| 5 | Staff | "Who bills at the counter?" | "Each cashier gets a 4-digit PIN." | "Ramesh and Pooja" — "2 cashiers · PINs set"; "Only me for now" — "Add staff later" |
| 6 | Printer | "Connect the bill printer" | "Thermal printers with USB or Bluetooth." | "80 mm printer found · USB" — "Print a test bill"; "58 mm Bluetooth printer" — "Pair from this PC"; "No printer yet" — "Share bills on WhatsApp instead" |

All **[Confirmed]** L911.

- Option cards are single-choice per step (radio ring); the first option is pre-selected; choices are kept while the page stays open, also if the wizard is reopened **[Confirmed]** (`wizSel`).
- "Back" (hidden on step 1) / "Continue"; on step 6 the button reads "Finish setup" **[Confirmed]**.
- Done screen: animated check with leaf burst, "You're ready to bill!", "24 products, UPI and the printer are set. Open the counter to start.", button "Go to dashboard" **[Confirmed]**.
- "Go to dashboard" and "Skip for now" only close the overlay; the page stays on Settings **[Confirmed]** (`closeWiz` sets `wiz: null` only).
- **No wizard choice is saved**: picking "Regular GST" does not call `setGst`, product/staff/printer choices create nothing; the done text is fixed regardless of choices **[Confirmed]**. Excel import format, printer pairing, second UPI ID, WhatsApp sharing — all **[Unknown]** beyond the option labels.

```mermaid
flowchart LR
    S1["Shop"] --> S2["GST"] --> S3["UPI"] --> S4["Products"] --> S5["Staff"] --> S6["Printer"] --> D["You're ready to bill"]
    S1 -.-> X["Skip for now closes"]
    D --> C["Go to dashboard closes overlay"]
```

## Components & interactions

| Component | Does | Appears when | Interaction result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Shop profile inputs | Show shop details | Always | Not editable/saved (no handler) | hard-coded | — | — | — | — |
| GST switch | Set GST mode | Always | Thumb moves; preview + note change | `settings.gst` | `settings.gst` via `setGst` | — | Toast "Bills now print as …" | — |
| Invoice series | Show next numbers | Always | — | `counters` | — | — | — | — |
| UPI ID input | Show UPI ID | Always | Not saved | hard-coded | — | — | — | — |
| Test QR | Show sample QR | Always | — | — | — | — | — | — |
| "Run setup wizard" | Open wizard | Always | Overlay at step 1 | — | `wiz = 0` | — | — | — |
| Wizard option card | Pick option | Steps 1–6 | Ring fills | `wizSel` | `wizSel` (UI) | — | — | — |
| "Back" / "Continue" / "Finish setup" | Move steps | Steps | Step changes | — | `wiz` | — | Done screen after step 6 | — |
| "Skip for now" / "Go to dashboard" | Close wizard | Overlay | Overlay closes | — | `wiz = null` | — | — | — |
