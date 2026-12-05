# Admin web: sign-in, session and app shell. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Real sign-in against admin-api, a session gate, and the Admin app shell (sidebar, top bar, user menu) on a filled-in `@vp/ui-tokens`.

**Architecture:**

- **PR 1** fills in `@vp/ui-tokens`: the scales, keyframes, fonts, icons and the Logo, copied from the design files.
- **PR 2** builds admin-web on top of it:
  - a typed `apiRequest` over the `@vp/admin-contracts` descriptors;
  - a TanStack Query session (`['auth','me']`) with a global 401/403 policy;
  - the `/login` page;
  - `RequireAuth` around an `AppShell` that holds 13 lazy placeholder routes.

**Tech Stack:** React 19, React Router 8 data router, TanStack Query 5, Zod 4, CSS Modules, Vitest + Testing Library + MSW. Node 24.22.1 and pnpm 10.34.9.

**Spec:** `docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md` (B.1–B.14, C.1–C.4, D.3–D.4, E.6) and the design doc `docs/superpowers/specs/2026-12-04-admin-web-auth-shell-design.md`.

## Global Constraints

- **No commits.** Each task ends at a checkpoint that lists its files for PR 1 (`code/packages/ui-tokens/**`) or PR 2 (`code/apps/admin-web/**`).
- **Never stage:** `docs/SPEC_TECHNICAL/PR_REVIEWS/`, `docs/superpowers/`.
- Run every command from `code/` with `PATH` set to Node 24.22.1 and pnpm 10.34.9. Install with `pnpm install --frozen-lockfile --ignore-scripts`, or with `pnpm install --ignore-scripts` when a task changes a `package.json`.
- **TypeScript strict:** no `any`, no `!`, no unchecked `as`, no `@ts-ignore`. Wire types only from `@vp/admin-contracts` / `@vp/api-core`.
- **CSS:** tokens only (`var(--…)`); no hex. Use px only for the design's sizes (03 B.6, C.1).
- **Features import each other only through `index.ts`.** Inside a feature, use relative imports, because ESLint bans `@/features/*/*`.
- **Exact copy.** These strings only, character for character:

| Where | Copy |
|---|---|
| Sign-in heading and sub | "Sign in to the back office" · "Owner and manager accounts only." |
| Field labels | "Mobile number" · "PIN" |
| Button | "Sign in" |
| Footer | "Forgot PIN? Ask the owner to reset it." |
| Mobile placeholder | "98200 00000" |
| Validation | "Enter a 10-digit mobile number." · "Enter your 6-digit PIN." |
| 429 | "Too many tries. Wait a minute and try again." |
| 423 second line | "Try again after {h:mm AM}" |
| Network / 5xx | "Something went wrong. Try again." · "No connection. Check the internet and try again." |
| Notices | "Your session ended. Sign in again." · "You signed out." |
| 403 | "You don't have access to this." |
| User menu | "Sign out" |
| Sidebar overline | "Menu" |
| Search pill | "Search bills, products, customers" · "Ctrl K" · title "Search comes in a later version" |
| Error page | "Something went wrong on this page." · "Reload" · "Go to Dashboard" |
| New deploy | "A new version is available." |

- **No new third-party dependency.** The allowed changes:
  - admin-web gains `@vp/admin-contracts`, `@vp/api-core` and `@vp/domain` (`workspace:*`);
  - ui-tokens gains `react` (peer and dev) and `@types/react`, `@testing-library/react`, `jsdom` (dev, `catalog:`).

## Review Focus

1. **A mobile number typed with "+91", spaces or dashes**, or pasted as "+91 98200 12345", signs in. The contract normalises it to its last 10 digits. Test in Task 9.
2. **PIN paste** of "12 34 56", "1234567" or "abc123": only digits are kept, capped at 6. Typing past 6 does nothing. Test in Task 8 (PinBoxes).
3. **`returnTo` open redirect:** `//evil.com`, `/\evil.com`, `https://evil.com` and `javascript:` all fall back to `/dashboard`. Test in Task 9 (`safeReturnTo`).
4. **Double submit:** pressing Enter or clicking twice while a login is pending sends exactly one request. Test in Task 9.
5. **A 423 `until` already in the past, or a `Retry-After` of 0:** the button stays enabled and is not disabled forever. Test in Task 9.

---

## PR 1: `@vp/ui-tokens`

### Task 1: Scales, keyframes and reduced motion

**Files:**
- Modify: `code/packages/ui-tokens/src/tokens.css`, `src/tokens.ts`, `src/index.ts`
- Test: `code/packages/ui-tokens/test/tokens.test.ts`

