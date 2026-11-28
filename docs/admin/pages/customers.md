# Customers

The Customers page lists everyone the shop knows — counter customers captured by mobile number at the POS and online-store customers — with visits, lifetime spend, last seen and **Udhaar** (store credit / customer tab) due. Clicking a customer opens a drawer with stats, the Udhaar ledger with a **"Receive payment"** flow that issues an Udhaar Payment Receipt (`VP-P-2627-NNNNNN`), and a bill history.

Source: Admin v3 template L198–209 (page), L498–512 (customer drawer); logic `more()` L792–815; store `receivePayment()`, `saveCustomer()`, `posSale()`, `editBill()`.

Related pages: [Dashboard](dashboard.md) ("Udhaar outstanding", "Customers with udhaar") · [Invoices](invoices.md) (counter bills) · [Payments & day close](payments.md) ("Udhaar given") · POS: [Customer mobile](../../pos/pages/customer-mobile.md) (how counter customers are captured) and [Payment](../../pos/pages/payment.md).

## Page summary

| Row | Detail |
|---|---|
| Page Name | Sidebar label and header title **"Customers"** **[Confirmed]** L1330, L1411. Internal page key `customers`. |
| Purpose | Look up customers, see who owes money, collect udhaar payments. |
| Route | Unspecified (internal page key `customers`; filter state `custF`). |
| Layout | Toolbar (search, 2 chips with counts, outstanding total) → table. Drawer (560 px) from the right. |
| Dependencies | Store `customers`; POS creates/updates customers and posts credit bills; [Dashboard](dashboard.md) tiles "Udhaar outstanding" and "Customers with udhaar" open this page with the "Udhaar" filter. |

## Sections
1. **Toolbar** — search **"Name or mobile"**; chips **"All"** and **"Udhaar"** each with a count; right text **"Udhaar outstanding ₹{Σ due of all customers}"** **[Confirmed]** L795–799.
2. **Table** — columns **"Customer"**, **"Pincode"**, **"Type"**, **"Visits"**, **"Lifetime"**, **"Last seen"**, **"Due"** (headers rendered uppercase).
3. **Customer drawer.**

## Components & interactions

### Search "Name or mobile"
- Case-insensitive substring match on `name + mobile` concatenated **[Confirmed]** L798. Mobile is stored formatted ("+91 98111 22334"), so a search must include the spaces as stored (typing "9811122334" does not match) **[Confirmed]**. Combined with the chip filter. No empty-state text **[Confirmed absent]**.

### Filter chips
- **"All"** — every customer; **"Udhaar"** — customers whose `tags` include "Udhaar" (not "due > 0") **[Confirmed]** L795. A customer with a due but without the tag is not listed under "Udhaar" though the Dashboard counts them.

### Customer table rows **[Confirmed]** L798
| Column | Content |
|---|---|
| Customer | round avatar with initials ("Mr. " stripped, e.g. "Mr. Khan" → "K"), name, mobile |
| Pincode | e.g. "400053"; blank for POS-created customers |
| Type | tag chips except "Online": "Counter" (grey), "Udhaar" (amber), "Weekly" (blue) |
| Visits | counter visits |
| Lifetime | lifetime spend "₹9,840" |
| Last seen | "just now", "{m} min ago", "{h} h {m} m ago" (no day unit — 5 days shows "120 h 0 m ago") |
| Due | "₹1,200" in amber, or "—" |

- Click row → open drawer (resets the receive-payment panel).
- `orders` (online order count) is computed but not shown.

### Customer drawer
- **Appears when:** `cdOpen = !!state.cd` **[Confirmed]** L800.
- **Header:** initials avatar; name; "{mobile} · {pincode}"; close (X). Backdrop click also closes.
- **Stat tiles [Confirmed]** L809: **"Lifetime"** (spend), **"Udhaar due"**, **"Counter visits"**, **"Average bill"** = round(spend ÷ max(1, orders + visits)).
- **Udhaar section** — shown only when the customer has a `ledger` array (`isUdhaar = !!c.ledger`) **[Confirmed]** L810. In sample data only Mr. Khan has one.
  - Amber header **"Udhaar due"** (book icon) and **"Limit ₹{limit}"** (₹0 if no limit); big due amount (flashes after a payment); progress bar = due ÷ limit (max 100 %).
  - Ledger rows: date ("02-11-2026"), description (e.g. "Credit bill VP-C-2627-000088", "Payment received VP-P-2627-000017", "Bill edited VP-C-… · udhaar reduced"), amount "+₹850" (amber, credit given) or "−₹500" (green, paid), running balance.
  - **Receive payment** — see below.
