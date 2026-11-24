# Page: "Sign in to a counter"

The sign-in screen binds a cashier to a counter before any billing. It covers the whole POS window whenever there is no valid session — on first load, after "Sign out · switch cashier", and after a forced sign-out from the back office. The cashier picks a counter, picks their name and types a 4-digit PIN.

Source: template L177–194; logic `initSession()` L264–270, `onStore()` L271–278, `lgPress()` L279, `signIn()` L280–292, login bindings L471–482, keyboard L415; store `posSignIn()` S385, sample cashiers/terminals S104–114.

## Page summary

| Item | Detail |
|---|---|
| Page Name | "Sign in to a counter" |
| Purpose | Authenticate a cashier with a PIN and attach them to a terminal so bills and edits are logged to their ID ("Each cashier bills under their own ID. Bills and edits are logged to it.") **[Confirmed]** |
| Route | Unspecified. Shown when screen state `sess` is null (`loginOpen = !sess`) **[Confirmed]** L472 |
| Layout | Full-window overlay (z-index 40) with a soft green radial background; centred white card 960 px wide, two columns: left "1 · Counter", right "2 · Cashier" and "3 · PIN"; header row across both **[Confirmed]** T178–180 |

## Sections
1. **Header** — logo, title "Sign in to a counter", sub-title "Each cashier bills under their own ID. Bills and edits are logged to it.", optional message pill on the right (`lgMsg`).
2. **1 · Counter** — one card per terminal; optional takeover note below.
3. **2 · Cashier** — 2-column grid of active cashiers.
4. **3 · PIN** — hint text, 4 PIN dots with error text, 12-key pad, sign-in button.

## Components
| Component | Content | Source |
|---|---|---|
| Message pill | "Counter locked from the back office" or "You were signed out from the back office" (amber) | T180, L275 |
| Counter card | Name "Counter 1", id "POS-01", location "Main counter · entrance", status dot + text "Free" / "In use · Ramesh" / "Locked" | T182, L473 |
| Takeover note | "Signing in here ends Pooja’s session on Counter 2." with alert icon | T183, L474–475 |
| Cashier card | Initials avatar (green = Manager, amber = Cashier), short name "Ramesh", "CSH-001 · Cashier" | T186, L476 |
| PIN hint | "Demo PIN for Ramesh: 1111" (prototype) or "Pick your name first" | T187, L477 |
| PIN dots | 4 dots, filled per digit; row shakes on error | T188, L478–479 |
| Error text | Red, right of the dots | T188 |
| PIN pad | 1 2 3 4 5 6 / 7 8 9 C 0 ⌫ (6 columns) | T189, L480 |
| Sign-in button | "Sign in as Ramesh on Counter 1 Enter" (dark when ready, grey otherwise) or "Sign in" | T190, L482 |

## Actions
| Element | Behaviour |
|---|---|
| Counter card | Selects terminal, clears error. Disabled when locked. |
| Cashier card | Selects cashier, clears PIN and error. |
| Keys 0–9 | Append digit (max 4). Physical digits work too. |
| "C" | Clears PIN (on-screen only). |
| ⌫ | Deletes last digit (also Backspace). |
| Sign-in button / Enter | Runs `signIn()` — never disabled; validates on press. |

## Inputs
| Input | Accepted values |
|---|---|
| Counter | Any terminal not locked |
| Cashier | Any cashier with `active: true` |
| PIN | Digits 0–9, exactly 4 |

## Filters
Only active cashiers are listed **[Confirmed]** L476. All terminals are listed (locked ones disabled).

## Search
None.

## States
| State | Behaviour |
|---|---|
| Initial (no saved session) | First terminal with no cashier and not locked is pre-selected; if none, the first terminal. No cashier selected. **[Confirmed]** L269 |
| After manual sign-out | Same terminal pre-selected, no message **[Confirmed]** L293 |
| After forced sign-out | Same terminal pre-selected, message pill shown **[Confirmed]** L275 |
| Ready | Button dark green when counter, cashier and 4 digits set |
| Error | Red text, PIN cleared, dots shake, error sound |
| Success | Screen closes; toast "Ramesh signed in on Counter 1"; chime |
| Loading | Not shown in design |
| Empty (no terminals / no active cashiers) | Not shown in design |

## Validation
Checked in this order on sign-in **[Confirmed]** L283–287:

| Condition | Message |
|---|---|
| No terminal selected / not found | "Pick a counter" |
| Terminal locked | "This counter is locked by the owner" |
| No cashier selected | "Pick your name" |
| PIN shorter than 4 | "Enter your 4-digit PIN" |
| PIN ≠ cashier PIN | "Wrong PIN. Try again." |

## Business Rules
- One cashier per terminal and one terminal per cashier: `posSignIn` clears this cashier from any other terminal and replaces whoever was on the chosen terminal **[Confirmed]** S385.
- Successful sign-in empties the cart and closes history/edit **[Confirmed]** L290.
- Session survives a page reload on the same tab while the terminal still lists this cashier and is not locked (`sessionStorage` `vp-pos-v3-session`, prototype) **[Confirmed]** L266–268.
- Any later store change that invalidates the session (lock, deactivation, reassignment, another sign-in) returns to this screen (forced sign-out) **[Confirmed]** L271–276.
- No PIN attempt limit **[Confirmed absent]**.
- In the prototype's `embedded` mode the screen is skipped and POS-01 opens with its current cashier (or CSH-001) — prototype behaviour **[Confirmed]** L265.

## Dependencies
- Terminals and Cashiers (Admin-owned) — see [../data-model.md](../data-model.md#terminal-terminals).
- Store `posSignIn(term, csh)` → Terminal `cashier`, `since`, `online`; Activity Event.
- Related: [cashier-menu.md](cashier-menu.md) (sign-out), [../roles-permissions.md](../roles-permissions.md), [../workflows.md](../workflows.md#w1--open-a-counter-sign-in).
