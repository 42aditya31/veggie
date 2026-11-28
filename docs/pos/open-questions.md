# POS v3 — Edge Cases and Open Questions

This document collects the edge cases found while tracing the POS v3 logic and the questions the design leaves open, grouped into product/business, technical, integration and UX/interaction. Each item states what the design actually does (with evidence) and what needs a decision. Items are numbered for reference in reviews.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `pos-v3.html` logic line; `T` = template line; `S` = `vp-store-v2.js` line.

## A. Product / business

| # | Question | What the design does | Evidence |
|---|---|---|---|
| A1 | How are Udhaar (credit) bills created at the counter? | Checkout offers only "Cash", "UPI", "Cash + UPI". `posSale` and the edit screen support `credit`, a `pmCredit` flag and an unused `newDue` value exist, but no Udhaar checkout UI. | [Confirmed] L636, L649, L657 |
| A2 | Which customer does a credit amount post to? | Always "Mr. Khan" (`id: 'khan'`) in `posSale` and `editBill` — prototype. | [Confirmed] S313, S365–369 |
| A3 | Discount rules? | "Disc ₹0" and F9 are placeholders ("next build"). Admin's matrix shows "Discount up to 5% or ₹50" for cashiers and PIN for bigger ones. | [Confirmed] L445, L647; Admin v3 L903 |
| A4 | GST / tax invoice? | POS never reads `settings.gst`; no tax lines or GSTIN; Admin says bills print as "Bill" or "Tax Invoice". | [Confirmed] S78; Admin v3 L905–906 |
| A5 | Is the ₹500 edit limit per edit or per bill? | Checked per edit: several refunds of ≤ ₹500 on the same own bill need no PIN. | [Confirmed] L311 |
| A6 | Should cashiers return items on their own bills without a PIN? | Yes in POS (≤ ₹500, not a void). Admin's matrix says "Cancel or return a bill" needs PIN for cashiers. | [Confirmed] L311; Admin v3 L903 |
| A7 | Should increasing a bill ("Collect from customer") ever need approval? | Never needs a PIN, any amount. | [Confirmed] L311 |
| A8 | Is there a time limit for editing old bills? | None; any non-voided bill in history can be edited. | [Confirmed] L303 |
| A9 | Is a customer mobile truly mandatory for every bill? | Yes — Pay always routes to "Customer mobile"; "Cancel" just closes. No walk-in/skip path. | [Confirmed] L294, L354 |
| A10 | Bill name when the customer is new and gives no name? | Bill `cust` = "Walk-in" even though a mobile is stored; customer record named "Customer". | [Confirmed] S315, S330 |
| A11 | Should counter sales update `customer.spend`? | `saveCustomer` updates `visits`/`last` only. | [Confirmed] S330 |
| A12 | May the counter sell stock reserved for online orders? | Yes — POS ignores `reserved()`, `buffer`, `online`. | [Confirmed] S229–230 |
| A13 | Hold/park bill, cash drawer, opening float, shift close, X/Z reports? | Not present (F8 hold = "next build"). | [Confirmed] L445 |
| A14 | Exchanges (return one product, add another)? | Edit mode only changes existing lines; new products cannot be added. | [Confirmed] L520 |
| A15 | Is a credit note document printed or handed to the customer? | Only a number `VP-R-2627-NNNNNN` in the log and toast. | [Confirmed] S370, L325 |
| A16 | Day boundary for "My bills today", Bill history and `sales` totals? | "My bills today" counts **all** non-voided bills of the cashier; history lists all bills; sales totals never reset in POS. | [Confirmed] L464, L296–301 |
| A17 | Approval names "Ask Sunita or Anil." are hard-coded — should they come from the Manager list? | Hard-coded string. | [Confirmed] L527 |

## B. Technical

