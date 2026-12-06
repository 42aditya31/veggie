# POS Frontend M1: foundation, pairing and sign-in (plan)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (chosen: native, the user said "do what is the best"). Steps use checkbox (`- [ ]`) syntax.

**Goal:** A counter browser pairs with a real counter, a cashier signs in with their PIN, sees the billing top bar with the cashier menu, signs out, and is sent back to sign-in when the back office ends the session or the server becomes unreachable.

**Architecture:** One fixed 1366 × 768 canvas, with no URL router. A typed screen and overlay state machine lives in Zustand (`ui`, `session` stores). Server state stays in TanStack Query. One `request(descriptor, input)` client typed by `@vp/pos-contracts`. A fetch-based SSE reader and a 20 s heartbeat feed one auth router.

**Tech stack:** React 19, Vite 8, TypeScript strict, TanStack Query 5, Zustand, Zod 4, MSW 2, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-05-pos-web-counter-application-design.md`, which defers to `docs/SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md`.

## Global constraints

- No `any`, `!`, unchecked `as` or `@ts-ignore`. Zod at every trust boundary (11 §2).
- Tokens only in CSS; no hex in component CSS (11 §4). Exact copy from 05 §C and the product docs.
- Money and quantity maths and formatting only through `@vp/domain` (05 §B.13.3).
- No `localStorage` except `vp.pos.prefs.v1` (05 §B.5.6). Never store PINs, pairing codes or mobiles.
- Features import each other only through `index.ts`. No imports of `@vp/admin-contracts`, `@vp/database` or `@vp/server-core`.
- Shared-package changes (`@vp/domain`, `@vp/ui-tokens`, the pnpm catalog) go in their own commits, so they can become their own PRs (08 §4).
- Commits: the repo identity, Conventional Commits, no Claude attribution. Hooks run (Node 24 PATH prefix).

## Review focus

1. A request that fails with `NETWORK` on a user action must show the blocking state and keep everything. It must never clear the cart or the screen. Test: auth-router and connectivity tests.
2. `session.ended` for an **older** session id must be ignored. Test: sse-invalidation.
3. A credential request (pairing, sign-in) must never be retried automatically. Test: retry predicates.
4. Double Enter on sign-in must send one request. Test: the sign-in component ignores Enter while submitting.
5. `DEVICE_NOT_PAIRED` from SSE before the stream opens must route to pairing and stop SSE and heartbeat. Test: sse-client.

---

### Task 1: `@vp/domain` POS display helpers (own commit, `feat(domain)`)

**Files:** `code/packages/domain/src/{money.ts,quantity.ts,mobile.ts,labels.ts,index.ts}`, tests `code/packages/domain/test/{money,quantity,mobile,labels}.test.ts`.

**Produces:**
- `formatSignedInr(paise, options?)`: sign first, `+` or `−` (U+2212), then `formatInr(abs, options)`. "+₹0.40", "−₹0.25", "+₹0.00" with `{ decimals: 2 }`. Source: POS v3 L645, billing.md "Round off".
- `unitLabel(unit)`: kg and g → "kg", piece → "pc", bunch → "bunch", dozen → "dozen", packet → "pkt" (pos/data-model.md S7).
- `formatQty(unit, qtyMilli)`: kg and g below 1000 → "250 g", else "1.250 kg" (integer string building, no floats); counted → "2 pc", "3 pkt" (S253).
- `formatMobile(digits)`: "+91 98333 44556".
- `fullName(name, nameHi)`: "Potato (Aloo)", or the name alone when `nameHi` is null or empty.
- [ ] Write the failing tests (RED), with the values above plus the edge cases: 0, 999 / 1000 milli, a negative signed value, an empty `nameHi`.
- [ ] Implement, GREEN; `pnpm --filter @vp/domain test typecheck lint`. Expected: all pass, 100 % line coverage of the new code.
- [ ] Commit `feat(domain): pos display helpers for money, quantity, units, mobile and names`.

**Ruling to record:** 07 §4 writes a delta as "− ₹60" with a space. The confirmed POS design (L645) prints "−₹0.25" with no space, so the POS form is the one built. Admin has no caller yet.

### Task 2: `@vp/ui-tokens` POS density and one-off tokens (own commit, `feat(ui-tokens)`)

**Files:** `code/packages/ui-tokens/src/{tokens.css,tokens.ts}`, and the existing sync test.

- `[data-density="pos"]` overrides from 07 §4 and 05 §C.0:
  - `--dur-fast: 100ms`, `--dur-base: 120ms`, `--ease-standard: linear`, `--ease-decelerate: linear`;
  - control heights `--control-56/64/72/96`.
- One-off colours: `--edit-changed: #fffdf5`, `--empty-icon: #c2ccc6`, `--on-primary-muted: #cde8d7`.
- [ ] The sync test fails first (CSS and TS out of step), then passes. `pnpm --filter @vp/ui-tokens test typecheck lint`.
- [ ] Commit `feat(ui-tokens): pos density overrides and one-off colours`.

