# POS v3 — Screens and Overlays

This folder documents each POS v3 screen, overlay and popover in detail. POS is a single 1366 × 768 counter screen; every "page" below is either the base billing screen or an overlay driven by component state (there are no URL routes). The table lists every screen with its exact label, the state that shows it, and its stacking order.

| Screen / overlay | Exact label in design | Shown when (internal state key) | Layer (z-index) | Doc |
|---|---|---|---|---|
| Sign-in | "Sign in to a counter" | `sess` is null | 40 (full window) | [sign-in-to-a-counter.md](sign-in-to-a-counter.md) |
| Billing screen | "Billing" (back-button label) | signed in | base | [billing.md](billing.md) |
| Payment panel | "Payment" | `pay` set | 5 (product area) | [payment.md](payment.md) |
| Sale complete | "₹X received" | `ok` set | 6 (product area) | [sale-complete.md](sale-complete.md) |
| Bill history (view + edit mode) | "Bill history" / "Edit bill" | `hist` true (`ed` set = edit mode) | 15 (below top bar) | [bill-history.md](bill-history.md) |
| Weight entry modal | "From scale" / "Type weight" | `kp` set | 20–21 | [weight-entry.md](weight-entry.md) |
| Cashier menu popover | "Sign out · switch cashier" | `menu` true | 24–25 | [cashier-menu.md](cashier-menu.md) |
| Counter devices popover | "Counter devices" | `dev` true | 24–25 | [counter-devices.md](counter-devices.md) |
| Customer mobile modal | "Customer mobile" / "Send bill on WhatsApp" | `cm` set | 26–27 | [customer-mobile.md](customer-mobile.md) |
| Toast | (message text) | `toast` set, 2.6 s | 30 | [../functionality.md](../functionality.md#129-toast) |

Source: `pos-v3.html` template L30–246, logic L250–252 (state), L602–662 (bindings).

## Screen states covered

| Screen | States documented |
|---|---|
| Sign-in | initial, after sign-out, after forced sign-out (2 messages), ready, error (5 messages), takeover note, success |
| Billing | empty cart, lines without/with customer, no search results, price flash, low stock, OUT, printing |
| Payment | Cash short / enough, UPI, Cash + UPI |
| Sale complete | auto-advance, held, printing/printed, sending/sent, waiting for number, skipped (unreachable) |
| Bill history | list, empty, selected, voided, edited with log; edit: no change, refund, collect, void, no money change, PIN needed, approved, wrong PIN, conflict |
| Weight entry | scale empty/settling/steady, typed, grams hint, stock warning, errors |
| Customer mobile | empty, typing, matches, known, new (name field), error, 4 modes |
| Cashier menu | open |
| Counter devices | scale demo/USB/off, printing, error toasts |

## Navigation

See the screen navigation map in [../diagrams/pos-diagrams.md](../diagrams/pos-diagrams.md#1-screen-navigation-map) and per-user paths in [../user-flows.md](../user-flows.md).