**Interfaces:** Produces these CSS variables:
- `--z-sticky:5`, `--z-dropdown:30`, `--z-drawer-scrim:40`, `--z-drawer:41`, `--z-modal-scrim:50`, `--z-modal:51`, `--z-toast:60`, `--z-lightbox:80`, `--z-login:90`
- `--dur-instant:80ms`, `--dur-fast:150ms`, `--dur-base:220ms`, `--dur-medium:280ms`, `--dur-slow:600ms`
- `--ease-standard:cubic-bezier(.2,0,0,1)`, `--ease-decelerate:cubic-bezier(.05,.7,.1,1)`, `--ease-accelerate:cubic-bezier(.3,0,.8,.15)`
- `--r-pill:999px`, `--r-xl:24px`, `--r-lg:20px`, `--r-md:14px`, `--r-sm:10px`, `--r-xs:6px`
- `--space-1…10` = 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px
- `--shadow-dialog:0 8px 24px rgba(15,61,48,.12)`, `--shadow-drawer:0 8px 24px rgba(15,61,48,.10)`, `--shadow-toast:0 8px 24px rgba(15,61,48,.18)`, `--shadow-login:0 8px 24px rgba(15,61,48,.08)`
- `--control-32` … `--control-52`

It also produces the global keyframes copied verbatim from Admin v3: `vpFade`, `vpPage`, `vpDrawer`, `vpDialog`, `vpToast`, `vpSlideDown`, `vpSpin`, `vpDraw`, `vpFill`, `vpSway`, `vpRise`, `vpWipe`, `vpShine`, `vpPop`. Plus `vpShakeA`/`vpShakeB`, translateX ±6px over 300ms; copy them if they are present in Admin v3, otherwise take the 03 B.14 PinBoxes "shake" from the POS v3 keyframes of the same name.

The TS mirror objects: `zIndex`, `durations`, `easings`, `radii`, `space`, `shadows` in `tokens.ts`.

- [ ] **Step 1:** Extend `tokens.test.ts`. Each new TS mirror object must appear in the CSS as `--<group>-<key>: <value>;`, using a `toCssVar` per group. Add a test that `@media (prefers-reduced-motion: reduce)` exists and sets `animation-duration: 1ms` and `transition-duration: 120ms` on `*` (03 C.1).
- [ ] **Step 2:** `pnpm --filter @vp/ui-tokens test`. Expected: FAIL (missing exports and vars).
- [ ] **Step 3:** Add the vars, the keyframes, the reduced-motion block and the TS mirrors. Update the header comment: only the POS density overrides remain open.
- [ ] **Step 4:** `pnpm --filter @vp/ui-tokens test typecheck lint`. Expected: PASS.
- [ ] **Checkpoint (PR 1):** `tokens.css`, `tokens.ts`, `index.ts`, `test/tokens.test.ts`.

### Task 2: Self-hosted fonts

**Files:**
- Create: `code/packages/ui-tokens/src/fonts.css`, `src/fonts/*.woff2`, `src/fonts/OFL-*.txt`
- Modify: `package.json` (`exports["./fonts.css"]`)
- Test: `test/fonts.test.ts`

**Interfaces:** Produces the `@vp/ui-tokens/fonts.css` import, with these families:
- `Plus Jakarta Sans` 500–800
- `Inter` 400–700
- `JetBrains Mono` 500
- `Noto Sans Devanagari` 400–500
- `Caveat` 700

Each family has a `latin` subset, and Devanagari adds a `devanagari` subset with `unicode-range`. All use `font-display: swap`.

- [ ] **Step 1: Test.** Parse every `url(./fonts/…)` in `fonts.css`; each file exists; every `@font-face` has `font-display: swap`; each family above appears; no `http` URL is present.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Get the files.**
  - In the scratchpad: `npm pack @fontsource-variable/inter @fontsource-variable/plus-jakarta-sans @fontsource/jetbrains-mono @fontsource-variable/noto-sans-devanagari @fontsource/caveat`.
  - Copy the variable `wght` WOFF2 files (latin, devanagari) and the static `jetbrains-mono-latin-500`, `caveat-latin-700`, plus each package's `LICENSE` (OFL).
  - Write `fonts.css` with `font-weight` ranges for the variable files.
- [ ] **Step 4:** `pnpm --filter @vp/ui-tokens test`. Expected: PASS.
- [ ] **Checkpoint (PR 1):** `fonts.css`, `fonts/*`, `package.json`, `test/fonts.test.ts`.

### Task 3: Icons

**Files:**
- Create: `code/packages/ui-tokens/src/icons/paths.ts` (generated: `Record<IconName, string>`, the SVG inner markup verbatim from `ui-refrence/vp-store-v2.js` `api.icons`) and `src/icons/index.tsx`
- Create: `code/packages/ui-tokens/scripts/extract-icons.mjs` (reads the design file path given as an argument and writes `paths.ts`)
- Modify: `package.json` (`exports["./icons"]`, `peerDependencies.react`, devDependencies `react`, `react-dom`, `@types/react`, `@testing-library/react`, `jsdom`, all `catalog:`), `tsconfig.json` (`jsx: react-jsx`, `lib` DOM, `include` `src`/`test`/`scripts`), and a `vitest.config.ts` with `environment: 'jsdom'` for `*.test.tsx`
- Test: `test/icons.test.tsx`

