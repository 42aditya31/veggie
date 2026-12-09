# Admin web Phase 7: Staff cards and their actions (plan and record)

> Design: `docs/superpowers/specs/2026-12-09-admin-web-completion-design.md`. Spec: 03 §C.16, §C.18.2. Contracts: `staff.ts` (#82, #85, #86).

**Goal:** The owner sees every back-office login and counter staff member as a card with their presence. A manager's card offers Reset PIN (a new 6-digit PIN shown once) and Deactivate login. This closes the gap left by the earlier Staff milestone, where a manager login, once created, could not be reset or deactivated.

## Tasks (as done)

1. `staff/model/staff-cards.ts`, tests first (watched failing):
   - the cards: back office first, then counter staff;
   - role lines ("Owner", "Manager · EMP-004", "Cashier · Counter 1");
   - presence ("Online now" within 5 minutes, relative otherwise, "Never signed in", "Login deactivated", "Billing now", "Not billing");
   - actions only for an active manager; the two C.18.2 confirmations.
2. `staff/api/staff.ts`: `useStaffOverviewQuery` (#82, key `['staff','overview']`, which the SSE map already refreshes), `useResetManagerPin` (#85, never cached), `useDeactivateManager` (#86).
3. MSW handlers for #82, #85, #86.
4. UI:
   - `StaffCards.tsx`: a grid of 4 cards with avatar and presence dot, name, role line, mobile, "PIN ••••", presence;
   - a manager's "More actions for {name}" menu (`role="menu"`, focus moves in, Escape and outside clicks close it);
   - on the page: confirm dialogs, "New back-office PIN for {name}" in the PIN-once dialog, and the toast "{name}'s login deactivated".
5. Page tests written first (3) and watched failing; the 5 existing Staff tests still pass.

## Rulings

1. **The menu button uses the `sliders` icon.** `@vp/ui-tokens` has no "more" (⋯) icon, the same gap as the pencil in Phase 1. Its accessible name is the spec's "More actions for {name}". Adding the icon is a `@vp/ui-tokens` change.
2. **A deactivated manager's card has no menu.** v1 cannot reactivate a login, and resetting a deactivated login's PIN has no use.
3. **Counter staff cards show no mobile.** #82 does not send one for them; the spec's card layout lists one, but it is a back-office field.

## Verification (2026-12-09)

- **Automated:**
  - admin-web 557 tests in 58 files.
  - Two mutation checks fail their tests: Reset PIN sent before its confirmation, and the menu offered on the owner's card.
  - Typecheck, lint and Prettier clean; build OK (`StaffPage` 5.4 KB gzip). `check:bundle` 195.4 KB of 200 KB; `lint:deps` 5 cruises clean.
- **Real backend**, Chrome 1440 × 900, as the Owner:
  - Five real cards: Anil Shah "Owner · Online now"; Sunil Mehta "Manager · 6 min ago"; Temp Manager "Never signed in" (a throwaway login made for this check through `POST /admin-users`); Ramesh Yadav "Cashier · Counter 1 · Billing now"; Kiran Joshi "Cashier · Not billing".
  - Reset PIN on Sunil Mehta: the menu offers "Reset PIN | Deactivate login"; the confirm text is exact; the PIN-once dialog shows a 6-digit PIN. Checked against the server: **the old PIN now answers 401, the new PIN 200.**
  - Deactivate Temp Manager: the toast "Temp Manager's login deactivated"; the card now reads "Login deactivated" and its menu is gone.
  - axe: no violations (beyond the shell logo findings already reported).
