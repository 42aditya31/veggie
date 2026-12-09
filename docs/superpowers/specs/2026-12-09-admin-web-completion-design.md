# Admin web: completing the back office (design)

> Spec authority: `docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md`, with the endpoints in `@vp/admin-contracts`. Product copy: `docs/admin/pages/`. Visual truth: `ui-refrence/Admin v3.dc.html`.

**Goal:** Every Admin screen works against the real admin-api. Five screens are built, two built screens are completed, and two engineering defects are fixed. What already works is kept as it is.

## Audit (9 December 2026, branch `feat/admin-web/complete-admin-screens` from `main` b11e547)

| What | Finding |
| --- | --- |
| `main` | b11e547 (#15 merged after #14). All 3 CI checks green; no open PRs. |
| Admin backend | The readiness table lists every screen as built. The 31 new contracts are registered in `adminContracts` (60 → 91), and each has a route and integration tests. |
| Admin web | `apps/admin-web`, React 19 + React Router (lazy routes in `src/app/routes.tsx`), TanStack Query, CSS Modules with `@vp/ui-tokens`, MSW in dev and tests. Feature folders: auth, shell, dashboard, prices, products, stock, employees, expenses, staff, settings. |
| Screens built (10) | Sign-in and shell, live updates (bell), Dashboard (attention only), Prices & stock, Products, Stock & wastage, Employees & salary, Expenses & advances, Staff & roles (no staff cards), Settings |
| Screens missing (5) | Cashiers & POS (`/terminals`), Invoices, Payments & day close, Customers, Reports: all still `PagePlaceholder` |
| Screens incomplete (2) | Dashboard (#4, #6–#8 sections), Staff & roles (#82 cards with Reset PIN and Deactivate) |
| Reusable pieces | `shared/ui`: Avatar, Button, ChipGroup, ConfirmDialog, DateField, Drawer, Modal, Notice, PinBoxes, PinOnceDialog, SearchPill, SegmentedControl, Select, Spinner, StatCard, States (Empty, Error, Locked, Skeleton), StatusChip, StickySaveBar, TextField, Toast, Toggle, StackedBarChart. `shared/api`: `apiRequest`, `useIdempotencyKey`, `useSseStatus`, the SSE invalidation map (already refreshes terminals, cashiers, bills, payments, day close, reports, customers, staff overview). `shared/lib`: `formatAgo`, `formatClock`, `parseInrInput`. Feature exports: `useActivityQuery`, `useEmployeesQuery`, `useMeQuery`, `useSettingsQuery`. |
| Permissions | Pages read `me.permissions.includes('<key>')` (#3); the server enforces, the page only hides what the role cannot do. |
| Errors | The mutation cache toasts only network and server faults. Every other code must be handled by the screen (listed in `meta.handledCodes`). |
| Animation defect | Reproduced in the production build: module CSS named the shared keyframes bare (`vpPage`), CSS Modules renamed them (`_vpPage_upttw_316`), and no page, toast, drawer, dialog, spinner or PIN-shake animation played. **Fixed** (d349ea3): `global(vpPage)`, with a guard test. All 11 animation names in the built CSS now resolve. |
| `lint:deps` defect | Reproduced: the admin-web cruise had no `--ts-config`, so `@/` imports never resolved and a deep import into another feature passed. **Fixed** (af93fde): its own cruise with its tsconfig; the probe is now rejected; 5 cruises have no violations. |
| Flaky test | `test/session.int.test.tsx` "returns to the deep link…" failed once under full-suite load, then passed alone 3 times and in the next full run. Untouched; watched. |
| Light-grey contrast | An axe "serious" contrast finding on `--ink-4` small text was seen on the POS. The Admin screens will be scanned in the real-browser checks; the token is not changed without the owner's decision. |

## Contract facts that change the spec

- **#79 enable a cashier gives a new PIN** (`EnableCashierResponse { cashier, pin? }`, AB-OQ-19 decided 2026-12-06 in the contract). Spec 03 C.15 still says "Toggle on → toast '{short} enabled'; 409 CASHIER_PIN_CONFLICT → …". The page follows the contract: toggling on shows the PIN-once dialog "New PIN for {short}" (the reset dialog's confirmed title). The conflict toast is not built, since that code no longer exists. Spec 03 and 04 need the backend developer's documentation follow-up.

## Order (each phase test-first, then checked against the real backend, then committed)

0. The two defects above, done first so that new CSS follows the fixed pattern.
1. **Cashiers & POS**: Live terminals and Cashiers tabs, every terminal and cashier action, Pair device, Edit and Add terminal, Create cashier.
2. **Invoices**, plus the Cashiers & POS "Billing history" tab, which uses the same bill list (#31), table and edit-log line.
3. Payments & day close (including reopen #38).
4. Customers (including receive payment #30).
5. Reports.
6. Dashboard sections.
7. Staff cards.
8. Final regression, accessibility and production build checks; docs; PR.

## Decisions taken while designing (each with its cost if wrong)

1. **Billing history moves to phase 2.** It is the Invoices bill list filtered to today, so it is built once with Invoices. Until then the Cashiers & POS page has its first two tabs. Cost: one tab arrives a phase later.
2. **"Device paired" is seen through the terminal list, not a new SSE listener.** The SSE map already refreshes `['terminals']` on `terminal_device.paired`. The open Pair dialog watches its terminal's `paired` flip to true. Cost: none visible; the refetch takes a moment.
3. **No virtualisation library.** `@tanstack/react-virtual` is not approved, so long lists use the server's cursor pages with "load more on scroll", as the POS Bill history does.
4. **No new chart or QR library.** Charts reuse `StackedBarChart` or simple SVG made from tokens.
5. **Playwright is not added.** It is approved in the spec but waits for the tech lead's `chore(deps)` PR. Real-backend checks use a scratch `playwright-core`, as for the POS.
