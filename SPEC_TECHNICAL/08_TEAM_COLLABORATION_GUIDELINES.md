# 08 — Team Collaboration Guidelines

> **Status:** Approved baseline for v1 · **Owner:** Tech lead · **Applies to:** every developer and every AI coding agent working on Veggie Point
>
> How four teams (and their AI agents) work at the same time without stepping on each other: who owns what, how shared things change, how frontend and backend work in parallel, and when the pieces are integrated.

---

## Contents

1. [Roles](#1-roles)
2. [Ownership](#2-ownership)
3. [Collaboration rules](#3-collaboration-rules)
4. [Change protocols](#4-change-protocols)
5. [Resolving spec conflicts and open questions](#5-resolving-spec-conflicts-and-open-questions)
6. [Parallel development model](#6-parallel-development-model)
7. [Integration checkpoints and milestones](#7-integration-checkpoints-and-milestones)
8. [Communication](#8-communication)

---

## 1. Roles

| Role | Responsibilities | Count |
|---|---|---|
| **Tech lead / architect** | Owns SPEC_TECHNICAL, ADRs, shared packages (`domain`, `api-core`, `server-core`, `database`, tooling), CI, infra; approves cross-team changes; database owner | 1 |
| **Admin Frontend developer(s)** | `apps/admin-web`; co-owns `ui-tokens`; reviews `receipt` and `admin-contracts` | 1+ |
| **Admin Backend developer(s)** | `apps/admin-api`, `packages/admin-contracts`, migrations for Admin-owned schemas | 1+ |
| **POS Frontend developer(s)** | `apps/pos-web`, `packages/receipt`; co-owns `ui-tokens`; reviews `pos-contracts` | 1+ |
| **POS Backend developer(s)** | `apps/pos-api`, `packages/pos-contracts`, migrations for `sales` | 1+ |
| **Product owner** | Answers open decisions ([01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register)); accepts milestones | 1 |

One person may hold several roles in a small team; the **ownership boundaries still apply** — e.g. a developer doing both Admin Frontend and Admin Backend still makes the contract PR first.

---

## 2. Ownership

### 2.1 Application, package, contract and schema ownership

| Asset | Owner (approves changes) | Must also review |
|---|---|---|
| `apps/admin-web` | Admin FE | — |
| `apps/admin-api` | Admin BE | — |
| `apps/pos-web` | POS FE | — |
| `apps/pos-api` | POS BE | — |
| `packages/admin-contracts` (Admin API contract) | Admin BE | Admin FE |
| `packages/pos-contracts` (POS API contract) | POS BE | POS FE |
| `packages/api-core` (envelope, error registry, events) | Tech lead | owners of any event/code added |
| `packages/domain` | Tech lead | Admin BE + POS BE (both enforce it); FE lead whose preview uses the changed function |
| `packages/server-core` | Tech lead | Admin BE + POS BE |
| `packages/database` (runner, client, codegen) | Tech lead | — |
| Migrations for `platform`, `catalog`, `staff`, `finance` | Admin BE | Tech lead |
| Migrations for `inventory`, `customers` (shared-write) | Admin BE | POS BE + tech lead |
| Migrations for `sales` | POS BE | Tech lead (+ Admin BE if a contract view/column in [13 §8](13_API_CONTRACT_STRATEGY.md#8-database-views-as-contracts) changes) |
| `packages/ui-tokens` | Admin FE + POS FE jointly | — |
| `packages/receipt` | POS FE | Admin FE |
| SSE event types & payloads | Emitting backend | All consumers of that event |
| `documentation/SPEC_TECHNICAL/` | Tech lead | owner of the spec section changed |
| `documentation/` product docs | Product owner | Tech lead |
| `infra/`, CI | Tech lead | — |

These map 1:1 to [`CODEOWNERS`](07_PNPM_WORKSPACE_ARCHITECTURE.md#124-codeowners-initial).

### 2.2 Module-level ownership

Inside an app, ownership is per **feature folder** (`src/features/<feature>` or `src/modules/<module>`). At the start of each milestone the app owner assigns features to developers/agents in the tracker; **one active assignee per feature folder at a time**. Two people/agents never edit the same feature folder in parallel branches; if a task spans two features, it is split or sequenced.

| App | Feature/module folders (assignment units) |
|---|---|
| admin-web | `auth`, `shell` (sidebar, header, bell), `dashboard`, `prices`, `products`, `stock`, `customers`, `invoices`, `payments`, `reports`, `employees`, `expenses`, `pos-admin`, `staff`, `settings` |
| admin-api | `auth`, `dashboard`, `catalog` (prices, products), `inventory`, `customers`, `invoices`, `day-close`, `reports`, `payroll` (employees, payments, advances), `expenses`, `pos-admin` (terminals, cashiers, pairing), `staff`, `settings`, `activity`, `events` |
| pos-web | `pairing`, `sign-in`, `catalog` (tiles, tabs, search), `cart`, `weight-entry`, `customer`, `payment`, `sale-complete`, `bill-history` (+ edit), `cashier-menu`, `devices`, `hardware/scale`, `hardware/printer`, `shell` (top bar, toasts, shortcuts) |
| pos-api | `device`, `session`, `catalog`, `customers`, `sales`, `bills`, `edits`, `events`, `meta` |

Shared files inside an app (`app/router.tsx`, `app/providers.tsx`, `src/app.ts` route registration, `shared/`) are owned by the app lead; feature PRs may add **one line** to register a route/module, nothing more.

---

## 3. Collaboration rules

1. **Feature branches only** ([07 §12](07_PNPM_WORKSPACE_ARCHITECTURE.md#12-git-workflow-branching-and-pull-requests)); no direct commits to `main`.
2. **Every change through a pull request** with CODEOWNER review; required checks green.
3. **No silent interface changes.** Contracts, event payloads, DB views listed as contracts, `@vp/domain` signatures and exported package APIs change only through §4.
4. **Shared package changes are announced** in the team channel with the PR link *before* merge, naming the dependent teams; dependents have one working day to object.
5. **API contract changes are documented** in the contract package `CHANGELOG.md` and announced.
6. **Schema changes follow migration conventions** ([14 §7](14_DATABASE_ARCHITECTURE.md#7-migrations)) and update doc 14 in the same PR.
7. **No overlapping ownership of files**: one assignee per feature folder; cross-app edits are forbidden in a single branch (a POS FE branch never edits `apps/pos-api`).
8. **Specs before code**: if a needed behaviour is not in your spec, stop and raise it (§5) — don't implement a guess.
9. **AI agents follow the same rules** as humans and are given an explicit allowed-paths list ([10](10_AI_IMPLEMENTATION_GUIDELINES.md)). The human who opens the PR is accountable for agent output.

---

## 4. Change protocols

### 4.1 API contract change

```mermaid
sequenceDiagram
    actor BE as Backend dev
    actor FE as Frontend dev
    participant C as contracts package
    participant Main as main
    BE->>C: branch contract/<api>/<desc>: schemas + fixtures + CHANGELOG
    BE->>FE: announce PR link (team channel)
    FE->>C: review: usable? states covered? naming?
    BE->>Main: merge after BE owner + FE owner approve
    par
        BE->>BE: implement route (feat/<api>/...)
    and
        FE->>FE: build UI on MSW mocks (feat/<web>/...)
    end
    FE->>FE: switch mocks off at integration checkpoint
```

- **Additive** changes: one PR, two approvals.
- **Breaking** changes: expand → migrate consumers → contract, each its own PR ([13 §10](13_API_CONTRACT_STRATEGY.md#10-contract-change-process-and-compatibility)).

### 4.2 Database schema change

1. Update [14](14_DATABASE_ARCHITECTURE.md) (table/columns/grants) in a `db/<schema>/<desc>` branch together with the migration and regenerated types.
2. Reviewers: schema owner + tech lead (+ other backend if shared-write table or contract view).
3. Expand/contract for anything that removes or renames.
4. Merge before code that depends on it.

### 4.3 Shared package change (`domain`, `api-core`, `server-core`, `ui-tokens`, `receipt`)

1. Open a PR that changes only the package (plus its tests) — no app code.
2. Announce to dependent teams; one working day for objections.
3. If the change alters a calculation in `@vp/domain`, the PR description must state the product-doc source and include before/after examples.
4. Apps adopt in their own PRs.

### 4.4 Spec change

Spec text changes go through a `docs/<spec>/<desc>` PR reviewed by the tech lead and the owner of the affected spec. A spec change that alters another team's work requires that team's approval too.

---

## 5. Resolving spec conflicts and open questions

| Situation | Action | Who decides |
|---|---|---|
| Your spec is silent on a behaviour you need | Add a local open question (`AF/AB/PF/PB-OQ-n`) in your spec via docs PR with a proposed default; ask in channel | App owner; promote to [01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register) if product-level |
| Two specs contradict each other | Stop the affected work; open an issue tagged `spec-conflict` linking both sections | Tech lead within 1 working day |
| Spec contradicts product docs | Product docs win for *what*; tech lead fixes the spec | Tech lead (+ product owner if requirements unclear) |
| Product decision needed | Entry in 01 §6 with default; build the default behind a clearly named constant/setting | Product owner |
| Disagreement in review | Author and reviewer discuss once; unresolved → tech lead decides; record as ADR if architectural | Tech lead |

---

## 6. Parallel development model

**Goal:** each developer can work independently from day one, and integration is a non-event.

| Enabler | How |
|---|---|
| API contracts before implementation | Contract PRs merge first ([13 §1](13_API_CONTRACT_STRATEGY.md#1-contract-first-principle)); backend and frontend start from the same merged contract |
| Shared TypeScript contract strategy | Zod schemas in contract packages → inferred types used by both sides; breaking changes fail compilation in the consumer |
| Mock API strategy | Frontends run on MSW handlers built from contract fixtures (`VITE_API_MOCKS=true`) including scripted SSE sequences; backends test with Fastify `inject` and `.http` files ([13 §9](13_API_CONTRACT_STRATEGY.md#9-mock-strategy-for-parallel-development)) |
| Local integration | `pnpm db:up && pnpm db:migrate && pnpm db:seed` then `pnpm dev:admin` or `pnpm dev:pos`; Vite proxies to local APIs ([07 §10](07_PNPM_WORKSPACE_ARCHITECTURE.md#10-environment-configuration)) |
| Independent test environments | Each developer's own local DB (Docker); CI uses a fresh PostgreSQL per run; E2E uses demo seed; staging is shared and reset nightly from demo seed |
| Hardware independence | POS FE uses `DemoScale` / `ScreenPreviewPrinter` adapters in dev; real hardware only at checkpoints |
| Version compatibility | Same-commit deploys; contract changes keep the previous frontend working for one deploy; POS checks `minClientVersion` |

### 6.1 Suggested build order (dependency-aware)

```mermaid
flowchart LR
    B0["M0 Bootstrap<br/>repo, tooling, packages skeleton,<br/>roles+grants, required seeds"] --> C1["M1 Contracts & data<br/>all v1 tables, contracts for M2 scope,<br/>domain maths with tests"]
    C1 --> M2A["M2 Admin core<br/>auth, products, prices, stock,<br/>cashiers & terminals, pairing"]
    C1 --> M2P["M2 POS core<br/>pairing, sign-in, catalogue,<br/>cart, weight, payment, sale"]
    M2A --> I1{{"Checkpoint I1<br/>price change → POS;<br/>sale → Admin; lock → POS"}}
    M2P --> I1
    I1 --> M3A["M3 Admin money & people<br/>customers/udhaar, invoices, day close,<br/>reports, dashboard, employees, expenses"]
    I1 --> M3P["M3 POS after-sale<br/>bill history, edits/refunds/voids,<br/>reprint, cashier menu, devices"]
    M3A --> I2{{"Checkpoint I2<br/>full E2E suite green"}}
    M3P --> I2
    I2 --> M4["M4 Hardening<br/>security review, perf, real hardware,<br/>backup/restore drill, staging soak"]
    M4 --> GO["Go-live"]
```

Within M2/M3 the four teams work concurrently; the only cross-team waits are contract merges and the checkpoints.

**POS prerequisites delivered in M0/M1 (so POS teams never wait on Admin features):** tech lead — `@vp/domain`, `@vp/api-core`, `@vp/server-core`, the `@vp/database` package (runner, codegen, `000_roles_and_grants`, grants test); schema owners — **all** v1 migrations for their schemas, merged by the end of M1 (Admin BE: `platform`, `catalog`, `inventory`, `staff`, `finance`, `customers`; POS BE: `sales`), per [14 §7](14_DATABASE_ARCHITECTURE.md#7-migrations); Admin BE — required seed, demo seed (cashiers with hashed demo PINs, terminals, products, `price_history` rows), `store_settings.owner_approver_name`, and the dev-only `cli pairing-code` command ([04](04_ADMIN_BACKEND_SPEC.md)). Admin BE must append a `catalog.price_history` row on every price change from its first catalogue PR (POS price-capture tolerance depends on it).

---

## 7. Integration checkpoints and milestones

| Checkpoint | Entry criteria | Exit criteria (all must pass) |
|---|---|---|
| **I0 — Contracts ready** (end of M1) | Contract PRs for M2 endpoints merged; migrations for all v1 tables merged | Frontends compile against contracts; MSW mocks running; grants test green |
| **I1 — Live loop** (end of M2) | Admin catalogue/POS-admin endpoints and POS sale path implemented | E2E journeys 2, 3, 6, 7 from [11 §7.1](11_ENGINEERING_STANDARDS.md#71-pyramid) green with mocks **off**; SSE propagation < 2 s locally |
| **I2 — Feature complete** (end of M3) | All v1 spec sections implemented | Full E2E suite green; no open `spec-conflict` issues; all open decisions either answered or defaulted and listed |
| **I3 — Release candidate** (end of M4) | Staging deploy | Security review done (`/security-review` + manual checklist); real counter PC test with scale and printer; restore drill done; product owner acceptance |

At each checkpoint the tech lead runs a 30-minute integration review with all teams: demo, failing cases, contract drift, next contracts needed.

---

## 8. Communication

| Channel | Use |
|---|---|
| Team chat channel `#veggiepoint-dev` | Announcements of contract/schema/shared-package PRs (template: "📣 CONTRACT/SCHEMA/PACKAGE change: <what>, affects <teams>, PR <link>, merge after <time>") |
| Issue tracker | One ticket per spec section or sub-section; labels `app:*`, `type:*`, `spec-conflict`, `open-decision`, `blocked` |
| Daily async update (written) | Yesterday / today / blocked-by (with ticket links) |
| Weekly 30-min sync | Milestone progress, open decisions needing product input, upcoming contracts |
| PR descriptions | The record of *why*; link spec sections and ADRs |
