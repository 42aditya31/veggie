# Admin web Phase 8: final checks, README and handover (plan and record)

> Design: `docs/superpowers/specs/2026-12-09-admin-web-completion-design.md`. Spec: 03 §C.18, §E.

**Goal:** Before the branch goes for review:

- one regression, accessibility and production-build pass over the whole back office, as the Owner and as the Manager;
- fix what that pass finds in this branch's code;
- write the app's README;
- list what is still open, and for whom.

## Tasks (as done)

1. **Code review of the branch** (self-review, by grep and by reading).
   - Searched for hex values in CSS, `console.`, `localStorage` / `sessionStorage`, hard-coded URLs, `any`, `!` and unchecked `as`.
   - One unchecked cast found and fixed: the day-close reason options are now built from `DifferenceReason.options`.
2. **Pairing dialog bug, test first.**
   - The bug: the "{counter} paired" toast and the 2 s auto-close ran in one effect that depended on `onClose`. The Cashiers & POS page passes a new `onClose` on every render (its counter list refreshes and its clock ticks), so the toast could repeat and the timer restart, and the dialog could stay open.
   - The test (`PairDeviceDialog.test.tsx`) re-renders the dialog from its parent during the 2 s.
     - A first version re-rendered only once and passed against the old code, so it did not prove anything.
     - It was changed to re-render again at 1 s and then failed against the old code: `onClose` was called 0 times.
   - The fix: the latest `onClose` is kept in a ref (updated in an effect, as the React lint rule requires), and a ref makes the toast show once. The test passes.
3. **Browser walk.**
   - Every sidebar page, the three Cashiers & POS tabs and the three report pages: 18 URLs, as the Owner and as the Manager, against the real admin-api in Chrome at 1440 × 900.
   - Checked on each: console and page errors, sideways scrolling, the number of `h1`s, axe, and a screenshot.
4. **README:** `code/apps/admin-web/README.md`, written in the same shape as the pos-web README. It covers what is built, running, mock mode, environment variables, commands, code layout, end-to-end status and troubleshooting.

## Rulings

1. **The 429s in the walk are expected, not a defect.** `GET /events/stream` allows 10 connections a minute per user (04 §E.8, `SSE_CONNECT_RATE_LIMIT_PER_MINUTE`). The walk reloads the whole page every 2 s, so each reload opens a new stream. Moving between pages inside the app keeps one stream open, and the client retries with backoff (1 s, 2 s, 5 s, 10 s, 30 s). The README's troubleshooting table says so.
2. **The axe findings left are all outside this branch's screens,** and none of them is changed here:
   - **Shell logo, on every page.**
     - "Point" in `--accent` (#F2B600) on white is 1.83 : 1.
     - The logo link's name "Veggie Point — Dashboard" does not include its visible text.
     - The logo is the brand mark from `@vp/ui-tokens`.
   - **Prices & stock:** the "last cost" column uses `--ink-3` (2.97 : 1). This is the same light-grey decision already open for the POS.
   - **Invoices:** the DUPLICATE watermark in `@vp/receipt` is faint on purpose and `aria-hidden`.
   - **Products and Stock & wastage:** an empty "Open" column header (`empty-table-header`, minor). Built before this branch.

## Verification (2026-12-09)

- **Automated:**
  - admin-web 558 tests in 59 files, including the new pairing-dialog test (watched failing first);
  - typecheck and lint clean;
  - production build OK;
  - `check:bundle` 195.4 KB of 200 KB gzip, no WhatsApp or mock code in `dist/`;
  - `lint:deps` no violations (131 modules);
  - `pnpm verify` against the local Postgres (all packages, all four apps): every package and admin-web, admin-api (539, 1 skipped) passed. Three tests in apps this branch does not touch failed while every suite ran at once:
    - pos-web `BillingScreen.test.tsx`: "shows the counter, the cashier line and the next-bill preview" (element not found in time) and "signs out at once, then tells the server (W2)";
    - pos-api `concurrency.int.test.ts` CC-3: the losing edit answered 422 instead of 409.
  - Re-run on their own straight after, both suites passed: pos-web 323 of 323, pos-api 181 of 181. The branch changes no file under `apps/pos-web`, `apps/pos-api` or `packages/` (`git diff --stat b11e547..HEAD` is empty there).
- **Browser walk** (18 URLs × 2 roles):
  - every page renders its own title as the only `h1`;
  - no sideways scrolling at 1440 px (`scrollWidth − clientWidth = 0` on all 36);
  - no console or page errors other than the `/events/stream` 429s explained above;
  - axe: no findings from this branch's screens (Ruling 2 lists the rest).
- **Manager:**
  - every page opens;
  - Reports → Wastage shows the lock in the "Wastage · 7 days" and "Today" cards, the chart and the Cost column; top item and reason stay visible (AB-OQ-12).

## Still open (for the PR description)

| Item                                                                                                                                | Who                       |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Spec 03 C.12 still says the Manager sees wastage at cost; AB-OQ-12 now hides it (the page follows AB-OQ-12)                         | Spec owner                |
| Spec 03 C.15 enable-cashier toast and `CASHIER_PIN_CONFLICT`; the contract (#79, AB-OQ-19) now returns a PIN                        | Spec owner / backend      |
| `@vp/ui-tokens` has no pencil or "more" (⋯) icon; the pages use stand-ins with the spec's accessible names                          | Design system             |
| Shell logo contrast and the logo link's name (Ruling 2)                                                                             | Design system             |
| The `--ink-3` light grey below 4.5 : 1 (Prices "last cost", and the POS)                                                            | Design                    |
| `@playwright/test`, `@axe-core/playwright`, `@tanstack/react-virtual` and a QR encoder are approved but not in the catalog          | Tech lead (`chore(deps)`) |
| No demo seed for end-to-end runs                                                                                                    | Backend                   |
| The dashboard number count-up is not built                                                                                          | Frontend (later)          |
| admin-api `session.int` test failed once under load and passed on re-run (not touched here)                                         | Backend                   |
| pos-web `BillingScreen` (2 tests) and pos-api CC-3 failed under the full parallel `pnpm verify` and passed alone (not touched here) | POS frontend / backend    |
| The final review of this branch was a self-review; no independent reviewer has read it yet                                          | Reviewer                  |
