# Page: Billing screen

The billing screen is the POS home: a top bar with counter, search and device status; a product area with category tabs and a 5-column tile grid on the left; and the cart ("bill") panel on the right with customer, lines, "Round off", "TOTAL", "Clear" and "Pay". All other POS screens open on top of it. The design calls it "Billing" (the back button in "Bill history" reads "Billing").

Source: template L30–41 (top bar), L43–51 (tabs and tiles), L94–113 (cart), L243 (toast); logic `tap()` L347–351, `addLine()` L330–337, `total()` L329, `filtered()` L450–455, `key()` L442–448, `renderVals()` L602–662, labels L462, L542–543, L561–565; store helpers S225–258.

## Page summary

| Item | Detail |
|---|---|
| Page Name | Billing (no visible title; referred to as "Billing" on the Bill history back button, T119) |
| Purpose | Build the current bill quickly from tiles, search and weighing; attach the customer; start payment |
| Route | Unspecified. Default view when signed in and no overlay is open **[Confirmed]** |
| Layout | 1366 × 768 canvas, rows 56 px top bar + body; body = product panel (flexible) + cart panel 430 px, 8 px gaps, rounded white cards on a light green-grey background **[Confirmed]** T30–43, T94 |

## Sections
1. **Top bar** (T32–41): logo · counter/cashier button · search · spacer · "Bill history" · scale chip · printer chip · next bill number.
2. **Category tabs** (T45–47): "Favourites" + 7 categories, horizontally scrollable.
3. **Product tile grid** (T48–51): 5 columns, scrolls vertically.
4. **Cart header** (T95): customer button, line count.
5. **Cart lines** (T96–103): empty state or line list.
6. **Cart footer** (T104–112): "Items N", "Disc ₹0 F9", "Round off", "TOTAL", "Clear", Pay.

The payment panel and sale-complete overlay open **inside the product panel area** (the cart stays visible) — see [payment.md](payment.md), [sale-complete.md](sale-complete.md).

## Components

### Top bar
| Component | Content / behaviour | Source |
|---|---|---|
| Logo | Veggie Point monogram | T33 |
| Counter/cashier button | "Counter 1" + "POS-01" + chevron; second line "Ramesh · cashier · CSH-001". Opens [cashier menu](cashier-menu.md) | T34, L462 |
| Search | Placeholder "Search product… (aloo, paneer)", "F2" badge | T35 |
| "Bill history" | Pill with receipt icon and "F6"; dark when open. Opens [Bill history](bill-history.md) | T37, L468–469 |
| Scale chip | Dot + scale icon + "Scale ready" / "Scale · USB" / "Scale off" / live "0.865 kg"; green on, red off. Opens [Counter devices](counter-devices.md) | T38, L542–543 |
| Printer chip | Printer icon + "Ready" / "Printing" (paper animation). Opens [Counter devices](counter-devices.md) | T39, L642 |
| Next bill number | "VP-C-2627-000213" (monospace) | T40, L642 |

### Product area
| Component | Content / behaviour | Source |
|---|---|---|
| Category tab | "Favourites" (yellow dot), "Vegetables", "Leafy", "Fruits", "Dairy", "Staples", "Oil & Ghee", "Snacks"; selected = dark | T46, L608 |
| Product tile | Name; Devanagari name; price "₹40" + " / kg"; stock label right-aligned; yellow favourite dot; red diagonal "OUT" ribbon | T49, L610–615 |
| No-match message | "No product matches “xyz”." | T50 |

### Cart
| Component | Content / behaviour | Source |
|---|---|---|
| Customer button | Amber "Customer mobile · required" / green "Asha Patil · 98333 44556" + "F4" | T95, L562–563 |
| Line count | "0 lines", "1 line", "3 lines" | T95, L644 |
| Empty state | Receipt icon + "Tap a product, or press **F2** to search." | T97 |
| Cart line | Full name "Potato (Aloo)", rate "₹30 / kg", qty "1.250 kg" / "250 g" / "2 pc", amount "₹37.50"; selected = green left bar + red × "Remove line" | T98–102, L616 |
| Items / Disc | "Items 3" · "Disc ₹0 F9" (button) | T105 |
| Round off | "+₹0.40" / "−₹0.25" | T106, L645 |
| TOTAL | Large "₹248" | T107 |
| "Clear" | Secondary button with "Esc" | T109 |
| Pay | "Pay ₹248 F12" or "Add mobile · Pay ₹248 F12"; grey and disabled when empty | T110, L564 |
| Toast | Dark pill at top centre, 2.6 s | T243, L328 |

