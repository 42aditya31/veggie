# Page: "Payment"

The payment panel takes payment for the current bill. It slides over the product area (the cart stays visible on the right) and offers "Cash", "UPI" and "Cash + UPI", a choice of how the bill is delivered ("Print + WhatsApp", "WhatsApp only", "Print only") and the customer chip. Completing it creates the Counter Bill.

Source: template L53–79; logic `openPay()` L294, `complete()` L352–369, keyboard L433–441, bindings L634–657, L561–569; store `posSale()` S305–319, `saveCustomer()` S328–331.

## Page summary

| Item | Detail |
|---|---|
| Page Name | "Payment" |
| Purpose | Record how the customer paid, choose bill delivery, and complete the sale |
| Route | Unspecified. Shown when screen state `pay` is set (`payOpen`) **[Confirmed]** L649 |
| Layout | Panel covering the product area (z-index 5, slide-in from left); rows: header, mode buttons, "Bill" delivery row, mode body. Cart panel remains on the right **[Confirmed]** T54 |

## Sections
1. **Header** — "Back Esc" button, title "Payment", large total "₹248".
2. **Mode buttons** — three 96 px tiles: "Cash Alt+1", "UPI Alt+2", "Cash + UPI Alt+3".
3. **"Bill" row** — delivery chips and customer chip.
4. **Mode body** — Cash, UPI or Cash + UPI content (below).

## Components

### Cash (default)
| Component | Content | Source |
|---|---|---|
| "Cash tendered" display | "₹0" (grey) or "₹500" | T62, L650 |
| Note chips | "₹200", "₹500", "₹2,000", "Exact" | T62, L651 |
| Hint | "Type the amount on the keyboard · Enter to complete" | T62 |
| Result panel | "Return ₹252" (green) or "Still due ₹48" (amber) | T63, L652 |
| Complete button | "Cash received · Complete Enter" (dark when enough, grey + disabled when short) | T76, L653 |

### UPI
| Component | Content | Source |
|---|---|---|
| Amount | "₹248" | T66 |
| QR | 240 × 240, `aria-label` "UPI QR for ₹248" (decorative pattern in prototype) | T66, L654 |
| Payee line | "veggiepoint@okaxis · Scan with any UPI app" | T66 |
| Apps | "GPay PhonePe Paytm BHIM" | T66 |
| Instruction | "Wait for the customer's payment screen to show success, then confirm." | T67 |
| Button | "Payment received Enter" | T67 |

### Cash + UPI
| Component | Content | Source |
|---|---|---|
| Cash amount | Editable (highlighted border) "₹200" | T70 |
| UPI amount | Computed "₹48" | T71 |
| Chips | "Cash ₹100", "Cash ₹200", "Cash ₹300" | T72, L656 |
| Bar | Green (cash) / blue (UPI) proportion | T73 |
| Balance line | "Balanced · cash + UPI = ₹248" | T73 |
| Button | "Both received · Complete Enter" | T74 |

### "Bill" row
| Component | Content | Source |
|---|---|---|
| Delivery chips | "Print + WhatsApp" (default), "WhatsApp only", "Print only" | T57, L567 |
| Customer chip | "Asha Patil · +91 98333 44556 · change" (green). Logic also defines a dashed "Add customer mobile" state, unreachable because payment requires a customer | T57, L568–569 |

## Actions
| Element | Behaviour | Source |
|---|---|---|
| "Back" / Esc | Close panel, return to cart (draft discarded) | L649, L435 |
| Mode button / Alt+1–3 | Switch mode; typed amounts kept | L636–637 |
| Digits (keyboard) | Cash mode → tendered; split mode → cash part. Leading zeros stripped, max 6 digits | L438 |
| Backspace | Delete last digit of the active amount | L439 |
| Note chip | Sets tendered to 200 / 500 / 2000 / exact total (replaces) | L651 |
| Split chip | Sets cash part to 100 / 200 / 300 | L656 |
| Delivery chip | Sets `rc` | L567 |
| Customer chip | Opens [Customer mobile](customer-mobile.md) (mode `bill`) | L565 |
| Complete button / Enter | `complete()` | L352–369 |

## Inputs
| Input | Accepted values |
|---|---|
| Cash tendered | Whole rupees, 1–6 digits, keyboard or chips |
| Cash part (split) | Whole rupees, 1–6 digits; capped at the total |
| Mode | `cash`, `upi`, `split` |
| Delivery | `both`, `wa`, `print` |

## Filters / Search
None.

## States
| State | Behaviour |
|---|---|
| Opened | Mode "Cash", tendered empty ("₹0"), "Still due ₹{total}", complete disabled; new `txn` id generated |
| Cash short | "Still due" amber; button grey/disabled |
| Cash enough | "Return ₹X" green; button enabled |
| UPI | Waiting for cashier confirmation |
| Split | Always "Balanced" |
| Success | Panel closes; [Sale complete](sale-complete.md) overlay |
| Loading / error | Not shown in design |

## Validation
| Rule | Result | Source |
|---|---|---|
| Cart empty | `complete()` does nothing | L353 |
| No customer | Opens Customer mobile (mode `pay`) | L354 |
| Cash: tendered < total | Button disabled; Enter → error sound only, no message | L356, L653 |
| UPI / split | No validation | L357–358 |

## Business Rules
- **Payment split stored** (`pays`): Cash → `{cash: total}` (change is not stored, only shown); UPI → `{upi: total}`; Cash + UPI → `{cash: min(total, typed), upi: total − cash}` **[Confirmed]** L356–358.
- **Change** = tendered − total, shown on the success overlay "· Return ₹X" **[Confirmed]** L363, L638.
- **Idempotency**: `txn = {terminal}-{base36 time}-{4 random}` per panel opening; a repeated completion with the same `txn` returns the existing bill **[Confirmed]** L294, S306.
- **On completion** `posSale` assigns `VP-C-2627-NNNNNN`, decrements tracked stock (flags `mismatch` if negative), adds `pays` to `sales.cash/upi/credit`, increments `sales.bills`, adds the total to `hourly` (prototype: "1 PM" slot), stores cashier, terminal, customer name ("Walk-in" if none), mobile, `txn`, `rev: 1`, status "Completed", sets `terminal.lastBill`, emits event "Counter bill ₹248 · POS-01" **[Confirmed]** S305–319.
- Then `saveCustomer` creates a new customer (`id 'c…'`, name or "Customer", tags ["Counter"], visits 1) or increments `visits` and `last` of an existing one **[Confirmed]** S328–331.
- No Udhaar, card, coupon or partial payment **[Confirmed]**.
- The cart panel remains interactive while this panel is open (e.g. "Clear" works) — see [../open-questions.md](../open-questions.md) D6.

## Dependencies
- Cart lines and customer (screen state), session.
- Store `posSale`, `saveCustomer`, `counters.cnt`.
- Related: [sale-complete.md](sale-complete.md), [customer-mobile.md](customer-mobile.md), [../workflows.md](../workflows.md#w7--take-payment), [../integrations.md](../integrations.md#3-upi-collection).
