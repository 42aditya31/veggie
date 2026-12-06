# POS frontend: when the network goes away

**The counter does not bill offline.** That is a v1 decision ([ADR-007](../../../../docs/SPEC_TECHNICAL/decisions/README.md)): no sales are queued, nothing is kept in IndexedDB, and no bill number is made up on the counter. Every bill number and total comes from pos-api. What the app does instead is keep the cashier's work safe on screen and pick up exactly where it stopped.

## What is cached and what is not

| Cached by the service worker                                                                   | Never cached                                                                           |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| The app itself: HTML, JavaScript, CSS, fonts, icons. So the app still opens without a network. | Anything under `/api/`: prices, stock, bills, sessions. Reads always go to the server. |

The service worker (`vite-plugin-pwa`) has no runtime caching rules, and `/api/` is excluded from its navigation fallback. A new version installs only when the cashier accepts the update prompt.

The only thing the app saves in the browser is the per-counter preferences: scale on or off, sounds on or off (`src/shared/lib/prefs.ts`).

## When the server cannot be reached

The "Can't reach the server" overlay ([`ConnectivityOverlay`](../src/features/shell/components/ConnectivityOverlay.tsx)) covers the screen:

> **Can't reach the server**
> Check the shop internet. This bill is kept on the screen.
> Last tried 2:45 PM · **Try again** (Enter)

| Topic                   | Rule                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| What raises it          | A cashier action that gets no answer after its retries, two heartbeats in a row with no answer, or no answer at start-up                   |
| What it keeps           | Everything: the screen, the cart, the customer, an open payment panel with its `txn`, an open Bill history edit                            |
| How it checks           | `GET /meta` every 3 s for the first 30 s, then every 10 s. "Try again" or Enter checks at once.                                            |
| When the server answers | The overlay goes away, every query is refreshed, live updates restart and a heartbeat runs. At start-up, the start-up sequence runs again. |
| What it never does      | Re-send a sale or an edit by itself. The cashier presses Complete or Save again.                                                           |

## A sale when the network fails

The rule is one sale, one `txn`, one bill (spec 05 §B.7.5):

1. "Complete" sends the sale up to 3 times with the **same** `txn`. If the server saved it but the answer was lost, a repeat answers with the original bill.
2. If there is still no answer, the panel keeps the same `txn` and the overlay appears.
3. After recovery, pressing Complete again sends the same `txn`. If the panel was closed in between, the next payment first asks `GET /sales/{txn}` whether that sale was saved, and shows its bill if it was.

Checked against the real backend on 6 December 2026: pos-api was stopped with the payment panel open, and Complete was pressed during the outage and again after recovery. The result was 4 requests, 1 `txn` and exactly one bill.

## Edits and reprints when the network fails

- An edit sends one `Idempotency-Key` per Save press and the bill's `expectRev`. A retry of the same press reuses the key, so it cannot apply twice. If the bill changed meanwhile, the server answers 409 and the app shows the latest bill.
- A reprint also uses one key per press, so a retry is recorded once.

## For the shop

The counter needs a working connection to bill. Spec 12 §9 recommends a wired connection with a phone hotspot as the fallback.