## Actions
| Element | Behaviour | Source |
|---|---|---|
| Counter/cashier button | Toggle cashier menu | L463 |
| Search input | Filter tiles as you type; Enter adds first result; Esc clears | L448, L446 |
| "Bill history" / F6 | Toggle Bill history (cancels any edit) | L469, L423 |
| Scale chip / printer chip | Toggle Counter devices | L544 |
| Category tab | Show category; clears search | L608 |
| Tile (counted unit) | Add 1 (merge with existing line), tick sound | L350, L330–336 |
| Tile (kg/g unit) | Open [weight entry](weight-entry.md) | L349 |
| Tile "OUT" | Disabled | L613 |
| Cart line | Select | L616 |
| × on selected line / Delete | Remove line | L616, L447 |
| Customer button / F4 | Open [Customer mobile](customer-mobile.md) (mode `bill`, pre-filled) | L565, L444 |
| "Disc ₹0" | Toast "Next build" | L647 |
| F9 / F8 | Toast "Discount: next build" / "Hold bill: next build" | L445 |
| "Clear" / Esc (search empty) | Empty the cart (customer kept) | L646, L446 |
| Pay / F12 | No customer → Customer mobile (mode `pay`); else open [Payment](payment.md) | L294 |

## Inputs
| Input | Accepted values |
|---|---|
| Search text | Any text; matched case-insensitively as substring of `name + ' ' + hi` |

## Filters
- Category tab: `cat === tab`; "Favourites": `fav === true` **[Confirmed]** L453–454.
- Search overrides the tab and searches all categories **[Confirmed]** L452.

## Search
- **Scope**: all products; fields English `name` and Hinglish `hi` (e.g. "aloo" → Potato, "paneer" → Paneer 200 g). Devanagari `dev` is not searched **[Confirmed]** L452.
- **Behaviour**: live filter; Enter in the box adds the first result (counted → +1, weighed → weight modal) and blurs the box; Esc clears **[Confirmed]** L446–448.

## States
| State | Behaviour |
|---|---|
| Empty cart | Empty-state text; Pay grey/disabled; TOTAL ₹0 |
| Cart with lines, no customer | Amber customer button; Pay "Add mobile · Pay ₹X" |
| Cart with customer | Green customer button; Pay "Pay ₹X" |
| No search results | "No product matches “xyz”." |
| Price just changed (≤ 2.5 s) | Tile flashes yellow for 1 s |
| Low stock (tracked ≤ 2) | Stock label amber |
| Out (untracked & unavailable) | "OUT" ribbon, 50 % opacity, disabled |
| Printing | Printer chip "Printing" with animation |
| Loading | Not shown in design (renders base frame until the store is ready, L606) |
| Error | Not shown in design |
| Offline | Not shown in design (`offlineTop` always `'0'`, L640) |

## Validation
- Pay disabled when the cart is empty; F12 ignored when empty **[Confirmed]** T110, L443.
- Customer required before payment (routes to Customer mobile) **[Confirmed]** L294.
- No other validation on this screen.

## Business Rules
- **Line creation**: counted products merge into one line (+1 per tap); weighed products (unit kg or g) always create a new line **[Confirmed]** L333.
- **Line price** = product price when the line is created; not updated by later price changes **[Confirmed]** L335.
- **Line amount** = round2(price × qty), or the typed ₹ amount for "₹ amount" lines **[Confirmed]** L616.
- **Totals**: sub-total = Σ line amounts; TOTAL = round(sub-total) to the rupee; "Round off" = TOTAL − sub-total **[Confirmed]** L329, S228.
- **Stock label**: tracked only; "Stock 0" if ≤ 0; amber if ≤ 2 **[Confirmed]** L614.
- **OUT**: only `!track && !avail` (e.g. Drumstick) **[Confirmed]** L611.
- **Unit labels**: kg and g products priced "/ kg"; piece "pc"; packet "pkt"; bunch; dozen **[Confirmed]** S7.
- **Quantity display**: weighed < 1 kg as grams ("250 g"), otherwise 3 decimals ("1.250 kg"); counted "2 pc" **[Confirmed]** S253.
- **Next bill number** is a preview of the shared counter **[Confirmed]** L642.
- No discounts, taxes or line notes **[Confirmed]**.

## Dependencies
- Products, `priceAt`, `counters.cnt` (store); session terminal/cashier.
- Child screens: [weight-entry.md](weight-entry.md), [customer-mobile.md](customer-mobile.md), [payment.md](payment.md), [sale-complete.md](sale-complete.md), [bill-history.md](bill-history.md), [cashier-menu.md](cashier-menu.md), [counter-devices.md](counter-devices.md).
- Keyboard map: [../functionality.md](../functionality.md#part-2--keyboard-map).
