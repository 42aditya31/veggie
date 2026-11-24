# Page: Sale complete ("₹X received")

The sale-complete overlay confirms a finished sale. It fills the product area in solid green with a tick, the amount received, the payment split, the bill number, print and WhatsApp status rows and three actions. It returns to a fresh bill automatically after about 3 seconds, on any key or on a click.

Source: template L81–91; logic `complete()` L363–368, `newBill()` L370, `hold()` L371, `openWa()` L392, `billText()` L391, bindings L586–599, L638, L658; keyboard L414.

## Page summary

| Item | Detail |
|---|---|
| Page Name | No fixed title; headline "{₹248} received" |
| Purpose | Confirm payment, show change and bill number, deliver the bill (print / WhatsApp), and reset for the next customer |
| Route | Unspecified. Shown when screen state `ok` is set (`successOpen`) **[Confirmed]** L658 |
| Layout | Full overlay of the product area (z-index 6, green `#2E7A55`), centred column: animated tick, headline, split line, bill number, status rows (480 px), action buttons, hint. Cart panel stays visible showing the sold lines until reset **[Confirmed]** T82–90 |

## Sections and Components
| Component | Content | Source |
|---|---|---|
| Tick | Animated check mark | T83 |
| Headline | "₹248 received" | T84 |
| Split line | "Cash ₹248 · Return ₹252" / "UPI ₹248" / "Cash ₹200 + UPI ₹48" | T85, L638 |
| Bill number | "VP-C-2627-000213" | T86 |
| Print row | Printer icon, "Bill printed · 80 mm printer", badge "PRINTING…" → "PRINTED" | T87, L589 |
| WhatsApp row | "WhatsApp bill to +91 98333 44556", badge "SENDING…" → "SENT"; or "WhatsApp bill · no number yet" with yellow "ADD NUMBER" | T87, L590 |
| Skipped row | "No bill given · SKIPPED" when neither print nor WhatsApp — unreachable because every delivery option includes one | L591 |
| Action 1 | "Print again" (print on) / "Print bill" (print off) | L595 |
| Action 2 | "Open chat" (sent) / "Send on WhatsApp" (mobile known) / "Add number & send" (no mobile; white highlighted) | L596 |
| Action 3 | "New bill" (white, primary) | L597 |
| Hint | "New bill in 3 s or press any key" / "Press any key for a new bill" (held) / "Customer wants the bill on WhatsApp. Add their number, or tap New bill." | T89, L598 |

## Actions
| Element | Behaviour | Source |
|---|---|---|
| Click anywhere on overlay | New bill (unless waiting for a WhatsApp number and not held) | L658 |
| Any key (not Shift/Ctrl/Alt/Meta) | Same as click | L414 |
| "Print again" / "Print bill" | Holds overlay; print status → PRINTING… → PRINTED after 1.2 s; top printer chip animates | L595 |
| "Open chat" | Holds overlay; opens `https://wa.me/91{mobile}?text={bill text}` in a new tab | L596, L392 |
| "Send on WhatsApp" | Holds overlay; SENDING… → SENT after 0.9 s (simulated) | L596 |
| "Add number & send" | Holds overlay; opens [Customer mobile](customer-mobile.md) in mode `send` ("Send bill on WhatsApp") | L596, L400 |
| "New bill" | Clears cart, customer, search, payment draft; delivery back to "Print + WhatsApp" | L597, L370 |

## Inputs
None (except through the "Send bill on WhatsApp" modal).

## Filters / Search
None.

## States
| State | Trigger | Behaviour |
|---|---|---|
| Auto-advance | Default | New bill after 3.2 s |
| Held | Any action button used | No auto-advance; "Press any key for a new bill" |
| Waiting for number | WhatsApp chosen without mobile (`wa: 'need'`) | No auto-advance; keys/clicks ignored until held; only reachable if a sale completes without a customer, which normal flow prevents **[Confirmed]** L365, L368, L414 |
| Printing | Print chosen | "PRINTING…" → "PRINTED" |
| Sending | WhatsApp chosen with mobile | "SENDING…" → "SENT" |
| Error | Not shown in design (no print/WhatsApp failure state) |

## Validation
None on the overlay. The "Send bill on WhatsApp" modal validates the number ("Enter a 10-digit mobile number starting with 6, 7, 8 or 9.").

## Business Rules
- The overlay shows the **cart** total and split computed by POS, not values returned by the store (see [../open-questions.md](../open-questions.md) B1–B2) **[Confirmed]** L365.
- Change ("Return") appears only for Cash and only when > 0 **[Confirmed]** L638.
- "Add number & send" writes the mobile onto the bill (`setBillCustomer`: `mobile`, and `cust` if "Walk-in") and creates/updates the customer (`saveCustomer`) **[Confirmed]** L400, S333.
- Printing and automatic WhatsApp are **prototype simulations** (timers); only "Open chat" uses a real external link **[Confirmed]**.
- WhatsApp text format (from `billText`):
  ```text
  Veggie Point · Bill VP-C-2627-000213
  Potato 2.000 kg = ₹60.00
  Coriander 2 bunch = ₹20.00
  Total ₹80
  Thank you · Fresh Everyday
  ```

## Dependencies
- Result of [Payment](payment.md); store bill (for `billText`), `setBillCustomer`, `saveCustomer`.
- Related: [../integrations.md](../integrations.md#4-whatsapp-bills), [../workflows.md](../workflows.md#w8--deliver-the-bill-after-sale).
