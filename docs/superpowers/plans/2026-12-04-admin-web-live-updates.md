# Admin web live updates (bell + SSE) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** One SSE stream per tab that keeps every query fresh, plus the bell and "Activity" panel.

**Architecture:** `shared/api/sse-client.ts` (transport + parser + reconnect) → `sse-invalidation.ts`
(event → key prefixes, 300 ms coalescer) → `SseProvider.tsx` (lifecycle + status context), mounted
inside `RequireAuth`. The shell feature reads `GET /activity?limit=12` and owns the bell.

**Tech Stack:** React 19, TanStack Query 5, Zod 4, MSW, Vitest + Testing Library (fireEvent).

**Spec:** `docs/superpowers/specs/2026-12-04-admin-web-live-updates-design.md` (argues from 03 §B.6,
§B.8.4, §B.10.6).

## Global Constraints

- No commits. Each task ends with a checkpoint (files listed), nothing staged.
- Node 24 + pnpm 10 PATH prefix; commands from `code/`.
- Tokens only (no hex); exact copy: "Notifications", "Activity", "No activity yet today.".
- No new dependencies. Strict TS, no `any`/`!`/unchecked `as`. Zod at trust boundaries (SSE data,
  localStorage).
- Events never carry secrets; nothing from a payload is shown (only `listActivity.text`, verbatim).

## Review Focus

1. A stream that stalls silently (proxy holds the socket) must reconnect after 45 s, not hang.
2. A 401 on reconnect must end the session once, not loop reconnecting.
3. A burst of 50 `stock.changed` events must cause one invalidation per key, not 50.
4. Messages split across chunks (`\r\n`, a `data:` line cut mid-JSON) must parse identically.
5. Unmounting (sign-out) must abort the fetch and clear every timer — no reconnect after sign-out.

---

### Task 1: `formatAgo`

**Files:** Create `apps/admin-web/src/shared/lib/format.ts`, `format.test.ts`.

**Interfaces:** Produces `formatAgo(instant: string | Date, now: Date): string`.

- [ ] Tests: 20 s → "just now"; 59 min → "59 min ago"; 2 h 5 m → "2 h 5 m ago"; 23 h 59 m on the same
  or previous business day → "23 h 59 m ago"; 30 h ago and the previous business date → "Yesterday";
  3 days → `DD-MM-YYYY` of the business date (Asia/Kolkata, e.g. `2026-12-01T20:00:00Z` → "02-12-2026");
  future instant (clock skew) → "just now".
- [ ] RED, implement on `businessDate`/`formatDate` from `@vp/domain`, GREEN.

### Task 2: SSE parser and client

**Files:** Create `apps/admin-web/src/shared/api/sse-client.ts`, `sse-client.test.ts`.

**Interfaces:** Produces
`createSseParser(onMessage: (m: SseMessage) => void): { push(text: string): void }`,
`type SseMessage = { id: string | null; event: string; data: string }`,
`createSseClient(opts: SseClientOptions): { start(): void; stop(): void }` with
`SseClientOptions = { url: string; onMessage(m: SseMessage): void; onStatus(s: SseStatus): void;
onUnauthorized(): void; onReconnected(): void; fetch?; setTimeout?; clearTimeout?; random? }`,
`type SseStatus = 'live' | 'reconnecting'`, constants `DEAD_STREAM_MS = 45_000`,
`BACKOFF_MS = [1000, 2000, 5000, 10000, 30000]`.

- [ ] Parser tests: one message; CRLF; split across pushes at every offset; multi-`data:` joined by
  `\n`; comment `: ping` produces no message; `event` defaults to `message`; a field without a space
  after the colon.
- [ ] Client tests (fake fetch returning a `ReadableStream` the test controls, fake timers):
  sends `Accept: text/event-stream`, `credentials: 'same-origin'`; status `live` when the response is
  ok; second connect carries `Last-Event-ID` of the last message with an id; 401 → `onUnauthorized`
  once and no reconnect; stream end → `reconnecting`, reconnect after 1000 ms (+ jitter ≤ 25 %),
  then 2000; backoff resets after a message; 45 s with no bytes → aborts and reconnects; a ping resets
  the dead timer; `stop()` aborts and no reconnect fires; `onReconnected` is called on the second
  successful open, not the first.
- [ ] RED, implement, GREEN.

### Task 3: Invalidation map and coalescer

