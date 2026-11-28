# Page: Weight entry ("From scale" / "Type weight")

The weight entry modal adds a loose, weighed product (unit kg or g) to the bill. It reads the counter's weighing scale ("From scale") or accepts a typed quantity in kg, grams or a rupee amount ("Type weight"). It shows the resulting quantity and price before "Add to bill", warns about likely unit mistakes and stock shortfalls, and supports tare for bags.

Source: template L196–220; logic `tap()` L347–351, `kpCalc()` L338–345, `kpAdd()` L346, `startWeigh()` L372–378, keyboard L424–432, bindings L550–560 (scale), L618–632 (keypad), L648; store `isW()` S226, `lineAmt()` S227, `posQty()` S253, `qtyLabel()` S252.

## Page summary

| Item | Detail |
|---|---|
| Page Name | No fixed title; header shows the product, e.g. "Tomato (Tamatar)" and "₹40 / kg". Source tabs "From scale" / "Type weight" |
| Purpose | Capture an accurate quantity for weighed produce and add it as a new cart line |
| Route | Unspecified. Shown when screen state `kp` is set (`kpOpen`) **[Confirmed]** L648 |
| Layout | Centred modal 520 px wide over a dark translucent backdrop (z-index 20–21); stacked: header with close, source toggle, scale panel or manual panel, hint/warning, add button **[Confirmed]** T197–218 |

## Sections
1. **Header** — product full name, rate "₹{price} / kg" (always per kg), round × close button.
2. **Source toggle** — "From scale" (scale icon) / "Type weight" (tag icon), sliding highlight.
3. **Scale panel** (From scale) — dark card + tare/weigh-again buttons + help text.
4. **Manual panel** (Type weight) — mode toggle, entry display, preset chips, keypad.
5. **Hint** (tappable) and **warning** (yellow).
6. **Add button**.

## Components

### Scale panel
| Component | Content | Source |
|---|---|---|
| Source label | "Demo scale · live" / "USB scale · live" | T203, L556 |
| Status chip | "EMPTY" (net ≤ 0), "SETTLING", "STEADY" | T203, L555 |
| Weight | Net weight, 3 decimals, "kg" (dimmed while settling) | T204, L556 |
| Tare line | "No tare" / "Tare 0.120 kg (bag)" | T205, L557 |
| Amount | "→ ₹49.40" | T205, L557 |
| Tare button | "Tare (zero the bag) T" / "Clear tare T" | T207, L557 |
| "Weigh again R" | Restart reading | T207 |
| Help | "Put the item on the scale. The weight comes in by itself. Typing a number switches to manual." / "Weight is steady. Press Enter to add it to the bill." | T208, L559 |

### Manual panel
| Component | Content | Source |
|---|---|---|
| Mode toggle | "kg" / "grams" / "₹ amount" | T211, L628 |
| Entry display | "1.25 kg" / "250 g" / "50 ₹" + "→ 1.250 kg · ₹50.00" | T212, L624 |
| Chips | "250 g", "500 g", "1 kg", "2 kg", "5 kg" | T213, L629 |
| Keypad | 1 2 3 / 4 5 6 / 7 8 9 / . 0 ⌫ | T214, L630 |

### Hint, warning, add
| Component | Content | Source |
|---|---|---|
| Unit hint (tappable) | "Did you mean 500 g? Tap to switch to grams." | T216, L625 |
| Stock warning | "Stock shows 3.2 kg. Sell anyway? Enter adds it and flags a count check." | T217, L626 |
| Add button | "Add to bill · 1.250 kg · ₹50.00 Enter"; scale not ready: "Waiting for a steady weight…" / "Put the item on the scale" (grey, disabled) | T218, L627 |

## Actions
| Element | Behaviour | Source |
|---|---|---|
| "From scale" tab | If scale off → toast "Scale is off. Turn it on from the scale button at the top."; else clears typed value and starts a reading | L552 |
| "Type weight" tab | Stops scale reading, clears value | L552 |
| Tare button / T | Toggle tare: set tare = current gross, or clear | L558, L425 |
| "Weigh again" / R | Restart reading (demo: new simulated weight; USB: mark unstable) | L558, L426 |
| Mode toggle | Switch kg / grams / ₹ amount; clears value | L628 |
| Chip | Switch to kg and set 0.25 / 0.5 / 1 / 2 / 5 | L629 |
| Keypad / digits / "." | Append (max 7 chars). Typing on "From scale" switches to Type weight and starts a new value | L630, L427 |
| ⌫ / Backspace | Delete last character | L630, L428 |
| Unit hint | Switch to grams, keeping the typed number | L625 |
| Add / Enter | `kpAdd()` | L346 |
| × / backdrop / Esc | Close without adding | L648, L430 |

## Inputs
| Input | Accepted values |
|---|---|
| Scale weight | From demo or USB scale; kg |
| Typed value | Digits and ".", up to 7 characters; parsed with `parseFloat` |
| Mode | `kg`, `g` (grams), `amt` (₹ amount) |

## Filters / Search
None.

## States
| State | Behaviour |
|---|---|
| Open, scale on | "From scale", reading starts; status SETTLING → STEADY |
| Open, scale off | "Type weight", default mode grams for g-unit products, kg otherwise |
| Empty scale | "EMPTY"; add disabled "Put the item on the scale" |
| Settling | "SETTLING" (yellow); add disabled "Waiting for a steady weight…" |
| Steady | "STEADY" (green); add enabled |
| Typed 0 / empty | Result "0 g · ₹0.00"; add disabled |
| Hint | kg mode and value ≥ 50 |
| Stock warning | Tracked product and requested qty > stock − qty already in cart |
| Error | Toasts and shake (see Validation) |
| Loading | Not shown in design (scale settling acts as progress) |

## Validation
| Condition | Result | Source |
|---|---|---|
| From scale, not steady, weight > 0 | Toast "Wait for the weight to settle", error sound | L346 |
| From scale, no weight | Toast "Put the item on the scale", error sound | L346 |
| Typed qty ≤ 0 | Entry shakes, error sound, nothing added | L346 |
| Over stock | Warning only; add allowed | L626 |

## Business Rules
- Opens only for products with unit kg or g; others add 1 directly **[Confirmed]** L349–350.
- Quantity (kg): scale → max(0, gross − tare); kg → value; grams → value ÷ 1000; ₹ amount → value ÷ price. Rounded to 3 decimals **[Confirmed]** L341–342.
- Amount: ₹ amount mode → typed value (rounded to paise); otherwise round2(price × qty) **[Confirmed]** L343.
- Add requires: scale → steady and > 0; typed → qty > 0 **[Confirmed]** L344.
- Every add creates a new cart line (no merge) at the current product price **[Confirmed]** L333–335.
- Stock check uses `stock − (qty already in cart for this product) − requested qty < 0`; selling anyway may set the product's `mismatch` flag at sale time ("flags a count check") **[Confirmed]** L621–622, S311.
- Tare persists in the scale state across items until cleared **[Confirmed]** L558.
- Demo scale: simulated target 0.3–2.5 kg reached in ~1.1 s — **prototype behaviour** **[Confirmed]** L375–377.
- Store helpers `presets()` and `initQty()` are not used; chips are fixed in POS **[Confirmed]**.

## Dependencies
- Product (`price`, `unit`, `track`, `stock`), cart lines, scale state ([counter-devices.md](counter-devices.md)).
- Related: [billing.md](billing.md), [../integrations.md](../integrations.md#1-weighing-scale), [../workflows.md](../workflows.md#w5--add-a-weighed-item).