- **"Bill history"** — list of "Counter bill VP-C-2627-NNNNNN" rows with sub-text (e.g. "32 min ago · Cash", "Today · Udhaar") and amount. In the prototype these are **hard-coded per sample customer** (Asha 3, Khan 2, Ravi 1, Neha 1, Priya 0); online orders are intentionally empty (`[].filter`) **[Confirmed]** L803–805. Customers created at the POS show an empty list with no empty-state text. Rows are not clickable.

### Receive payment (udhaar)
- **Does:** records money received against a customer's udhaar.
- **Appears when:** inside the Udhaar section.
- **Interaction [Confirmed]** L811–814:
  1. Button **"Receive payment"** → opens an amount panel: ₹ number input and chips **"₹500"**, **"₹1,000"**, **"₹1,500"**, **"Full"** (= current due). The button label becomes **"Confirm payment"**, then **"Confirm payment · ₹{amount}"** once an amount is entered.
  2. **"Confirm payment"** → amount `a = min(entered, due)`. If `a` is 0/blank → toast **"Enter an amount"** (alert). Otherwise `VP.receivePayment(id, a)`.
- **Changes (store) [Confirmed]:** receipt number `VP-P-2627-{counters.pay, 6 digits}`, counter incremented; `due -= a`; ledger entry `{d: '17-11-2026', t: 'Payment received {receipt}', amt: −a}`; `sales.cash += a` (always booked as cash — no mode choice); event **"Udhaar payment ₹{a} received"**.
- **After success:** panel closes, due amount flashes, toast **"₹{a} received · receipt VP-P-2627-NNNNNN"**.
- **Validation:** overpayment is capped at the due amount (silently). No mode (cash/UPI) selection, no note, no printing **[Confirmed absent]**. A negative amount passes the check and **increases** the due **[Confirmed — no guard]**. With due ₹0 every amount resolves to 0 → "Enter an amount".
- **Cancel:** no explicit cancel for the amount panel; closing the drawer and reopening a row resets it.
- **After failure:** none defined.

## Actions

| Control | Label | Result |
|---|---|---|
| Input | "Name or mobile" | Filter |
| Chips | "All", "Udhaar" | Filter |
| Row | customer row | Open drawer |
| Button | X / backdrop | Close drawer |
| Button | "Receive payment" | Open amount panel |
| Chips | "₹500", "₹1,000", "₹1,500", "Full" | Set amount |
| Button | "Confirm payment · ₹X" | Record payment |

## Inputs
Search text; payment amount (₹ number, > 0, capped at due).

## States

| State | Behaviour |
|---|---|
| Customer without ledger | No Udhaar section |
| No bill history | Empty bordered box (no text) |
| Payment saved | Toast + due flash |
| No matches / loading / error | Not shown in design |

## Validation messages
- **"Enter an amount"** (toast, alert icon).

## Owner vs non-owner
No role checks on this page or drawer **[Confirmed]**; the page is listed in the sidebar for every role and has no lock, so a Cashier preview can receive udhaar payments (L1062, L1190, L1332). Who may receive udhaar payments in production **[Unknown]**.

## Business rules
- Udhaar limit is displayed but **not enforced** in Admin or POS **[Confirmed]** (no limit check in either file).
- Credit sales in the prototype always post to Mr. Khan (`posSale` adds to the `khan` customer's due and ledger) — prototype behaviour; production rule for choosing the credit customer **[Unknown]**.
- Bill edits on credit bills adjust Mr. Khan's due and add a "Bill edited … · udhaar reduced/added" ledger line **[Confirmed]** `editBill`.
- POS customer capture: a 10-digit mobile finds or creates a customer (`tags: ['Counter']`, name "Customer" if blank, visits +1, last seen now) **[Confirmed]** `saveCustomer`.
- Customer edit, creation, merge, delete and limit changes are not available in Admin v3 **[Confirmed absent]**.

## Open questions
- Should "Receive payment" capture mode (cash/UPI), reference and print/WhatsApp a receipt?
- Should the "Udhaar" filter use `due > 0` instead of the tag?
- Should bill history be real (from bills by customer mobile) and include online orders?
- Who sets the udhaar limit and should the POS block sales above it?
- Should udhaar received count towards "Sales" on the Dashboard?
