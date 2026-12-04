# Admin Frontend milestone 1: sign-in, session and app shell (design)

**Date:** 2026-12-04
**Branch:** `feat/admin-web/auth-shell`, based on `main` at `57c53c4` (Admin Backend merged)
**Status:** draft for approval. Nothing is committed; the user commits later.

## Sources of truth (in this order)

1. Root `CLAUDE.md` and `code/apps/admin-web/CLAUDE.md`.
2. Spec 03 (`docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md`), sections B.1, B.2, B.4–B.7, B.8.1, B.10–B.14, C.1–C.4, D.3, D.4, E.1–E.6.
3. Spec 07 §4 for the contents of `@vp/ui-tokens`.
4. `code/apps/admin-api/README.md` and `@vp/admin-contracts` (`login`, `logout`, `me`).
5. Product page `docs/admin/pages/app-shell-and-login.md`.
6. Visual: `ui-refrence/Admin v3.dc.html` (L48–73 shell, L638–650 login), `Logo.dc.html`, and `vp-store-v2.js` (`icons`).

Where these are silent: stop and report. Do not invent copy, endpoints or fields.

## Intent

This is the foundation every Admin page builds on:

- a real sign-in against the merged backend;
- a session gate that sends a signed-out user to `/login` and back to where they were;
- the application shell (sidebar, top bar, user menu with Sign out, bell with the Activity panel);
- the API client and error policy that every later feature reuses.

It must be production quality, because later pages plug into it without a rewrite.

## Goals

- **G1. `@vp/ui-tokens` gets what spec 07 §4 says it holds, for what Admin needs now:**
  - the non-colour scales: `--z-*`, `--dur-*`, `--ease-*`, `--r-*`, `--space-*`, the shadows `dialog`/`drawer`/`toast`/`login`, and Admin control heights;
  - self-hosted `fonts.css`;
  - `icons` as React components with a 1.75 stroke;
  - the `Logo` component (wordmark and monogram; variants `color`, `reversed`, `mono` and `auto`; `tagline`; `play` intro animation).
- **G2. admin-web API layer:**
  - `shared/api/client.ts` `apiRequest(descriptor, opts)` and `shared/api/api-error.ts`, exactly per 03 §B.10.1;
  - the retry predicate (§B.10.2);
  - the global query and mutation error handler (§B.11): 401 → clear the cache → `/login?returnTo=…` with the notice; 403 → toast plus a refetch of `me`.
- **G3. Sign-in `/login`** per 03 §C.4.1 and §B.12. Six PIN boxes, the exact messages in the exact order, handling of 401/423/429/400/network, the intro animation, `returnTo`.
- **G4. `RequireAuth`** (full-screen splash while `me` loads), `/login` redirecting away when already signed in, and Sign out per §B.6.
- **G5. App shell** per 03 §B.6:
  - 248 px sidebar: Logo row, "Menu", 13 nav items with `aria-current`, the sliding indicator, and the footer user row;
  - user menu with "Sign out";
  - top bar: `<h1>` title plus `document.title`, and the disabled search pill.
  - The bell and Activity panel move to milestone 2 (user decision, see below).
- **G6. Route table** per 03 §B.5 for all 13 paths plus the three report sub-paths. Each page is lazy and renders an empty main area with the shell title. Pages are built in later milestones.
- **G7. App services:**
  - `ToastProvider` (03 §B.14 Toast) for the 403, network and 5xx toasts;
  - `RouteErrorBoundary` per §B.11, including the chunk-load case;
  - `NotFoundPage` inside the shell.
- **G8. Tests** per 03 §E.6:
  - unit tests for the client and retry;
  - component tests for Login and the Shell (the §E.6.2 rows);
  - integration test E.6.3 #1 (401 → login → back to the URL).
- **G9. Verification:**
  - `typecheck`, `lint`, `test`, `build`, `check:bundle` and `lint:deps` all green;
  - a real sign-in, `me` and sign-out against admin-api running locally on embedded PostgreSQL, kept in the scratchpad and never added to the repo.

## Non-goals (this milestone)

