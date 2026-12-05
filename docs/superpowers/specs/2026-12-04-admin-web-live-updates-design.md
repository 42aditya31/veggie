# Admin web: bell, Activity panel and live updates — design (milestone 2)

Status: approved by the user's "just start in the order above" (2026-12-04). Small project; short design.

## Intent

Every Admin screen must refresh itself when something changes at a counter or in another tab. Build the
live event stream once, in the app shell, before the data screens, so each later screen only declares
its query keys. Also add the bell and its "Activity" panel, the one place the shell shows those events.

## Sources (authority order)

- 03 §B.6 (bell, panel), §B.8.2 (`['activity',{types,limit}]`, 15 s), §B.8.4 (SSE → invalidation map,
  300 ms coalescing), §B.10.6 (SSE client), §B.11 (401 → session end), Z-3 (`formatAgo` lives in
  `shared/lib/format.ts` until `@vp/domain` gets it).
- Contracts: `listActivity`, `streamEvents` (`@vp/admin-contracts`); `SseEnvelope`, `EVENT_PAYLOADS`,
  `RESYNC_REQUIRED` (`@vp/api-core`). Wire format (server-core `sseMessage`): `id: <seq>`,
  `event: <type>`, `data: <envelope JSON>`, blank line; `: ping` every 15 s.
- Product: `docs/admin/pages/app-shell-and-login.md` (bell copy "Activity", "No activity yet today.").
- Visual: Admin v3 L67–68 (bell 40 px, dot 9 px accent with 2 px ring; panel 340×≤380, radius 20).

## Goals

- `sse-client.ts`: fetch stream, minimal parser, `Last-Event-ID`, 45 s dead-stream abort, backoff
  1/2/5/10 s then 30 s (+ jitter, reset after a message), status `live | reconnecting`, 401 → global
  session-end signal, after a reconnect invalidate `['terminals']` and `['dashboard']`.
- `sse-invalidation.ts`: event → key prefixes exactly per B.8.4 (incl. types not emitted yet, which
  are harmless), `['activity']` for every event, `resync.required` → invalidate everything, 300 ms
  coalescer. Unknown types ignored; known types with an invalid payload dropped and reported.
- `SseProvider.tsx` + `useSseStatus()`: mounted inside `RequireAuth`, so it starts once `me` is loaded
  and stops when the protected tree unmounts (sign-out, session end).
- Shell: `useActivityQuery`, `Bell`, `ActivityPanel`, `ActivityRow`, `useBellSeen` (localStorage
  `vp-admin:bell-seen:{userId}`, Zod-parsed), gated by `dashboard:view`.
- `formatAgo(instant, now)` with the C.9 rule: just now / {m} min ago / {h} h {m} m ago (under 24 h) /
  Yesterday / DD-MM-YYYY (business date, Asia/Kolkata).
- MSW: `activity` handler and a quiet event stream (pings only) so `dev:mock` does not reconnect-loop.

## Non-goals

Polling fallback for terminals/cashiers (their queries arrive with Cashiers & POS; the status is exposed
now). The "Live counter activity" card (Cashiers page). Dashboard count-up/flash. `@vp/domain`
`formatAgo` (its own shared-package PR).

## Approaches

1. **Fetch + hand-written parser (chosen)** — what B.10.6 decides; sees `: ping`, can set
   `Last-Event-ID` on every reconnect, no dependency.
2. Native `EventSource` — rejected by B.10.6: hides pings (no dead-stream detection), cannot set headers.
3. A library (`@microsoft/fetch-event-source`) — rejected: no new dependency without approval (11 §3).

## Decisions left to the builder (my calls)

- The bell renders only for users with `dashboard:view` (B.7 map); both v1 roles have it.
- Opening **or** closing marks seen (product doc L96); stored value is the newest `seq` shown.
- Panel closes on outside click, Esc, route change (B.6 Decision); focus returns to the bell on Esc.
- A non-401 failure to open the stream (429, 5xx, network) backs off like a dropped stream.
- The SSE client takes injectable `fetch`, timers and `random` so tests run without real time.
