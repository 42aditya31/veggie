# 11 — Engineering Standards

> **Status:** Approved baseline for v1 · **Owner:** Tech lead · **Applies to:** all four applications and all shared packages
>
> The common, measurable quality bar. App specs add app-specific rules but never relax these. Each rule is phrased so a reviewer (human or AI) can check it.

---

## Contents

1. [Principles](#1-principles)
2. [TypeScript](#2-typescript)
3. [Architecture rules](#3-architecture-rules)
4. [Frontend rules](#4-frontend-rules)
5. [Backend rules](#5-backend-rules)
6. [Error handling standard](#6-error-handling-standard)
7. [Testing strategy](#7-testing-strategy)
8. [Code review requirements](#8-code-review-requirements)
9. [Definition of Done](#9-definition-of-done)
10. [Defect prevention process](#10-defect-prevention-process)

---

## 1. Principles

1. **The spec is the authority.** Code implements the assigned spec section; deviations need a spec change first ([08 §4](08_TEAM_COLLABORATION_GUIDELINES.md#4-change-protocols)).
2. **Server-authoritative money and permissions.** Frontends preview; backends decide.
3. **Smallest correct change.** No speculative abstraction, option or dependency. Three similar lines beat a premature helper.
4. **Explicit over implicit.** Types at boundaries, named errors, documented formulas with product-doc source.
5. **Tests prove behaviour, not implementation.**

---

## 2. TypeScript

| Rule | Check |
|---|---|
| Strict compiler flags from `@vp/tsconfig/base.json` ([07 §7](07_PNPM_WORKSPACE_ARCHITECTURE.md#7-typescript-configuration)) — never weakened per package | `tsc` in CI |
| No `any` (explicit or implicit). Use `unknown` and narrow. | ESLint `@typescript-eslint/no-explicit-any`, `no-unsafe-*` = error |
| No type assertions (`as X`) except: `as const`; narrowing DOM types after a runtime check; test fixtures. Each other use needs a comment `// assertion: <why safe>` and reviewer approval. | ESLint `consistent-type-assertions` (`assertionStyle: 'as', objectLiteralTypeAssertions: 'never'`) + review |
| No non-null `!` assertions. | ESLint `no-non-null-assertion` |
| No `@ts-ignore`; `@ts-expect-error` only with a reason and a linked issue. | ESLint `ban-ts-comment` |
| Data crossing a trust boundary (HTTP body, query, env, SSE payload, `localStorage`, Web Serial line) is parsed with Zod before use. | Review |
| Domain identifiers are branded types where confusion is likely: `Paise`, `QtyMilli`, `BillNo`, `CashierCode` (`type Paise = number & { readonly __brand: 'Paise' }`, constructors in `@vp/domain`). | Review |
| Discriminated unions for states (`{ status: 'loading' } | { status: 'ready'; data } | { status: 'error'; error }`) and exhaustive `switch` with a `never` check. | ESLint `switch-exhaustiveness-check` |
| Errors: throw `AppError` subclasses (backend) / handle `ApiError` (frontend); never throw strings or plain objects. | ESLint `only-throw-error` |
| Public functions of packages and services have explicit return types. | ESLint `explicit-module-boundary-types` (packages, services) |
| Naming: `camelCase` values, `PascalCase` types/components, `UPPER_SNAKE` constants, files `kebab-case.ts` (components `PascalCase.tsx`). | ESLint naming-convention + review |

---

## 3. Architecture rules

| Rule | Meaning in this project |
|---|---|
| Separation of concerns | Backend: route → service → repository ([02 §8.1](02_SYSTEM_ARCHITECTURE.md#81-layer-responsibilities-both-backends)). Frontend: page/route → feature components → hooks (`useXQuery`, `useXMutation`) → api client. A React component never calls `fetch`; a route handler never contains SQL. |
| High cohesion | A feature folder holds everything for one product area (e.g. `features/expenses`). Cross-feature imports only through the feature's `index.ts`. |
| Low coupling | Apps never import other apps; frontends never import server packages; contracts never cross (dependency-cruiser, [07 §5](07_PNPM_WORKSPACE_ARCHITECTURE.md#5-dependency-rules-and-enforcement)). |
| Dependency direction | apps → contracts/server-core/database/ui-tokens/receipt → api-core → domain. Never upward. |
| Business logic location | Pure rules shared by FE preview and BE authority → `@vp/domain`. Rules only the backend enforces → service. UI logic → hooks/components. Never duplicated. |
| Abstractions | A new abstraction (base class, generic helper, wrapper) needs ≥ 2 real call sites in the same PR or an existing third; otherwise inline. |
| Dependencies | New runtime dependency requires: purpose, size (bundle impact for frontends), maintenance status, licence (MIT/Apache/BSD/ISC), and why existing code/stdlib doesn't suffice — stated in the PR. Tech lead approves additions to frontends. |
| Configuration | No magic numbers for business values: limits/thresholds come from settings or named constants in `@vp/domain` with the product source in a comment. |

---

## 4. Frontend rules

| Area | Standard |
|---|---|
| Components | Function components; props typed with an interface; ≤ ~200 lines — split otherwise; one exported component per file; no default exports except route modules where the router needs them. |
| State | Server data only in TanStack Query (never copied into Zustand/useState). Client UI state local first; Zustand only for cross-component state named in the spec. Derived values computed, not stored. |
| Data fetching | Query keys from a per-feature key factory (`productKeys.list(filters)`); every query and mutation in a typed hook; mutations invalidate the keys listed in the spec; SSE invalidation map per spec. |
| Rendering performance | No inline object/array props to memoised children in hot lists; virtualise lists > 200 rows (bill history, invoices); React DevTools profiler check on POS billing screen: adding a line re-renders only cart + affected tile. |
| Lazy loading | Admin: each page route is `lazy()`-loaded; POS: bill history and devices overlays lazy; initial JS for POS ≤ 250 KB gzip, Admin shell ≤ 200 KB gzip (measured by `vite build` report in CI). |
| Design fidelity | Visual source is the v3 design and `.interface-design/system.md`; colours, radii, spacing, type only via tokens (`var(--…)`) — hard-coded hex values in component CSS fail review. Labels/messages exactly as in the product docs. |
| States | Every data view implements loading, empty, error and success states as listed in its spec; error state shows a retry action and the request id in a details line. |
| Accessibility | WCAG 2.2 AA: all interactive elements reachable and operable by keyboard; visible focus (token focus ring); labels for inputs; `aria-live="polite"` for toasts and totals that change; colour never the only signal (status chips have text); contrast checked on token pairs; `prefers-reduced-motion` honoured. Checked with `@axe-core/playwright` in E2E (zero serious/critical violations). |
| Formatting | Money, quantity, dates, mobiles only through `@vp/domain` formatters. |
| Security | No secrets in env/bundle; no `dangerouslySetInnerHTML`; no tokens in `localStorage` (cookies are HttpOnly); `localStorage` only for UI preferences named in the spec. |

---

## 5. Backend rules

| Area | Standard |
|---|---|
| HTTP isolation | Services receive typed input and an `Actor` (`{ type, id, role, permissions, terminalId? }`), never `request`/`reply`. |
| Validation | Every route declares Zod schemas for params, query, body and each response status; no manual `req.body.x` access without schema. |
| Database access | Only via Kysely in repositories; parameterised always; `sql.raw()` / `sql.lit()` never receive user input; every multi-statement write in `db.transaction()`; lock order per [14 §6](14_DATABASE_ARCHITECTURE.md#6-transactions-and-locking). |
| Transactions | No network/file IO inside a transaction; outbox events emitted inside the same transaction; idempotency record written in the same transaction as the effect. |
| Time | Inject a `Clock` (`now(): Date`) into services; never call `new Date()`/`Date.now()` in services (testability of business dates). |
| Errors | Throw typed `AppError` subclasses with a registry code; the global handler maps them; repositories translate PG errors (`23505` unique, `23503` FK, `23514` check, `40001`/`40P01` retry once). |
| Logging | pino structured logs: `info` per request (method, route, status, duration, requestId, actorId); `warn` for 4xx business rejections worth attention (lockouts, conflicts); `error` for 5xx. Never log PINs, tokens, cookies, full mobiles, request bodies of auth routes. |
| Performance | Every list endpoint paginated or bounded; every query on a large table uses an index (checked with `EXPLAIN` in review for new queries on `sales.*`, `inventory.stock_movements`, `platform.app_events`); p95 latency targets: POS sale ≤ 300 ms, catalogue ≤ 150 ms, Admin dashboard ≤ 500 ms on the VPS. |
| Testability | Services are factory functions with injected dependencies; no module-level singletons except the logger. |

---

## 6. Error handling standard

| Where | What happens |
|---|---|
| Repository | Converts known PG errors to typed errors (`UniqueViolation(constraint)`), rethrows unknown ones unchanged. |
| Service | Validates business rules; throws `AppError` subclasses with registry code and the exact product message; catches nothing it can't handle. |
| Route | No try/catch for business errors. |
| Global error handler (`@vp/server-core`) | Builds the envelope ([02 §8.2](02_SYSTEM_ARCHITECTURE.md#82-error-envelope-identical-in-both-backends)); 5xx → generic message, GlitchTip capture with requestId; 4xx → envelope with code/message/details, no GlitchTip (except `INTERNAL`-adjacent anomalies listed in specs). |
| Frontend api client | Parses the envelope into `ApiError { status, code, message, requestId, details }`; network failure → `ApiError { code: 'NETWORK' }`; never throws raw `Response`. |
| Frontend hooks/components | Branch on `code` only. `VALIDATION_FAILED` → form fields; known business codes → inline message or toast per spec; `UNAUTHENTICATED`/`SESSION_ENDED`/`DEVICE_NOT_PAIRED` → global handler routes to sign-in/pairing; unknown → generic toast with requestId. |
| React error boundaries | One per route (Admin) / per overlay (POS) → fallback UI with "Reload" and GlitchTip capture. |
| Never shown to users | Stack traces, SQL, table/constraint names, internal ids other than document codes, other users' data. |

---

## 7. Testing strategy

### 7.1 Pyramid

```mermaid
flowchart TB
    E2E["E2E — Playwright<br/>~15–25 critical journeys"]
    INT["Integration / API — Vitest + real PostgreSQL + Fastify inject<br/>every endpoint, every transaction, concurrency"]
    COMP["Component — Vitest + Testing Library + MSW<br/>every screen state, forms, keyboard flows"]
    UNIT["Unit — Vitest<br/>domain maths, reducers/stores, mappers, parsers"]
    E2E --- INT --- COMP --- UNIT
```

| Layer | Tool | What is tested | What is not |
|---|---|---|---|
| **Unit** | Vitest | `@vp/domain` (100 % lines): money rounding, line/bill totals, price-from-cost, margin, big-change rule, approval rule, salary status, codes, business date across midnight IST; POS cart/payment/scale stores; scale line parser & stability rule; DTO → view-model mappers | React rendering; SQL |
| **Component** | Vitest + Testing Library + MSW (+ jsdom) | Each screen's loading/empty/error/success states; form validation messages (exact copy); keyboard shortcuts (POS F2/F4/F6/F12/Esc/Enter/Alt+1–3/T/R/E/Delete); permission-based hiding; SSE invalidation triggers refetch | Pixel layout |
| **Integration / API** | Vitest + Fastify `inject` + PostgreSQL 17 | Every endpoint: happy path, validation, permission denial, business errors; transactions (rollback on failure); outbox events emitted & schema-valid; grants (POS role cannot write Admin tables); **concurrency** (parallel sales on last stock unit, duplicate `txn`, concurrent edits with same `expectRev`, simultaneous sign-in of one cashier on two counters, concurrent number allocation yields unique gapless numbers) | Browser |
| **Contract** | Vitest | Routes ↔ contract descriptors; responses parse; fixtures parse; event payloads parse ([13 §11](13_API_CONTRACT_STRATEGY.md#11-contract-testing)) | — |
| **E2E** | Playwright (Chromium) against built apps + demo seed | Critical journeys (below) + axe accessibility scan per page | Exhaustive permutations |

**Critical E2E journeys (minimum set):**
1. Admin sign-in → dashboard renders KPIs.
2. Admin enters today's cost → review → save → POS tile shows new price (two browser contexts).
3. POS pair device → cashier sign-in → weigh (demo scale in test build) + counted item → mobile → Cash → sale complete → Admin dashboard/invoice shows the bill.
4. POS UPI and Cash + UPI payments.
5. POS bill edit within limit (no PIN), above limit (PIN), void, other cashier's bill (PIN), wrong PIN, revision conflict (two contexts).
6. Admin lock counter → POS session ends with "Counter locked from the back office"; Admin sign out → "You were signed out from the back office".
7. Admin create cashier → appears on POS sign-in; disable → forced sign-out.
8. Stock: sale below zero → mismatch in Admin → count & correct clears it.
9. Udhaar receive payment caps at due; POS lookup shows reduced chip.
10. Expense create with photo → duplicate warning → mark paid → CSV export.
11. Pay salary partial/full; advance limit error.
12. Day close with difference requires reason; reopen owner-only.
13. Manager role: cost/profit fields absent; owner-only actions hidden and rejected by API.

### 7.2 Test data and environments

| Need | Approach |
|---|---|
| Unit/component | Factories in each app's `test/factories.ts` built from contract fixtures |
| API tests | Fresh schema per test run (`db:reset` in CI); each test runs in one transaction that is rolled back at the end, and transactions opened by the code under test become savepoints inside it (04 §F.2); concurrency tests use separate connections in a scratch database of their own, created, migrated and dropped per run, so nothing is truncated (04 §F.2) |
| E2E | Demo seed ([14 §8](14_DATABASE_ARCHITECTURE.md#8-seeding)); clock control via a test-only `X-Test-Now` header accepted only when `NODE_ENV=test` |
| Flakiness | A flaky test is fixed or quarantined (tagged `@flaky`, issue linked) within 1 working day; quarantined tests don't block merges for ≤ 5 days |

### 7.3 Coverage targets (enforced in CI per package)

| Package | Lines |
|---|---|
| `@vp/domain` | 100 % |
| Backend modules handling money, stock, sessions, payroll, edits | ≥ 90 % |
| Other backend modules | ≥ 80 % |
| Frontend features | ≥ 70 % (states and forms covered; visual code excluded) |

Coverage is a floor, not a goal; reviewers check that the **right** cases are tested.

---

## 8. Code review requirements

Every PR is reviewed by a CODEOWNER of each touched path. The reviewer — human or AI — checks **all** items; the PR template repeats this list.

| # | Requirement | Blocking? |
|---|---|---|
| R1 | No unrelated modifications (files outside the task's scope, drive-by refactors, formatting churn) | Yes |
| R2 | No unnecessary dependencies (rule in §3) | Yes |
| R3 | No duplicated business logic (shared rule exists in `@vp/domain` or the owning service) | Yes |
| R4 | No undocumented API change (contract package changed only via the contract process; CHANGELOG updated) | Yes |
| R5 | No ignored TypeScript errors; no new `as`/`!`/`@ts-expect-error` without justification | Yes |
| R6 | No lint or boundary violations; no `eslint-disable` without reason | Yes |
| R7 | Critical business logic tested (money, stock, permissions, sessions, payroll) with the cases named in the spec | Yes |
| R8 | No secrets, credentials, real customer data or demo PIN hints committed | Yes |
| R9 | Exact UI copy matches product docs; spec section linked in PR | Yes |
| R10 | Schema change follows migration conventions and 14 is updated in the same PR | Yes |
| R11 | Errors follow §6; nothing internal leaks to users or logs | Yes |
| R12 | Loading/empty/error states present (UI PRs) with screenshots | Yes |
| R13 | Accessibility basics (keyboard, focus, labels) for UI PRs | Yes |
| R14 | Naming, structure and file placement follow the app spec | Non-blocking comment unless it breaks boundaries |

Review turnaround: within 1 working day. Authors respond to every comment (fix or reasoned reply). AI-generated code gets the **same** review — the PR states which parts were AI-generated.

---

## 9. Definition of Done

A feature (one spec section / one ticket) is **Done** only when every item holds:

**Functional**
- [ ] Implements the spec section exactly; all acceptance criteria in the ticket pass.
- [ ] Exact labels/messages from the product docs.
- [ ] All states in the spec implemented (loading, empty, error, success; permission variants).
- [ ] Open decisions touched use the documented default and are referenced in code comments by id (e.g. `// OD-09 default: per-edit limit`).

**Quality**
- [ ] `pnpm verify` passes locally and in CI (format, lint, boundaries, typecheck, tests).
- [ ] Tests added at the right layers (§7), including the edge cases the spec lists; coverage floors met.
- [ ] For backend: outbox events emitted and asserted; permission denial tested; transaction rollback tested for multi-step writes.
- [ ] For frontend: keyboard operable; axe clean in the relevant E2E; matches the v3 design at 1366 × 768 (POS) / 1440 × 900 (Admin) by side-by-side screenshot in the PR.
- [ ] No new GlitchTip errors in staging after exercising the feature.

**Contract & data**
- [ ] Contract changes merged first; fixtures updated; MSW handlers updated.
- [ ] Migrations reviewed by DB owner; 14 updated; codegen committed.

**Process**
- [ ] PR reviewed and approved by required CODEOWNERS; all review items in §8 satisfied.
- [ ] Spec updated if implementation revealed a necessary clarification (same PR or linked docs PR).
- [ ] Demo-able on staging (or local with demo seed) to the tech lead/product owner.

---

## 10. Defect prevention process

Zero bugs is not promised; the process makes defects rarer, cheaper and caught earlier.

| Stage | Control |
|---|---|
| Before code | Spec + acceptance criteria; open decisions surfaced; contract agreed |
| While coding | TDD for business rules (superpowers `test-driven-development`); typed boundaries; shared domain maths |
| Before merge | CI gates; CODEOWNER review; AI-assisted review (`/code-review`, `/security-review` for auth/money PRs) |
| Before release | E2E suite on staging with demo seed; manual smoke on a real counter PC with scale + printer for POS releases ([12 §8](12_DEVELOPMENT_WORKFLOW.md#8-release-and-deployment)) |
| After release | GlitchTip alerts to the tech lead; every production bug gets a regression test before the fix merges (superpowers `systematic-debugging`); monthly review of GlitchTip issues and flaky tests |
