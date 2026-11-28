# 07 — pnpm Workspace & Monorepo Architecture

> **Status:** Approved baseline for v1 · **Owner:** Tech lead (workspace root, tooling, shared packages) · **Applies to:** every developer and AI agent
>
> Defines the repository layout, package boundaries, dependency rules and how they are enforced, toolchain versions, scripts, environment configuration and the Git workflow. Team process (ownership, reviews, communication) is in [08](08_TEAM_COLLABORATION_GUIDELINES.md); day-to-day commands in [12](12_DEVELOPMENT_WORKFLOW.md).

---

## Contents

1. [Goals](#1-goals)
2. [Toolchain](#2-toolchain)
3. [Repository layout](#3-repository-layout)
4. [Shared packages](#4-shared-packages)
5. [Dependency rules and enforcement](#5-dependency-rules-and-enforcement)
6. [Workspace configuration files](#6-workspace-configuration-files)
7. [TypeScript configuration](#7-typescript-configuration)
8. [Linting, formatting, Git hooks](#8-linting-formatting-git-hooks)
9. [Scripts](#9-scripts)
10. [Environment configuration](#10-environment-configuration)
11. [Build and test workflows (CI)](#11-build-and-test-workflows-ci)
12. [Git workflow, branching and pull requests](#12-git-workflow-branching-and-pull-requests)
13. [Bootstrapping the repository](#13-bootstrapping-the-repository)

---

## 1. Goals

| Goal | How the layout achieves it |
|---|---|
| Four teams work in parallel without touching each other's files | One directory per application; `CODEOWNERS` per directory; shared code only in `packages/` with named owners |
| No accidental coupling | pnpm strict (non-hoisted) `node_modules` — an app can only import packages it declares; dependency-cruiser rules in CI |
| No circular dependencies | Packages are layered (§5.1); dependency-cruiser `no-circular` |
| Each app runs and tests independently | Every app has its own `dev`, `build`, `test`, `typecheck`, `lint` scripts runnable via `pnpm --filter` |
| One consistent toolchain | Pinned Node/pnpm, shared tsconfig and ESLint packages |

---

## 2. Toolchain

| Tool | Version policy | Pinned by |
|---|---|---|
| Node.js | **24 LTS** (Active LTS during this build) | `.nvmrc` (`24`), `"engines": {"node": ">=24 <25"}`, Docker base image `node:24-alpine` |
| pnpm | **10.x** | `"packageManager": "pnpm@10.x.y"` in root `package.json` (exact patch chosen at bootstrap); enable with `corepack enable` |
| TypeScript | 5.x, **one version for the whole repo** | root `devDependencies`, exact version |
| React | 19.x | catalog (§6.1) |
| Vite | latest major at bootstrap (≥ 6) | catalog |
| Fastify | 5.x | catalog |
| PostgreSQL | 17 (Docker `postgres:17-alpine`) | `infra/docker-compose.dev.yml` |

Exact versions are fixed in the root catalog at bootstrap and changed only by the tech lead in a dedicated PR ("chore(deps): …").

---

## 3. Repository layout

```text
<repo>/                                   # git repository root (GitHub: veggie)
├── docs/                                 # product docs + SPEC_TECHNICAL (this folder)
├── .github/  CLAUDE.md  lefthook.yml  .editorconfig  .gitattributes  .gitignore
└── code/                                 # pnpm workspace root — every code path in these specs is relative to code/
├── apps/
│   ├── admin-web/                        # @vp/admin-web      — Admin Frontend team
│   ├── admin-api/                        # @vp/admin-api      — Admin Backend team
│   ├── pos-web/                          # @vp/pos-web        — POS Frontend team
│   └── pos-api/                          # @vp/pos-api        — POS Backend team
├── packages/
│   ├── domain/                           # @vp/domain         — Tech lead (+ BE leads review)
│   ├── api-core/                         # @vp/api-core       — Tech lead
│   ├── admin-contracts/                  # @vp/admin-contracts — Admin Backend team
│   ├── pos-contracts/                    # @vp/pos-contracts  — POS Backend team
│   ├── database/                         # @vp/database       — Tech lead (DB owner); schema folders per team
│   ├── server-core/                      # @vp/server-core    — Tech lead (+ BE leads review)
│   ├── ui-tokens/                        # @vp/ui-tokens      — Admin FE lead + POS FE lead jointly
│   └── receipt/                          # @vp/receipt        — POS FE team (Admin FE reviews)
├── tooling/
│   ├── tsconfig/                         # @vp/tsconfig       — Tech lead
│   └── eslint-config/                    # @vp/eslint-config  — Tech lead
├── infra/
│   ├── docker-compose.dev.yml            # local PostgreSQL (+ optional GlitchTip)
│   ├── docker-compose.prod.yml           # VPS stack (nginx, admin-api, pos-api, postgres)
│   ├── nginx/                            # site configs for admin.<domain>, pos.<domain>
│   ├── docker/                           # Dockerfile.api (shared multi-stage, ARG APP)
│   └── scripts/                          # backup.sh, restore-drill.sh, deploy.sh
├── .claude/                              # project-scope Claude Code settings & skills (see 09)
├── .github/
│   ├── CODEOWNERS
│   ├── pull_request_template.md
│   └── workflows/ci.yml
├── .dependency-cruiser.cjs
├── .editorconfig  .gitignore  .nvmrc  .prettierrc.json
├── CLAUDE.md                             # agent entry point → points to SPEC_TECHNICAL (see 10)
├── eslint.config.js                      # imports @vp/eslint-config
├── lefthook.yml
├── package.json                          # root scripts only; no runtime deps
├── pnpm-workspace.yaml
└── tsconfig.json                         # solution file for editor (references)
```

> **Repository layout (bootstrap, 2026-11-29 — ADR-015):** one Git repository (the existing docs repository, GitHub `veggie`) holds documentation in `docs/` and the pnpm workspace in `code/`. Throughout SPEC_TECHNICAL, code paths (`apps/…`, `packages/…`, `tooling/…`, `infra/…`) are relative to `code/`; `.github/`, `CLAUDE.md`, `lefthook.yml` and the Git dotfiles live at the repository root. `ui-refrence/`, `research/` and the old root notes stay **outside** the repository at `d:eggiepoint\` (local reference only; `ui-refrence/` is ~40 MB). `BUILD-AND-DEPLOY-GUIDE.md` is **superseded** by this folder (it assumes Next.js/Supabase/Vercel, which conflicts with the established stack).

### 3.1 Application skeletons (summary — each spec details its own)

```text
apps/admin-web/                 apps/pos-web/                   apps/admin-api/ and apps/pos-api/
├── index.html                  ├── index.html                  ├── src/
├── vite.config.ts              ├── vite.config.ts              │   ├── main.ts            # starts server
├── src/                        ├── public/manifest.webmanifest │   ├── app.ts             # buildApp(): Fastify instance
│   ├── main.tsx                ├── src/                        │   ├── config/env.ts
│   ├── app/ (router, providers)│   ├── main.tsx                │   ├── plugins/           # auth, rbac, sse
│   ├── features/<feature>/     │   ├── app/ (providers, shell) │   ├── modules/<module>/
│   │   ├── api/  components/   │   ├── features/<feature>/     │   │   ├── <m>.routes.ts
│   │   ├── hooks/ routes/      │   ├── hardware/ (scale,printer)│  │   ├── <m>.service.ts
│   │   └── index.ts            │   ├── shared/                 │   │   ├── <m>.repository.ts
│   ├── shared/ (ui, lib, api)  │   └── mocks/                  │   │   └── <m>.test.ts
│   └── mocks/                  └── test/ e2e/                  │   └── shared/
└── test/ e2e/                                                  ├── test/ (integration, contract)
                                                                └── requests/*.http
```

Feature folders are the unit of ownership inside an app (module-level ownership in [08 §2.2](08_TEAM_COLLABORATION_GUIDELINES.md#22-module-level-ownership)). A feature exposes its public surface through `index.ts`; other features import only from that index (ESLint `no-restricted-imports` pattern `@/features/*/*`).

---

## 4. Shared packages

For each shared package: why it exists, consumers, what it may and must not contain, and how direction is enforced.

### `@vp/domain` — business calculations
| | |
|---|---|
| **Why** | Values computed in a frontend preview must equal the backend's authoritative value to the paise (bill totals, price-from-cost, approval rule, salary status). Two implementations would drift. |
| **Consumers** | all four apps |
| **May contain** | Pure functions and types: `money` (paise arithmetic, `roundHalfUp`, `formatInr(paise, { decimals: 'auto' \| 2 })` — whole rupees by default, 2 decimals for line amounts, `formatSignedInr` for deltas "− ₹60"), `labels` (`unitLabel`, `fullName` → "Potato (Aloo)"), `display` (`formatAgo(instant, now)` — just now / {m} min ago / {h} h {m} m ago / Yesterday / DD-MM-YYYY; `formatTenure(joinedOn, today)` "2 yr 4 mo"; `formatDateRange(from, to)`), `input` (`parseInrInput(text) → Paise | null`, `parseQtyInput(text, unit) → QtyMilli | null`), `quantity` (milli-units, `formatQty` "1.250 kg"/"250 g"), `bill` (`lineAmount`, `billTotals`), `pricing` (`priceFromCost`, `marginFromPrice`, big-change detection), `approval` (`needsApproval`), `payroll` (`payStatus` = prototype `empPay`), `codes` (format/parse `VP-C-2627-000213`, `fyCode(date)`), `dates` (`businessDate(instant)` Asia/Kolkata), `mobile` (normalise/format). Constants: units, categories, reasons, enums. |
| **Must not contain** | IO, HTTP, database, React, Zod request schemas (those are contracts), environment access, `Date.now()` without injection |
| **Rules** | 100 % unit-test line coverage (it's small and critical). Every function documents the product source it implements (doc + line). Changes need approval from tech lead + both backend leads. |
| **Depends on** | nothing (zero runtime dependencies) |

### `@vp/api-core` — shared wire primitives
| | |
|---|---|
| **Why** | Both APIs must emit the identical error envelope, pagination shape and event envelope; both frontends parse them with one helper. |
| **Consumers** | all four apps, both contract packages |
| **May contain** | `ErrorEnvelope`, `ERROR_CODES` registry, `CursorPage`, cursor helpers, primitive Zod schemas (`Paise`, `QtyMilli`, `MobileNumber`, `BusinessDate`, code regexes), SSE envelope + all event payload schemas |
| **Must not contain** | Endpoint schemas, business rules, Fastify or React code |
| **Depends on** | `zod`, `@vp/domain` (enums only) |

### `@vp/admin-contracts` / `@vp/pos-contracts`
| | |
|---|---|
| **Why** | Contract-first parallel work; compile-time type safety across the frontend/backend boundary (ADR-003). |
| **Consumers** | admin-web + admin-api / pos-web + pos-api — **never cross** |
| **May contain** | Zod schemas, endpoint descriptor objects, fixtures, `CHANGELOG.md` |
| **Must not contain** | Implementation, HTTP client code, defaults that encode business rules |
| **Depends on** | `zod`, `@vp/api-core`, `@vp/domain` |

### `@vp/database`
| | |
|---|---|
| **Why** | One database, one migration stream, one generated type file (ADR-004). |
| **Consumers** | admin-api, pos-api **only** (frontends must never depend on it) |
| **May contain** | `migrations/`, `seeds/`, `src/generated/db.ts` (kysely-codegen), `src/client.ts` (`createDb(connectionString)` → `Kysely<DB>`), `src/listen.ts` (LISTEN helper), `test/grants.test.ts` |
| **Must not contain** | Business queries (repositories live in each backend), service logic |
| **Depends on** | `kysely`, `pg` |

### `@vp/server-core`
| | |
|---|---|
| **Why** | The error envelope, request-id propagation, log redaction, SSE fan-out and GlitchTip setup must behave identically in both backends; they are infrastructure, not business logic. |
| **Consumers** | admin-api, pos-api |
| **May contain** | `AppError` hierarchy, Fastify error-handler plugin, request-id plugin, `createLogger()` (pino with redaction paths), `loadEnv(schema)`, `SseHub` (per-client streams, heartbeat, replay), `OutboxListener` (LISTEN `vp_events` → callback), `initGlitchTip()`, `idempotency` plugin (parameterised by table name), health routes |
| **Must not contain** | Permission maps, routes, repositories, anything that names a business entity |
| **Depends on** | `fastify`, `pino`, `@sentry/node`, `zod`, `@vp/api-core`, `@vp/database` (types for LISTEN helper) |

### `@vp/ui-tokens`
| | |
|---|---|
| **Why** | One brand: identical palette, fonts, status colours and icons in both apps (design extraction §A.11). |
| **Consumers** | admin-web, pos-web |
| **May contain** | `tokens.css` (CSS custom properties under `:root`, POS overrides under `[data-density="pos"]`: ≤ 120 ms linear for **transitions that gate interaction** — decorative feedback keeps the v3 durations (price flash 1 s, shake 300 ms, printer 400 ms, check-draw 200 ms) — and larger control heights; plus named tokens for the design's one-off colours, e.g. `#FFFDF5` changed edit line, `#C2CCC6` empty-state icon, `#CDE8D7` muted text on forest; and the non-colour scales both apps need: `--z-*` (5/30/40/41/50/51/60/80/90), `--dur-instant/fast/base/medium/slow`, `--ease-standard/decelerate/accelerate`, `--r-*` radii, `--space-*` (4-pt), `--shadow-float/dialog/drawer/toast/login/cta`, Admin control heights 32/40/44/48/52, and the chart palette in `tokens.ts`), `tokens.ts` (same values as TS constants for charts/canvas), `fonts.css` (self-hosted Plus Jakarta Sans, Inter, JetBrains Mono, Noto Sans Devanagari, Caveat — no Google Fonts CDN at runtime so counters render without third-party requests), `icons/` (React SVG icon components, 1.75 stroke), `Logo` component |
| **Must not contain** | Interactive components (Button, Modal, …), layout, app-specific copy |
| **Depends on** | `react` (peer) |

### `@vp/receipt`
| | |
|---|---|
| **Why** | Admin "Invoices" thermal preview and POS printed bill are the same document. |
| **Consumers** | pos-web (print), admin-web (preview) |
| **May contain** | `ReceiptModel` type, `<ThermalReceipt model paper="80" \| "58" />`, print CSS (`@page` sizes), formatting via `@vp/domain` |
| **Must not contain** | Data fetching, contract imports (each app maps its own DTO → `ReceiptModel`), printing transport (that is the POS `PrinterAdapter`) |
| **Depends on** | `react` (peer), `@vp/domain`, `@vp/ui-tokens` |

### `@vp/tsconfig`, `@vp/eslint-config`
Tooling only; no runtime code.

### Adding a new shared package
Requires an ADR in [decisions/](decisions/README.md) answering the five questions above (why, consumers, may contain, must not contain, enforcement) and approval by the tech lead. "Two apps have similar code" is **not** sufficient; "two apps must produce the same result or speak the same protocol" is.

---

## 5. Dependency rules and enforcement

### 5.1 Allowed dependency direction

```mermaid
flowchart TD
    AW["apps/admin-web"] --> AC["admin-contracts"]
    AW --> UT["ui-tokens"]
    AW --> RC["receipt"]
    PW["apps/pos-web"] --> PC["pos-contracts"]
    PW --> UT
    PW --> RC
    AA["apps/admin-api"] --> AC
    AA --> SC["server-core"]
    AA --> DB["database"]
    PA["apps/pos-api"] --> PC
    PA --> SC
    PA --> DB
    AC --> CORE["api-core"]
    PC --> CORE
    SC --> CORE
    SC --> DB
    RC --> UT
    RC --> DOM["domain"]
    CORE --> DOM
    AW --> DOM
    PW --> DOM
    AA --> DOM
    PA --> DOM
```

### 5.2 Forbidden (CI fails)

| Rule (dependency-cruiser name) | From | To |
|---|---|---|
| `no-app-to-app` | any `apps/*` | any other `apps/*` |
| `no-frontend-to-server` | `apps/*-web`, `packages/ui-tokens`, `packages/receipt` | `packages/database`, `packages/server-core`, `pg`, `kysely`, `fastify` |
| `no-cross-contracts` | `apps/admin-*` | `packages/pos-contracts`; `apps/pos-*` → `packages/admin-contracts` |
| `no-package-to-app` | `packages/*` | `apps/*` |
| `domain-is-pure` | `packages/domain` | anything except relative files |
| `no-circular` | any | any cycle |
| `no-deep-feature-import` | `apps/*/src/features/A/**` | `apps/*/src/features/B/**` except `B/index.ts` |
| `no-orphans` (warn) | — | unused files |

**Enforcement layers:** (1) pnpm only links declared dependencies, so an undeclared import fails to resolve; (2) `pnpm lint:deps` runs dependency-cruiser on every PR; (3) `CODEOWNERS` requires the package owner's review for any change in `packages/*`.

---

## 6. Workspace configuration files

### 6.1 `pnpm-workspace.yaml`

```yaml
packages:
  - "apps/*"
  - "packages/*"
  - "tooling/*"

catalog:
  react: ^19.0.0
  react-dom: ^19.0.0
  zod: ^3.24.0          # exact versions fixed at bootstrap
  typescript: 5.x.y
  vitest: ^3.0.0
  "@tanstack/react-query": ^5.0.0
  fastify: ^5.0.0
  kysely: ^0.27.0
  pg: ^8.13.0
  "@sentry/react": ^9.0.0
  "@sentry/node": ^9.0.0

onlyBuiltDependencies:
  - argon2
  - esbuild
```

Apps reference shared versions as `"react": "catalog:"` so the whole repo moves together.

### 6.2 `.npmrc`

```ini
auto-install-peers=true
strict-peer-dependencies=true
link-workspace-packages=true
prefer-workspace-packages=true
save-workspace-protocol=rolling
# do NOT set shamefully-hoist / node-linker=hoisted — strict isolation is a boundary control
```

### 6.3 Package naming and `package.json` conventions

| Convention | Rule |
|---|---|
| Scope | `@vp/` for every workspace package; `"private": true` everywhere (nothing is published) |
| Names | apps: `@vp/<surface>-<web\|api>`; packages: `@vp/<noun>` |
| Internal deps | `"@vp/domain": "workspace:*"` |
| Exports | Internal packages export **TypeScript source** (`"exports": { ".": "./src/index.ts" }`); Vite bundles them for frontends, `tsup` bundles them into backend `dist/` (`noExternal: [/^@vp\//]`). No per-package build step → no stale `dist` problems. |
| Scripts | every workspace has `typecheck`, `lint`, `test`; apps add `dev`, `build`, `start` (APIs) / `preview` (webs) |

---

## 7. TypeScript configuration

`tooling/tsconfig/` provides:

| File | Extends | Key options |
|---|---|---|
| `base.json` | — | `"strict": true`, `"noUncheckedIndexedAccess": true`, `"exactOptionalPropertyTypes": true`, `"noImplicitOverride": true`, `"noFallthroughCasesInSwitch": true`, `"useUnknownInCatchVariables": true`, `"verbatimModuleSyntax": true`, `"isolatedModules": true`, `"skipLibCheck": true`, `"target": "ES2023"`, `"module": "ESNext"`, `"moduleResolution": "Bundler"`, `"resolveJsonModule": true`, `"forceConsistentCasingInFileNames": true` |
| `react.json` | base | `"jsx": "react-jsx"`, `"lib": ["ES2023", "DOM", "DOM.Iterable"]`, `"types": ["vite/client"]` |
| `node.json` | base | `"lib": ["ES2023"]`, `"types": ["node"]` |
| `library.json` | base | for `packages/*` (no DOM unless the package is UI) |

Each workspace `tsconfig.json` extends one of these and sets `"noEmit": true` (bundlers emit). Path alias inside apps: `"@/*": ["./src/*"]` (mirrored in `vite.config.ts` / `tsup` config). Type checking: `pnpm typecheck` runs `tsc --noEmit -p` in every workspace (parallel). `// @ts-ignore` is forbidden; `// @ts-expect-error <reason>` requires a reviewer's approval ([11 §2](11_ENGINEERING_STANDARDS.md#2-typescript)).

---

## 8. Linting, formatting, Git hooks

| Tool | Configuration |
|---|---|
| ESLint 9 (flat config) | `@vp/eslint-config` exports `base` (typescript-eslint `strictTypeChecked` + `stylisticTypeChecked`, `import-x` order, `no-restricted-imports` for deep feature imports), `react` (react, react-hooks, jsx-a11y), `node`. Root `eslint.config.js` maps globs to configs. Lint errors fail CI; no `eslint-disable` without an inline reason. |
| Prettier 3 | `{ "singleQuote": true, "trailingComma": "all", "printWidth": 100, "semi": true }`; ESLint does not format (no `eslint-plugin-prettier`). |
| dependency-cruiser | `.dependency-cruiser.cjs` with §5.2 rules. |
| lefthook | `pre-commit`: Prettier + ESLint on staged files (`--no-warn-ignored`); `commit-msg`: commitlint (Conventional Commits). `pre-push`: `pnpm typecheck` for changed workspaces. Hooks are a convenience; CI is the gate (`--no-verify` is not forbidden locally but CI re-runs everything). |
| EditorConfig | LF line endings, UTF-8, 2-space indent — matters on Windows dev machines (`.gitattributes`: `* text=auto eol=lf`). |

---

## 9. Scripts

Root `package.json` (orchestration only):

| Script | Command | Purpose |
|---|---|---|
| `dev` | `pnpm -r --parallel --filter "./apps/*" dev` | all four apps (needs DB up) |
| `dev:admin` | `pnpm --parallel --filter @vp/admin-web --filter @vp/admin-api dev` | Admin pair |
| `dev:pos` | `pnpm --parallel --filter @vp/pos-web --filter @vp/pos-api dev` | POS pair |
| `db:up` / `db:down` | `docker compose -f infra/docker-compose.dev.yml up -d` / `down` | local PostgreSQL |
| `db:migrate` | `pnpm --filter @vp/database migrate:latest` | apply migrations |
| `db:codegen` | `pnpm --filter @vp/database codegen` | regenerate Kysely types |
| `db:seed` | `pnpm --filter @vp/database seed:required && pnpm --filter @vp/database seed:demo` | local data |
| `db:reset` | drop + migrate + seed (refuses unless `NODE_ENV=development`) | clean slate |
| `build` | `pnpm -r --filter "./apps/*" build` | production builds |
| `build:test` | `pnpm --filter @vp/pos-web build:test` (`vite build --mode test`) | POS build that includes `DemoScale`/`ScreenPreviewPrinter`, used only by E2E |
| `check:bundle` | `pnpm --filter @vp/pos-web check:bundle && pnpm --filter @vp/admin-web check:bundle` | gzip budgets ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules)) + grep that production bundles contain no fakes and no WhatsApp strings |
| `typecheck` | `pnpm -r --parallel typecheck` | all workspaces |
| `lint` | `pnpm -r --parallel lint && pnpm lint:deps` | ESLint + boundaries |
| `lint:deps` | `depcruise apps packages --config .dependency-cruiser.cjs` | boundaries |
| `format` / `format:check` | `prettier --write .` / `prettier --check .` | formatting |
| `test` | `pnpm -r --parallel test` | unit + integration (needs DB for API tests) |
| `test:e2e` | `pnpm --filter @vp/admin-web e2e && pnpm --filter @vp/pos-web e2e` | Playwright |
| `verify` | `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test` | what CI runs; run before opening a PR |

Run anything for one workspace with `pnpm --filter <name> <script>`; for a workspace and everything it depends on: `pnpm --filter <name>... <script>`; for everything affected by your branch: `pnpm --filter "...[origin/main]" test`.

---

## 10. Environment configuration

| Rule | Detail |
|---|---|
| Files | Each app has a committed `.env.example` listing every variable with a safe placeholder and a comment. Real values in `.env` (git-ignored) locally; on the VPS in `/etc/veggiepoint/<app>.env` (mode 600, root-owned), passed to containers via `env_file`. |
| Validation | Backends: `loadEnv(EnvSchema)` from `@vp/server-core` at startup — invalid/missing → process exits with a list of problems. Frontends: `src/config/env.ts` parses `import.meta.env` with Zod at module load. |
| Public vs secret | Only `VITE_`-prefixed variables reach frontend bundles, and they must be non-secret (API base path, GlitchTip DSN, release name, feature flags). |
| Secrets | DB passwords, session pepper, GlitchTip auth token for source-map upload — never committed, never in frontend env, never logged. |

### 10.1 Variables

| App | Variable | Example / note |
|---|---|---|
| admin-api | `NODE_ENV`, `PORT` (`4001`), `DATABASE_URL` (role `vp_admin_app`), `SESSION_PEPPER` (32+ random bytes, base64), `FILES_DIR`, `GLITCHTIP_DSN`, `RELEASE`, `LOG_LEVEL`, `PUBLIC_ORIGIN` (`https://admin.<domain>`) | |
| pos-api | `NODE_ENV`, `PORT` (`4002`), `DATABASE_URL` (role `vp_pos_app`), `SESSION_PEPPER`, `GLITCHTIP_DSN`, `RELEASE`, `LOG_LEVEL`, `PUBLIC_ORIGIN` (`https://pos.<domain>`), `MIN_CLIENT_VERSION` | |
| database | `MIGRATION_DATABASE_URL` (role `vp_migrator`), `ALLOW_DEMO_SEED` | demo seed refuses when `NODE_ENV=production` |
| admin-web | `VITE_API_BASE` (`/api/admin/v1`), `VITE_GLITCHTIP_DSN`, `VITE_RELEASE`, `VITE_API_MOCKS` (`false`) | |
| pos-web | `VITE_API_BASE` (`/api/pos/v1`), `VITE_GLITCHTIP_DSN`, `VITE_RELEASE`, `VITE_API_MOCKS`, `VITE_ENABLE_DEMO_SCALE` (dev only) | |

Local development: Vite dev servers proxy `/api/admin` → `http://localhost:4001` and `/api/pos` → `http://localhost:4002`, so the same-origin cookie model works locally (admin-web on 5173, pos-web on 5174).

---

## 11. Build and test workflows (CI)

CI provider: GitHub Actions is assumed ([Open] OD-29 — code hosting is not specified; the job list is provider-neutral).

```mermaid
flowchart LR
    PR["Pull request"] --> I["install<br/>pnpm install --frozen-lockfile"]
    I --> Q["format:check · lint · lint:deps · typecheck"]
    I --> U["unit tests<br/>domain, contracts, web components"]
    I --> D["postgres service<br/>migrate + codegen diff check + grants test"]
    D --> A["API integration & contract tests<br/>admin-api, pos-api"]
    Q --> B["build all apps"]
    U --> B
    A --> B
    B --> E["E2E (Playwright)<br/>against built apps + demo seed"]
    E --> OK["required checks green → merge allowed"]
```

| Job | Runs | Required to merge |
|---|---|---|
| `quality` | format:check, lint, lint:deps, typecheck | yes |
| `unit` | Vitest for packages and web apps | yes |
| `db` | migrations on a fresh PostgreSQL 17 service, `codegen` diff = empty, grants & constraints tests | yes |
| `api` | admin-api and pos-api integration + contract tests (affected only, via `--filter "...[origin/main]"`) | yes |
| `build` | `pnpm build`, `pnpm check:bundle`, `pnpm --filter @vp/pos-web build:test` | yes |
| `e2e` | Playwright smoke suites (sign-in, sale, bill edit, price change → POS, lock counter) — POS runs against the `build:test` output | yes on `main`; on PRs when `apps/*-web` or contracts changed |

Caching: pnpm store cache keyed on `pnpm-lock.yaml`. Turborepo/Nx are **not** used in v1 — pnpm filtering is sufficient for four apps; revisit if CI exceeds ~10 minutes.

---

## 12. Git workflow, branching and pull requests

### 12.1 Branching — trunk-based with short-lived branches

| Branch | Purpose | Rules |
|---|---|---|
| `main` | always releasable | protected: PR only, required checks, ≥ 1 approval from a CODEOWNER of every touched path, linear history (squash merge), no force-push |
| `feat/<app>/<short-desc>` | feature work, e.g. `feat/pos-web/weight-entry` | lives ≤ 3 days; rebase on `main` daily |
| `fix/<app>/<short-desc>` | bug fix | |
| `contract/<api>/<short-desc>` | contract-only PR (step 1 of [13 §1](13_API_CONTRACT_STRATEGY.md#1-contract-first-principle)) | merged before implementation branches |
| `db/<schema>/<short-desc>` | migration-only PR | |
| `chore/<area>/<short-desc>` | tooling, deps, docs | |
| `release/<yyyy.mm.dd>` | only if a hotfix must skip unreleased `main` work | cut from the last release tag |

`<app>` ∈ `admin-web`, `admin-api`, `pos-web`, `pos-api`, `domain`, `database`, `contracts`, `infra`, `docs`. A branch touches **one app** plus, if needed, the contract/package it depends on — never two apps' implementation code.

### 12.2 Commits

Conventional Commits, scope = workspace short name: `feat(pos-web): weight entry modal reads Web Serial scale`, `fix(admin-api): cap udhaar receipt at due`, `feat(pos-contracts)!: rename …` (`!` = breaking, needs the [13 §10](13_API_CONTRACT_STRATEGY.md#10-contract-change-process-and-compatibility) process). Enforced by commitlint.

### 12.3 Pull requests

| Convention | Rule |
|---|---|
| Size | ≤ ~400 changed lines excluding generated files and fixtures; split otherwise |
| Title | Conventional Commit format (becomes the squash commit) |
| Template | `.github/pull_request_template.md`: What & why · Spec section implemented (link, e.g. `05_POS_FRONTEND_SPEC.md#c4-weight-entry`) · Contract changes (none / additive / breaking + link) · Migration (none / link) · Screenshots for UI · Tests added · Checklist = the review checklist in [11 §8](11_ENGINEERING_STANDARDS.md#8-code-review-requirements) · AI assistance disclosed (which agent, what was generated) |
| Reviews | CODEOWNERS auto-assign; contract PRs need backend **and** consuming frontend owner; migration PRs need DB owner + schema owner(s) |
| Merge | Squash; branch auto-deleted |
| Release tags | `v2026.12.05-1` on `main` after a deploy ([12 §8](12_DEVELOPMENT_WORKFLOW.md#8-release-and-deployment)) |

### 12.4 `CODEOWNERS` (initial)

```text
# Default: tech lead
*                                   @vp-tech-lead
/apps/admin-web/                    @vp-admin-frontend
/apps/admin-api/                    @vp-admin-backend
/apps/pos-web/                      @vp-pos-frontend
/apps/pos-api/                      @vp-pos-backend
/packages/admin-contracts/          @vp-admin-backend @vp-admin-frontend
/packages/pos-contracts/            @vp-pos-backend @vp-pos-frontend
/packages/domain/                   @vp-tech-lead @vp-admin-backend @vp-pos-backend
/packages/api-core/                 @vp-tech-lead
/packages/server-core/              @vp-tech-lead @vp-admin-backend @vp-pos-backend
/packages/ui-tokens/                @vp-admin-frontend @vp-pos-frontend
/packages/receipt/                  @vp-pos-frontend @vp-admin-frontend
/packages/database/                 @vp-tech-lead
/packages/database/migrations/*_sales_*      @vp-pos-backend @vp-tech-lead
/packages/database/migrations/*_platform_*   @vp-admin-backend @vp-tech-lead
/packages/database/migrations/*_catalog_*    @vp-admin-backend @vp-tech-lead
/packages/database/migrations/*_inventory_*  @vp-admin-backend @vp-pos-backend @vp-tech-lead
/packages/database/migrations/*_staff_*      @vp-admin-backend @vp-tech-lead
/packages/database/migrations/*_finance_*    @vp-admin-backend @vp-tech-lead
/packages/database/migrations/*_customers_*  @vp-admin-backend @vp-pos-backend @vp-tech-lead
/infra/                             @vp-tech-lead
/docs/SPEC_TECHNICAL/      @vp-tech-lead
```

(`inventory` and `customers` list both backend teams because both write to them.) Team handles are placeholders until the hosting platform is chosen.

---

## 13. Bootstrapping the repository

One-time, performed by the tech lead **before** feature teams start (a single `chore/repo/bootstrap` PR):

1. In the existing repository, move the docs into `docs/` (`git mv`, history kept) and create `code/`; add `.gitignore` (node_modules, dist, .env, coverage, playwright-report, `*.local`), `.gitattributes`, `.editorconfig`, `.nvmrc`.
2. Point every doc reference at `docs/…` (§3 note).
3. Create `code/package.json` (`packageManager`, `engines`, scripts §9), `pnpm-workspace.yaml` (§6.1), `.npmrc` (§6.2).
4. Create `tooling/tsconfig`, `tooling/eslint-config`, root `eslint.config.js`, `.prettierrc.json`, `.dependency-cruiser.cjs`, `lefthook.yml`, commitlint config.
5. Create empty-but-compiling packages: `domain`, `api-core`, `admin-contracts`, `pos-contracts`, `database` (with `000_roles_and_grants` + required seeds), `server-core`, `ui-tokens`, `receipt` — each with `typecheck`/`lint`/`test` passing.
6. Create the four app shells (Vite React apps rendering a placeholder; Fastify apps exposing `/healthz`) — no features.
7. `infra/docker-compose.dev.yml`, `CLAUDE.md`, `.claude/settings.json` ([09](09_CLAUDE_CODE_SKILLS_GUIDE.md), [10](10_AI_IMPLEMENTATION_GUIDELINES.md)), `CODEOWNERS`, PR template, CI workflow.
8. `pnpm verify` green → merge → teams branch from here.
