# 12 — Development Workflow

> **Status:** Approved baseline for v1 · **Owner:** Tech lead · **Audience:** every developer (day-to-day commands, setup, release)
>
> Practical, copy-paste workflow from a fresh machine to a production release. Commands assume the repository has been bootstrapped per [07 §13](07_PNPM_WORKSPACE_ARCHITECTURE.md#13-bootstrapping-the-repository).

---

## Contents

1. [Prerequisites](#1-prerequisites)
2. [First-time setup](#2-first-time-setup)
3. [Daily development loop](#3-daily-development-loop)
4. [Working on one application](#4-working-on-one-application)
5. [Database workflow](#5-database-workflow)
6. [Testing commands](#6-testing-commands)
7. [Debugging](#7-debugging)
8. [Release and deployment](#8-release-and-deployment)
9. [Counter PC setup (POS)](#9-counter-pc-setup-pos)
10. [Operations runbook (minimum)](#10-operations-runbook-minimum)

---

## 1. Prerequisites

| Tool | Version | Notes (Windows dev machines are common on this team) |
|---|---|---|
| Git | ≥ 2.40 | Install **Git for Windows** (includes Git Bash — also required by the superpowers Claude Code hook, see [09](09_CLAUDE_CODE_SKILLS_GUIDE.md)). Set `git config --global core.autocrlf false` (repo enforces LF). |
| Node.js | 24 LTS | Use `nvm-windows`/`fnm`/`nvm`; the repo's `.nvmrc` says `24` |
| pnpm | 10.x | `corepack enable` then pnpm version comes from `packageManager` in root `package.json` |
| Docker | Docker Desktop (Windows/macOS) or Docker Engine (Linux) | Runs local PostgreSQL 17 |
| Browser | Chrome or Edge (latest) | Required for POS Web Serial scale testing |
| Editor | VS Code (recommended extensions: ESLint, Prettier, EditorConfig, Vitest, Playwright) | Workspace settings in `.vscode/settings.json` enable format-on-save with Prettier |
| Claude Code | latest | Setup in [09](09_CLAUDE_CODE_SKILLS_GUIDE.md) |

---

## 2. First-time setup

```bash
git clone <repo-url> veggiepoint && cd veggiepoint
corepack enable
pnpm install                         # installs all workspaces (frozen lockfile in CI)
cp apps/admin-api/.env.example apps/admin-api/.env
cp apps/pos-api/.env.example   apps/pos-api/.env
cp apps/admin-web/.env.example apps/admin-web/.env
cp apps/pos-web/.env.example   apps/pos-web/.env
cp packages/database/.env.example packages/database/.env
pnpm db:up                           # PostgreSQL 17 on localhost:5432 (docker compose)
pnpm db:migrate                      # creates roles, schemas, tables, grants
pnpm db:seed                         # required + demo data (24 products, 4 cashiers, 3 counters …)
pnpm --filter @vp/admin-api cli create-owner --mobile 9820012345 --name "Dev Owner"   # prompts for PIN
pnpm verify                          # everything green before you start
```

Local URLs: Admin `http://localhost:5173`, POS `http://localhost:5174`, Admin API `http://localhost:4001`, POS API `http://localhost:4002`. Demo cashier PINs are listed in `packages/database/seeds/demo/README.md` (never in UI).

**Pairing a local POS:** open Admin → Cashiers & POS → Counter 1 → "Pair device" → type the code on `http://localhost:5174`. Before the Admin UI exists: `pnpm --filter @vp/admin-api cli pairing-code --terminal POS-01` prints a code (dev only).

---

## 3. Daily development loop

```mermaid
flowchart LR
    A["Pick ticket<br/>(one spec section)"] --> B["git switch main && git pull<br/>git switch -c feat/&lt;app&gt;/&lt;desc&gt;"]
    B --> C["Read spec section +<br/>contract + linked product docs"]
    C --> D["TDD: failing test →<br/>code → green → refactor"]
    D --> E["pnpm --filter &lt;app&gt; dev<br/>manual check vs v3 design"]
    E --> F["pnpm verify"]
    F --> G["Commit (Conventional)<br/>push, open PR with template"]
    G --> H["Address review<br/>squash merge"]
```

Rules: rebase on `main` at least daily (`git fetch && git rebase origin/main`); keep PRs ≤ ~400 lines; one app per branch ([07 §12](07_PNPM_WORKSPACE_ARCHITECTURE.md#12-git-workflow-branching-and-pull-requests)).

---

## 4. Working on one application

| Task | Admin FE | Admin BE | POS FE | POS BE |
|---|---|---|---|---|
| Dev server | `pnpm --filter @vp/admin-web dev` | `pnpm --filter @vp/admin-api dev` | `pnpm --filter @vp/pos-web dev` | `pnpm --filter @vp/pos-api dev` |
| With its pair | `pnpm dev:admin` | `pnpm dev:admin` | `pnpm dev:pos` | `pnpm dev:pos` |
| Mock mode (no backend) | `VITE_API_MOCKS=true pnpm --filter @vp/admin-web dev` | — | `VITE_API_MOCKS=true pnpm --filter @vp/pos-web dev` | — |
| Unit/component/API tests | `pnpm --filter @vp/admin-web test` | `pnpm --filter @vp/admin-api test` | `pnpm --filter @vp/pos-web test` | `pnpm --filter @vp/pos-api test` |
| Watch tests | `… test -- --watch` | same | same | same |
| E2E | `pnpm --filter @vp/admin-web e2e` | — | `pnpm --filter @vp/pos-web e2e` | — |
| Typecheck / lint | `pnpm --filter @vp/<app> typecheck` / `lint` | same | same | same |
| Build | `pnpm --filter @vp/<app> build` | same | same | same |
| Manual API calls | — | `apps/admin-api/requests/*.http` (VS Code REST Client) | — | `apps/pos-api/requests/*.http` |

On Windows PowerShell, set env vars inline as `$env:VITE_API_MOCKS='true'; pnpm --filter @vp/pos-web dev`.

---

## 5. Database workflow

| Task | Command |
|---|---|
| Start / stop DB | `pnpm db:up` / `pnpm db:down` |
| New migration | `pnpm --filter @vp/database migrate:make <schema>_<short_desc>` → edit `packages/database/migrations/<timestamp>_<schema>_<short_desc>.ts` |
| Apply | `pnpm db:migrate` |
| Roll back last (local only) | `pnpm --filter @vp/database migrate:down` |
| Regenerate types | `pnpm db:codegen` (commit `packages/database/src/generated/db.ts`) |
| Reset everything locally | `pnpm db:reset` |
| psql shell | `docker compose -f infra/docker-compose.dev.yml exec postgres psql -U vp_owner veggiepoint` |

Checklist for a schema PR: migration + grants + doc 14 updated + codegen committed + `pnpm --filter @vp/database test` green ([08 §4.2](08_TEAM_COLLABORATION_GUIDELINES.md#42-database-schema-change)).

---

## 6. Testing commands

| What | Command |
|---|---|
| Everything CI runs | `pnpm verify` |
| Only what your branch affects | `pnpm --filter "...[origin/main]" test` |
| One test file | `pnpm --filter @vp/pos-api test -- src/modules/sales/sales.service.test.ts` |
| Coverage | `pnpm --filter <app> test -- --coverage` |
| E2E headed / debug | `pnpm --filter @vp/pos-web e2e -- --headed` / `-- --debug` |
| Accessibility only | `pnpm --filter @vp/admin-web e2e -- --grep @a11y` |
| Boundaries | `pnpm lint:deps` |

---

## 7. Debugging

| Problem | Approach |
|---|---|
| Any bug | Reproduce with a failing test first (superpowers `systematic-debugging`), then fix |
| API error seen in UI | Copy the `requestId` from the error toast details → search API logs (`pnpm --filter @vp/<api> dev` prints pino-pretty logs; in prod `docker logs <container> \| grep <requestId>`) → GlitchTip event has the same id |
| SSE not updating | Browser DevTools → Network → `events/stream` → EventStream tab; check `Last-Event-ID` on reconnect; check `platform.app_events` has the row |
| Session ended unexpectedly (POS) | Response `details.reason` + `sales.terminal_sessions.ended_reason` |
| Scale readings | POS devices popover shows raw last line in dev builds; unit-test the parser with the captured line |
| Slow query | `EXPLAIN (ANALYZE, BUFFERS)` in psql; check index usage; `pg_stat_statements` on staging |
| Node debugger | `pnpm --filter @vp/<api> dev:inspect` then attach VS Code "Attach to Node" |

---

## 8. Release and deployment

### 8.1 Environments

| Env | Where | Data | Deploys |
|---|---|---|---|
| Local | developer machine | demo seed | — |
| CI | ephemeral | fresh per run | — |
| Staging | same VPS, separate compose project `vp-staging`, hostnames `admin-staging.<domain>`, `pos-staging.<domain>` | demo seed, reset nightly | every merge to `main` (automatic) |
| Production | VPS compose project `vp-prod` | real | manual, tagged, outside shop hours ([Open] OD-22) |

*If SM-L2 resources are too small for staging + production together ([Open] OD-23), staging runs on demand and is stopped after verification.*

### 8.2 Release steps (production)

```mermaid
flowchart TD
    A["main green; staging verified<br/>(E2E + manual smoke)"] --> B["Tag release vYYYY.MM.DD-N"]
    B --> C["CI builds images<br/>admin-api, pos-api (node:24-alpine),<br/>web bundles; uploads source maps to GlitchTip"]
    C --> D["On VPS: infra/scripts/deploy.sh vYYYY.MM.DD-N"]
    D --> E["pg_dump pre-deploy backup"]
    E --> F["Run migrations container<br/>(vp_migrator)"]
    F --> G["Start new API containers;<br/>wait for /readyz"]
    G --> H["Swap nginx static roots to new web bundles"]
    H --> I["Smoke: /healthz, Admin sign-in,<br/>POS catalogue load on one counter"]
    I -->|ok| J["Done; announce;<br/>counters show 'Update available · reload'"]
    I -->|fail| K["Rollback: previous tag images + previous bundles<br/>(migrations are backward-compatible for one release)"]
```

Rules:
- Migrations must be **backward-compatible with the previous release** (expand/contract), so rollback never needs a down-migration.
- Never deploy during shop hours; never deploy on a day the owner has flagged busy.
- A release that changes POS printing or scale handling requires a manual test on a real counter PC on staging first.

### 8.3 Hotfix

Branch `fix/<app>/<desc>` from `main` (or `release/<date>` from the last tag if `main` has unreleased risky work) → PR → CI → tag `vYYYY.MM.DD-N+1` → same deploy steps.

---

## 9. Counter PC setup (POS)

One-time per counter (Windows PC with Chrome or Edge; see [ADR-009](decisions/README.md#adr-009--pos-hardware-behind-adapters)):

1. Install Chrome (or Edge) and the thermal printer's Windows driver; set the receipt printer as the **default printer**; set paper size 80 mm (or 58 mm) in the driver.
2. Open `https://pos.<domain>` → install as app (address-bar install icon) → desktop shortcut.
3. Edit the shortcut target to add `--kiosk-printing` (silent printing) — e.g. `"C:\Program Files\Google\Chrome\Application\chrome.exe" --app=https://pos.<domain> --kiosk-printing`.
4. In Admin → Cashiers & POS → the counter → set printer width; "Pair device" → type the code on the counter.
5. Plug in the USB scale → POS "Counter devices" → "Connect USB scale" → choose the port (Chrome remembers the permission).
6. In Chrome's print settings for the receipt printer set scale **100 %** (no "fit to page"); print a test bill from "Counter devices" and check the right edge (totals) is not clipped — 80 mm heads print ≈ 72 mm wide; 58 mm heads ≈ 48 mm. POS receipts set a computed page length, so the printer must not feed an A4-length blank.
7. Disable OS sleep during shop hours; wired network preferred; note the hotspot fallback ([ADR-007](decisions/README.md#adr-007--no-offline-billing-in-v1)).

Android tablet counter: install the PWA from Chrome; weights are typed manually ([Open] OD-13); printing via the tablet's print service if a compatible driver exists, otherwise [Open] OD-12/13.

---

## 10. Operations runbook (minimum)

| Situation | Action |
|---|---|
| API down | `docker compose -p vp-prod ps`; `docker compose -p vp-prod logs --tail=200 <service>`; `docker compose -p vp-prod restart <service>`; check GlitchTip |
| DB down / disk full | `df -h`; prune old backups beyond retention; `docker compose -p vp-prod restart postgres` |
| Restore from backup | `infra/scripts/restore.sh <dump-file>` into a new database → verify row counts (`sales.bills`, `catalog.products`) → switch `DATABASE_URL`s → restart APIs. Target < 1 hour. Practised monthly (`infra/scripts/restore-drill.sh`). |
| Cashier locked out (PIN lockout) | Wait 5 min, or Admin → Cashiers & POS → Reset PIN |
| Owner locked out of Admin | On VPS: `docker compose -p vp-prod exec admin-api node dist/cli.js reset-owner-pin` |
| Counter device lost/stolen | Admin → Cashiers & POS → counter → "Unpair device" (invalidates device token immediately) |
| TLS renewal | certbot renew timer; check monthly (`certbot certificates`) |
