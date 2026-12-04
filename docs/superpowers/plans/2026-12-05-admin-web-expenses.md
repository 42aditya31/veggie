# Admin web — Expenses & advances (milestone 7) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/expenses?tab=&month=&category=&status=&q=&expense=&pay=&employee=&advance=` against admin-api #46–#67: Overview (KPIs, spending vs budget + budget editor, bills to pay, running advances, last 3 months chart, recent), All expenses (filters, infinite list, CSV export), Staff advances (KPIs, running list with EMI steppers, history), the expense form modal (add paid / add bill / edit / pay; two-tap delete; bill photo upload with resize, progress and lightbox), and the `EmployeeDrawer` / `PayAdvanceModal` from `employees`.

**Architecture:** new `features/expenses` (api, model, components, `routes/ExpensesPage.tsx`). Shared additions: `apiDownload` (Blob + `Content-Disposition` + `X-Total-Count`), `apiUpload` (XHR with progress), `image-resize.ts`, `StackedBarChart`, `Lightbox`, `Stepper`.

**Delivery:** two commits — 7a (page, Overview, Staff advances) and 7b (All expenses + CSV, expense form + photo).

**Spec:** `docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md` §C.14 (+ B.10.3/B.10.4, C.18.5 charts); copy `docs/admin/pages/expenses.md`; contract `code/packages/admin-contracts/src/expenses.ts`, `payroll.ts`.

## Global Constraints

- Exact copy from C.14; tokens only (chart colours from `@vp/ui-tokens` chart tokens; category colours come from the API); no new dependency; strict TS; contract shapes only.
- Amounts are visible to the Manager on these endpoints (AB-OQ-13); permissions gate actions (`expenses:write`, `expenses:delete`, `expenses:export`, `budgets:edit`, `advances:pay`, `advances:change_emi`).
- #60 and #62 send an Idempotency-Key per action; #61–#63 send If-Match.
- Commits authored by the repo's git identity, no AI attribution.

## Rulings

- Ruling: the list's "Bill" column shows a 36 px thumbnail from the row's `photoFileId` — the contract now carries it, which resolves Z-1 (C.14 planned a camera-icon fallback only until then).
- Ruling: budgets save with a plain PUT (#67 has no If-Match in the contract).
- Ruling: `POSSIBLE_DUPLICATE_EXPENSE` blocks with the server message; `confirmDuplicate` is never sent (AB-OQ-27).
- Ruling: controlled forms with pure validators (React Hook Form not approved), as in earlier milestones.
- Ruling: photo resize runs in the browser canvas; tests inject a fake resizer (jsdom has no canvas).

## Review Focus

1. Pay mode sends `paidOn` from the date field, If-Match **and** Idempotency-Key; a retry after "No connection" reuses the key.
2. A bill to pay later with a due date before the bill date shows "The due date can’t be before the bill date." and sends nothing.
3. Save is disabled while a photo uploads; Remove sends `photoFileId: null` on save.
4. Two-tap delete reverts after 4 s or on blur and never deletes on one press.
5. EMI steppers clamp to 0…balance and never send while a change is pending.

## Tasks

1. Shared: `apiDownload`, `apiUpload`, `resizeImage`, `StackedBarChart`, `Lightbox`, `Stepper` — tests first.
2. 7a: api (keys `['expense-categories']`, `['expenses','overview',month]`, `['expenses','list',f]`, `['expenses','detail',code]`, `['expense-budgets']`, `['advances','running']`, `['advances','history']`), model (KPI / budget / advance texts), Overview + Staff advances tabs, page shell, route, MSW, tests; verify, Chrome, review, commit.
3. 7b: All expenses tab + CSV, expense form modal (4 modes, validation, delete, photo), tests; verify, Chrome, review, commit.

## 7a final review (fresh Opus reviewer) — outcome

No Critical. Fixed test-first (RED watched, then GREEN):

- Final: fixed I1 budget editor could save every budget as 0 (editable set from #54 while it loads/fails) — `edits budgets from the overview rows even when categories fail to load` RED→GREEN (editable rows come with the overview).
- Final: fixed I2 budget save refusal silent; field allowed above the cap and dropped decimals — `says why a budget save was refused` RED→GREEN (toast; ₹ with ≤ 2 decimals, ≤ ₹1,00,00,000).
- Final: fixed I3 EMI clicks lost after a change settles — `keeps the EMI steppers busy until the list has the new value` RED→GREEN (onSettled awaits the refetch).
- Final: fixed I4 EMI errors not shown — `says why an EMI change was refused` RED→GREEN.
- Final: fixed I5 advances KPI strip stuck on skeletons after an error — `does not show loading KPIs …` RED→GREEN.
- Final: fixed I6 no "Showing saved data. Couldn't refresh." — `keeps the overview on screen with a notice …` RED→GREEN (overview, running list).
- Final: fixed I7 "vs {Mon} 1–{D}" named days the previous month lacks — `clamps the day …` RED→GREEN.
- Final: fixed I8 a #54 failure broke rows — covered by the I1 test (names and colours from the overview rows).
- 7b prep from the review: budget save invalidates only the overview; "Mark paid" and a row open clear each other's param; "Mark paid" hidden without `expenses:write`; the overview query runs only on its tab.

Deferred minors:

- Final: minor (deferred): stepper shows aria-busy, not a spinner; disabled buttons drop keyboard focus.
- Final: minor (deferred): advances KPI tiles use the page StatCard (design: compact tiles); "Recovery in  salary" when no pay month; amount columns not right-aligned.
- Final: minor (deferred): table loading bodies are one bar; non-row children inside `role="table"`; scrollable table card not focusable.
- Final: minor (deferred): camera icon only has a title; "Recent expenses" has no empty text (needs [Decision] copy); chart summary "highest … ₹0" when all zero; Edit budgets disabled without a reason when #66 fails.
- Final: minor (deferred): `['advances']` keys duplicated with `employees` `advanceKeys`.