### Task 3: Dependencies (own commit, `build(deps)`)

- Catalog entries: `zustand`, `workbox-window`, `@testing-library/user-event` (latest stable). pos-web gets `@vp/pos-contracts`, `@vp/api-core`, `@vp/domain` and `zustand` in `dependencies`, `@testing-library/user-event` in dev.
- `pnpm install --ignore-scripts`. pnpm regenerates the lockfile; it is never hand-edited.
- [ ] Commit `build(deps): add zustand, workbox-window and user-event for pos-web (ADR-008)`.

### Task 4: API layer (`src/shared/api/`)

**Files:** `api-error.ts`, `client.ts`, `retry.ts`, `idempotency.ts`, `auth-router.ts`, with tests.

**Produces:**
- `class ApiError(status, code, message, requestId, details)`.
- `request<D>(d, input): Promise<ResponseOf<D>>` per 05 §B.7.1. The contract prefix `/api/pos/v1` is swapped for `env.VITE_API_BASE`. Headers `X-Request-Id` and `X-VP-Client: pos-web@${APP_VERSION}`; `credentials: 'same-origin'`. 204 → undefined; 304 → `{ notModified: true }`. Zod parse of 2xx; a parse failure is `BAD_RESPONSE`. Non-JSON errors are `INTERNAL` "Something went wrong. Try again." Timeouts per class; `ABORTED` on caller abort. Auth codes go to `authRouter`.
- `isRetryableRead(err)`, `isRetryableCommand(err)`, `CREDENTIAL` never retried (05 §B.7.4).
- `authRouter`: a registry with `setHandlers({ unpaired, ended, unauthenticated })`, so the API layer does not import features.
- [ ] Tests first (MSW): the URL prefix swap; headers; body validation; 401 `SESSION_ENDED` routes `ended(reason)`; a Zod failure becomes `BAD_RESPONSE`; an HTML 502 becomes `INTERNAL`; a timeout becomes `TIMEOUT`; the retry predicates per class.

### Task 5: Stores and preferences

**Files:** `features/shell/stores/ui-store.ts`, `features/sign-in/stores/session-store.ts`, `shared/lib/prefs.ts`, with tests.

- The full `UiState` types of 05 §B.4.2, with the M1 actions: `toPairing`, `toSignIn`, `toBilling`, `togglePopover`, `closePopover`, `showConnectivity`, `hideConnectivity`, `setProbing`, `toast` (2600 ms), `setUpdateAvailable`, `setUpdateRequired`. The invariants I1, I4 and I6 are tested.
- The session store of 05 §B.5.1. `ended(message)` and `unpaired(notice)` call the ui store.
- Prefs: Zod-parsed, with defaults on garbage.

### Task 6: Shell services

**Files:** `features/shell/` `components/{Canvas,ScreenHost,BlockingHost,ConnectivityOverlay,ToastHost,UpdatePill}.tsx`, `hooks/use-fit-scale.ts`, `connectivity/connectivity.ts`, `sounds/sound.ts`, `keyboard/{keymap.ts,use-global-keys.ts}`; `app/{boot.ts,version.ts,pwa.ts,query-client.ts}`; `shared/ui/{Button,Spinner,Notice}.tsx`.

