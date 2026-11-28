# Page: "Customer mobile" / "Send bill on WhatsApp"

This modal captures a customer's 10-digit mobile number. With the title "Customer mobile" it attaches a customer to the current bill (mandatory before payment). With the title "Send bill on WhatsApp" it adds a number to an already completed bill so it can be sent. It shows matching customers (with any "Udhaar" due) as digits are typed and asks for an optional name for new numbers.

Source: template L222–233; logic `openCust()` L393, `cmPress()` L394, `cmSave()` L395–402, keyboard L406–413, bindings L561–585; store `findCustomer()` S327, `fmtMobile()` S326, `saveCustomer()` S328–331, `setBillCustomer()` S333.

## Page summary

| Item | Detail |
|---|---|
| Page Name | "Customer mobile" (modes `bill`, `pay`) / "Send bill on WhatsApp" (modes `send`, `hist`) |
| Purpose | Identify the customer by mobile for every bill; capture a number to WhatsApp a finished bill |
| Route | Unspecified. Shown when screen state `cm` is set (`custOpen`) **[Confirmed]** L570 |
| Layout | Centred modal 520 px over a dark translucent backdrop (z-index 26–27): header + close, number display, matches, name field, keypad, error, buttons **[Confirmed]** T223–231 |

## Modes
| Mode | Opened from | Title / sub-title | Save label | Source |
|---|---|---|---|---|
| `bill` | Cart customer button, F4, payment-panel customer chip | "Customer mobile" / "Needed for every bill. The bill goes to this number on WhatsApp." | "Use Asha" (known) / "Add to bill" | L393, L581 |
| `pay` | Pay / F12 with no customer | same | "Use Asha · go to payment" / "Continue to payment" | L294, L581 |
| `send` | Success overlay "Add number & send" | "Send bill on WhatsApp" / "Ask the customer for their number. Bill VP-C-2627-000213" | "Send on WhatsApp" | L596, L575 |
| `hist` | Bill history "WhatsApp" on a bill without mobile | same, with the selected bill number | "Send on WhatsApp" | L515, L575 |

## Sections and Components
| Component | Content | Source |
|---|---|---|
| Header | Title, sub-title, round × close | T225 |
| Number display | "+91" + digits grouped 5 + 5 with "·" placeholders ("98333 44···"), counter "7/10"; border red on error, green at 10 digits | T226, L576 |
| Matches (up to 3) | Initials avatar, name, stored mobile, amber "Udhaar ₹1,200" chip if due > 0; exact match outlined | T227, L577 |
| New-customer name | "New customer · name (optional)", placeholder "e.g. Asha" — only when 10 digits and not a known customer | T228, L578 |
| Keypad | 1 2 3 / 4 5 6 / 7 8 9 / C 0 ⌫ | T229, L579 |
| Error | Red text | T230 |
| Buttons | "Cancel" and save button ("… Enter"), save dark at 10 digits, grey otherwise (never disabled) | T231, L580–583 |

## Actions
| Element | Behaviour | Source |
|---|---|---|
| Keys / physical digits | Append digit; leading zeros removed; max 10 | L394, L410 |
| "C" | Clear digits | L394 |
| ⌫ / Backspace | Delete last digit (Backspace ignored while typing in the name field) | L394, L411 |
| Match | Fill digits and name from that customer | L577 |
| Name field | Free text | L578 |
| "Cancel" / × / backdrop / Esc | Close, nothing saved | L583, L570, L408 |
| Save / Enter | `cmSave()` | L395 |

## Inputs
| Input | Accepted values |
|---|---|
| Mobile | Exactly 10 digits, first digit 6, 7, 8 or 9 ("+91" implied) |
| Name | Optional free text (trimmed); ignored when the number is already known |

## Filters
Matches = customers whose stored mobile digits (last 10) **contain** the typed digits anywhere, once ≥ 4 digits are typed; first 3 shown **[Confirmed]** L573.

## Search
The match list is the search: substring of mobile digits, from 4 digits; names are not searched **[Confirmed]**.

## States
| State | Behaviour |
|---|---|
| Empty | "··········" grey, "0/10" |
| Typing < 4 digits | No matches |
| ≥ 4 digits | Up to 3 matches |
| 10 digits, known | Green border; save label uses first name ("Use Asha") |
| 10 digits, unknown | Green border; name field appears |
| Error | Red border, red message, shake, error sound |
| Pre-filled | Mode `bill` with an existing customer opens with their digits and name |
| Loading | Not shown in design |

## Validation
| Condition | Message | Source |
|---|---|---|
| Not 10 digits, or first digit not 6–9 | "Enter a 10-digit mobile number starting with 6, 7, 8 or 9." | L397 |

## Business Rules
- **Known customer** = a customer whose mobile's last 10 digits equal the typed number; their stored name wins over a typed name **[Confirmed]** L398, S327.
- **`bill` / `pay`**: only screen state changes (`cust = {mobile, name}`); toast "Asha Patil · +91 98333 44556 added to the bill" or "… · now take payment" (name "Customer" if blank); `pay` then opens the payment panel **[Confirmed]** L399. The customer record is created/updated at sale completion **[Confirmed]** L361.
- **`send`**: `setBillCustomer(no, x)` (bill `mobile`; `cust` replaced only if "Walk-in"), `saveCustomer(x)` (create or `visits + 1`), success overlay WhatsApp row → SENDING… → SENT **[Confirmed]** L400, S333.
- **`hist`**: same store writes; toast "Bill VP-C-2627-000205 sent on WhatsApp to +91 98333 44556" (simulated) **[Confirmed]** L401.
- New customers: `id 'c' + base36(time)`, name or "Customer", mobile "+91 XXXXX XXXXX", tags ["Counter"], visits 1, due 0 **[Confirmed]** S330.
- "Udhaar" chip is informational only — POS v3 cannot sell on credit **[Confirmed]**.
- There is no "skip" / walk-in option; "Cancel" leaves the bill without a customer and payment cannot start **[Confirmed]** L294.

## Dependencies
- `customers[]` (`mobile`, `name`, `due`), `bills[]` (send/hist).
- Related: [billing.md](billing.md), [payment.md](payment.md), [sale-complete.md](sale-complete.md), [bill-history.md](bill-history.md), [../workflows.md](../workflows.md#w6--attach-the-customer-mobile).
