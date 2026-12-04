# Veggie Point

The back office (**Admin**) and the counter app (**POS**) for the Veggie Point shop: four independently developed applications in one pnpm workspace, sharing one PostgreSQL database.

| Folder | What it holds |
|---|---|
| [`docs/`](docs/README.md) | Product documentation, which defines **what** to build ([admin](docs/admin/README.md), [pos](docs/pos/README.md), [integration](docs/admin-pos-integration.md)), and [`docs/SPEC_TECHNICAL/`](docs/SPEC_TECHNICAL/README.md), which defines **how** |
| [`code/`](code/) | The pnpm workspace: four apps, shared packages, tooling, local infrastructure |

Design references (`ui-refrence/`, about 40 MB) are **not** in this repository. They live next to it at `d:\veggiepoint\ui-refrence`; ask the tech lead for a copy.

## Technology

| Layer | Choice |
|---|---|
| Frontends | React 19, Vite 8, TypeScript 5.9 (strict), TanStack Query, React Router (Admin only), CSS Modules on `@vp/ui-tokens`; POS is an installable PWA |
| Backends | Node.js 24 LTS, Fastify 5, Zod 4 contracts (`fastify-type-provider-zod`), pino logs |
| Database | PostgreSQL 17, Kysely + `pg`, one migration stream, schema-per-owner with role grants |
| Errors / monitoring | GlitchTip through the Sentry SDKs (errors only, no tracing) |
| Hosting | MilesPay VPS SM-L2 (Docker Compose; added with the first deploy) |
| Out of scope in v1 | WhatsApp messaging, offline billing |

