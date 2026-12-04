# Admin web — Employees & salary (milestone 6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/employees?status=&q=&employee=&add=&advance=`: KPIs, open-month notice/button, toolbar with chips, employee table, `EmployeeDrawer` (stat tiles, salary card + pay form, advance card, details, payment history, edit details), Add employee modal with the PIN-once dialog, and the `PayAdvanceModal` — against admin-api #42–#50, #53.

**Architecture:** new `features/employees` (api, model, components, `routes/EmployeesPage.tsx`; `index.ts` exports `EmployeeDrawer` and `PayAdvanceModal` for Expenses). Shared additions: `PinOnceDialog`, `DateField`, Modal `alertdialog` / non-dismissable mode, `StatusChip`.

**Tech Stack:** React 19, react-router 8, TanStack Query 5, Zod 4, CSS Modules + tokens, Vitest + MSW.

**Spec:** `docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md` §C.13, the Pay advance modal in §C.14, §C.18.2 (confirmations), §C.18.3 (PIN once), B.10.3 (Idem), B.10.4 (If-Match); copy `docs/admin/pages/employees-and-salary.md`.

## Global Constraints

- Exact copy from C.13 / C.14 / C.18; tokens only; no new dependency; strict TS; contract shapes only.
- The Manager sees every amount masked ("₹ ••••") — the server leaves them out; never render ₹0 for a missing amount.
- #46 and #50 send an Idempotency-Key per user action; #45 sends `If-Match`.
- PINs live in dialog state only (not URL, storage, toasts, logs); the add mutation uses `gcTime: 0`.
- One commit when verified, authored by the repo's git identity, no AI attribution.

## Rulings

- Ruling: forms are controlled state with pure validators (React Hook Form not approved), as in Products.
- Ruling: the edit-details client validation covers only "Role is required." and "Enter a monthly salary."; mobile format, duplicate mobile and masked numbers come from the server (C.13 lists them as server rules) and show on the error line.
- Ruling: "Open {Mon YYYY}" sends `month` = latest `GET /pay-periods` month + 1, or the current calendar month when there is none (C.13); a `PAY_PERIOD_EXISTS` answer toasts the server message and refetches.
- Ruling: the drawer is driven by `?employee={code}` and always refetches on open (Products lesson: never build a form from an older cached copy).
- Ruling: tenure and "overdue" use today's business date (Asia/Kolkata).
- Ruling: StatCard stays static (no CountUp) until the Dashboard milestone.

## Review Focus

1. Manager: no amount anywhere (KPIs, table, drawer tiles, salary card, advance card, history, advance modal context) and no "Edit", "Add employee", pay form or "Open … month".
2. Pay form validation order and caps (E7, E9): already fully paid; more than left; advance above one month's salary; bonus uncapped.
3. Retrying a payment after "No connection" reuses its key; a changed amount/type is a new key.
4. The PIN-once dialog cannot be closed by Esc or the scrim; the PIN never reaches a toast or the URL.
5. Deactivating an employee with an active POS login asks first, and the toast names the disabled login.

## Tasks

1. Shared: `PinOnceDialog`, `DateField`, Modal `alertdialog`/non-dismissable, `StatusChip` — tests first.
2. `features/employees` model: month helpers (`nextPayMonth`), `tenureLabel`, `paySub`, designation labels, pay-form validation, add-employee validation, edit-details dirty request — unit tests first.
3. API layer: keys (`['employees','list',f]`, `['employees','detail',code]`, `['pay-periods']`, `['advances','options']`), queries, mutations (invalidate employees, pay-periods, advances, expenses, dashboard, staff).
4. Page, table, KPIs, notice, open-month confirm; drawer (tiles, salary card + pay form, advance card, details, history, edit); add employee + PIN once; pay advance modal; route line; MSW; page tests (Owner + Manager).
5. Verify (tests ×3, typecheck, lint, deps, format, build), real backend in Chrome, fresh review, fix pass, commit.

## Final review (fresh Opus reviewer) — outcome

Fixed test-first (RED watched, then GREEN; employees suite 29/29):

- Final: fixed C1 a failed background refetch replaced the drawer (destroying the pay form and its Idempotency-Key → possible double bonus/advance) — `keeps the pay form (and its key) when a refresh fails …` RED→GREEN (data fetched since opening stays on screen; "Showing saved data. Couldn't refresh." notice).
- Final: fixed I1 employee edits discarded without asking — `asks "Discard changes?" before closing a changed edit card` RED→GREEN (C.18.2 copy; Esc/X/scrim/Cancel).
- Final: fixed I2 "Open {next month}" offered before the month starts (backend refuses) — `does not offer a pay month that has not started` + `canOpenMonth` unit test RED→GREEN.
- Final: fixed I3 #53 failures shown as "no employees" / "No advance running" — `says the employee list could not load …` RED→GREEN (ErrorState / skeleton in the modal; "—" in the card without the figure).
- Final: fixed (re-graded Important: false information) "Advance outstanding" said "nothing to recover" with a balance and no deduction — `advanceTileSub` unit test RED→GREEN ("no deduction set").
- Also found in the Chrome run and fixed before the review: the drawer and the Pay advance modal shared a React key (drawer rendered twice) — `pays an advance from the drawer …` asserts no duplicate-key error.

Deferred minors:

- Final: minor (deferred): paying while the edit card is open bumps the version → a false 412 on save.
- Final: minor (deferred): a stored 4xx (e.g. NO_OPEN_PAY_PERIOD) is replayed for the same body until it changes (B.10.3 as written).
- Final: minor (deferred): an unknown `?employee=` shows "Couldn't load this." with a Try again that cannot succeed.
- Final: minor (deferred): no "Couldn't refresh" notice on the list page; the Manager never sees the "No pay month is open" notice.
- Final: minor (deferred): no test that the PIN never reaches a toast (only the URL is checked); no offline save test for edit.
- Final: Ruling: the Manager sees the advance balance in the Pay advance modal (C.14 AB-OQ-14) but masked in the drawer (C.13 AF-OQ-16) — a spec conflict for the owner to decide; the code follows each section as written.