**Interfaces:** Produces `import { Icon, type IconName, iconNames } from '@vp/ui-tokens/icons'`.
- Signature: `function Icon(props: { name: IconName; title?: string; className?: string }): JSX.Element`.
- It renders `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">`.
- With no `title` it sets `aria-hidden="true"`; with `title` it sets `role="img"` and `aria-label`.
- `IconName` covers all 67 design names, including `search`, `bell`, `lock`, `info`, `alert`, `xCircle`, `checkCircle`, `dashboard`, `tag`, `packet`, `crate`, `users`, `receipt`, `cash`, `chart`, `wallet`, `ledger`, `monitor`, `user`, `sliders`, `refresh`, `chevronRight`, `download`.
- The markup is set with `dangerouslySetInnerHTML` from the constant `paths` only. It is build-time data, never input.

- [ ] **Step 1: Test.**
  - Every `iconNames` entry renders an `svg` with stroke width 1.75;
  - `title` gives `role="img"` with the name;
  - `iconNames.length === 67`;
  - `paths.dashboard` equals the design string. Assert one known path with a literal copied from `vp-store-v2.js`.
- [ ] **Step 2:** `pnpm install --ignore-scripts`, then `pnpm --filter @vp/ui-tokens test`. Expected: FAIL.
- [ ] **Step 3:** Write the script, then run `node packages/ui-tokens/scripts/extract-icons.mjs ../../ui-refrence/vp-store-v2.js`. Write `index.tsx`.
- [ ] **Step 4:** `pnpm --filter @vp/ui-tokens test typecheck lint`. Expected: PASS.
- [ ] **Checkpoint (PR 1):** the icons files, the script, `package.json`, `tsconfig.json`, `vitest.config.ts`, the test, and the lockfile importer lines for ui-tokens.

### Task 4: Logo