| # | Edge case / question | What happens | Evidence |
|---|---|---|---|
| B1 | "₹ amount" lines: typed amount not persisted | Cart line keeps `amt` (e.g. ₹25 of Ginger @ ₹120/kg → qty 0.208, shown ₹25.00), but `posSale` recomputes 0.208 × 120 = ₹24.96. Cart TOTAL and stored bill total can differ by ₹1 after rounding. | [Confirmed] L343, L360, S307 |
| B2 | Success overlay amount source | Shows the cart total (`this.total()`), not the bill total returned by the store — see B1. | [Confirmed] L365 |
| B3 | Idempotency scope | `txn` is regenerated each time the payment panel opens; protects only against double-submit within one panel session. Retry after a network error in production **[Unknown]**. | [Confirmed] L294 |
| B4 | Next bill number is a preview | Top bar shows `counters.cnt`; another counter can take that number first. | [Confirmed] L642, S310 |
| B5 | Forced sign-out keeps the cart in memory | `onStore` clears session but not `lines`/`cust`; next sign-in clears lines but **not** the customer. | [Confirmed] L275, L290 |
| B6 | Manual sign-out keeps the attached customer | `signOut` clears lines but not `cust`; the next cashier's first bill starts with the previous customer attached. | [Confirmed] L293 |
| B7 | Tare persists across items | `sc.tare` is global scale state; the next item is weighed net of the previous bag until "Clear tare". | [Confirmed] L558, L374–376 |
| B8 | Edit quantities use 2-decimal rounding | Sale quantities have 3 decimals (1.235 kg); edit `setQ` rounds with `r2`, so "+" on 1.235 kg gives 1.73 or 1.74 kg (floating-point rounding) instead of 1.735 kg, losing gram precision. | [Confirmed] L518, S358 |
| B9 | Typed weight accepts several "." | "1.2.5" is parsed as 1.2. | [Confirmed] L339, L630 |
| B10 | Delete key while typing in search | Removes the selected cart line. | [Confirmed] L447 |
| B11 | Forced sign-out message when another POS takes over | Shows "You were signed out from the back office" although the cause is another counter's sign-in. | [Confirmed] L275, S385 |
| B12 | `terminal.online` | Set `true` on sign-in, never `false`. | [Confirmed] S385–386 |
| B13 | PINs | Stored and compared in plain text; demo PINs printed on screen; no lockout. | [Confirmed] L287, L477, L529 |
| B14 | Store failure handling | `posSale` has no error path; no failure UI for sale persistence. | [Confirmed] S305–319 |
| B15 | Void toast omits credit note | Void with refund creates a `cn` but toast shows "Bill voided · refund ₹X in cash" only. | [Confirmed] L325, S370 |
| B16 | Hourly sales bucket | Always index 6 ("1 PM") for sales and edits. | [Confirmed] S314, S372 |
| B17 | Empty category / Favourites | Shows "No product matches “”." (search text empty). | [Confirmed] T50 |
| B18 | Zero-rupee bills | A sub-total under ₹0.50 rounds to ₹0; cash completion then needs ₹0 tendered. | [Inferred] L356, S228 |
| B19 | Scale chip and weight modal share one scale state | Leaving the modal mid-weighing leaves the demo timer running until it settles. | [Confirmed] L346, L377 |
| B20 | Approver stored as display name | `approvedBy` = "Sunita Rao" / "Anil Shah (owner)", not an id. | [Confirmed] L313 |

## C. Integration

| # | Question | Notes |
|---|---|---|
| C1 | Which printer does each counter use? | POS always shows "80 mm thermal · USB" but Counter 2's Terminal record says "58 mm Bluetooth printer". [Confirmed] L548, S112 |
| C2 | How does the Android tablet (Counter 2) read a USB scale? | Web Serial is required ("Use Chrome or Edge on the counter PC"). [Inferred] gap |
| C3 | UPI QR content and confirmation | QR is decorative; payload and any auto-confirmation [Unknown]. |
| C4 | WhatsApp sending provider, opt-in, failures | Sending simulated; only `wa.me` links are real. [Unknown] |
| C5 | Production backend, auth, sync, offline queue | Only prototype `localStorage`/`BroadcastChannel`. [Unknown] |
| C6 | ~~Admin wiring of "lock counter", "sign out cashier", "deactivate cashier"~~ **Resolved** | **[Confirmed]** Admin v3 → Cashiers & POS calls `updateTerminal` (assign, Lock/Unlock), `posSignOut(id, 'admin')` (Sign out), and `updateCashier` (enable/disable, Reset PIN; also on employee deactivation). See [../admin-pos-integration.md §3](../admin-pos-integration.md#3-admin--pos-data-flow) rows A7–A14. Still open: Reset PIN does not end the current session (G11). |
| C7 | What prints after a bill edit (revised bill, credit note, both)? | Only a print animation. [Unknown] |
| C8 | Reprint audit | Reprints are not logged in the store. [Confirmed] L513 |

## D. UX / interaction

| # | Edge case / question | What happens | Evidence |
|---|---|---|---|
| D1 | Cash tendered on a touch-only device | No on-screen keypad for cash/split amounts; only chips and physical keyboard. | [Confirmed] T61–64, L438 |
| D2 | No confirmation on "Clear", Esc, sign-out | Cart discarded immediately. | [Confirmed] L293, L646 |
| D3 | No quantity edit on cart lines | Remove and re-add; counted items only increase by tapping. | [Confirmed] L616 |
| D4 | Weighed items never merge | Weighing tomatoes twice creates two lines. | [Confirmed] L333 |
| D5 | Unreachable states | "Add customer mobile" chip in payment, "WhatsApp bill · no number yet / ADD NUMBER" after sale, "No bill given · SKIPPED", "Card: demo only", `sendWa`/`waLabel` — defined in logic but not reachable in the normal flow. | [Confirmed] L568, L590–591, L636, L659 |
| D6 | Cart stays clickable behind payment and success overlays | Overlays cover only the product area; "Clear" or × during payment changes/empties the bill (completion then does nothing for an empty cart). | [Confirmed] T53, T81, L353 |
| D7 | Changing scope in Bill history cancels an edit silently | Scope chip sets `ed: null`. | [Confirmed] L487 |
| D8 | Stock warning only for weighed items | Counted items can exceed stock with no warning. | [Confirmed] L626, L350 |
| D9 | Grams hint only in kg mode ≥ 50 | Typing "500" in kg mode shows "Did you mean 500 g?"; typing "5000" in grams mode has no warning. | [Confirmed] L623 |
| D10 | "OUT" only for untracked products | Tracked products at "Stock 0" remain tappable. | [Confirmed] L611 |
| D11 | Demo hints | "Demo PIN for Ramesh: 1111", "Demo PINs: Sunita 4444 · owner 1234" must not ship. | [Confirmed] L477, L529 |
| D12 | Printer chip and scale chip both open "Counter devices" | No separate printer view. | [Confirmed] T38–39 |
| D13 | WhatsApp in Bill history for a bill with a mobile | Toast says "sent" immediately; no way to change the number from there. | [Confirmed] L515 |