- Canvas and fit scale per 05 §B.12 (scale never above 1).
- Connectivity per 05 §C.12: probe `GET /meta` now, then every 3 s for 30 s, then every 10 s. On recovery, invalidate all queries and run one heartbeat. Copy from C.16.
- Keymap: a pure resolver, built in M1 for priority 0 (connectivity Enter), 1 (pairing Enter), 4 (sign-in digits, Backspace, Enter) and the popover Esc. Later milestones add rows.
- Boot per 05 §B.4.4: `GET /meta`, then `GET /device`, then `GET /session`, with the booting screen (spinner after 400 ms).
- `compareVersions`; the update pill per 05 §B.14 (M1: the sign-in and pairing behaviour; the cart-disabled rule waits until the cart exists).
- Sounds per 05 §C.11 (tick, chime, bop), muted by the pref.

### Task 7: Live updates

**Files:** `features/shell/sse/{sse-parser.ts,sse-client.ts,sse-invalidation.ts}`, `features/shell/heartbeat/use-heartbeat.ts`, with tests.

- The parser follows the HTML spec fields (`id`, `event`, `data`, comments). The client follows 05 §B.8.2: the 45 s watchdog; backoff 1, 2, 4, 8, then 15 s with ±20 % jitter; reconnect on `online` and `visibilitychange`; `Last-Event-ID`; `401 DEVICE_NOT_PAIRED` goes to the auth router.
- The invalidation map is a typed record over every POS allowlisted type (05 §B.8.4), keyed on `@vp/api-core` `EVENT_PAYLOADS`. `session.ended` is acted on only when the `sessionId` matches. `resync.required` invalidates all.
- Heartbeat every 20 s with `appVersion`. `minClientVersion` feeds the update pill. A `session.state === 'ended'` body goes to the auth router. Two consecutive failures show the connectivity state.

### Task 8: Pairing (`features/pairing/`)

05 §C.1, with copy from C.16. The 64 px code field shows `XXXX-XXXX`. Client check with `PairingCode` from the contracts. `POST /device/pairing`, then the toast "Paired with {name}", refetch `GET /device`, start SSE and the heartbeat, and go to sign-in. Server messages are shown verbatim. Tests: invalid code (no request), 422 message, success path, network failure (connectivity, code kept).

### Task 9: Sign-in (`features/sign-in/`)

05 §C.2 and C.13. Counter and cashier cards, PIN dots and keypad, takeover note, the four client checks in order, server messages verbatim, PIN cleared plus shake plus `bop` on failure. Success: `setQueryData(sessionKeys.current)`, chime, the toast "{short} signed in on {Counter}", billing. Message pill from `screen.notice`. Tests: each client check, the takeover note, the read-only other counters, 422 `WRONG_PIN`, the locked counter, the empty cashiers state, Enter ignored while submitting.

### Task 10: Billing top bar and cashier menu (`features/shell` `TopBar`, `features/cashier-menu/`)

05 §C.3.1 (M1 subset): monogram tile, counter button with "{cashier.shortName}" label, next-bill number from `GET /session/summary`, update pill. The product area shows nothing until M2.

Cashier menu per 05 §C.9: name line, sub-line with the start time in Asia/Kolkata, the two stats (refetched on open, "—" while loading or on error), and "Sign out · switch cashier". Sign-out resets locally first, then sends `DELETE /session` with one retry. Tests: stats; sign-out goes to sign-in before the request resolves.

### Task 11: MSW handlers and dev mock

`src/mocks/handlers/{device,session,meta,events}.ts` from `@vp/pos-contracts/fixtures` (contract-valid). `dev:mock` boots to billing.

### Task 12: Verification