**Files:** Create `apps/admin-web/src/shared/api/sse-invalidation.ts`, `sse-invalidation.test.ts`.

**Interfaces:** Produces `keysForEvent(e: SseEnvelope): readonly QueryKey[] | 'all' | null`
(`null` = unknown type or invalid payload), `createInvalidator(client: QueryClient, windowMs = 300):
{ handle(e: SseEnvelope): void; dispose(): void }`.

- [ ] Tests: every B.8.4 row (product.updated with and without stock fields; stock.changed with
  `wastage`; customer.updated `udhaar_payment`; cashier/terminal; settings with `upiId`; expense
  `budgets`; staff `pay_period_opened`; day_close; bill.completed/edited/customer_set;
  terminal_session.changed; heartbeat lost/restored; terminal_device.paired) and `['activity']` on all;
  `resync.required` → `'all'`; unknown type → `null`; known type with an invalid payload → `null` and
  `Sentry.captureMessage` (tag `sse`, no payload content); coalescer: 50 events in 300 ms → one
  `invalidateQueries` per distinct key; `'all'` → one `invalidateQueries()`; `dispose()` cancels.
- [ ] RED, implement, GREEN. Types emitted only by the POS (`bill.*`, `terminal_session.changed`, …)
  are matched by type string with the envelope-level data only (payload not required).

### Task 4: `SseProvider`, status hook, wiring, MSW stream

**Files:** Create `apps/admin-web/src/shared/api/SseProvider.tsx`, `SseProvider.test.tsx`,
`apps/admin-web/src/mocks/handlers/events.ts`; modify `src/shared/api/index.ts`,
`src/app/routes.tsx` (wrap `AppShell` in `SseProvider` inside `RequireAuth`),
`src/mocks/handlers/index.ts`.

**Interfaces:** Consumes Task 2 and 3. Produces `SseProvider({children})`,
`useSseStatus(): SseStatus`.

- [ ] Tests: provider opens `${env.VITE_API_BASE}/events/stream` once on mount and aborts on unmount;
  a parsed `stock.changed` message invalidates `['stock']` after 300 ms; 401 →
  `sessionEvents.emit('unauthenticated')`; reconnect invalidates `['terminals']` and `['dashboard']`;
  `useSseStatus()` reflects `live` then `reconnecting`.
- [ ] MSW `GET /api/admin/v1/events/stream` returns an open `text/event-stream` with `: ping` every
  15 s, closed when the request aborts.
- [ ] RED, implement, GREEN; full admin-web suite green.

### Task 5: Activity query, bell, panel

**Files:** Create `src/features/shell/api/{keys,queries}.ts`, `hooks/useBellSeen.ts`,
`components/{Bell,ActivityPanel,ActivityRow}.tsx` + `Bell.module.css`, `Bell.test.tsx`,
`src/mocks/handlers/activity.ts`; modify `TopBar.tsx` (bell at the right end),
`features/shell/index.ts` (export `useActivityQuery`, `activityKeys`), `mocks/handlers/index.ts`.

**Interfaces:** Produces `activityKeys = { all: ['activity'], list: (f: {types?: string; limit:
number}) => ['activity', f] }`, `useActivityQuery(f)`, `useBellSeen(userId: string, newestSeq:
number | null): { unseen: boolean; markSeen(): void }`.

- [ ] Tests: bell has `aria-label="Notifications"`, `aria-expanded`; dot shows when newest seq >
  stored; opening shows "Activity" and rows (text verbatim, relative time); opening clears the dot and
  writes `vp-admin:bell-seen:{userId}`; a corrupt stored value counts as 0; empty → "No activity yet
  today."; Esc closes and returns focus to the bell; outside mousedown closes; route change closes;
  icon per type (receipt/tag/ledger/wallet/monitor/info) via `data-icon`; hidden without
  `dashboard:view`.
- [ ] RED, implement, GREEN.

### Task 6: Verification

- [ ] `pnpm --filter @vp/admin-web test|typecheck|lint|build`, `pnpm lint:deps`, `pnpm format:check`.
- [ ] Real backend (embedded PG recipe): sign in, open the bell, change a setting via API (or a
  product availability) from a second session, watch the stream deliver and the bell dot appear;
  screenshot at 1440×900.
- [ ] Final review by a fresh reviewer; fix Critical/Important with RED→GREEN.

Checkpoint (future PR "feat(admin-web): live updates and activity bell"): all files above.
