# Veggie Point — Technical Specifications (SPEC_TECHNICAL)

This folder is the **single source of truth for how Veggie Point is built**: architecture, the four application specifications, the monorepo, team process, AI-agent workflow, standards, API contracts and the database. The product documentation one level up (`docs/admin`, `docs/pos`, `docs/admin-pos-integration.md`) remains the source of truth for **what** the product does; nothing here overrides a confirmed product requirement.

**Stack (fixed):** React + Vite + TypeScript · Node.js + TypeScript · PostgreSQL · pnpm workspaces · MilesPay VPS SM-L2 · GlitchTip. **Excluded in this phase:** WhatsApp messaging.

---

## Start here

| You are… | Read, in order |
|---|---|
| **Anyone new** | [01 Project overview](01_PROJECT_OVERVIEW.md) → [02 System architecture](02_SYSTEM_ARCHITECTURE.md) → your spec below → [11 Engineering standards](11_ENGINEERING_STANDARDS.md) → [12 Development workflow](12_DEVELOPMENT_WORKFLOW.md) |
| **Admin Frontend developer** | [03 Admin Frontend spec](03_ADMIN_FRONTEND_SPEC.md) · contract: `packages/admin-contracts` · [09 §5 skills](09_CLAUDE_CODE_SKILLS_GUIDE.md#5-admin-frontend-developer) |
| **Admin Backend developer** | [04 Admin Backend spec](04_ADMIN_BACKEND_SPEC.md) · [14 Database](14_DATABASE_ARCHITECTURE.md) · [13 API contracts](13_API_CONTRACT_STRATEGY.md) · [09 §6 skills](09_CLAUDE_CODE_SKILLS_GUIDE.md#6-admin-backend-developer) |
| **POS Frontend developer** | [05 POS Frontend spec](05_POS_FRONTEND_SPEC.md) · contract: `packages/pos-contracts` · [09 §7 skills](09_CLAUDE_CODE_SKILLS_GUIDE.md#7-pos-frontend-developer) |
| **POS Backend developer** | [06 POS Backend spec](06_POS_BACKEND_SPEC.md) · [14 Database](14_DATABASE_ARCHITECTURE.md) · [13 API contracts](13_API_CONTRACT_STRATEGY.md) · [09 §8 skills](09_CLAUDE_CODE_SKILLS_GUIDE.md#8-pos-backend-developer) |
| **Tech lead** | everything; owns [decisions/](decisions/README.md), [07](07_PNPM_WORKSPACE_ARCHITECTURE.md), [08](08_TEAM_COLLABORATION_GUIDELINES.md) |
| **Using an AI coding agent** | [10 AI implementation guidelines](10_AI_IMPLEMENTATION_GUIDELINES.md) + the "How to Work with AI Coding Agents" section of your spec |

---

## Index

| # | Document | What it defines | Owner |
|---|---|---|---|
| 01 | [Project overview](01_PROJECT_OVERVIEW.md) | Product, scope in/out, requirement tags, ADR summary, **open decisions register**, glossary | Tech lead |
| 02 | [System architecture](02_SYSTEM_ARCHITECTURE.md) | Four apps, data ownership, real-time propagation, auth & sessions, authorization, request/error lifecycle, financial rules, hardware boundary, deployment, observability | Tech lead |
| 03 | [Admin Frontend spec](03_ADMIN_FRONTEND_SPEC.md) | `apps/admin-web` — implementation authority | Admin FE |
| 04 | [Admin Backend spec](04_ADMIN_BACKEND_SPEC.md) | `apps/admin-api` — implementation authority, full Admin API catalogue | Admin BE |
| 05 | [POS Frontend spec](05_POS_FRONTEND_SPEC.md) | `apps/pos-web` — implementation authority | POS FE |
| 06 | [POS Backend spec](06_POS_BACKEND_SPEC.md) | `apps/pos-api` — implementation authority, full POS API catalogue | POS BE |
| 07 | [pnpm workspace architecture](07_PNPM_WORKSPACE_ARCHITECTURE.md) | Repo layout, shared packages, dependency rules & enforcement, tooling, scripts, env, CI, Git workflow, bootstrap | Tech lead |
| 08 | [Team collaboration guidelines](08_TEAM_COLLABORATION_GUIDELINES.md) | Ownership (app/module/package/contract/schema), change protocols, conflict resolution, parallel development, checkpoints | Tech lead |
| 09 | [Claude Code skills guide](09_CLAUDE_CODE_SKILLS_GUIDE.md) | Verified skill installs per role (essential/recommended/situational/shared/optional), conflict resolutions | Tech lead |
| 10 | [AI implementation guidelines](10_AI_IMPLEMENTATION_GUIDELINES.md) | Authority order, context packs, CLAUDE.md template, task template, validation, review, prompts | Tech lead |
| 11 | [Engineering standards](11_ENGINEERING_STANDARDS.md) | TypeScript, architecture, frontend, backend, error handling, testing pyramid, review checklist, Definition of Done | Tech lead |
| 12 | [Development workflow](12_DEVELOPMENT_WORKFLOW.md) | Setup, daily loop, per-app commands, DB workflow, debugging, release/deploy, counter PC setup, runbook | Tech lead |
| 13 | [API contract strategy](13_API_CONTRACT_STRATEGY.md) | Contract-first process, packages, HTTP/list/error conventions, idempotency, SSE, views as contracts, mocks, change process, contract tests | Tech lead + BE owners |
| 14 | [Database architecture](14_DATABASE_ARCHITECTURE.md) | Schemas, roles & grants, every table, triggers/views/RLS, transactions & locking, migrations, seeding, performance & backups | Tech lead (DB owner) |
| 17 | [Owner setup key and platform key](17_SETUP_KEY_AND_PLATFORM_KEY.md) | Owner PIN reset with a one-time setup key; nginx-only access to the APIs (origin lock); setup and key changes | Tech lead |
| — | [decisions/](decisions/README.md) | ADR-001 … ADR-014 and the ADR template | Tech lead |

---

## How the documents relate

```mermaid
flowchart TD
    PD["Product docs<br/>docs/admin, pos, integration"] --> O1["01 Overview + open decisions"]
    O1 --> A2["02 System architecture"]
    A2 --> D14["14 Database"]
    A2 --> C13["13 API contracts"]
    A2 --> W07["07 Workspace"]
    D14 --> S04["04 Admin BE"]
    D14 --> S06["06 POS BE"]
    C13 --> S04
    C13 --> S06
    S04 --> S03["03 Admin FE"]
    S06 --> S05["05 POS FE"]
    W07 --> T08["08 Collaboration"]
    S11["11 Standards"] --> S03
    S11 --> S04
    S11 --> S05
    S11 --> S06
    K09["09 Skills"] --> G10["10 AI guidelines"]
    ADR["decisions/ ADRs"] -.-> A2
```

## Conventions used in every document

- Evidence tags: **[Confirmed]** (product docs) · **[Inferred]** · **[Decision]** (ADR-backed) · **[Open]** (see [01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register); default implemented).
- Exact UI copy is quoted from the product docs and must be reproduced character for character.
- Money in integer paise, quantities in integer milli-units, business dates in `Asia/Kolkata`.
- Diagrams are Mermaid. Links are relative.

## Changing these documents

Spec changes go through pull requests reviewed by the tech lead and the owner of the affected document ([08 §4.4](08_TEAM_COLLABORATION_GUIDELINES.md#44-spec-change)). Architectural changes require an ADR. Answered open decisions are recorded in [01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register) together with the spec sections they change.

## Relationship to other files in the repository

| File | Status |
|---|---|
| `docs/README.md` and product docs | Unchanged; source of truth for requirements |
| `ui-refrence/` (v3 files) | Visual reference; v1/v2/demo files are not evidence |
| `claude-code-skills-guide.html` | Source for [09](09_CLAUDE_CODE_SKILLS_GUIDE.md) |
| `BUILD-AND-DEPLOY-GUIDE.md` (repo root) | **Superseded** by this folder — it assumes Next.js, Supabase and Vercel, which conflict with the established stack. Kept for history; not edited. |
| `QUESTIONS-FOR-SENIOR.md` (repo root) | Historical notes; its open topics are covered by [01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register) |
| `research/` | Earlier PRDs; not used as product evidence |