- `pnpm --filter @vp/pos-web test typecheck lint build check:bundle`; `pnpm lint:deps`; `pnpm format:check`; the domain and ui-tokens suites.
- Real backend, scratch only: embedded PostgreSQL, then migrate, seed, `create-owner`, then a terminal by SQL and a cashier through the Admin `addEmployee` API. Then a pairing code through the Admin `createPairingCode`, pos-api on 4002, pos-web on 5174.
- Playwright (scratch) runs: pair, sign in (wrong PIN, then the right one), cashier menu, sign out. Then the Admin `deactivate`/lock path where an endpoint exists, otherwise end the session with an SQL lock (`staff.terminals.locked`) and see the pill. Then stop pos-api and see "Can't reach the server", restart it, and watch it recover.
- Commit per task group: `feat(pos-web): …`.

---

## Rulings made during M1

Each line: what was decided, why, and the cost if it is wrong.

1. **Signed amounts follow the POS design** ("−₹0.25", no space) instead of 07 §4's "− ₹60". The design is the visual truth, and Admin has no caller yet. If wrong: one format string in `@vp/domain`.
2. **Query keys and the `GET /device`, `/session` and `/session/summary` hooks live in `shared/api`**, not in a feature. Several features read them, and keeping them in shared stops one feature from importing another's internals. If wrong: a move of two files.
3. **The billing screen composition (`BillingScreen`, `ScreenHost`) lives in `app/`**, not in `features/shell`. Shell would otherwise import cashier-menu, which imports shell (a cycle). If wrong: a move.
4. **Sign-in refetches `GET /session` rather than writing it from the `POST /session` answer** (05 §C.2.4 says `setQueryData`). The sign-in answer has no `edit` policy, so it cannot fill that cache entry. Cost: one extra GET per sign-in.
5. **`updateRequired` reloads by itself only when a new bundle is waiting** (`updateAvailable`). 05 §B.14 reloads as soon as the canvas is idle, but with no new bundle deployed that loops forever. The amber pill still lets the cashier reload by hand. If wrong: one condition in `use-update-watch.ts`.
6. **MSW `minClientVersion` is `0.0.0`** (pos-api's default) instead of the fixture's `2026.12.1`. The fixture value would make `dev:mock` demand an update. If wrong: a mock-only value.
7. **The cashier menu focuses its card, not the sign-out button**, when it opens. With the button focused, a stray Enter would sign the cashier out. 05 §B.11.3 asks for focus on "the primary control", and here that control is destructive.
8. **The PIN keypad keys use radius 10 (`--r-sm`), as 05 §C.0 says.** The v3 file uses 12 px, which is not a token.
9. **The SSE client is admin-web's reviewed fetch-based reader**, copied (apps may not import each other) and changed to 05 §B.8.2: backoff 1/2/4/8/15 s ±20 %, reset only after 60 s open, `reconnectNow()` on `online` and when the tab is visible, and `X-VP-Client`. If both apps keep it, it could become a shared package later.

## M1 verification (2026-12-05)

- pos-web: 119 tests; typecheck, lint and Prettier clean; build OK; `check:bundle` 159.2 KB gzip (budget 250); `lint:deps` clean. `@vp/domain` 56 tests; `@vp/ui-tokens` 209 tests.
- Real backend (scratch, embedded PostgreSQL). The counter was added by SQL; the cashier through the real Admin `addEmployee` and `pin-reset`; the pairing code through the real `createPairingCode`.
  1. A wrong code shows the server message.
  2. Pairing works, and the toast reads "Paired with Counter 1". This proves F-12.
  3. A wrong PIN shows the server message.
  4. Sign-in works: the top bar reads "Counter 1 · POS-01 · Ramesh · cashier · CSH-001", and the next bill is "VP-C-2627-000001".
  5. The menu shows the start time and "0" / "₹0".
  6. Sign out works, and signing in again works.
  7. A lock by SQL shows "Counter locked from the back office" at once (the trigger fires, then the ender, then SSE `session.ended`).
  8. With pos-api stopped, "Can't reach the server" appears after 23 s (two failed heartbeats).
  9. After pos-api restarts, the overlay goes away by itself within 13 s, still on billing.
