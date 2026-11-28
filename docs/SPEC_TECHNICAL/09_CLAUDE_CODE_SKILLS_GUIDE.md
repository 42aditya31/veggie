# 09 — Claude Code Skills Guide (per role)

> **Status:** Approved baseline for v1 · **Owner:** Tech lead · **Source:** `claude-code-skills-guide.html` (repo root, "Researched 26 November 2026 from repository HEADs"), analysed in full. Every installation command below was **verified verbatim** against that file (line numbers cited). Where the guide gives no command, this document says so — no commands are invented.
>
> Read with [10 — AI Implementation Guidelines](10_AI_IMPLEMENTATION_GUIDELINES.md) (how to *use* agents) and [ADR-014](decisions/README.md#adr-014--ai-assisted-development-workflow).

---

## Contents

1. [Selection principles](#1-selection-principles)
2. [Standardisation decisions (conflicts resolved)](#2-standardisation-decisions-conflicts-resolved)
3. [Installation mechanics and caveats](#3-installation-mechanics-and-caveats)
4. [Shared team skills (all four roles)](#4-shared-team-skills-all-four-roles)
5. [Admin Frontend developer](#5-admin-frontend-developer)
6. [Admin Backend developer](#6-admin-backend-developer)
7. [POS Frontend developer](#7-pos-frontend-developer)
8. [POS Backend developer](#8-pos-backend-developer)
9. [Skills deliberately not used](#9-skills-deliberately-not-used)
10. [Setup checklist per developer](#10-setup-checklist-per-developer)
11. [Phase-by-phase usage map](#11-phase-by-phase-usage-map)

---

## 1. Selection principles

Taken from the guide and applied to this project:

1. **"Use the smallest set of skills that does the job."** (guide line 542) — every skill adds context and possible conflicts.
2. **One lead per task; supporting skills only for what the lead doesn't cover; reviewers report, they don't edit.** (line 561)
3. **Five conflict rules** (lines 657–661): one visual director per surface and one motion owner per pass; one design-truth file; one approval gate per task; one editor per file per pass; skill bans apply to new work, not established brand choices.
4. **Precedence** (lines 646–651): your instruction → `CLAUDE.md` → design source of truth (here: v3 designs → `.interface-design/system.md` → tokens) → accessibility floor (WCAG 2.2 AA) → lead skill → supporting skills. For this project the **assigned spec** sits right after `CLAUDE.md` ([10 §1](10_AI_IMPLEMENTATION_GUIDELINES.md#1-authority-order)).
5. The guide's own VeggiePoint worked example (lines 2640–2822) gives use/skip verdicts; this document follows them except where our architecture differs (two backends instead of one API; no S3).

**Backend note (verbatim, line 2471):** "no skill in this set specialises in data modelling." Backend quality comes from the process layer (superpowers TDD against real PostgreSQL), `/security-review` and these specs — not from a specialised skill.

---

## 2. Standardisation decisions (conflicts resolved)

| # | Conflict (guide reference) | Team standard | Why |
|---|---|---|---|
| S1 | **superpowers vs GSD** — "Don't run two process frameworks" (lines 1036, 1189) | **superpowers only.** Do not run `/gsd:*` commands on this repository. | The guide's VeggiePoint roadmap is built on superpowers; this repo has no GSD `.planning/` folder |
| S2 | **Visual direction** — multiple directors (frontend-design, design-taste-frontend, ui-ux-pro-max, Bencium) conflict | **No skill sets a visual direction.** The v3 designs are decided. `interface-design` is used only to *extract* the existing system into `system.md`. Disable `frontend-design` and `design-taste-frontend` for this project if installed. | Guide VP verdicts: frontend-design / design-taste-frontend / ui-ux-pro-max = "skip" (lines 2706–2724) |
| S3 | **Design-truth file** — `system.md` vs `DESIGN.md` vs `MASTER.md` | **`.interface-design/system.md` is the only design-truth file**, generated once from the v3 designs + `@vp/ui-tokens`, owned jointly by Admin FE + POS FE. Never run `/impeccable document` (writes a rival `DESIGN.md`). | "One design-truth file; extend it, never start a rival" |
| S4 | **Approval gates** — superpowers brainstorming vs interface-design direction confirmation vs others | **superpowers brainstorming is the only gate**; fold other skills' confirmations into it | "One approval gate per task" |
| S5 | **Testing policy** — superpowers TDD vs ponytail "one small test" | **superpowers TDD wins**; ponytail runs at `lite` | Guide line 1037 |
| S6 | **Polish/deslop** — impeccable polish vs unslop vs design-deslop | **impeccable audit (report-only)** + `/interface-design:design-review` as the final bar; no unslop | v3 is hand-designed; restyling forbidden |
| S7 | **Motion owner** — Emil `animate` vs `/impeccable animate` | **Emil `animate` + `review-animations`**, only for motion the design specifies; never `/impeccable animate`; don't invoke `emil-design-eng` (duplicates rules) | "One motion owner per pass" |
| S8 | **Code review overlap** — superpowers requesting-code-review, `/ponytail-review`, `/code-review`, `/simplify` | `/ponytail-review staged` per commit (optional); **`/code-review` per branch**; **`/security-review`** on any auth/money/PIN/session/permission PR | Avoid redundant reviewers |
| S9 | **Heading case** — web-design-guidelines asks for Title Case | **Product-doc labels win** (exact copy rule); ignore that finding | Exact-copy rule ([01 §4](01_PROJECT_OVERVIEW.md#4-requirement-classification)) |

---

## 3. Installation mechanics and caveats

| Topic | What applies |
|---|---|
| Plugin vs skill vs CLI | Plugins install via `/plugin install name@marketplace` (some need `/plugin marketplace add owner/repo` first); agent skills via `npx skills …`; external CLIs via `pip`/`npm` (guide "How the pieces work", lines 564–575) |
| Official marketplace | `claude-plugins-official` — the guide gives **no** `marketplace add` step for it (it is built in) |
| Missing follow-up commands | For **interface-design** and **impeccable**, the guide gives **only** the `/plugin marketplace add …` step and no `/plugin install …` line. After adding the marketplace, open **`/plugin`** and install the plugin from that marketplace's list. (impeccable alternatively: `npx impeccable install`, line 1273.) |
| Scope | The guide does **not** define user vs project scope for plugins. Team standard: each developer installs plugins **for their user** (global), and the repository's `CLAUDE.md` + this document define which ones are *used* on Veggie Point. Tools the guide says write to the home folder: graphify (`~/.claude/skills`, `~/.claude/CLAUDE.md`), ponytail (`~/.claude/.ponytail-active`, `~/.config/ponytail`), impeccable engine (`~/.impeccable/bin`). |
| Restart | The guide **never mentions restarting** Claude Code. Team practice: after installing a plugin that registers hooks (superpowers, ponytail), **start a new Claude Code session** so its SessionStart hook runs, then confirm with `/plugin`. |
| Windows | "On Windows the [superpowers] hook needs Git Bash; if bash is missing it exits silently and nothing is injected." (line 1185) → install Git for Windows. |
| Disabling per project | "Run `/plugin` and disable anything this project won't use." (line 2482) |
| Settings changes | Never accept a tool's offer to edit `settings.json`, status line, hooks or global config without the tech lead's approval (guide master prompt line 855; e.g. ponytail's status line, `graphify claude install`, impeccable hooks). |
| Always-on budget | superpowers ≈ 3.2 KB per session; ponytail ≈ 3.5 KB per session **and per subagent**; impeccable hooks lint every UI edit when installed as a plugin (lines 798–804) — use `/impeccable hooks off` (line 802) |

---

## 4. Shared team skills (all four roles)

Standardised across the team (category **D. Shared Team Skills** in each role section below refers here).

| Skill | Purpose | Why required here | When to use | Installation (verified) | Scope | Dependencies |
|---|---|---|---|---|---|---|
| **superpowers** (plugin, 15 skills) | Development method: brainstorm → spec → plan → TDD → review → finish branch; hard gates | Money/stock/session rules need TDD; open decisions need brainstorming; GlitchTip issues need systematic debugging; ADR-014 standard | Every feature (brainstorming/writing-plans → test-driven-development → verification-before-completion); every bug (systematic-debugging); parallel tasks (dispatching-parallel-agents, using-git-worktrees) | `/plugin install superpowers@claude-plugins-official` (line 1176) | User (team standard) | Git Bash on Windows (line 1185); no GSD on this repo |
| **typescript-lsp** (plugin) | TypeScript language server diagnostics/navigation for .ts/.tsx | Entire monorepo is TypeScript; catches type errors across workspace packages while the agent edits; zero prompt overhead | Always on | `/plugin install typescript-lsp@claude-plugins-official` (line 2466) **and** the server binary `npm i -g typescript-language-server typescript` (line 1249) | User | Node.js |
| **ponytail** (plugin) | "Smallest complete change" discipline; review/audit commands | Keeps agents from over-building (no speculative abstractions — [11 §3](11_ENGINEERING_STANDARDS.md#3-architecture-rules)) | Always on at **`lite`**: `/ponytail lite`; `/ponytail-review staged` before commit (optional) | `/plugin marketplace add DietrichGebert/ponytail` then `/plugin install ponytail@ponytail` (line 1352) | User (writes `~/.claude/.ponytail-active`, `~/.config/ponytail`) | Node (hooks); do **not** accept its status-line edit without approval (line 1364); never `ultra` during brainstorming |
| **`/code-review`** (built-in) | Review of the current diff | Second reviewer on every branch before PR | Before opening a PR | Built-in — no install | — | — |
| **`/security-review`** (built-in) | Security review of pending changes | PINs, sessions, device tokens, server-side permission checks, file access ([02 §6–7](02_SYSTEM_ARCHITECTURE.md#6-authentication-and-session-model)) | Every PR touching auth, PINs, sessions, permissions, money, file upload | Built-in — no install | — | — |
| **graphify** (CLI + skill) — *later* | Knowledge graph of code + docs for cheap structural queries | Useful once the monorepo is large or to query the large documentation set (guide VP verdict "later") | From milestone M3 if exploration cost grows; not at start | `pip install graphifyy && graphify install` (line 1976) | **User-global** (writes `~/.claude/skills`, appends `~/.claude/CLAUDE.md`, line 1988) | Python 3.11.5–3.14; if `GEMINI_API_KEY` is set, docs go to Gemini — unset it or get approval; `graphify claude install` edits project `.claude/settings.json` → tech-lead approval only |

---

## 5. Admin Frontend developer

### A. Essential (install before starting)
| Skill | Purpose | Why required | When | Installation (verified) | Scope | Dependencies |
|---|---|---|---|---|---|---|
| Shared set (§4) | — | — | — | see §4 | — | — |
| **interface-design** (plugin) | Product-UI craft with cross-session design memory (`.interface-design/system.md`); `design-review`, `design-deslop` | Admin is a dense product UI (tables, drawers, KPI cards); keeps spacing/sizes consistent across 13 pages and sessions. Guide VP verdict: "Extract system.md from the existing design system instead of proposing a new one." | Once at M1: extract `system.md` (jointly with POS FE) from `ui-refrence/Admin v3.dc.html`, `ui-refrence/Veggie Point Design System.dc.html` and `@vp/ui-tokens`; then auto-loaded when building pages; `/interface-design:design-review` before PR | `/plugin marketplace add Dammyjay93/interface-design` (line 1308) — then install from `/plugin` (guide gives no install line) | User | None. Must **not** propose a direction (S2) |
| **web-design-guidelines** (skill) | file:line review against Vercel Web Interface Guidelines (a11y, focus, forms, tables, copy) | Cheapest broad UI review; forms and tables dominate Admin. Guide: "Run it on every UI change." | Before every UI PR: `/web-design-guidelines apps/admin-web/src/features/<feature>/**/*.tsx` | `npx skills add vercel-labs/agent-skills` (line 1954) | Not stated by guide | None. Ignore Title-Case findings (S9) |

### B. Recommended
| Skill | Purpose | Why | When | Installation (verified) | Scope | Dependencies |
|---|---|---|---|---|---|---|
| **break-ui** (Emil skill) | Stress-test UI with worst-case data; reports Broken/Ugly/Fragile | Long Hinglish/Devanagari names, ₹ lakhs totals, 1,000-row invoices, empty days, masked Manager view | After a page works, before PR | `npx skills@latest add emilkowalski/skills` (lines 1368, 1380, 3120) — installs all 20 Emil skills | Not stated | Adds dev-only harness files — keep them out of the PR unless agreed |
| **impeccable** (plugin) | Design review: `/impeccable audit`, `/impeccable critique` | Report-only audit against v3 (guide VP "use … Report-only") | Milestone end / before I2 checkpoint | `/plugin marketplace add pbakaus/impeccable` (line 1264) then install from `/plugin`; or `npx impeccable install` (line 1273) | Engine in `~/.impeccable/bin` | Run `/impeccable hooks off` (line 802); never `/impeccable document` (S3) |
| **vercel-react-best-practices** (skill) | React performance rules (re-renders, bundle size, waterfalls) | Lazy routes, query waterfalls on dashboard, table re-renders | When building data-heavy pages; perf review | **No dedicated command in guide**; it is a sibling in `vercel-labs/agent-skills` → covered by `npx skills add vercel-labs/agent-skills` (line 1954; sibling note line 1965) | Not stated | Some rules are Next.js-specific — ignore those in a Vite SPA |
| **pick-ui-library** (Emil skill) | Recommends one library from a curated list | Before adding any UI dependency (toast, popover, virtual list) — dependency rule [11 §3](11_ENGINEERING_STANDARDS.md#3-architecture-rules) | Only when a new UI dependency is proposed | Included in `npx skills@latest add emilkowalski/skills` | Not stated | User-invoked only |

### C. Situational
| Skill | When | Installation |
|---|---|---|
| **animate** + **review-animations** (Emil) | Only for motion the v3 design specifies: KPI count-up, toast `vpToast` 220 ms, drawer/modal scale, sliding nav indicator, bar grow-in | Included in Emil install |
| **learn-taste** (Emil) | After design review rounds, to write corrections into `system.md` (never create `DESIGN.md`) | Included in Emil install |
| superpowers `systematic-debugging` | Any bug or GlitchTip issue | superpowers |

### D. Shared team skills
superpowers, typescript-lsp, ponytail (lite), `/code-review`, `/security-review` (§4).

### E. Optional
| Skill | Note |
|---|---|
| graphify | Later (§4) |
| mobile-native (Emil) | Only if [Open] OD for a mobile Admin layout is decided (design has no responsive layout) |

---

## 6. Admin Backend developer

### A. Essential
| Skill | Purpose | Why required | When | Installation (verified) | Scope | Dependencies |
|---|---|---|---|---|---|---|
| Shared set (§4) — with **`/security-review` mandatory** | — | Admin auth, PIN generation/hashing, RBAC + field omission, pairing codes, expense photo access | Every auth/permission/money PR | see §4 | — | — |
| superpowers `test-driven-development` (part of superpowers) | Failing test first | Price formula, payroll status, advance limits, udhaar cap, day-close expected cash, permission matrix — all must match product docs exactly | Every service method | part of superpowers | — | Real PostgreSQL for integration tests ([11 §7](11_ENGINEERING_STANDARDS.md#7-testing-strategy)) |

### B. Recommended
No additional skills — the guide offers none for data modelling (line 2471). Use superpowers `writing-plans` for multi-endpoint modules and `requesting-code-review` before merge.

### C. Situational
| Skill | When |
|---|---|
| superpowers `systematic-debugging` | Any bug/GlitchTip issue |
| superpowers `dispatching-parallel-agents` / `using-git-worktrees` | Independent modules in parallel (e.g. expenses and payroll) — one agent per worktree, never two on one module |
| `/simplify` (built-in) | After a large feature, before PR, to remove over-engineering |

### D. Shared team skills
§4.

### E. Optional
graphify (later).

---

## 7. POS Frontend developer

### A. Essential
| Skill | Purpose | Why required | When | Installation (verified) | Scope | Dependencies |
|---|---|---|---|---|---|---|
| Shared set (§4) | — | — | — | §4 | — | — |
| **interface-design** | Shared `system.md` (with Admin FE), POS density variant | Fixed 1366 × 768 canvas, 44–96 px touch targets — consistency across overlays | Extract once (jointly); design-review before PR | `/plugin marketplace add Dammyjay93/interface-design` (line 1308) then install via `/plugin` | User | Must not propose a direction |
| **web-design-guidelines** | a11y/focus/keyboard review | Keyboard-first POS (F2/F4/F6/F12/Esc/Enter/Alt+1–3) and focus management across overlays | Every UI PR | `npx skills add vercel-labs/agent-skills` (line 1954) | Not stated | Ignore Title Case |
| **break-ui** (Emil) | Worst-case data stress test | Guide VP verdict lists exactly this app's risks: "Long Hinglish and Devanagari product names, big ₹ totals, 1,000-bill history, empty days, the fixed 1366×768 POS" | Every screen before PR | `npx skills@latest add emilkowalski/skills` | Not stated | Dev-only harness files |
| **mobile-native** (Emil) | Native feel for web apps on touch devices: `touch-action`, no zoom issues, 16 px inputs, `100dvh`, safe areas | Guide VP: "The POS is a PWA, and Counter 2 is an Android tablet" | PWA shell, touch handling, tablet testing | Included in Emil install | Not stated | Needs real-device verification |

### B. Recommended
| Skill | Why | When | Installation |
|---|---|---|---|
| **impeccable** (audit only) | Report-only audit vs POS v3 | Milestone end | `/plugin marketplace add pbakaus/impeccable` (line 1264) + `/plugin`, or `npx impeccable install`; `/impeccable hooks off` |
| **vercel-react-best-practices** | Re-render control on the billing screen (cart + tiles must stay instant) | Billing screen work, perf review | via `npx skills add vercel-labs/agent-skills` (sibling; no dedicated command in guide) |
| **pick-ui-library** | Before any new UI dependency | When proposed | Emil install |

### C. Situational
| Skill | When |
|---|---|
| **animate** + **review-animations** | Only designed motion: price flash (`vpFlashA/B`), 100–120 ms linear overlay transitions, success check-draw. Guide VP: "Cashier keystrokes never wait on animation." |
| **remove-animations** | If any transition delays a cashier keystroke |
| **animation-performance** | If a counter PC or the tablet drops frames |
| superpowers `systematic-debugging` | Scale parsing, printing, session-ended bugs |

### D. Shared team skills
§4.

### E. Optional
graphify (later); **gestures** only if a future design adds swipe/drag (v3 has none — don't invent).

---

## 8. POS Backend developer

### A. Essential
| Skill | Purpose | Why required | When | Installation (verified) | Scope | Dependencies |
|---|---|---|---|---|---|---|
| Shared set (§4) — with **`/security-review` mandatory** | — | Device tokens, cashier PIN verification & lockout, approval PIN, session revocation | Every auth/session/edit PR | §4 | — | — |
| superpowers `test-driven-development` | Failing test first | Guide VP "server-side rules to test first" (lines 2694–2704): server-allocated bill numbers in a transaction, idempotent `txn`, stock as delta movements, manager-PIN cases, `expectRev` conflicts, counter sign-in order, immediate lock and sign-out | Every service method, **including concurrency tests** | part of superpowers | — | Real PostgreSQL 17 |

### B. Recommended
superpowers `writing-plans` for the sale and edit transactions (multi-step, high-risk); `requesting-code-review` before merge.

### C. Situational
| Skill | When |
|---|---|
| superpowers `systematic-debugging` | Any race, duplicate, or GlitchTip issue — reproduce with a concurrency test first |
| `/simplify` | Before PR on large modules |

### D. Shared team skills
§4.

### E. Optional
graphify (later).

---

## 9. Skills deliberately not used

| Skill | Reason (guide reference) |
|---|---|
| frontend-design, design-taste-frontend, ui-ux-pro-max, Bencium designers | Would invent a visual direction; v3 is decided (VP "skip"); conflicts (S2) |
| unslop | For AI-looking UI; v3 is hand-designed |
| figma | Designs are HTML prototypes, not Figma (VP "skip") |
| ui-typography | Silent auto-enforcement would fight `system.md` tokens and could alter exact labels |
| emil-design-eng | Duplicates animate/review-animations (+28 KB) |
| find-animation-opportunities, improve-animations, prototype, animation-vocabulary, ask-emil, choreograph | Motion and layout are decided; these explore/invent (they arrive with the Emil install — don't invoke) |
| animate-expo, write-swift, swift-lsp, apple-design | No React Native/Swift |
| GSD (`/gsd:*`) | Rival process framework (S1) |
| design-audit | Expects files this project doesn't have; impeccable audit covers it |
| 12 legacy taste-skill names | Removed upstream; guide tags "Avoid" |

---

## 10. Setup checklist per developer

```text
[ ] Git for Windows installed (Git Bash present)                       — needed by superpowers hook
[ ] Claude Code up to date
[ ] /plugin install superpowers@claude-plugins-official
[ ] /plugin install typescript-lsp@claude-plugins-official
[ ] npm i -g typescript-language-server typescript
[ ] /plugin marketplace add DietrichGebert/ponytail
[ ] /plugin install ponytail@ponytail          → then in each session: /ponytail lite
[ ] (FE only) /plugin marketplace add Dammyjay93/interface-design   → install it from /plugin
[ ] (FE only) npx skills add vercel-labs/agent-skills
[ ] (FE only) npx skills@latest add emilkowalski/skills
[ ] (FE, recommended) /plugin marketplace add pbakaus/impeccable    → install from /plugin; /impeccable hooks off
[ ] /plugin → disable for this project: frontend-design, design-taste-frontend, any GSD commands
[ ] Start a new Claude Code session; run /plugin to confirm only the above are active
[ ] Open the repo; confirm CLAUDE.md loads and points to SPEC_TECHNICAL (see 10)
```

---

## 11. Phase-by-phase usage map

| Phase | Lead | Support | Reviewer (report-only) |
|---|---|---|---|
| Understand a ticket / open question | superpowers `brainstorming` | — | — |
| Plan a multi-step feature | superpowers `writing-plans` | ponytail (lite) | — |
| Implement business logic (BE, `@vp/domain`) | superpowers `test-driven-development` | typescript-lsp | — |
| Implement UI (FE) | superpowers TDD (component tests) | interface-design (system.md), typescript-lsp | — |
| Designed motion (FE) | animate | — | review-animations |
| Before PR (FE) | — | break-ui | web-design-guidelines, `/interface-design:design-review` |
| Before PR (all) | superpowers `verification-before-completion` | `/simplify` (optional) | `/code-review`; `/security-review` when relevant |
| Milestone polish (FE) | — | learn-taste → system.md | `/impeccable audit` |
| Bug / GlitchTip issue | superpowers `systematic-debugging` | graphify (later) | `/code-review` |
| Parallel independent tasks | superpowers `dispatching-parallel-agents` + `using-git-worktrees` | — | — |
