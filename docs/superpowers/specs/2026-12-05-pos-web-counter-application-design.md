# POS Frontend: the counter application (design)

**Date:** 2026-12-05
**Branch:** `feat/pos-web/counter-application`, from `main` at `f428cf9` (POS Backend, Admin Backend and Admin Frontend merged; CI green)
**Status:** approved by the user ("do what is the best", 2026-12-05). Commits are authored by the user's git identity.

## Sources of truth (in this order)

1. Root `CLAUDE.md` and `code/apps/pos-web/CLAUDE.md`.
2. Spec 05 (`docs/SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md`): the implementation authority. This document does not repeat it; it fixes the order of work and the decisions spec 05 leaves to the builder.
3. Spec 06 and `@vp/pos-contracts` (19 endpoints, all built and tested: `code/apps/pos-api/README.md`).
4. Product docs `docs/pos/**`, `docs/admin-pos-integration.md`.
5. Visual: `ui-refrence/POS v3.dc.html` and `Veggie Point Design System.dc.html`, through `@vp/ui-tokens`.

Where these are silent or disagree: stop and report. Do not invent copy, endpoints or fields.

## Intent

The shop cannot make a bill until the counter app exists. Build the whole of spec 05 (pairing, sign-in, billing, weight entry, customer mobile, payment, sale complete, printing, bill history with edits, cashier menu, counter devices), so that a paired counter PC in Chrome bills real customers against the merged POS Backend.

## Goals

- Every workflow W0–W13 of 05 §A.3, built against the real `pos-api`. Exact copy, as specified, from the v3 design.
- Money and quantities only through `@vp/domain`. The printed bill and everything shown after a sale come from the server's response (05 Must never implement).
- A sale is never billed twice and never shown as done before the server confirms it: one `txn` per payment-panel opening, reused on every retry, plus `GET /sales/{txn}` when the outcome is unknown (05 §B.7.5).
- Hardware behind adapters (ADR-009): the Web Serial scale with typed weights as fallback; browser printing through the OS driver. Neither depends on a vendor or model.
- Tests per 05 §E.8; `typecheck`, `lint`, `test`, `build`, `check:bundle` and `lint:deps` green; each milestone checked in a real browser against the real `pos-api`.

## Non-goals (decided by the docs, not by this design)

- **Offline billing, a sale queue, an IndexedDB catalogue or provisional bill numbers.** ADR-007: v1 needs the network. The POS keeps the cart through an outage behind the "Can't reach the server" blocking state (05 §C.12) and retries safely with the same `txn`. Only the app shell is cached.
- Discounts, GST lines, card payments, udhaar at the counter, hold bill (05 Must never implement; OD-07, OD-14, OD-32).
- Barcode lookup: not designed. Search Enter adds only the first match and blurs the box, so a scanner wedge cannot add twice (05 §E.3).
- WhatsApp (ADR-010). Admin features (pairing-code generation, counters, cashiers).

## Approaches considered

1. **Milestones by layer** (all API code, then all screens). Rejected: nothing can be checked end to end until the end.
2. **Milestones by cashier journey, shared packages split into their own PRs at the end.** Chosen. Each milestone ends with something a cashier can do on a real backend. Shared-package changes are made in separate commits and moved to their own branches before review (08 §4, the same split as the Admin Frontend's `ui-tokens` PR).
3. **One milestone per screen.** Rejected: payment, sale complete and printing only make sense together.

## Milestones (one plan each, written when the milestone starts)

| # | Milestone | Spec 05 | Shared package work |
|---|---|---|---|
| M1 | Foundation, pairing, sign-in: API client, auth router, stores, boot, fixed canvas, connectivity overlay, SSE, heartbeat, update pill, keyboard core, toasts, sounds; pairing; sign-in; forced sign-out; billing top bar with cashier menu and sign-out | B.1–B.15, C.0–C.2, C.9, C.11–C.13 | `@vp/domain` display helpers (Z-5); `@vp/ui-tokens` POS density and one-off tokens (Z-6) |
| M2 | Billing: catalogue (ETag), tabs, tiles, Hinglish search, cart, weight entry with typed weights and the demo scale, customer mobile | C.3–C.5, D.1, D.3 | — |
| M3 | Payment, sale complete, receipt and printing | C.6, C.7, D.4–D.7 | `@vp/receipt` (owned by POS FE; Admin FE reviews) |
| M4 | Bill history, reprint, edit/refund/void with approval PIN | C.8 | — |
| M5 | Counter devices, Web Serial scale, test print; Playwright journeys; hardening and docs | C.10, D.2, E.4, E.8.4 | — |

## Decisions (mine, at the user's request)

- **Dependencies.** Add the packages that ADR-008 and 05 §E.10 already approve for the POS: `zustand`, `workbox-window`, `@testing-library/user-event`, and later `@playwright/test` with `@axe-core/playwright` (M5). They go into the pnpm catalog. Not added without the tech lead: a QR encoder and `@tanstack/react-virtual`.
- **UPI QR until a QR library is approved.** `UpiQr` renders through a small `QrRenderer` interface. Until the library is approved, the only implementation shows the payload text and the amount, with no fake QR image. Swapping in the approved encoder touches one file.
- **Bill history without the virtualiser** (PF-OQ-14): paged with "Load more" (`useInfiniteQuery`, 50 per page) until `@tanstack/react-virtual` is approved.
- **`@vp/domain` helpers.** Spec 05 B.13.3 expects `formatSignedInr`, `formatQty` (POS rule), `unitLabel`, `formatMobile` and `fullName` in `@vp/domain` (Z-5, accepted). They are missing, so they are added there test-first in their own commit, not re-implemented in `pos-web`.
- **Local test counters.** Admin cannot create counters yet (#69 is unbuilt). Local checks add a terminal with SQL in the scratch database (as the pos-api README says), create cashiers through the real Admin "Add employee" endpoint, and get a pairing code from the real `createPairingCode`. That last step also proves F-12 (pairing-code hash compatibility).
- **E2E demo data.** No demo seed exists (14 §8 has only `required`). Playwright (M5) seeds its own counter, cashier and products through SQL and the Admin API in a setup step, kept under `apps/pos-web/test/e2e`.

## Dependencies on others (not blocking the build)

| Item | Owner | Effect |
|---|---|---|
| Admin #68–#80 (counters, cashiers, unpair) and the Admin Cashiers & POS page | Admin Backend developer, then Admin FE | A real shop cannot create a counter or show a pairing code until then; development uses SQL |
| QR encoder approval (OD-15) | Tech lead | UPI shows payload text instead of a QR image until then |
| `@tanstack/react-virtual` approval | Tech lead | Bill history pages instead of virtualising |
| CI wiring for E2E and `build:test` (Z-7) | Tech lead | Playwright runs locally until CI runs it |
| F-07, F-12, ADR-016 | POS Backend, tech lead | None for this app |

## What is left to the builder

Everything spec 05 specifies, as specified. Anything spec 05 does not cover goes back to the user before it is built.
