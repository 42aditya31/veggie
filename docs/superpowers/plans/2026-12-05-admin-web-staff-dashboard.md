# Admin web — Staff & roles (milestone 9) and Dashboard attention (milestone 10, partial) Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** what the backend offers today of `/staff` (#83, #84) and `/dashboard` (#5).

**Spec:** `docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md` §C.16, §C.5, §C.18.3; contracts `staff.ts`, `dashboard.ts`; readiness table in `code/apps/admin-api/README.md`.

## Rulings

- Ruling: Staff cards need #82, which has no contract and no backend yet (README: "staff cards (#82)" missing; "Do not invent their fields: build the rest of the screen, or ask"). The cards — and their Reset PIN / Deactivate actions (#85, #86), which need the manager ids from those cards — are not rendered. Cost: added when #82 lands.
- Ruling: the "View the panel as Owner / Manager" preview (B.13) is deferred for an owner decision. It is cross-cutting (effective permissions + client-side masking on every page) and C.16 notes OD-01 may remove it; a partial version would show costs while claiming to be the Manager view.
- Ruling: the Dashboard shows "Needs attention" alone; the sales cards, top products, sales by hour and money flow (#4, #6–#8) have no contract yet.
- Ruling: the remaining partial screens wait for the backend — Customers "Receive payment" needs the customer drawer (#27), Payments "Reopen" needs the day-close card (#36), Cashiers "pairing code" / "Reset PIN" need the counters and cashiers lists (#68, #77). Only the action endpoints exist, with nowhere to host them.

## Review Focus

1. The back-office PIN from #84 appears only in the PIN-once dialog (never URL, toast or cache).
2. The matrix follows the enforced map (#83) in the label order; unlabelled keys show as themselves.
3. "Needs attention" copy and singulars match C.5 exactly; rows are links.
4. The Manager sees the lock card on `/staff` and nothing else.

## Tasks

1. `staff/model/permission-labels.ts` (matrix rows, counter rules) — tests first; page with matrix tables, Add manager login + PIN once, lock card; route; MSW; tests.
2. `dashboard/model/attention.ts` — tests first; attention card (links, count, empty state); route; MSW; tests.
3. Verify, fresh review, fix pass, commit each.

## Final review (fresh Opus reviewer) — outcome

No Critical. Fixed test-first (RED watched, then GREEN):

- Final: fixed I1 a failed settings load hid "At the counter" silently — `says when the counter rules could not load` RED→GREEN (skeleton while loading, ErrorState with retry).
- Final: fixed I2 a failed employee list looked like "nobody on staff" — `does not show a failed staff list as "nobody on staff"` RED→GREEN.
- Final: Ruling: I3 (a manager login created now cannot be reset or deactivated until #82 lands; a missed PIN cannot be recovered) is an owner/backend decision, not a code fix — raised with the user; "Add staff" stays as C.16 specifies.
- Final: Ruling (reviewer): staff cards not rendered — accepted, with the I3 condition; preview deferred — accepted; Dashboard attention alone — accepted.

Deferred minors:

- Final: minor (deferred): Add manager field errors not marked on the fields; changing the link chip keeps the previous employee's details.
- Final: minor (deferred): `['staff']` invalidation targets no query yet (key it to `['staff','overview']` with #82).
- Final: minor (deferred): LockCard size (440 px card, 56 px circle); no "Couldn't refresh" notice on Staff / Dashboard; attention row hover inset.
- Final: minor (deferred): focus after the PIN-once "Done" (Staff and Employees) to be checked in a browser.
