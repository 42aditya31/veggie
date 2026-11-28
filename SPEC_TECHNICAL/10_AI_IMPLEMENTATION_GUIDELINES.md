# 10 — AI Implementation Guidelines

> **Status:** Approved baseline for v1 · **Owner:** Tech lead · **Audience:** every developer using Claude Code (or another coding agent), including developers new to AI-assisted work
>
> How to hand work to an AI coding agent so that it implements **your** spec, inside **your** boundaries, to the project's quality bar — and how to check what it produced. Skills to install: [09](09_CLAUDE_CODE_SKILLS_GUIDE.md). Each application spec also has a "How to Work with AI Coding Agents" section with role-specific prompts.

---

## Contents

1. [Authority order](#1-authority-order)
2. [Context packs per role](#2-context-packs-per-role)
3. [Repository CLAUDE.md (template)](#3-repository-claudemd-template)
4. [Writing a task for an agent](#4-writing-a-task-for-an-agent)
5. [Preventing unrelated modifications](#5-preventing-unrelated-modifications)
6. [Validating generated code](#6-validating-generated-code)
7. [Reviewing AI output](#7-reviewing-ai-output)
8. [Keeping the architecture consistent](#8-keeping-the-architecture-consistent)
9. [Reusable prompts](#9-reusable-prompts)
10. [Anti-patterns](#10-anti-patterns)

---

## 1. Authority order

When sources disagree, the agent follows the higher one and **reports** the disagreement instead of resolving it silently:

1. The developer's explicit instruction in the current task (within the boundaries below)
2. Root `CLAUDE.md` (project rules)
3. **The assigned application spec** (03/04/05/06) — the **primary implementation authority**
4. Foundation docs: [02](02_SYSTEM_ARCHITECTURE.md), [13](13_API_CONTRACT_STRATEGY.md), [14](14_DATABASE_ARCHITECTURE.md), [07](07_PNPM_WORKSPACE_ARCHITECTURE.md), [11](11_ENGINEERING_STANDARDS.md), ADRs
5. Merged contract packages (`@vp/*-contracts`) — machine-checked form of 13 + backend specs
6. Product docs in `documentation/admin`, `documentation/pos`, `documentation/admin-pos-integration.md` — the source of truth for **what** (labels, rules, messages)
7. v3 design files in `ui-refrence/` and `.interface-design/system.md` — the source of truth for **how it looks**
8. Skills' own opinions — lowest; never override the above

An agent **never**: redesigns the architecture, invents business rules or endpoints, changes another application, edits a contract/migration/shared package outside the change protocol ([08 §4](08_TEAM_COLLABORATION_GUIDELINES.md#4-change-protocols)), or copies prototype mechanics (localStorage store, plain PINs, hard-coded names/dates, demo hints).

---

## 2. Context packs per role

Give the agent these files (by path — let it read them) at the start of a session. Keep the pack small; add the specific product page docs for the ticket.

| Role | Always | Plus for the ticket |
|---|---|---|
| **Admin Frontend** | `CLAUDE.md`, `SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md`, `SPEC_TECHNICAL/11_ENGINEERING_STANDARDS.md`, `.interface-design/system.md`, `packages/admin-contracts/src/<module>.ts` | `documentation/admin/pages/<page>.md`, relevant part of `ui-refrence/Admin v3.dc.html` (line refs in the page doc) |
| **Admin Backend** | `CLAUDE.md`, `SPEC_TECHNICAL/04_ADMIN_BACKEND_SPEC.md`, `02` §6–9, `14`, `13` §3–6, `11` | `documentation/admin/pages/<page>.md`, `documentation/admin/workflows.md` section, `documentation/admin/data-model.md` entity |
| **POS Frontend** | `CLAUDE.md`, `SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md`, `11`, `.interface-design/system.md`, `packages/pos-contracts/src/<module>.ts` | `documentation/pos/pages/<screen>.md`, `documentation/pos/functionality.md` section, relevant part of `ui-refrence/POS v3.dc.html` |
| **POS Backend** | `CLAUDE.md`, `SPEC_TECHNICAL/06_POS_BACKEND_SPEC.md`, `02` §4–9, `14`, `13` §3–8, `11` | `documentation/pos/workflows.md` section, `documentation/admin-pos-integration.md` rows, `documentation/pos/roles-permissions.md` |

Do **not** give an agent the other team's spec as instructions; if it needs to know an interface, give the contract file or the specific section, labelled "reference only — do not implement".

---

## 3. Repository CLAUDE.md (template)

Created at bootstrap ([07 §13](07_PNPM_WORKSPACE_ARCHITECTURE.md#13-bootstrapping-the-repository)); kept short because it loads every session.

```markdown
# Veggie Point — agent rules

## Authority
- Technical specs: documentation/SPEC_TECHNICAL/. Your assigned app spec is the primary implementation authority:
  admin-web → 03, admin-api → 04, pos-web → 05, pos-api → 06.
- Product truth (labels, rules, messages): documentation/admin, documentation/pos, documentation/admin-pos-integration.md.
- Visual truth: ui-refrence/Admin v3.dc.html, ui-refrence/POS v3.dc.html, .interface-design/system.md. Ignore v1/v2 and demo files.
- If sources conflict or the spec is silent: STOP and report. Do not guess, do not invent endpoints, fields or business rules.

## Boundaries
- Work only inside the paths the task allows. Never edit another app. Contracts (packages/*-contracts), migrations
  (packages/database/migrations), and shared packages change only in their own PRs per SPEC_TECHNICAL/08 §4.
- Never copy prototype mechanics: localStorage/BroadcastChannel store, plain-text PINs, hard-coded dates/names,
  demo PIN hints, client-side IDs or totals, UI-only permission checks.
- WhatsApp is out of scope: no WhatsApp code or dependencies.

## Engineering
- TypeScript strict; no any, no unchecked `as`, no `!`, no @ts-ignore. Zod at every trust boundary.
- Money = integer paise, quantity = integer milli-units; use @vp/domain for maths and formatting.
- Backend: route → service → repository; transactions per SPEC_TECHNICAL/14 §6; emit outbox events in the same transaction.
- Frontend: TanStack Query for server state; tokens only (no hex in CSS); exact UI copy from product docs.
- Process: superpowers (brainstorming → writing-plans → test-driven-development → verification-before-completion;
  systematic-debugging for bugs). Do not use /gsd:* commands. ponytail at lite.
- Before claiming done: run `pnpm verify` (or the filtered equivalent) and show the output.

## Commands
pnpm db:up · pnpm db:migrate · pnpm db:seed · pnpm dev:admin · pnpm dev:pos · pnpm --filter <pkg> test · pnpm verify
```

Per-app `apps/<app>/CLAUDE.md` files (optional, ≤ 15 lines) may add the app's allowed paths and key commands; they must not contradict the root file.

---

## 4. Writing a task for an agent

A good task is small (one spec section or sub-section), bounded (explicit paths) and checkable (acceptance criteria + commands). Template:

```text
TASK: <ticket id> — <spec section title>
SPEC: documentation/SPEC_TECHNICAL/<NN>_<APP>_SPEC.md §<section>  ← primary authority
PRODUCT DOCS: documentation/<admin|pos>/pages/<page>.md (§…), <others>
CONTRACT: packages/<admin|pos>-contracts/src/<module>.ts (read-only in this task)

GOAL (one sentence): …

ACCEPTANCE CRITERIA:
1. … (exact messages / states / rules from the spec)
2. …
TESTS REQUIRED: <unit/component/API/concurrency cases named in the spec>

ALLOWED PATHS (edit only these):
- apps/<app>/src/<features|modules>/<name>/**
- apps/<app>/src/app/<router|app>.ts — one registration line only
FORBIDDEN: everything else, in particular apps/<other apps>, packages/**, migrations.

PROCESS: use superpowers — brainstorm only if the spec leaves something open (then stop and ask),
writing-plans for > 3 files, test-driven-development, verification-before-completion.
DONE WHEN: acceptance criteria met, `pnpm --filter @vp/<app> typecheck lint test` green (paste output),
and you list every file changed plus any spec gaps found.
```

---

## 5. Preventing unrelated modifications

| Control | How |
|---|---|
| Allowed-paths list in every task | §4 template; the agent must refuse edits outside it and report why it thinks they're needed |
| One app per branch | Branch naming `feat/<app>/…`; CI's dependency-cruiser and CODEOWNERS catch cross-app edits |
| Git worktrees for parallel agents | superpowers `using-git-worktrees`: one worktree per agent per feature folder; never two agents in one folder ([08 §2.2](08_TEAM_COLLABORATION_GUIDELINES.md#22-module-level-ownership)) |
| Review the diff, not the summary | `git diff --stat main...` first: any file outside the allowed list → reject or split |
| No formatting churn | Prettier runs only on staged files (lefthook); reviewers reject unrelated whitespace/rename changes |
| Lockfile changes | `pnpm-lock.yaml` changes only when the task explicitly adds a dependency approved per [11 §3](11_ENGINEERING_STANDARDS.md#3-architecture-rules) |
| Generated files | Agents never hand-edit `packages/database/src/generated/db.ts`; regenerate via `pnpm db:codegen` |

---

## 6. Validating generated code

Run, in order, and require the agent to paste results (superpowers `verification-before-completion`: no "done" claim without fresh output):

1. `pnpm --filter @vp/<app> typecheck`
2. `pnpm --filter @vp/<app> lint` and `pnpm lint:deps`
3. `pnpm --filter @vp/<app> test` (backend: with local PostgreSQL up)
4. For UI: run the app, compare with the v3 design at the target viewport (POS 1366 × 768, Admin 1440 × 900), check every state from the spec (loading/empty/error/success, Manager vs Owner)
5. For backend money/stock/session work: the concurrency tests named in the spec pass **repeatedly** (`--repeat 20` style loop in CI script)
6. `/code-review` on the branch; `/security-review` if auth, PINs, sessions, permissions, money or files are touched
7. `pnpm verify` before opening the PR

---

## 7. Reviewing AI output

The reviewer applies the full checklist in [11 §8](11_ENGINEERING_STANDARDS.md#8-code-review-requirements), with extra attention to failure modes typical of generated code:

| Check | What to look for |
|---|---|
| Invented behaviour | Endpoints, fields, enum values, messages or rules not present in the spec/contract/product docs |
| Prototype leakage | Hard-coded "Anil Shah", "Mr. Khan", "17-11-2026", demo PINs, `localStorage` data stores, client-computed totals sent as truth |
| Silent spec deviation | Different message text, different rounding, missing state, extra "helpful" option |
| Fake tests | Tests that assert mocks were called rather than behaviour; snapshot-only tests; tests that can't fail |
| Over-engineering | New abstractions, generic helpers, config options nobody asked for (ponytail principle) |
| Type escapes | `as`, `!`, `any`, `@ts-expect-error`, widened types to make errors go away |
| Swallowed errors | `catch {}` / logging-and-continuing in money paths |
| Boundary crossings | Imports from another app or the other contracts package; frontend importing server packages |
| Security | PINs/tokens in logs, permission checks only in UI, `sql.raw` with input, missing rate limits on auth routes |

The developer who opens the PR is accountable for every line, generated or not, and discloses AI assistance in the PR template.

---

## 8. Keeping the architecture consistent

- Agents implement; **architecture changes go through ADRs** written or approved by the tech lead. If an agent proposes an architectural change, the developer turns it into an ADR proposal, not a code change.
- When an agent finds a spec gap, the developer records it as an open question (`XX-OQ-n`) in the spec via a docs PR ([08 §5](08_TEAM_COLLABORATION_GUIDELINES.md#5-resolving-spec-conflicts-and-open-questions)); the code uses the documented default and references the id in a comment.
- Use the same prompts (§9 and each spec's prompts) across the team so agents receive uniform instructions.
- After each milestone, frontend teams run `learn-taste` → update `system.md`; backend teams update the spec where implementation clarified behaviour.

---

## 9. Reusable prompts

### 9.1 Session start (any role)

```text
You are working on Veggie Point. Read CLAUDE.md, then documentation/SPEC_TECHNICAL/<NN>_<APP>_SPEC.md
(your primary implementation authority) and documentation/SPEC_TECHNICAL/11_ENGINEERING_STANDARDS.md.
You implement only what these specs define, only inside apps/<app> unless a task says otherwise.
You must not redesign the architecture, invent business logic, endpoints or fields, or modify other
applications, contracts, migrations or shared packages. If the spec is silent or contradicts another
source, stop and tell me — propose an open question with a default instead of guessing.
Confirm by summarising, in 5 bullets, your app's boundaries from the spec's
"Ownership & Responsibility Boundaries" section.
```

### 9.2 Implement a spec section

```text
Implement <SPEC file> §<section> using superpowers: writing-plans (if > 3 files) then
test-driven-development. Allowed paths: <list>. Use the contract in <contract file> as-is.
Exact UI copy/messages must match <product doc path>. When done, run
`pnpm --filter @vp/<app> typecheck lint test`, paste the output, list changed files,
and list any gaps between spec, contract and product docs that you noticed.
```

### 9.3 Fix a bug

```text
Bug: <symptom, requestId/GlitchTip link, steps>. Use superpowers systematic-debugging:
reproduce with a failing test first, find the root cause, fix minimally inside <allowed paths>,
keep the regression test. Do not change behaviour beyond the bug. Report root cause, fix, and test output.
```

### 9.4 Review a branch (report-only)

```text
Review the diff of this branch against main as a CODEOWNER of <app>. Check every item in
documentation/SPEC_TECHNICAL/11_ENGINEERING_STANDARDS.md §8 and §7 of 10_AI_IMPLEMENTATION_GUIDELINES.md,
against <SPEC file> §<section>. Report findings with file:line and severity. Do not edit files.
```

### 9.5 Propose a contract change (backend)

```text
The task needs a new/changed endpoint: <description>. Do NOT implement it. Draft the change to
packages/<admin|pos>-contracts/src/<module>.ts (Zod schemas, descriptor, fixtures, CHANGELOG entry)
following SPEC_TECHNICAL/13 §2–§6, classify it additive or breaking per §10, and stop for review.
```

---

## 10. Anti-patterns

| Don't | Do instead |
|---|---|
| "Build the POS" (huge task) | One spec section per task |
| Paste the whole documentation folder | Give the context pack (§2) + the ticket's product page |
| Let the agent "fix" a failing test by changing the assertion | Ask why it fails; the spec decides expected behaviour |
| Accept "done" without command output | Require pasted `typecheck lint test` output |
| Run two agents on the same feature folder | One agent per folder; worktrees for parallel work |
| Let an agent restyle UI "to look better" | Fidelity to v3 + `system.md`; design changes need product approval |
| Let the agent add a dependency because it's convenient | Dependency rule ([11 §3](11_ENGINEERING_STANDARDS.md#3-architecture-rules)) |
| Use GSD and superpowers together | superpowers only ([09 S1](09_CLAUDE_CODE_SKILLS_GUIDE.md#2-standardisation-decisions-conflicts-resolved)) |