- **SSE** (`SseProvider`, the client and the invalidation map), **the bell and the Activity panel.** They move to milestone 2 together with `formatAgo` in `@vp/domain` `display`, which 07 §4 places there and which needs its own domain PR (tech lead plus both backend leads). User decision, 2026-12-04, option A of three: the others were adding the domain PR now, or a local formatter that breaks 07. Until then the top bar has no bell.
- **"Viewing as Manager" preview** (Zustand plus #83). It belongs with Staff & roles.
- **Any page body** (Dashboard and the rest). React Hook Form, Zustand, virtual lists.
- **E2E Playwright suite, axe, and the 1440×900 screenshot comparison.** Reported as not done, unless a scratchpad Playwright run is possible.
- **The `[data-density="pos"]` overrides and POS-only one-off colours** in ui-tokens. They belong to the POS FE lead.

## Anti-goals (a failure even if it works)

- **Invented copy, endpoints, fields or permissions.** Every string comes from 03, the product doc or the server's `message`.
- **Hex or px values in app CSS** beyond the one-off design sizes 03 C.1 lists. A token is never redefined inside admin-web.
- **A token in JS.** Reading the cookie, `localStorage` auth, or an `Authorization` header.
- **UI-only security.** The server stays authoritative, and a 403 is handled.
- **New third-party dependencies** without tech-lead approval (11 §3).
- **Touching admin-api, pos-*, the contracts or the migrations.**

## Constraints

- Node 24.22.1 and pnpm 10.34.9. On Windows install with `pnpm install --frozen-lockfile --ignore-scripts`.
- TypeScript strict (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`): no `any`, no `!`, no unchecked `as`, no `@ts-ignore`.
- CSS Modules with tokens only. The shell bundle (entry plus its static imports) stays ≤ 200 KB gzip (`check:bundle`).
- Features import each other only through `index.ts` (ESLint plus dependency-cruiser).
- **Dependencies added only where the spec names them:**
  - admin-web gains the workspace packages `@vp/admin-contracts`, `@vp/api-core` and `@vp/domain`;
  - ui-tokens gains `react` as a peer dependency, and as a dev dependency with `@types/react`, for its components;
  - the lockfile changes only through `pnpm install`.
- **No commits.** The work is split into two future PRs (see Delivery).

## Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Fill `@vp/ui-tokens` first (scales, fonts, icons, Logo), copied from the design sources; admin-web consumes it | Matches 07 §4, 03 C.1 and the README's "first shared task"; no rework later; the POS lead must be told, since they co-own the package | **Chosen** by the user ("proceed which is best and production ready") |
| B | Logo, icons and values local to admin-web for now | Faster start; breaks "never copied" (03 E.3) and the no-hex rule; everything moves later | Rejected |
| C | Wait for the POS lead to do ui-tokens | Blocks the Admin website | Rejected |

## Decided design

### 1. `@vp/ui-tokens` (its own future PR, shared-package protocol 08 §4.3)

**`tokens.css`** gains these values, taken from 03 C.1 and 07 §4:

| Group | Values |
|---|---|
| Z-index | `--z-sticky 5`, `--z-dropdown 30`, `--z-drawer-scrim 40`, `--z-drawer 41`, `--z-modal-scrim 50`, `--z-modal 51`, `--z-toast 60`, `--z-lightbox 80`, `--z-login 90` |
| Durations | `--dur-instant 80ms`, `--dur-fast 150ms`, `--dur-base 220ms`, `--dur-medium 280ms`, `--dur-slow 600ms` (count-up and flash) |
| Easing | `--ease-standard`, `--ease-decelerate`, `--ease-accelerate` |
| Radii | `--r-pill 999px`, `--r-xl 24px`, `--r-lg 20px`, `--r-md 14px`, `--r-sm 10px`, `--r-xs 6px` |
| Spacing | `--space-1…10` (4–64) |
| Shadows | `--shadow-dialog`, `--shadow-drawer`, `--shadow-toast`, `--shadow-login` |
| Control heights | `--control-32/40/44/48/52` |

- `tokens.ts` mirrors every value, and the existing sync test is extended.
- The shared keyframes (`vpPage`, `vpSpin`, `vpShakeA/B`, `vpFade`, and the Logo set `vpDraw`/`vpFill`/`vpSway`/`vpRise`/`vpWipe`/`vpShine`/`vpPop`) are added. Their names and timings come from the design.
- Reduced motion follows the 03 C.1 rule.

**`fonts.css`:**

- `@font-face` for Plus Jakarta Sans 500–800, Inter 400–700, JetBrains Mono 500, Noto Sans Devanagari 400/500 and Caveat 700 (the Logo tagline, per 07 §4);
- WOFF2 Latin and Devanagari subsets committed in `src/fonts/` with their OFL licence files;
- `font-display: swap`;
- no CDN at runtime.
- The files are taken from the published Fontsource packages, unpacked in the scratchpad, so no dependency is added.

**`icons`:**

- One generated module of React components from `vp-store-v2.js` `icons`: `viewBox 0 0 24 24`, `stroke currentColor`, width 1.75, size `1em`, `aria-hidden` by default, with an optional `title`.
- Exported as `@vp/ui-tokens/icons`, names as in the design (`dashboard`, `tag`, `packet`, …).

**`Logo`:**

- A React port of `Logo.dc.html`, exported as `@vp/ui-tokens/logo`. Props: `size`, `variant`, `tagline`, `mark`, `play`, and an optional `label`.
- Colours come from tokens (`--logo-v`/`--logo-ld`/`--logo-ll`/`--accent`) for `auto` and `color`. The design's literal values for `reversed`/`mono` become tokens if they are missing.
- `play` honours `prefers-reduced-motion`, rendering statically.

**Package and tests:**

- The package `exports` gain `./fonts.css`, `./icons` and `./logo`; `sideEffects` keeps CSS.
- Tests check that the tokens are in sync, that every icon renders, and that the Logo renders in each mode.

### 2. admin-web

**Layout (03 §B.1):**

- `src/shared/api/{client,api-error,retry}.ts`
- `src/shared/ui/{Button,TextField,PinBoxes,Notice,Spinner,Avatar,IconButton,Toast,EmptyState}/`. Only primitives this milestone uses, each with a test.
- `src/shared/lib/return-to.ts`
- `src/features/auth/{index.ts, routes/LoginPage.tsx, components/LoginCard.tsx, api/{keys,queries,mutations}.ts, hooks/useSignOut.ts, model/session.ts}`
- `src/features/shell/{index.ts, components/{Sidebar,NavItem,NavIndicator,UserMenu,TopBar,SearchPillPlaceholder}.tsx, model/nav-items.ts}`
- `src/app/{RequireAuth,AppShell,Splash,PagePlaceholder}.tsx`, with `routes.tsx`, `providers.tsx`, `query-client.ts` and `RouteErrorBoundary.tsx` updated.
- `src/mocks/handlers/auth.ts`, built from contract fixtures.

**API client:**

- `fetch` with `credentials: 'same-origin'`. Headers per §B.10.1: `X-Request-Id` always; `X-VP-Client: admin-web@<release>` on writes. The release is `env.VITE_RELEASE`, which already holds `admin-web@dev`, so the header is that value as-is, not prefixed twice.
- The response is parsed with the descriptor's schema for its status.
- Errors: the `ErrorEnvelope` becomes `ApiError`; a non-JSON body becomes `INTERNAL`; a rejected `fetch` becomes `NETWORK`; a schema mismatch becomes `CONTRACT_MISMATCH`, reported to GlitchTip; an abort is rethrown.
- Descriptor types come from `@vp/api-core` `EndpointContract`.

**Session:**

- The `['auth','me']` query (staleTime ∞).
- Login does `setQueryData(me)`. Logout does `POST /auth/logout`, then `queryClient.clear()` and navigates to `/login?notice=signed-out`.
- A 401 anywhere except on login does `clear()` and navigates to `/login?returnTo=<path+search>&notice=session-ended`.
- `returnTo` is accepted only when it starts with `/` and not `//`.
- The notice is carried in the URL, `notice=signed-out|session-ended`. This is my call; the spec only fixes the copy. It survives a reload and needs no global store.

**Login UI:**

- Controlled inputs plus `LoginRequest.safeParse` from the contracts, whose messages are already the exact copy in the exact order. No React Hook Form.
- `PinBoxes`: one hidden numeric input driving six boxes; paste supported; shake on error; no auto-submit.
- 423: shows `details.until` as "Try again after {h:mm AM}" and keeps the button disabled until then. 429: uses `Retry-After`.
- The intro: the card fades out, the monogram `play`s for 600 ms, then navigation. Skipped under reduced motion.

**Shell:**

- Exactly the B.6 table. Nav items come from `model/nav-items.ts` (path, label, icon); the indicator is `translateY(index × 46px)`.
- The footer row shows the avatar initials, the name and the role label "Owner"/"Manager"; it opens the user menu (`role="menu"`, keyboard per B.6).
- The search pill is disabled, `tabindex=-1`, with its `title`.
- No bell in this milestone (Non-goals).

**Settled calls (builder check, 2026-12-04):**

- **A first visit without a session.** `RequireAuth` sends a `me` 401 to `/login?returnTo=…` with **no** notice (03 B.12 diagram). The global 401 handler adds `notice=session-ended` only when the user was signed in, that is, when the cached `me` exists. The `me` query is excluded from the global handler, so nothing navigates twice.
- **Login errors are owned by the card.** The login mutation marks every code as handled, so the global handler never fires on `/login`. A 403 (missing `X-VP-Client` or a wrong Origin) shows the server's `message` in the error line, as 03 D.2 says: show server text verbatim.
- **Sign out that fails** on the network or with a 5xx: the user stays signed in and the error toast appears ("No connection. Check the internet and try again." or "Something went wrong. Try again."). The server session is still alive, so clearing locally would sign the user back in on reload.
- **The "h:mm AM" time on a 423** is formatted in `features/auth/model` with `Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })`, the IST rule of 03 D.2. A time-of-day formatter is not in 07's `display` list.
- **Splash:** the monogram `play`s once while `me` loads. There is no artificial minimum time. It is static under reduced motion.
- **The two PRs are stacked.** PR 2 needs PR 1 merged first.
- **Release tag:** `VITE_RELEASE` already carries the `admin-web@` prefix (`env.ts`, `.env.example`), so CI must set it with that prefix. This is noted for the CI owner.

**Pages:** each nav route renders `PagePlaceholder`, an empty `<div>` with the page frame padding. The top-bar title comes from the route's nav label. Every route has `errorElement`.

**Errors:**

- `RouteErrorBoundary` shows the §B.11 copy, "Reload" and "Go to Dashboard", and handles the chunk-load error.
- Toasts: one at a time, bottom-right, 2.5 s (errors 6 s), `aria-live`.

### 3. Delivery (user commits later)

| Future PR | Files |
|---|---|
| 1. `ui-tokens` (shared-package PR, announce to the POS FE lead) | `code/packages/ui-tokens/**` + the lockfile lines it causes |
| 2. `feat/admin-web/auth-shell` | `code/apps/admin-web/**` + the lockfile lines it causes |

- The review files in `docs/SPEC_TECHNICAL/PR_REVIEWS/` and this design document are not part of either PR.
- Spec 08 asks for PRs of at most about 400 lines. PR 2 will be larger, because the spec bundles login and shell. The user may split it into api+auth and shell+bell; the file split supports that.

## Left to the builder

- Exact internal names; the CSS module structure; how icons are generated (a script or by hand) as long as the paths are verbatim.
- Whether `Button` covers every variant now or only `primary`/`secondary`/`ghost` (the others when first used).
- Test file placement next to components versus in `test/`.

## Known risks

- **Fonts:** the Fontsource WOFF2 subsets must match the design's weights; Caveat is loaded only by the Logo tagline.
- **Real-backend check:** this needs embedded PostgreSQL. If role provisioning or `argon2` fails on Windows, the integration check is reported as not done, with the reason.