Exact versions are pinned in [`code/pnpm-workspace.yaml`](code/pnpm-workspace.yaml) (`catalog:`). The reasons and deviations from the original spec are in [ADR-015](docs/SPEC_TECHNICAL/decisions/README.md#adr-015--repository-bootstrap-layout-toolchain-versions-and-spec-reconciliations).

## Workspace layout

```text
code/
├── apps/
│   ├── admin-web/        @vp/admin-web     Admin Frontend  · spec 03 · :5173
│   ├── admin-api/        @vp/admin-api     Admin Backend   · spec 04 · :4001  /api/admin/v1
│   ├── pos-web/          @vp/pos-web       POS Frontend    · spec 05 · :5174
│   └── pos-api/          @vp/pos-api       POS Backend     · spec 06 · :4002  /api/pos/v1
├── packages/
│   ├── domain/           @vp/domain        pure business maths (all apps)
│   ├── api-core/         @vp/api-core      error envelope, error codes, endpoint descriptor
│   ├── admin-contracts/  @vp/admin-contracts  Zod contract: admin-web ↔ admin-api
│   ├── pos-contracts/    @vp/pos-contracts    Zod contract: pos-web ↔ pos-api
│   ├── database/         @vp/database      migrations, generated types, client (backends only)
│   ├── server-core/      @vp/server-core   env, logger, error handler, health, GlitchTip (backends only)
│   ├── ui-tokens/        @vp/ui-tokens     brand tokens (frontends only)
│   └── receipt/          @vp/receipt       thermal receipt (POS print + Admin preview)
├── tooling/              @vp/tsconfig, @vp/eslint-config
├── infra/                docker-compose.dev.yml (local PostgreSQL 17)
└── scripts/              bundle check, API startup smoke, hook installer
```

Every package has a README stating its purpose, consumers, public API and what it must not contain.

**Dependency rules** (07 §5, enforced by `pnpm lint:deps` and pnpm's strict `node_modules`):

```mermaid
flowchart LR
  AW[admin-web] --> AC[admin-contracts] & UT[ui-tokens] & RC[receipt]
  PW[pos-web] --> PC[pos-contracts] & UT & RC
  AA[admin-api] --> AC & SC[server-core] & DB[database]
  PA[pos-api] --> PC & SC & DB
  AC & PC & SC --> CORE[api-core] --> DOM[domain]
```

These imports are forbidden and fail CI:
- an app importing another app
- a frontend importing `database`, `server-core`, `pg`, `kysely` or `fastify`
- an Admin app importing POS contracts, or the reverse
- a package importing an app
- `domain` importing anything outside itself
- import cycles
- one feature importing another feature's internals instead of its `index.ts`

## Prerequisites

| Tool | Version |
|---|---|
| Node.js | **24** (`code/.nvmrc`; nvm-windows: `nvm install 24 && nvm use 24`) |
| pnpm | **10.34.9**, via `corepack enable` (the version comes from `code/package.json`) |
| Docker Desktop | For the local PostgreSQL 17 |
| Git | ≥ 2.40, with `git config --global core.autocrlf false` (the repo enforces LF) |
| Chrome / Edge | Needed for POS Web Serial scale testing |

## First-time setup

On Windows, `pnpm install` may stop at argon2's install script (`cross-env node-gyp-build`, MODULE_NOT_FOUND; seen in review PR #1, F-23). Run `pnpm install --ignore-scripts` instead: argon2 then uses its bundled Windows build, which works. Linux and macOS are not affected.

```bash
git clone <repo-url> veggie && cd veggie/code
corepack enable
pnpm install                     # all workspaces; installs Git hooks (lefthook)

# Environment files: copy each example, then fill in the required values
cp apps/admin-api/.env.example apps/admin-api/.env
cp apps/pos-api/.env.example   apps/pos-api/.env
cp apps/admin-web/.env.example apps/admin-web/.env
cp apps/pos-web/.env.example   apps/pos-web/.env
cp packages/database/.env.example packages/database/.env
# Each API needs SESSION_PEPPER (32+ random bytes, base64):
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

pnpm db:up                       # PostgreSQL 17 on :5432; roles provisioned on first start
pnpm db:migrate                  # schemas + grants (000_roles_and_grants)
pnpm --filter @vp/database seed:required   # rows every environment needs (14 §8)
pnpm --filter @vp/admin-api cli create-owner --name "Your Name" --mobile 98xxxxxxxx
                                 # first back-office login; asks for the PINs (14 §8)
pnpm verify                      # everything green before you start
```

## Environment variables

Each app validates its environment at startup. A missing or invalid value stops it with a list of every problem. Only `VITE_` variables reach browser bundles, and they never hold secrets. Real values live only in git-ignored `.env` files locally, and in `/etc/veggiepoint/<app>.env` on the VPS.

| App | Variable | Required | Purpose |
|---|---|---|---|
| admin-api, pos-api | `DATABASE_URL` | yes | Own role: `vp_admin_app` / `vp_pos_app` |
| | `SESSION_PEPPER` | yes | HMAC key for session/device tokens (≥ 32 bytes, base64) |
| | `PUBLIC_ORIGIN` | yes | Browser origin allowed to call the API |
| | `NODE_ENV`, `HOST`, `PORT`, `LOG_LEVEL`, `RELEASE`, `GLITCHTIP_DSN` | no | Defaults: development, 127.0.0.1, 4001/4002, info, `<app>@dev`, disabled |
| admin-api | `FILES_DIR` | yes | Expense bill photo storage |
| pos-api | `MIN_CLIENT_VERSION` | no | Oldest pos-web allowed (default 0.0.0) |
| database | `MIGRATION_DATABASE_URL` | yes | Role `vp_migrator` (migrations and codegen only) |
| admin-api tests | `ADMIN_API_TEST_DATABASE_URL` | no | Database for API tests, role `vp_admin_app`. Default: the local `pnpm db:up` database; CI sets it |
| admin-api tests | `ADMIN_API_TEST_SUPERUSER_URL` | no | Superuser of the same server: the race tests create a scratch database and drop it. Localhost only. Default: the local `pnpm db:up` one |
| admin-web, pos-web | `VITE_API_BASE`, `VITE_GLITCHTIP_DSN`, `VITE_RELEASE`, `VITE_API_MOCKS` | no | API path, GlitchTip, release, MSW mock mode |
| pos-web | `VITE_ENABLE_DEMO_SCALE` | no | Simulated scale (refused in production builds) |

Each `.env.example` documents every variable with an example value.

## Commands

Run from `code/`. Root scripts run in every relevant workspace and report all failures (`--no-bail`), not just the first.

| Command | What it does |
|---|---|
| `pnpm dev` | All four apps (APIs need the database) |
| `pnpm dev:admin` / `pnpm dev:pos` | One frontend with its backend |
| `pnpm build` | Production builds of the four apps |
| `pnpm typecheck` | `tsc --noEmit` in every workspace |
| `pnpm lint` | ESLint in every workspace, root scripts, and dependency boundaries |
| `pnpm lint:deps` | Dependency boundaries only |
| `pnpm format` / `pnpm format:check` | Prettier |
| `pnpm test` | Unit, component and API tests. admin-api's API tests need the local database: run `pnpm db:up && pnpm db:migrate && pnpm --filter @vp/database seed:required` first |
| `pnpm verify` | format:check + lint + typecheck + test: what CI runs. Run it before every PR |
| `pnpm check:bundle` | Gzip budgets (Admin 200 KB, POS 250 KB) and forbidden-string scan (WhatsApp, mocks, hardware fakes) |
| `pnpm build:test` | POS test-mode build (mocks and fakes allowed) for E2E |
| `pnpm db:up` / `db:down` | Start / stop local PostgreSQL |
| `pnpm db:migrate` / `db:status` / `db:reset` | Apply / list / rebuild migrations (reset is development and test only) |
| `pnpm db:codegen` | Regenerate `packages/database/src/generated/db.ts` |

Per-app commands use `pnpm --filter <name> <script>`:

| | admin-web | admin-api | pos-web | pos-api |
|---|---|---|---|---|
| Dev | `dev` (`dev:mock` = MSW) | `dev` (pino-pretty) | `dev` (`dev:mock`) | `dev` |
| Test / typecheck / lint | `test` · `typecheck` · `lint` | same | same | same |
| Build | `build`, `check:bundle` | `build`, `smoke` | `build`, `build:test`, `check:bundle` | `build`, `smoke` |

For example: `pnpm --filter @vp/pos-api test`, or `pnpm --filter @vp/admin-web... build` (an app and everything it depends on).

Database-only tasks are `pnpm --filter @vp/database migrate:make <schema>_<description>`, `migrate:down` and `test:integration`.

## Testing

| Layer | Tooling | Where |
|---|---|---|
| Unit | Vitest | next to the code (`*.test.ts`) and `test/` in every workspace |
| Component | Vitest + Testing Library + jsdom + MSW (unhandled requests fail the test) | `apps/*-web/test/` |
| API | Vitest + Fastify `inject()` against the real PostgreSQL 17, each test in a rolled-back transaction (04 §F.2); the stub from `@vp/database/testing` where no database is needed | `apps/*-api/src/modules/*/`, `apps/*-api/test/` |
| Contract | Every descriptor in a contract package must be a registered route | `apps/*-api/test/contract/` |
| Database | Real PostgreSQL: migrate up, check grants, down, up | `pnpm --filter @vp/database test:integration` |
| E2E | Playwright: added with the first user journey (11 §7) | — |

## Team ownership

| Developer | Owns | May not touch without approval |
|---|---|---|
| Admin Frontend | `code/apps/admin-web` | other apps; `packages/*` (change protocol, 08 §4) |
| Admin Backend | `code/apps/admin-api`, `admin-contracts`, migrations for platform/catalog/inventory/staff/finance/customers | other apps |
| POS Frontend | `code/apps/pos-web`, `receipt` | other apps |
| POS Backend | `code/apps/pos-api`, `pos-contracts`, migrations for `sales` | other apps |
| Tech lead | root config, `tooling/`, `domain`, `api-core`, `server-core`, `database` package, `infra/`, `docs/SPEC_TECHNICAL` | — |

`ui-tokens` is owned jointly by both frontend leads. CODEOWNERS ([.github/CODEOWNERS](.github/CODEOWNERS)) enforces review. Process details are in [08](docs/SPEC_TECHNICAL/08_TEAM_COLLABORATION_GUIDELINES.md).

**API-first.** A contract PR lands first: Zod schemas, a descriptor and fixtures in `@vp/*-contracts`, reviewed by the backend and frontend owners. Then both sides build in parallel. The frontend uses MSW handlers built from the fixtures (`dev:mock`), and the backend contract test proves the route exists ([13](docs/SPEC_TECHNICAL/13_API_CONTRACT_STRATEGY.md)).

## Git workflow

- Trunk-based. Branch names: `feat|fix/<app>/<desc>`, `contract/<api>/<desc>`, `db/<schema>/<desc>`, `chore/<area>/<desc>`. One app per branch, about 400 changed lines per PR, squash merge.
- Conventional Commits with scope = workspace (`feat(pos-web): …`), checked by commitlint in the `commit-msg` hook.
- Hooks (lefthook): Prettier and ESLint on staged files, commitlint, and `typecheck` before push. CI is the real gate (`.github/workflows/ci.yml`).
- PRs use [the template](.github/pull_request_template.md).

## AI coding workflow (Claude Code)

1. Read [`CLAUDE.md`](CLAUDE.md) (repository rules) and your app's `code/apps/<app>/CLAUDE.md` (allowed paths and commands).
2. Install the team skill set from [09](docs/SPEC_TECHNICAL/09_CLAUDE_CODE_SKILLS_GUIDE.md): superpowers, typescript-lsp, ponytail, plus your role's essentials.
3. Give the agent your role's context pack and a task in the [10 §4](docs/SPEC_TECHNICAL/10_AI_IMPLEMENTATION_GUIDELINES.md) format: one spec section, with allowed paths listed.
4. The agent works test-first and finishes with `pnpm verify` output. Review the diff, not the summary (10 §7).

## Where to read next

| You are | Start with |
|---|---|
| Everyone | [SPEC_TECHNICAL/README](docs/SPEC_TECHNICAL/README.md) → [01 overview](docs/SPEC_TECHNICAL/01_PROJECT_OVERVIEW.md) → [02 architecture](docs/SPEC_TECHNICAL/02_SYSTEM_ARCHITECTURE.md) → [12 workflow](docs/SPEC_TECHNICAL/12_DEVELOPMENT_WORKFLOW.md) |
| Admin Frontend | [03](docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md), [11](docs/SPEC_TECHNICAL/11_ENGINEERING_STANDARDS.md), [what the Admin backend has built](code/apps/admin-api/README.md) |
| Admin Backend | [04](docs/SPEC_TECHNICAL/04_ADMIN_BACKEND_SPEC.md), [13](docs/SPEC_TECHNICAL/13_API_CONTRACT_STRATEGY.md), [14](docs/SPEC_TECHNICAL/14_DATABASE_ARCHITECTURE.md) |
| POS Frontend | [05](docs/SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md), [11](docs/SPEC_TECHNICAL/11_ENGINEERING_STANDARDS.md) |
| POS Backend | [06](docs/SPEC_TECHNICAL/06_POS_BACKEND_SPEC.md), [13](docs/SPEC_TECHNICAL/13_API_CONTRACT_STRATEGY.md), [14](docs/SPEC_TECHNICAL/14_DATABASE_ARCHITECTURE.md) |
