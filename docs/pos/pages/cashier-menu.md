# Page: Cashier menu (popover)

The cashier menu is a small popover under the counter/cashier button at the top-left of the billing screen. It shows who is signed in on which counter since when, two personal figures ("My bills today", "My sales"), and the only sign-out control in POS: "Sign out · switch cashier".

Source: template L168–175; logic `signOut()` L293, bindings L462–467; store `posSignOut()` S386.

## Page summary

| Item | Detail |
|---|---|
| Page Name | No title; identified by its button "Sign out · switch cashier" |
| Purpose | Show the current session and personal totals; end the session |
| Route | Unspecified. Shown when `menu` is true and signed in (`menuOpen`) **[Confirmed]** L463 |
| Layout | 300 px card at top 60 px / left 64 px (z-index 25) over a transparent click-catcher (z-index 24) **[Confirmed]** T169–170 |

## Sections and Components
| Component | Content | Source |
|---|---|---|
| Name line | "Ramesh Yadav · CSH-001" | T171, L465 |
| Sub-line | "Counter 1 (POS-01) · Main counter · entrance · since 7:15 AM" ("since" only when the terminal has a sign-in time) | T171, L465 |
| Stat "My bills today" | Count, e.g. "5" | T172, L466 |
| Stat "My sales" | Sum, e.g. "₹1,286" | T172, L466 |
| Button | "Sign out · switch cashier" (red text) | T173 |

## Actions
| Element | Behaviour | Source |
|---|---|---|
| Counter/cashier button | Toggle popover | L463 |
| Click outside | Close | T169 |
| "Sign out · switch cashier" | Clear session, cart, payment, Bill history, edit; store `posSignOut(term)`; open sign-in with the same counter selected | L293 |

## Inputs / Filters / Search
None.

## States
| State | Behaviour |
|---|---|
| Open | As above |
| Not signed in | Never shown |
| Loading / error / empty | Not shown in design |

## Validation
None; sign-out has no confirmation even with items in the cart **[Confirmed]**.

## Business Rules
- "My bills today" / "My sales" = count and total of bills whose `cashier` is the signed-in cashier and `status` ≠ "Voided". **No date filter** is applied despite the label **[Confirmed]** L464 (sample: Ramesh → 5 bills, ₹1,286).
- Sign-out writes Terminal `cashier = null`, `since = null` and event "Ramesh signed out of Counter 1"; `online` is not changed **[Confirmed]** S386.
- The attached customer is not cleared by sign-out **[Confirmed]** L293 (see [../open-questions.md](../open-questions.md) B6).

## Dependencies
- Session terminal and cashier, `bills[]`.
- Related: [sign-in-to-a-counter.md](sign-in-to-a-counter.md), [../workflows.md](../workflows.md#w2--sign-out--switch-cashier).