**Files:**
- Create: `code/packages/ui-tokens/src/logo/Logo.tsx`, `src/logo/logo.css` (plain CSS with `vp-logo-*` class names, imported by `Logo.tsx`; the package's `sideEffects` already covers `*.css`), `src/logo/index.ts`
- Modify: `tokens.css`. Add `--logo-reversed-v:#FFFFFF`, `--logo-reversed-ld:#8CC9A6`, `--logo-reversed-ll:#CDE8D7`, `--logo-mono:#000000` if they are missing, plus their TS mirrors.
- Modify: `package.json` (`exports["./logo"]`)
- Test: `test/logo.test.tsx`

**Interfaces:**
- Produces `import { Logo } from '@vp/ui-tokens/logo'` with signature `Logo(props: { size?: number /* 64 */; variant?: 'auto'|'color'|'reversed'|'mono' /* 'auto' */; tagline?: boolean /* true */; mark?: 'wordmark'|'monogram'; play?: boolean; label?: string /* 'Veggie Point' */ })`.
- The root is `role="img"` with `aria-label={label}`; the inner glyphs are `aria-hidden`.
- The structure and animation timings are a verbatim port of `ui-refrence/Logo.dc.html` `renderVals`:
  - wordmark: "V" with leaves, then "eggıe", then "Point" with dots, then ™, then an optional tagline "Fresh Everyday…" in Caveat;
  - monogram: "V" with leaves.
- Under `prefers-reduced-motion: reduce` the animations do not run, through a CSS media rule.

- [ ] **Step 1: Test.**
  - Wordmark: `getByRole('img', {name: 'Veggie Point'})`; text contains "Point"; tagline "Fresh Everyday…" present by default and absent with `tagline={false}`.
  - Monogram: no "Point" text.
  - `play={false}`: no element has an inline `animation` other than `none`.
  - `size={36}` sets `font-size: 36px` on the root.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm --filter @vp/ui-tokens test typecheck lint`, then `pnpm lint:deps`. Expected: PASS.
- [ ] **Checkpoint (PR 1):** the Logo files, the `tokens.*` additions, `package.json`, the test. Update the ui-tokens `README.md` "Public API" row to list `fonts.css`, `icons`, `logo` and the scales.

---

## PR 2: admin-web

### Task 5: Wiring (dependencies, global styles, env)

**Files:**
- Modify: `code/apps/admin-web/package.json`. Add the dependencies `@vp/admin-contracts`, `@vp/api-core`, `@vp/domain`, each `workspace:*`.
- Modify: `src/main.tsx`. Import `@vp/ui-tokens/fonts.css` before `tokens.css`. The root id stays `root` (the existing index.html).
- Modify: `src/styles/global.css`. Add `body{min-width:1024px}` (03 C.3), `.vp-thin` scrollbar (thin, `--line-strong` thumb), and `font-feature-settings` for `.tnum`.
- Modify: `tsconfig.json`. No change unless typecheck needs one.
- Test: the existing `test/app.test.tsx` keeps passing.

- [ ] **Step 1:** `pnpm install --ignore-scripts`, then `pnpm --filter @vp/admin-web typecheck test`. Expected: PASS (the baseline: 4 tests).
- [ ] **Checkpoint (PR 2):** `package.json`, `main.tsx`, `global.css`, and the lockfile importer lines for admin-web.

### Task 6: API client

**Files:**
- Create: `code/apps/admin-web/src/shared/api/{api-error.ts, client.ts, retry.ts, index.ts}`
- Test: `src/shared/api/client.test.ts`, `src/shared/api/retry.test.ts`

**Interfaces (produces):**
- `class ApiError extends Error { status: number; code: string; requestId: string | null; details: Record<string, unknown> | undefined; retryAfterSeconds: number | null }`
- `isApiError(e: unknown): e is ApiError`
- Client codes: `'NETWORK' | 'INTERNAL' | 'CONTRACT_MISMATCH'`.
- `apiRequest<D extends EndpointContract>(d: D, opts?: { params?: Record<string,string|number>; query?: Record<string, string|number|boolean|readonly string[]|undefined>; body?: unknown; idempotencyKey?: string; ifMatch?: number; signal?: AbortSignal }): Promise<ResponseOf<D>>`.
  - `ResponseOf<D>` = `z.output` of the descriptor's 2xx response schema; `204` gives `undefined`.
  - The URL is `env.VITE_API_BASE` + the descriptor path **without** the `ADMIN_API_PREFIX`. Descriptors carry the full `/api/admin/v1/...` path, so use `d.path` as-is. Assert in a test that the URL is `/api/admin/v1/auth/me`.
- `isRetryable(failureCount: number, error: unknown): boolean`. True only for `NETWORK`, or `status >= 500`, and when `failureCount < 2`.
- `retryDelay(attempt: number): number`. Returns 500, then 1500 plus 0–250 jitter.

- [ ] **Step 1: Write the client tests (MSW).** The 03 E.6.1 cases:
  - `X-Request-Id` on every request, a UUID;
  - `X-VP-Client` equals `env.VITE_RELEASE` (`admin-web@dev`) only on `POST`/`PUT`/`PATCH`/`DELETE`;
  - `Idempotency-Key` passthrough;
  - `If-Match` sent as `"7"` for `ifMatch: 7`;
  - `credentials: 'same-origin'` (spy on `fetch`);
  - JSON body with `Content-Type: application/json`;
  - a 401 envelope becomes `ApiError{status 401, code 'UNAUTHENTICATED', message}`;
  - an HTML 502 body becomes `ApiError{code 'INTERNAL', message 'Something went wrong. Try again.'}`;
  - `fetch` rejecting becomes `ApiError{code 'NETWORK', message 'No connection. Check the internet and try again.'}`;
  - `AbortController.abort()` rejects with `DOMException` named `AbortError`, not an `ApiError`;
  - a 200 body failing the schema becomes `code 'CONTRACT_MISMATCH'`;
  - a 429 with `Retry-After: 30` gives `retryAfterSeconds 30`;
  - a 204 resolves `undefined`.
- [ ] **Step 2: Write the retry tests.**
  - `isRetryable` is true for `NETWORK` and 500/503 at counts 0 and 1, and false at count 2;
  - false for 400, 401, 403, 404, 409, 412, 422, 423, 429;
  - false for non-`ApiError`.
- [ ] **Step 3:** `pnpm --filter @vp/admin-web test`. Expected: FAIL.
- [ ] **Step 4:** Implement. `CONTRACT_MISMATCH` calls `Sentry.captureMessage` with tags `route` and `requestId`, no body.
- [ ] **Step 5:** Run. Expected: PASS.
- [ ] **Checkpoint (PR 2):** the `shared/api/*` files.

### Task 7: Query client policy, toasts and the session-ended signal

**Files:**
- Create: `src/shared/ui/Toast/{ToastProvider.tsx, useToast.ts, Toast.module.css}`, `src/shared/api/session-events.ts`
- Modify: `src/app/query-client.ts`, `src/app/providers.tsx`
- Test: `src/app/query-client.test.ts`, `src/shared/ui/Toast/Toast.test.tsx`

**Interfaces (produces):**
- `sessionEvents`: `{ emitUnauthenticated(): void; emitForbidden(): void; subscribe(l: (e: 'unauthenticated' | 'forbidden') => void): () => void }`.
- `createQueryClient(): QueryClient` with the 03 B.8.1 defaults: `retry: isRetryable`, `retryDelay`, `placeholderData: keepPreviousData`, and the `QueryCache`/`MutationCache` `onError` hooks.
  - A query or mutation whose `meta.handledCodes` includes the error code is skipped.
  - The `['auth','me']` query is skipped, so `RequireAuth` owns it.
  - `UNAUTHENTICATED` calls `emitUnauthenticated()`.
  - `FORBIDDEN` calls `emitForbidden()` and invalidates `['auth','me']`.
  - Mutation `INTERNAL`/5xx/`CONTRACT_MISMATCH` emits a toast request through `toastBus.show({ tone: 'error', text: 'Something went wrong. Try again.', detail: 'Ref ' + requestId.slice(0, 8) })`. For `NETWORK` the text is "No connection. Check the internet and try again.".
- `toastBus` (in `Toast/useToast.ts`): `{ show(t: { text: string; tone?: 'success'|'info'|'error'|'lock'; detail?: string }): void }`. `useToast()` returns `toastBus.show`.
- `ToastProvider` renders one toast at a time:
  - bottom-right 24px, 48px tall, `--r-md`, `--toast`/`--on-toast`, `--shadow-toast`, `vpToast` with `--dur-base`;
  - icon `checkCircle`/`info`/`xCircle`/`lock`;
  - auto-hides after 2500 ms, or 6000 ms for `error`;
  - pauses on hover or focus;
  - region `aria-live="polite"`; error toasts are `role="alert"`.

- [ ] **Step 1: Tests.**
  - A query rejecting with a 401 `ApiError` calls the `unauthenticated` listener once; the `['auth','me']` query does not.
  - A 403 calls `forbidden` and invalidates `me`.
  - `meta.handledCodes: ['INVALID_CREDENTIALS']` suppresses.
  - A mutation 500 shows a toast with "Something went wrong. Try again." and "Ref 0b9f6c1e".
  - Toast: a new toast replaces the old; auto-hide at 2500 ms (fake timers); an error stays until 6000 ms; `role="alert"` for error.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `providers.tsx` wraps `QueryClientProvider` and `ToastProvider`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Checkpoint (PR 2):** the files above.

### Task 8: Form and identity primitives

**Files:**
- Create: `src/shared/ui/{Button,TextField,PinBoxes,Notice,Spinner,Avatar}/<Name>.tsx` + `.module.css` + `.test.tsx`, `src/shared/ui/index.ts`

**Interfaces (produces):**
- `Button`: `{ variant?: 'primary'|'secondary'|'ghost'; size?: 32|40|44|48|52; loading?: boolean; fullWidth?: boolean; icon?: IconName } & ButtonHTMLAttributes`.
  - `loading` keeps the width, shows `Spinner` and sets `aria-busy`.
  - The `:active` state scales to .97 over `--dur-instant`.
  - Disabled uses the `--ink-4` fill.
- `TextField`: `forwardRef<HTMLInputElement, { label: string; affix?: string; error?: boolean; describedBy?: string } & InputHTMLAttributes>`.
  - 44 px tall, `--r-md`, `--surface-2`, 1.5 px transparent border; `--danger` border when `error`.
  - The label renders above the input in `500 12px/1.35` `--ink-3`.
- `PinBoxes`: `forwardRef<HTMLInputElement, { label: string; length: number; value: string; onChange(v: string): void; error?: boolean; shakeKey?: number; autoComplete?: string }>`.
  - One real `<input inputMode="numeric" autoComplete>` holds the value; it is visually hidden over the boxes. `aria-label` is the label.
  - It renders `length` boxes, 48×52, `--r-md`, `--surface-2`, a filled 10 px dot.
  - The value is filtered to digits and sliced to `length`.
  - `shakeKey` changing replays `vpShakeA`/`vpShakeB`, alternating.
- `Notice`: `{ tone: 'info'|'amber'|'danger'|'neutral'; children }`. `role="status"`, or `role="alert"` for danger; `--r-md`; icon 18.
- `Spinner`: `{ size?: 16|20 }`, `vpSpin` over 700 ms, `aria-hidden`.
- `Avatar`: `{ name: string; size?: 36|40|44|52 }`. Initials from the first letters of the first two words, with a leading "Mr. " stripped (03 B.14). `--leaf-100`/`--primary`, `700 13px` Jakarta.

- [ ] **Step 1: Tests.**
  - PinBoxes: typing "12a3" gives `onChange('123')`; pasting "1234567" gives "123456"; pasting "12 34 56" gives "123456"; 6 boxes render; 3 are filled for value "123".
  - Button: `loading` sets `aria-busy="true"` and disabled.
  - Avatar: "Anil Shah" → "AS"; "Mr. Ramesh Kumar" → "RK"; "Pooja" → "P".
  - Notice: danger has `role="alert"`.
  - TextField: the label is linked to the input via `getByLabelText`, and `aria-invalid` is set when `error`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Checkpoint (PR 2):** `shared/ui/*`.

### Task 9: The auth feature (sign-in)

**Files:**
- Create in `src/features/auth/`:
  - `index.ts`
  - `api/{keys.ts, queries.ts, mutations.ts}`
  - `model/session.ts`
  - `components/{LoginCard.tsx, LoginCard.module.css}`
  - `routes/{LoginPage.tsx, LoginPage.module.css}`
  - `hooks/useSignOut.ts`
- Create: `src/mocks/handlers/auth.ts`. Modify: `src/mocks/handlers/index.ts`.
- Test: `src/features/auth/model/session.test.ts`, `src/features/auth/routes/LoginPage.test.tsx`

**Interfaces (produces, exported from `index.ts`):**
- `authKeys = { me: ['auth','me'] as const }`
- `useMeQuery()`: `useQuery({ queryKey: authKeys.me, queryFn: ({signal}) => apiRequest(me, {signal}), staleTime: Infinity, retry: isRetryable })`
- `useLoginMutation()`: on success it calls `setQueryData(authKeys.me, data)`; `meta: { handledCodes: ['VALIDATION_FAILED','INVALID_CREDENTIALS','LOCKED','RATE_LIMITED','FORBIDDEN','NETWORK','INTERNAL','CONTRACT_MISMATCH'] }`.
- `useSignOut(): { signOut(): void; isPending: boolean }`.
  - It calls `apiRequest(logout)`, then `queryClient.clear()`, then `navigate('/login?notice=signed-out', {replace: true})`.
  - On error it does not clear; the global mutation toast shows.
- `LoginPage` is the default export for `lazy`.
- `model/session.ts`:
  - `safeReturnTo(raw: string | null): string`. Accepts only values starting with `/` but not `//` or `/\`; otherwise returns `/dashboard`.
  - `loginNotice(raw: string | null): 'Your session ended. Sign in again.' | 'You signed out.' | null`, for `session-ended` / `signed-out`.
  - `lockedUntilLabel(iso: string): string`. Returns `'Try again after ' + Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(...)`, with the period upper-cased to "AM"/"PM".
  - `loginUrl(returnTo: string, notice?: 'session-ended'|'signed-out'): string`
- MSW `authHandlers`:
  - `POST /api/admin/v1/auth/login` answers 200 with `authFixtures.ownerMe` for PIN `123456`, and 401 `invalidCredentials` otherwise;
  - `GET /auth/me` answers 401 by default;
  - `POST /auth/logout` answers 204.
  - Tests override them with `server.use`.

**LoginCard behaviour (03 C.4.1):**
- The layout is the C.4.1 table: backdrop gradient over `--leaf-100`/`--bg`, z `--z-login`; card 400 px, `--r-xl`, padding 32, gap 18, `--shadow-login`, `vpPage` 280ms.
- The `Logo` is size 36 with the tagline. The heading is an `h1`. The notice slot sits at the top.
- The mobile `TextField` has affix `+91`, `inputMode="numeric"`, `autoComplete="username"` and placeholder "98200 00000".
- `PinBoxes` has length 6 and `autoComplete="current-password"`.
- The error line sits under the PIN: `--danger`, `500 13px`, the `xCircle` icon, `aria-live="assertive"`.
- The `Button` is primary, 52, full width, `--shadow-cta`.
- On submit it runs `LoginRequest.safeParse({mobile:'+91'+mobile, pin})`:
  - the first issue's message goes to the error line;
  - focus moves to the mobile field (path `mobile`) or the PIN (path `pin`).
- Results:
  - 200: the card fades and the monogram `play`s for 600 ms, then `navigate(safeReturnTo(returnTo), {replace:true})`. Under reduced motion it navigates at once.
  - 401: show the server message; clear the PIN; increment `shakeKey`; focus the PIN.
  - 423: show the server message plus `lockedUntilLabel(details.until)`; disable the button until `until` (a timer re-enables it; a past `until` means no disable).
  - 429: "Too many tries. Wait a minute and try again."; disable for `retryAfterSeconds` (0 or null means no disable).
  - 400: the first `details.fieldErrors` value on its field.
  - 403: the server message.
  - Otherwise: "Something went wrong. Try again.".
- `LoginPage`: if `useMeQuery` succeeds (already signed in), `<Navigate to={safeReturnTo(returnTo)} replace/>`. It reads `returnTo` and `notice` from the search params. It sets `document.title` to "Sign in · Veggie Point Admin".

- [ ] **Step 1: Write `session.test.ts`.**
  - `safeReturnTo`: '/payments?x=1' is kept; '//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '' and null all give '/dashboard'.
  - `lockedUntilLabel('2026-11-30T08:15:00.000Z')` → 'Try again after 1:45 PM'.
  - The notice mapping.
- [ ] **Step 2: Write `LoginPage.test.tsx`** (renderApp at `/login`).
  - Labels, heading and footer copy are exact.
  - Empty submit → "Enter a 10-digit mobile number." and focus on mobile. A valid mobile with PIN "12" → "Enter your 6-digit PIN.".
  - The mobile typed as "98200 12345" and as "+91 98200-12345" sends `mobile` "9820012345" (assert the request body in MSW).
  - 401 → "Wrong mobile number or PIN. Try again."; PIN boxes empty; mobile kept.
  - 423 with the fixture `until` (fake time before it) → the message plus "Try again after 1:45 PM"; button disabled; after advancing past `until` it is enabled.
  - 423 with `until` in the past → button enabled.
  - 429 `Retry-After: 0` → button enabled.
  - Network error → "Something went wrong. Try again.".
  - Double Enter while pending → one request.
  - Success at `/login?returnTo=%2Fstock%3Ftab%3Dwastage` → the URL becomes `/stock?tab=wastage`.
  - `?notice=signed-out` → the Notice "You signed out.".
  - Reduced motion (`matchMedia` stub) → navigates without waiting 600 ms.
- [ ] **Step 3:** Run. Expected: FAIL.
- [ ] **Step 4:** Implement. `test/setup.ts` gains a `matchMedia` stub, defaulting to no reduced motion.
- [ ] **Step 5:** Run. Expected: PASS.
- [ ] **Checkpoint (PR 2):** `features/auth/**`, `mocks/handlers/*`, `test/setup.ts`.

### Task 10: RequireAuth, splash, route table, session watcher

**Files:**
- Create: `src/app/{RequireAuth.tsx, Splash.tsx, Splash.module.css, PagePlaceholder.tsx, SessionWatcher.tsx}`
- Modify: `src/app/routes.tsx`. Remove `HomePlaceholder.tsx`.
- Test: `test/session.int.test.tsx`; update `test/app.test.tsx`

**Interfaces:**
- `RequireAuth({children})`:
  - while `me` is loading it renders `Splash` (full screen, centred monogram `Logo` with `play`, `role="status"`, `aria-label="Loading"`);
  - on a 401 it renders `<Navigate to={loginUrl(location.pathname+location.search)} replace/>`;
  - on other errors it throws to the error boundary.
- `SessionWatcher` sits inside the router layout. It subscribes to `sessionEvents`:
  - `unauthenticated`: if `me` was cached, run `queryClient.clear()` and navigate to `loginUrl(current, 'session-ended')`;
  - `forbidden`: `toast({ tone: 'lock', text: "You don't have access to this." })`.
- `routes`, per 03 B.5:
  - `/login` (lazy `LoginPage`);
  - a layout route `element: <RequireAuth><AppShell/></RequireAuth>` with `errorElement`, whose children are:
    - index → `<Navigate to="/dashboard" replace/>`;
    - the 13 nav paths plus `reports/daily-sales`, `reports/payment-modes`, `reports/wastage`, each `{ path, handle: { title }, lazy: () => import('./PagePlaceholder') }`, where the title is the nav label (reports children use "Reports");
    - `*` → `NotFoundPage`.
  - The root `SessionWatcher` wraps everything (a layout route with `<Outlet/>`).
- `PagePlaceholder`: the default export; an empty `<div className={styles.page}>` with padding `24px 28px 80px`.

- [ ] **Step 1: Integration test** (03 E.6.3 #1).
  - Start at `/products?filter=out_of_stock` with `me` → 401: the login page shows, the URL is `/login?returnTo=%2Fproducts%3Ffilter%3Dout_of_stock`, and there is no notice.
  - Sign in → the URL is `/products?filter=out_of_stock`, with the heading "Products".
  - Then a later 401 on `me` refetch through invalidation (simulate an expired session via any query) → `/login?...&notice=session-ended`, and "Your session ended. Sign in again." is shown.
- [ ] **Step 2: Update `app.test.tsx`.** `/` with an owner `me` → redirects to `/dashboard` with the heading "Dashboard"; an unknown path inside the shell → NotFound.
- [ ] **Step 3:** Run. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run. Expected: PASS.
- [ ] **Checkpoint (PR 2):** the `app/*` files and the tests.

### Task 11: App shell

**Files:**
- Create in `src/features/shell/`:
  - `index.ts` (exports `AppShell`)
  - `model/nav-items.ts`
  - `components/{AppShell.tsx, Sidebar.tsx, NavItem.tsx, UserMenu.tsx, TopBar.tsx, SearchPillPlaceholder.tsx}` + `.module.css`
- Test: `src/features/shell/components/AppShell.test.tsx`

**Interfaces:**
- `navItems: readonly { path: string; label: string; icon: IconName }[]`. 13 entries in exactly the order and with exactly the labels and icons of 03 B.6:
  - `/dashboard` "Dashboard" (dashboard)
  - `/prices` "Prices & stock" (tag)
  - `/products` "Products" (packet)
  - `/stock` "Stock & wastage" (crate)
  - `/customers` "Customers" (users)
  - `/invoices` "Invoices" (receipt)
  - `/payments` "Payments & day close" (cash)
  - `/reports` "Reports" (chart)
  - `/employees` "Employees & salary" (wallet)
  - `/expenses` "Expenses & advances" (ledger)
  - `/terminals` "Cashiers & POS" (monitor)
  - `/staff` "Staff & roles" (user)
  - `/settings` "Settings" (sliders)
- `AppShell`:
  - grid `248px minmax(0,1fr)`, `100vh`, `--bg`;
  - `Sidebar`, then a column with `TopBar` (64 px) and `<main className="vp-thin">` holding a page wrapper keyed by pathname with `vpPage` 200 ms and `<Outlet/>`;
  - the title comes from the deepest match's `handle.title`;
  - `document.title = title + ' · Veggie Point Admin'`.
- `Sidebar` follows 03 B.6:
  - a 64 px Logo row: a `Link` to `/dashboard` with `aria-label="Veggie Point — Dashboard"` around `<Logo variant="color" size={24} tagline={false}/>`;
  - the "Menu" overline;
  - `<nav aria-label="Main">` with `NavLink`s (active gets `aria-current="page"`, `--leaf-50` background, `--primary`, weight 600);
  - the indicator span `transform: translateY(index*46px)` over 180 ms `--ease-standard`, with opacity 0 when no nav item is active;
  - the footer button `aria-haspopup="menu"` with `Avatar`, the name and the role label ("Owner"/"Manager" from `me.user.role`).
- `UserMenu` is a popover above the footer: `--r-lg`, `--shadow-float`, `role="menu"`, one `role="menuitem"` "Sign out" that calls `useSignOut().signOut`.
  - Enter/Space/ArrowUp opens it and focuses the item.
  - Esc or an outside click closes it and returns focus to the footer button.
- `TopBar`: `<header>`, an `h1` title (`700 20px/1` display font), then `SearchPillPlaceholder`: a `div` with `aria-disabled="true"`, `tabIndex={-1}`, the `title` "Search comes in a later version", the search icon, the placeholder text and a "Ctrl K" kbd chip, in `--ink-4`.
- `features/shell` reads `me` through `@/features/auth` `index.ts` (`useMeQuery`, `useSignOut`).

- [ ] **Step 1: Tests** (render the whole app with an owner `me`, at `/stock`).
  - 13 links in `nav[aria-label=Main]` with exactly the labels, in order;
  - the "Stock & wastage" link has `aria-current="page"` and the others do not;
  - the indicator style has `translateY(138px)` (index 3);
  - the h1 is "Stock & wastage" and `document.title` is "Stock & wastage · Veggie Point Admin";
  - the search pill has `aria-disabled` and is not reachable with Tab;
  - the footer shows "Anil Shah" and "Owner"; with the manager fixture, "Manager";
  - clicking the footer, then "Sign out", calls `POST /auth/logout` and lands on `/login` with "You signed out.";
  - Esc closes the menu and focus returns to the footer button;
  - logout answering a network error stays on `/stock` and shows the toast "No connection. Check the internet and try again.";
  - clicking "Products" navigates, and the h1 becomes "Products".
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `app/routes.tsx` imports `AppShell` from `@/features/shell`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Checkpoint (PR 2):** `features/shell/**`, `routes.tsx`.

### Task 12: Error boundary and not-found inside the shell

**Files:**
- Modify: `src/app/RouteErrorBoundary.tsx`, `src/app/NotFoundPage.tsx`, `src/app/placeholder.module.css` (rename to `app.module.css` if only these two use it)
- Test: `src/app/RouteErrorBoundary.test.tsx`

**Interfaces:**
- `RouteErrorBoundary` reports through `Sentry.captureException(error, { tags: { route: pathname } })`.
  - A chunk error (`message` matching `/Failed to fetch dynamically imported module|ChunkLoadError|Importing a module script failed/`) shows "A new version is available." and "Reload".
  - Otherwise it shows a card with "Something went wrong on this page.", "Reload" (`window.location.reload()`) and "Go to Dashboard" (`Link` to `/dashboard`). Both are `Button`s.
- `NotFoundPage`: keep the existing heading "Page not found", which comes from the bootstrap and is untested by the spec. Its link "Go to the start page" goes to `/dashboard`.

- [ ] **Step 1: Tests.** A route whose lazy import rejects with `TypeError('Failed to fetch dynamically imported module')` shows "A new version is available."; a thrown `Error('x')` shows the generic card and both buttons.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Checkpoint (PR 2):** the files above.

### Task 13: Full verification and the real backend

- [ ] **Step 1:** From `code/`, run each of these. Expected: all exit 0.
  - `pnpm format:check`
  - `pnpm --filter @vp/ui-tokens --filter @vp/admin-web typecheck lint test`
  - `pnpm lint:deps`
  - `pnpm --filter @vp/admin-web build`
  - `pnpm --filter @vp/admin-web check:bundle` (≤ 200 KB)
  - `pnpm typecheck`
- [ ] **Step 2: Real backend.**
  - In the scratchpad, start embedded PostgreSQL 17 (`@embedded-postgres/windows-x64`, installed in the scratchpad, never in the repo).
  - Run `packages/database/provisioning/create-roles.sql`, `pnpm db:migrate`, then `pnpm --filter @vp/database seed:required`.
  - Run `pnpm --filter @vp/admin-api cli create-owner` with a test name and mobile. The PIN is typed through stdin and never written to a file or the logs.
  - Start admin-api (with `PUBLIC_ORIGIN=http://localhost:5173`) and admin-web `dev`.
- [ ] **Step 3: Through the Vite proxy with curl and a cookie jar**, with headers `X-VP-Client: admin-web@dev` and `Origin: http://localhost:5173`. Expected:
  - `GET /api/admin/v1/auth/me` → 401;
  - `POST /auth/login` → 200 plus `Set-Cookie vp_admin_sid`;
  - `GET /auth/me` → 200 with the owner;
  - `POST /auth/logout` → 204;
  - `GET /auth/me` → 401;
  - a wrong PIN → 401 `INVALID_CREDENTIALS`.
  - Parse each response with the contract schemas in a node one-liner to prove the contract matches.
- [ ] **Step 4:** If Playwright can run from the scratchpad (`npx playwright@latest`), take screenshots at 1440×900 of `/login`, the error state and `/dashboard` after sign-in. Otherwise report them as not done.
- [ ] **Step 5:** Stop every process and the embedded database. `git status` shows only the planned paths plus the untracked review and design files.
- [ ] **Checkpoint:** the final file list per PR.
