# Architecture Decision Records

> **Owner:** Tech lead · Each record: Decision · Reasoning · Alternatives considered · Consequences · Ownership · Implementation guidance. Status values: **Accepted** (binding), **Proposed** (awaiting product/tech-lead sign-off — the build follows it meanwhile), **Superseded**.
>
> **Adding a record:** copy the template at the end, take the next number, open a PR titled `docs(adr): ADR-0NN <title>`, and link it from the specs it affects. Records are never edited after acceptance except to mark them Superseded by a newer ADR.

| ADR | Title | Status |
|---|---|---|
| [ADR-001](#adr-001--two-backends-one-postgresql-database-schema-ownership) | Two backends, one PostgreSQL database, schema ownership | Accepted |
| [ADR-002](#adr-002--transactional-outbox--listennotify--sse-for-change-propagation) | Transactional outbox + LISTEN/NOTIFY + SSE | Accepted |
| [ADR-003](#adr-003--fastify--zod-contract-first-apis) | Fastify + Zod, contract-first APIs | Accepted |
| [ADR-004](#adr-004--kysely-and-a-single-migration-stream) | Kysely and a single migration stream | Accepted |
| [ADR-005](#adr-005--integer-money-and-quantity-server-authoritative-amounts) | Integer money/quantity; server-authoritative amounts | Accepted |
| [ADR-006](#adr-006--authentication-and-authorization-model) | Authentication and authorization model | Accepted (pairing UI Proposed — OD-06) |
| [ADR-007](#adr-007--no-offline-billing-in-v1) | No offline billing in v1 | Accepted |
| [ADR-008](#adr-008--frontend-stack) | Frontend stack | Accepted |
| [ADR-009](#adr-009--pos-hardware-behind-adapters) | POS hardware behind adapters | Accepted |
| [ADR-010](#adr-010--whatsapp-excluded-from-v1) | WhatsApp excluded from v1 | Accepted |
| [ADR-011](#adr-011--shared-package-policy) | Shared package policy | Accepted |
| [ADR-012](#adr-012--deployment-and-observability) | Deployment and observability | Accepted |
| [ADR-013](#adr-013--business-date-and-document-numbering) | Business date and document numbering | Accepted (defaults pending OD-10, OD-11) |
| [ADR-014](#adr-014--ai-assisted-development-workflow) | AI-assisted development workflow | Accepted |
| [ADR-015](#adr-015--repository-bootstrap-layout-toolchain-versions-and-spec-reconciliations) | Repository bootstrap: layout, toolchain versions, spec reconciliations | Accepted |
| [ADR-016](#adr-016--admin-backend-bootstrap-merged-as-one-pr) | Admin Backend bootstrap merged as one PR (one-off exception to 08 §4) | Proposed |

---

## ADR-001 — Two backends, one PostgreSQL database, schema ownership

**Decision.** Admin Backend and POS Backend are separate Node.js services that share one PostgreSQL database. The database is split into schemas; each table has exactly one owning backend ([02 §4](../02_SYSTEM_ARCHITECTURE.md#4-data-ownership-model), [14 §2](../14_DATABASE_ARCHITECTURE.md#2-schemas-ownership-and-roles)). Each backend connects with its own role whose grants restrict writes to owned tables plus a short, explicit list of shared-write columns (stock deltas, customer upsert, number series). Backends never call each other over HTTP. The prototype's two-writer terminal fields are split into Admin-owned control fields (`locked`, `assigned_cashier_id`, `session_epoch`, `device_epoch`) and POS-owned session/device tables.

**Reasoning.** A counter sale must record the bill and decrement stock atomically ([Confirmed] D3/D5 in 02 §1). Stock and catalogue are Admin data; bills are POS data. One database gives one transaction. The four-application constraint and parallel teams are honoured by schema ownership + grants, which the database enforces, rather than by convention.

**Alternatives considered.**
- *Database per backend + HTTP between services* — needs distributed transactions or eventual consistency for stock; runtime coupling (POS can't sell if Admin API is down); double ops on one VPS. Rejected.
- *Single backend with admin and pos modules* — simplest to run but violates the four-application constraint and blurs team ownership. Rejected.
- *Shared DB without grants (convention only)* — ownership erodes silently. Rejected.

**Consequences.** + Atomic sales; simple ops; the DB is the integration contract. − Schema-level coupling: a migration can affect both teams → mitigated by single migration stream, CODEOWNERS per schema, views as contracts ([13 §8](../13_API_CONTRACT_STRATEGY.md#8-database-views-as-contracts)) and a grants test in CI. − Online-store columns (`onPrice`, `buffer`, …) are not created in v1; adding the online channel later means new migrations.

**Ownership.** Tech lead (database owner); schema owners per 14 §2.1.

**Implementation guidance.** Create roles and grants in migration `000_roles_and_grants`; add grants for every new table in the same migration; keep `packages/database/test/grants.test.ts` in sync with 14 §2.3.

---

## ADR-002 — Transactional outbox + LISTEN/NOTIFY + SSE for change propagation

**Decision.** Every change another app or screen must see inserts a row in `platform.app_events` in the same transaction. A trigger issues `pg_notify('vp_events', seq)`. Each backend listens, reads new rows, filters by audience and pushes them to its browsers over Server-Sent Events with `id = seq`; clients resume with `Last-Event-ID`. Clients treat events as cache-invalidation hints. The Admin bell and activity feeds are queries over the same table.

**Reasoning.** Live behaviour is confirmed (prices "live on POS", forced sign-outs, live KPIs). The outbox guarantees no event without a committed change and no committed change without an event. LISTEN/NOTIFY needs no extra infrastructure; SSE is one-way (matching the traffic), proxy-friendly and auto-reconnecting.

**Alternatives considered.** Redis pub/sub (extra service, not transactional); WebSockets (bidirectional not needed, more moving parts); polling (laggy, wasteful; kept only as resync fallback); Supabase Realtime (not in the stack).

**Consequences.** + Transactional, replayable, simple. − NOTIFY payload is only a wake-up; readers must query by `seq` (by design). − One extra DB connection per backend for LISTEN. − 30-day retention bounds replay; older gaps trigger `resync.required`.

**Ownership.** Tech lead (`@vp/server-core` OutboxListener, SseHub; `@vp/api-core/events` schemas); each backend owns the events it emits.

**Implementation guidance.** Insert events through an `outbox.emit(trx, event)` repository so emission can't happen outside a transaction. Event payload schemas live in `@vp/api-core/events.ts`; tests assert emitted payloads parse.

---

## ADR-003 — Fastify + Zod, contract-first APIs

**Decision.** Backends use Fastify 5 with `fastify-type-provider-zod`. Every endpoint's request/response schemas are Zod objects in `@vp/admin-contracts` or `@vp/pos-contracts`, merged before implementation. Frontends import the inferred types; MSW mocks are built from contract fixtures.

**Reasoning.** One schema object gives runtime validation, TypeScript types on both sides and generated OpenAPI docs — no drift between docs, backend and frontend; frontend and backend can start the same day ([13 §1](../13_API_CONTRACT_STRATEGY.md#1-contract-first-principle)).

**Alternatives considered.** Express (no first-class schema/type integration, slower); NestJS (heavier, decorator/DI framework the team must learn; overkill for two modest services); hand-written OpenAPI + codegen (two sources of truth); tRPC (couples frontends to backend implementation, awkward for SSE/cookies and non-TS consumers).

**Consequences.** + Compile-time breakage when contracts change. − Contract PRs need two reviewers (backend + consuming frontend) — intentional.

**Ownership.** Each backend team owns its contract package; tech lead owns `@vp/api-core`.

**Implementation guidance.** Contract descriptor objects (`method`, `path`, `request`, `response`, `errors`, `auth`, `idempotency`) per 13 §2.2; a contract test iterates them to ensure every route is registered with its schemas.

---

## ADR-004 — Kysely and a single migration stream

**Decision.** Data access via Kysely (type-safe SQL builder) over `pg`. One ordered migration stream in `packages/database/migrations` run by Kysely's `Migrator`; `kysely-codegen` generates `DB` types committed to the repo; CI fails if regenerated types differ.

**Reasoning.** The core of the system is transactional SQL with row locks (`FOR UPDATE`), partial unique indexes, RLS and views — an explicit SQL builder keeps that visible and testable. One database requires one migration order; per-backend migration streams would race on shared objects.

**Alternatives considered.** Prisma (weaker control over locks/raw SQL, separate engine, schema DSL); Drizzle (good option; rejected mainly to keep the schema defined once in migrations rather than in a TS schema DSL plus migrations); raw `pg` (no type safety); two migration streams (ordering conflicts).

**Consequences.** + Types reflect the real database. − Developers write SQL-shaped code (desired). − Rebases may require renaming migration timestamps (CI checks order).

**Ownership.** Tech lead owns the package; schema owners author their migrations.

**Implementation guidance.** Conventions in [14 §7](../14_DATABASE_ARCHITECTURE.md#7-migrations).

---

## ADR-005 — Integer money and quantity; server-authoritative amounts

**Decision.** Money is integer paise (`bigint`), quantity integer milli-units, percent whole integers. Line amount = `roundHalfUp(price × qty / 1000)`; bill total = subtotal rounded half-up to the rupee; round-off stored. The POS Backend recomputes every amount; client totals are previews. Calculations live once in `@vp/domain`.

**Reasoning.** Floats lose paise; the prototype showed real drift (POS B1 "₹ amount" lines, B8 two-decimal edit rounding). Server authority closes the client-only enforcement gap (G14).

**Alternatives considered.** `numeric` decimals (correct but awkward in JS — needs a decimal library everywhere); floats (wrong); client-computed totals (not trustworthy).

**Consequences.** + Exact, simple arithmetic. − Every display needs formatting via `@vp/domain` (`formatInr`, `formatQty`).

**Ownership.** Tech lead (`@vp/domain`); both backends enforce.

**Implementation guidance.** [02 §9](../02_SYSTEM_ARCHITECTURE.md#9-financial-correctness-rules) rules F1–F12; `@vp/domain` at 100 % line coverage.

---

## ADR-006 — Authentication and authorization model

**Decision.**
- *Admin:* mobile + PIN (6 digits default, OD-03) → opaque server-side session in `platform.admin_sessions`, cookie `vp_admin_sid` (HttpOnly, Secure, SameSite=Strict); lockout after 5 failures; explicit logout.
- *POS:* (1) device pairing — one-time 8-character code generated in Admin, exchanged for a long-lived device cookie `vp_pos_device`; (2) cashier sign-in with 4-digit PIN → `vp_pos_sid`; sessions in `sales.terminal_sessions` with partial unique indexes enforcing one cashier per counter and one counter per cashier; PIN lockout.
- *Authorization:* permission keys checked in backends on every request; cost/profit fields omitted from API responses for roles without `finance:view_cost_profit`; POS edit approval verified server-side with hashed PINs; cashier PINs unique among active cashiers and different from the owner approval PIN.
- All PINs hashed with Argon2id.

**Reasoning.** The design specifies the user-facing credentials (mobile + PIN; counter → name → PIN) but no security ([Unknown]); the prototype accepted any Admin sign-in and stored PINs in plain text. Opaque sessions allow instant revocation (staff leave, lock counter). Pairing stops anyone with the URL from attempting cashier PINs.

**Alternatives considered.** JWTs (no instant revocation without a denylist); OTP/SMS login (needs a provider — not in scope); no device pairing (URL + 4-digit PIN brute force; rejected, but flagged OD-06 because it adds Admin UI); email + password (design uses mobile).

**Consequences.** + Revocable, server-enforced. − Pairing adds one Admin action and one POS screen not in the design (OD-06).

**Ownership.** Admin BE (admin auth, pairing codes, PIN hashing on create/reset); POS BE (device tokens, cashier sessions, approval verification).

**Implementation guidance.** [02 §6–7](../02_SYSTEM_ARCHITECTURE.md#6-authentication-and-session-model).

---

## ADR-007 — No offline billing in v1

**Decision.** The POS requires connectivity to complete a sale. Transient failures are retried with the same `txn`; if the server stays unreachable the POS shows a blocking "Can't reach the server" state with retry, keeping the cart. The PWA caches only the app shell.

**Reasoning.** Offline is [Confirmed] not designed (no banner, queue or indicator). Offline billing adds provisional numbering, conflict resolution and stock reconciliation — a large scope the product has not asked for. The architecture keeps it addable (idempotent `txn`, server numbering, a reserved `VP-OFF-C{n}` series shown in Settings).

**Alternatives considered.** Full offline outbox (IndexedDB + provisional numbers) — deferred; read-only offline catalogue — no value without offline sale.

**Consequences.** + Much smaller, safer v1. − Internet outage stops billing → mitigation: wired connection + mobile hotspot fallback at the shop (operational note), and fast reconnect.

**Ownership.** POS FE + POS BE.

**Implementation guidance.** POS FE retry policy and states in 05; POS BE idempotency in 06.

---

## ADR-008 — Frontend stack

**Decision.**

| Concern | Admin Frontend | POS Frontend |
|---|---|---|
| Framework | React 19 + Vite + TypeScript (strict) | same |
| Routing | React Router (data router, `createBrowserRouter`), one route per sidebar page, drawers as nested/search-param state | **No URL router**: one screen with overlays driven by a typed UI state machine in Zustand (matches the confirmed single-screen design) |
| Server state | TanStack Query v5 | TanStack Query v5 |
| Client state | Local component state + small Zustand stores only where state is cross-page (e.g. preview role) | Zustand stores: `session`, `cart`, `payment`, `scale`, `ui` |
| Forms | React Hook Form + `@hookform/resolvers/zod` | Controlled inputs/keypads (forms are tiny); Zod for parsing |
| Styling | CSS Modules + CSS custom properties from `@vp/ui-tokens` | same, with `data-density="pos"` |
| Charts | Hand-built CSS/SVG components (the design uses no chart library) | — |
| PWA | — | `vite-plugin-pwa` (installable, app-shell caching, update prompt) |
| Testing | Vitest + Testing Library + MSW; Playwright E2E | same |
| Errors | `@sentry/react` → GlitchTip | same |

**Reasoning.** Matches the design: Admin is a multi-page back office (URLs, deep links, back button); POS is one fixed 1366 × 768 screen with stacked overlays and global function-key shortcuts — URL routing would add nothing and complicate keyboard focus. TanStack Query gives caching, invalidation (driven by SSE) and retries. CSS Modules keep styles local while tokens keep them consistent; no runtime CSS-in-JS cost at the counter.

**Alternatives considered.** Next.js (SSR not needed; stack says Vite); Redux Toolkit (more ceremony than needed); Tailwind (not in the stack; translating the prototype's precise inline styles into tokens + CSS Modules is more faithful); TanStack Router for Admin (strong option; React Router chosen for team familiarity); XState for POS (more formal; Zustand with a typed discriminated-union screen state is sufficient).

**Consequences.** + Small, conventional stack. − Two different navigation models — intentional, documented in each spec.

**Ownership.** Admin FE and POS FE leads.

**Implementation guidance.** 03 and 05.

---

## ADR-009 — POS hardware behind adapters

**Decision.** `ScaleAdapter` (`WebSerialScale` — 9600 baud, confirmed regex and stability rule; `ManualScale`; `DemoScale` dev-only) and `PrinterAdapter` (`BrowserPrintPrinter` — hidden iframe + `window.print()` of `@vp/receipt` output, counters run Chrome/Edge with `--kiosk-printing`; `ScreenPreviewPrinter` dev-only). Paper width from the terminal record.

**Reasoning.** Web Serial is confirmed; the print protocol is unknown. Browser printing works with any OS-installed thermal driver today; ESC/POS can be added later as another adapter without touching features.

**Alternatives considered.** QZ Tray / local print agent (extra install on every counter); WebUSB ESC/POS (device-specific, permission prompts) — future adapters.

**Consequences.** + Features never talk to hardware directly; testable with fakes. − Kiosk-printing flag must be set on each counter (setup checklist in 12).

**Ownership.** POS FE.

**Implementation guidance.** 05 hardware section.

---

## ADR-010 — WhatsApp excluded from v1

**Decision.** No WhatsApp code, dependencies or infrastructure. POS bill delivery is "Print" only; the "Print + WhatsApp" / "WhatsApp only" choices, the WhatsApp test message, Bill history "WhatsApp" and Admin Invoices "WhatsApp" are not rendered. The customer mobile remains mandatory (confirmed business requirement for customer capture and visits). `sales.bills.delivery` reserves values for later.

**Reasoning.** Project constraint.

**Consequences.** Future integration is an event consumer of `bill.completed` in the POS Backend plus UI re-enablement; no v1 boundary changes needed.

**Ownership.** Tech lead (scope); POS FE/BE (enforcement).

---

## ADR-011 — Shared package policy

**Decision.** A shared package exists only when two or more apps must produce **the same result** or speak **the same protocol**: `@vp/domain`, `@vp/api-core`, `@vp/admin-contracts`, `@vp/pos-contracts`, `@vp/database`, `@vp/server-core`, `@vp/ui-tokens`, `@vp/receipt`, plus tooling configs. UI primitives (Button, Modal, Toast, Table, Keypad) are **not** shared: Admin and POS use the same tokens but deliberately different density, motion and input models.

**Reasoning.** Shared code creates cross-team coupling and review bottlenecks; it must buy correctness (identical maths, identical wire format, identical printed receipt), not just fewer lines.

**Alternatives considered.** A shared component library (premature; would force variant flags for two interaction models); no shared packages (maths and contracts would drift).

**Consequences.** Some visual primitives are implemented twice — accepted. Revisit after v1 if both implementations converge.

**Ownership / guidance.** [07 §4](../07_PNPM_WORKSPACE_ARCHITECTURE.md#4-shared-packages); new packages need an ADR.

---

## ADR-012 — Deployment and observability

**Decision.** One MilesPay SM-L2 VPS running Docker Compose: nginx (TLS via Let's Encrypt, static frontends, reverse proxy with SSE settings), `admin-api`, `pos-api`, PostgreSQL 17 with a named volume. Migrations run as a one-off container before rollout. Nightly `pg_dump` with 14 daily + 8 weekly retention, monthly restore drill. Errors to GlitchTip via `@sentry/react` / `@sentry/node` (4 projects), PII scrubbed, tracing off. Logs: pino JSON to stdout, read with `docker logs`.

**Reasoning.** Smallest setup that is reproducible, restartable and recoverable for one shop; avoids orchestration and log stacks the project doesn't need.

**Alternatives considered.** PM2/systemd without containers (less reproducible between dev and prod); Kubernetes/Coolify (unnecessary); managed DB (stack says VPS).

**Consequences.** Single point of failure accepted for v1; recovery = restore latest dump + redeploy images (target < 1 hour, documented in the runbook).

**Ownership.** Tech lead.

**Implementation guidance.** [02 §12–13](../02_SYSTEM_ARCHITECTURE.md#12-deployment-topology-milespay-vps-sm-l2), [12 §8](../12_DEVELOPMENT_WORKFLOW.md#8-release-and-deployment).

---

## ADR-013 — Business date and document numbering

**Decision.** Timestamps are stored as UTC `timestamptz`; every financial record also stores `business_date` = calendar date in `Asia/Kolkata` (cutoff midnight, OD-10). Document numbers are allocated inside the committing transaction from `platform.number_series` with a row lock (gapless); FY-scoped series use the financial-year code (`2627`) and restart each FY (OD-11).

**Reasoning.** The prototype had no day boundary (G8) and client-side counters (collision risk). Server allocation under lock guarantees uniqueness across counters.

**Alternatives considered.** PostgreSQL sequences (not gapless; can't reset per FY cleanly); client numbering (collisions).

**Consequences.** Serialises number allocation per series — negligible at shop volume.

**Ownership.** Each backend for the series it owns (14 §4.1).

---

## ADR-014 — AI-assisted development workflow

**Decision.** All developers use Claude Code with a standard, minimal skill set ([09](../09_CLAUDE_CODE_SKILLS_GUIDE.md)): **superpowers** is the only process framework (GSD is not used on this repo); frontend teams share **one** design-truth file `.interface-design/system.md` extracted from the v3 designs (never `DESIGN.md`/`MASTER.md`); no skill may set a new visual direction. The assigned spec is the agent's primary implementation authority ([10](../10_AI_IMPLEMENTATION_GUIDELINES.md)).

**Reasoning.** The skills guide warns that stacked process frameworks, multiple design directors and rival design-truth files cause conflicting instructions. The v3 design is decided; agents must implement it, not reinvent it.

**Consequences.** Uniform agent behaviour across the team; slightly less freedom for individual tool preferences.

**Ownership.** Tech lead.

---

## ADR-015 — Repository bootstrap: layout, toolchain versions and spec reconciliations

**Status.** Accepted (bootstrap, 2026-11-29)

**Decision.**
1. **One repository, two top-level folders.** The existing docs repository (GitHub `veggie`) is the monorepo. Documentation moved to `docs/` (`git mv`, history kept) and the pnpm workspace lives in `code/`. Git-level files (`.github/`, `CLAUDE.md`, `lefthook.yml`, `.editorconfig`, `.gitattributes`, `.gitignore`) sit at the repository root. Every code path in SPEC_TECHNICAL (`apps/…`, `packages/…`, `tooling/…`, `infra/…`) is relative to `code/` ([07 §3](../07_PNPM_WORKSPACE_ARCHITECTURE.md#3-repository-layout)). `ui-refrence/` (~40 MB) and `research/` stay outside the repository as local references.
2. **Pinned versions** in `code/pnpm-workspace.yaml` `catalog:` replace the placeholder ranges of 07 §2/§6.1: Node 24 LTS, pnpm 10.34.9, TypeScript 5.9.3, React 19.3, Vite 8.4, Fastify 5.12, ESLint 9.39, Prettier 3.10, PostgreSQL 17, msw 2.15. Four versions **deviate** from the 07 placeholders because of hard compatibility constraints: **zod 4** (fastify-type-provider-zod 7 requires zod ≥ 4.1.5), **vitest 5** (Vite 8 is unsupported by vitest 3), **kysely 0.29** (migrations import from `kysely/migration`) and **@sentry/node / @sentry/react 11** (privacy is set through `dataCollection`, since `sendDefaultPii` was removed).
3. **Database roles are provisioned, not migrated.** `code/packages/database/provisioning/create-roles.sql` (run once per environment by a superuser; automatic in local Docker) creates `vp_owner`, `vp_migrator` (whose sessions `SET role vp_owner`), `vp_admin_app`, `vp_pos_app`, `vp_readonly`, the per-role timeouts and `timezone = UTC`. Migration `000_roles_and_grants` creates the seven schemas and the schema-level USAGE grants from [14 §2.3](../14_DATABASE_ARCHITECTURE.md#23-grant-matrix) (POS has no USAGE on `finance`). This refines 14 §2.3's "roles created in 000_roles_and_grants".
4. **Spec reconciliations made at bootstrap:**
   - 12 §5 opens psql as `vp_owner`, but 14 §2.2 makes that role NOLOGIN. Local psql uses the Docker superuser `postgres` or `vp_migrator`.
   - Root `tsconfig.json` solution file (07 §3) omitted: per-workspace `tsconfig.json` files are found by editors, and a references file needs `composite` projects, which conflicts with `noEmit`.
   - Backends add an optional `HOST` variable (default `127.0.0.1`; containers set `0.0.0.0`).
   - Each API declares the npm packages its tsup bundle imports through `@vp/*` packages (`pg`, `kysely`, `pino`, `@sentry/node`). Bundling them inline breaks at runtime, and `pnpm --filter <api> smoke` guards this.
   - Vendor chunk splitting uses Vite 8's `build.rolldownOptions.output.codeSplitting.groups`, because `rollupOptions.manualChunks` (03 §B.2, 05 §B.2.1) is deprecated in Vite 8 and its object form is rejected.
   - The bundle check is one shared script, `code/scripts/check-bundle.mjs`, instead of one copy per app.
   - Query-client retry predicates and global error handlers wait for each app's API client (03 §B.8.1, 05 §B.6.1). Until then queries do not retry.
5. **Not created at bootstrap** (each arrives with the first feature that needs it): Playwright E2E (`test:e2e`), seeds and `db:seed`, the admin-api CLI (`create-owner`, `pairing-code`), `SseHub` / `OutboxListener` / idempotency plugin, production Docker/nginx files, self-hosted fonts and PWA icons, and the remaining token scales.

**Reasoning.** The user asked for the code to live in the existing repository. The pinned versions are the newest mutually compatible set, which was verified with a strict-peer `pnpm install` and a green `pnpm verify`. Splitting role provisioning from migrations is forced: the migrator cannot create the role it logs in as, and passwords must not be committed.

**Alternatives considered.** A new root repository with a `git subtree` import of the docs (07 §3, original plan), rejected by the user. Keeping zod 3 by pinning fastify-type-provider-zod 4.x, rejected because it pins an outdated provider on a legacy zod line.

**Consequences.** Spec code samples written for zod 3 (`z.string().url()`) still compile, but new code uses zod 4 forms (`z.url()`). Commands run from `code/`. CI sets `working-directory: code`.

**Ownership.** Tech lead.

**Implementation guidance.** Version changes go through a `chore(deps): …` PR that edits the catalog only. Changes to provisioning must be mirrored in every environment manually and noted in the release checklist (12 §8).

---

## ADR-016 — Admin Backend bootstrap merged as one PR

**Status.** Proposed (review of PR #1, finding F-02). Needs the approvals listed below before it is Accepted.

**Decision.** PR #1 (`feature/backend`) is merged as one PR, once, although 08 §4 asks for separate PRs for contracts, migrations, shared packages, app code and docs. Every later change follows 08 §4.

**Reasoning.** It is the first Admin Backend work on an empty repository: the migrations, the contracts and the shared-package pieces were written together and depend on each other, and the POS has not started. The commits are already split by package and scope (one Conventional Commit each), so each owner can review their part commit by commit, and CI is green on the whole.

**Alternatives considered.** Splitting the branch into five PRs (shared packages; `db/*` migrations with spec 14; contracts with fixtures; admin-api; docs and CI), merged in that order. It is the default of 08 §4 and stays available if any owner prefers it; the commits map onto those PRs without rewriting code.

**Consequences.** One merge brings in work that each owner reviews in part. Approvals are given per part (below) on PR #1, and the PR records them.

| Part | Paths | Approves |
|---|---|---|
| Shared packages | `code/packages/{api-core,server-core,domain,database}` (except migrations) | Tech lead; POS backend owner for `api-core` and `server-core` |
| Migrations and spec 14 | `code/packages/database/migrations`, `docs/SPEC_TECHNICAL/14_*` | Tech lead; POS backend owner for the shared-read tables (`staff.cashiers`, `staff.terminals`, `customers`) |
| Contracts | `code/packages/admin-contracts` | Admin Frontend owner |
| New dependencies | `argon2`, `@fastify/cookie`, `@fastify/multipart`, `@fastify/rate-limit` (`code/pnpm-workspace.yaml`) | Tech lead (11 §3) |
| CI, root README and CLAUDE.md, specs 04 and 11 | `.github/`, `README.md`, `CLAUDE.md`, `docs/SPEC_TECHNICAL/` | Tech lead |
| Admin Backend app | `code/apps/admin-api` | Admin Backend owner, with one reviewer |

**Ownership.** Tech lead.

**Implementation guidance.** Approvers say on PR #1 which part they approve. If any part is refused, it is taken out into its own PR as in "Alternatives considered", and this record becomes Superseded.

---

## Template

```markdown
## ADR-0NN — <Title>

**Status.** Proposed | Accepted | Superseded by ADR-0MM
**Decision.** …
**Reasoning.** …
**Alternatives considered.** …
**Consequences.** …
**Ownership.** …
**Implementation guidance.** …
```
