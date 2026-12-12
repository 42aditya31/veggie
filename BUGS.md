# Bugs: found, fixed and still open

One entry per bug, newest first. Each entry says where the bug is, what the user saw, the cause, the
fix, the files touched and the tests. "Still open" lists follow-up work that the fix did not cover.
Paths under `apps/` and `packages/` are relative to `code/`.

All fixes below are on one branch, `fix/admin-web/input-bugs`, for one PR.

Besides the unit tests, BUG-001 and BUG-002 were checked in a real Chrome browser (admin-web in mock
mode, 1440×900) with a one-off Playwright script kept outside the repo. Playwright is not a project
dependency yet: adding it needs tech-lead approval (SPEC_TECHNICAL/11).

### How BUG-003 and BUG-004 were found: a live Playwright run (2026-12-12)

One-off scripts outside the repo drove the real Admin website and the real admin-api, signed in as
the owner, at 1440×900:

- **Read-only pass:** all 13 pages, the 3 reports, every tab and filter chip, and the first customer
  and bill. 49 checks passed, with no API errors and no crashes.
- **Write pass on "PW Test …" records:**
  - Products: create, edit, bulk margin, delete.
  - Prices: cost and availability.
  - Stock: receive and wastage.
  - Expenses: add, edit, delete, bill to pay later, mark paid, budgets, CSV export.
  - Employees: add, edit, salary, pay salary, advance, deactivate and reactivate.
  - Cashiers & POS: counter add, edit, lock, unlock, pairing code; cashier create, assign, clear,
    reset PIN, disable and enable.
  - Staff: manager add, reset PIN, deactivate.
  - Day close: reopen and approve.
  - Settings: save.
- Second write pass, same day:
  - Bills: reprint a real bill (it is marked DUPLICATE).
  - Pay month: the website offers no future month, and the API refuses one with "This pay month
    has not started yet."
  - Customers: receive udhaar, from a test customer added in the local database, because the POS
    has no udhaar payment mode.
  - Cashiers & POS: pair a counter and sign a cashier in from a POS tab, then sign the cashier out
    and unpair the counter from Admin. Both are refused afterwards.
  - Settings: change the owner approval PIN (typed by the owner).
- Result: every action worked except the extra 404 in BUG-003.
- Not run, by choice: the GST mode switch.

---

## BUG-004: No browser tab icon (favicon)

- **Status:** fixed on branch `fix/admin-web/input-bugs` (2026-12-12), not merged yet.
- **Where:** admin-web, `apps/admin-web/index.html` and `apps/admin-web/public/`.
- **What the user saw:** the browser tab showed a blank page icon. The browser's automatic
  `GET /favicon.ico` got a 404 (a console error on every page load).
- **Spec:** 03 §A (folder layout) lists `public/favicon.svg  # monogram from @vp/ui-tokens Logo`.
  The file and the `<link rel="icon">` were both missing.

### Fix

- New `apps/admin-web/public/favicon.svg`, built only from parts the repo already has:
  - **Look:** the reversed monogram on the forest tile, exactly as pos-web `MonogramTile` draws it
    at 64 px (radius 14, logo size 34, `--primary` background).
  - **"V":** Plus Jakarta Sans at weight 800 (the monogram's font, from
    `packages/ui-tokens/src/fonts/`), traced to a path, because a favicon cannot load web fonts.
  - **Leaves:** `DARK_LEAF` and `LIGHT_LEAF` from `Logo.tsx`, with the same offsets as `logo.css`.
  - **Colours:** the `tokens.css` values of `--primary` and `--logo-reversed-*`, written out,
    because a favicon cannot read CSS variables.
- The letter's baseline was measured in Chrome on the real `Logo` markup, not guessed. Side by side
  at 4× zoom, the SVG and the browser's own drawing match.
- `index.html`: `<link rel="icon" type="image/svg+xml" href="/favicon.svg" />`.
- The trace was a one-off with `fonttools` in a scratch folder. It is not a project dependency.

### Tests

- No unit test (a static file). Checked: valid XML, `vite build` copies it to `dist/`, and the tab
  shows it with no `favicon.ico` 404.

---

## BUG-003: Deleting an expense asks the server for the deleted expense (404)

- **Status:** fixed on branch `fix/admin-web/input-bugs` (2026-12-12), not merged yet.
- **Where:** admin-web, feature `expenses`, the two-tap `Delete` in the expense dialog (spec 03 §C.14,
  endpoint #63).
- **Found by:** the live Playwright run above. The delete worked (`DELETE /expenses/{code}` → 204), but
  the very next request was `GET /expenses/{code}` → 404.

### Cause

- `apps/admin-web/src/features/expenses/api/form-mutations.ts`: `useDeleteExpense` used
  `onSettled: invalidate`, which invalidates everything under `['expenses']`, **including
  `expenseKeys.detail(code)`** of the expense just deleted.
- That detail query is still active, because the dialog stays open until `mutateAsync` resolves. So
  React Query refetched it at once, and the server rightly answered 404. Nothing showed on screen,
  but it was a wasted call plus a console error on every delete.

### Fix

- Same file: `useDeleteExpense` now invalidates `['expenses']` and `['dashboard']` with a `predicate`
  that skips the deleted expense's own query (`hashKey(expenseKeys.detail(code))`).
- That query is skipped only when the delete succeeded. After a refused delete (412, 404, payroll
  entry), everything is refreshed as before.
- `useInvalidateExpenses` and the other expense mutations are unchanged.

### Tests

- `apps/admin-web/src/features/expenses/routes/ExpenseForm.test.tsx`: new case "after a delete it does
  not ask for the deleted expense again (BUG-003)". It listens to MSW `request:start` after the
  DELETE and expects the overview to refresh but no `GET /expenses/EXP-0039`. It failed before the
  fix.
- It was also checked live: add, then delete, then no 404.

---

## BUG-002: Cash drawer count keeps the leading 0 ("0120" instead of "120")

- **Status:** fixed on branch `fix/admin-web/input-bugs` (2026-12-12), not merged yet.
- **Where:** admin-web, feature `payments`, page `/payments`, card "Count the cash drawer"
  (spec 03 §C.11).
- **Found by:** manual check of the running app.

### What the user saw

Every count box starts at `0`. Typing `120` showed `0120`; other boxes showed `034` and `04`.
The row totals were right (₹100 × 4 = ₹400), but the boxes looked wrong.

### Cause

- `apps/admin-web/src/features/payments/routes/PaymentsPage.tsx`: the count box is
  `<input type="number" value={n}>`, with `n` a **number**.
- React quirk: for `type="number"`, React only rewrites the box when the text and the value differ
  **as numbers** (`node.value != value`). `"0120" != 120` is false, so React left `"0120"` on screen.
  The state itself was right (`parseCount("0120")` = 120).

### Fix

- Same file: `value={String(n)}`. With a string, React compares text (`"0120" != "120"` is true)
  and rewrites the box to `120`. One line, plus a comment saying why.
- Kept: `type="number"`, `min={0}`, the stepper buttons, `parseCount` (`model/day-close.ts`), the
  totals and the request body. The tests still find the box by role `spinbutton`.
- This was the only `type="number"` input in admin-web, so no other screen has this bug.

### Tests

- `apps/admin-web/src/features/payments/routes/PaymentsPage.test.tsx`: new case "a typed count
  drops the leading 0". `0120` → `120`, cleared → `0`, `04` → `4`. It failed before the fix with
  `"0120"`.

---

## BUG-001: Sign-in "Mobile number" box takes more than 10 digits

- **Status:** fixed on branch `fix/admin-web/input-bugs` (2026-12-12), not merged yet.
- **Where:** admin-web, feature `auth`, page `/login` (spec 03 §C.4.1).
- **Found by:** manual check of the running app (`pnpm dev:admin`).

### What the user saw

The box accepted any number of digits, e.g. `9909779160000` (13 digits). Pressing "Sign in" then
failed with "Wrong mobile number or PIN. Try again.", with no hint that the number was too long.

### Cause

- `apps/admin-web/src/features/auth/components/LoginCard.tsx`: the mobile `TextField` stored every
  keystroke. It had no limit at all.
- Before sending, `LoginRequest` parses the mobile with `MobileNumberInput`
  (`packages/admin-contracts/src/auth.ts`), which calls `normaliseMobile` (`packages/domain/src/mobile.ts`).
  That function strips every non-digit and keeps the **last 10 digits**. So `9909779160000` became
  `9779160000`, a different, valid-looking number, and the server checked the PIN against that.
- A plain `maxLength={10}` or a digits-only filter is not allowed: spec 03 §C.4.1 says the box
  "accepts spaces/`+91`" (e.g. `+91 98200 12345`), and existing tests type `+91 98200-12345`.

### Fix

- New `apps/admin-web/src/features/auth/model/mobile-input.ts` → `limitMobileDigits(typed)`.
  It keeps the text as typed but stops at the 10th digit, or at the 12th when the text starts with
  `+91`. Spaces, hyphens and `+91` still work.
- `LoginCard.tsx`: `onChange` now calls `setMobile(limitMobileDigits(e.target.value))`.
- It is used only inside `auth`, so it is not exported from `features/auth/index.ts`.
- Not changed: contracts, `@vp/domain`, the backend, other screens, UI copy, styles.

### Tests

- New `apps/admin-web/src/features/auth/model/mobile-input.test.ts` (12 cases: what is kept, where it stops).
- `apps/admin-web/src/features/auth/routes/LoginPage.test.tsx`: new case "takes no more than 10
  digits, so it never sends a different number". The existing cases `98200 12345`,
  `+91 98200-12345` and `+919820012345` still pass.

### Known edge

`91 98200 12345` (country code typed **without** `+`) is cut to `91 98200 123`, because a 10-digit
mobile can itself start with 91. The spec only names `+91`, so type `+91 …` or just the 10 digits.

### Same problem in the other mobile boxes: fixed too

The other admin-web mobile boxes had a 20-character limit, so they also took 13+ digits. They use
the same `MobileNumberInput`, so a too-long number was **saved as a different number** with no
error. All three now call `limitMobileDigits` in `onChange` (their 20-character limit is kept):

| Screen             | File                                                                    |
| ------------------ | ----------------------------------------------------------------------- |
| Add employee modal | `apps/admin-web/src/features/employees/components/AddEmployeeModal.tsx` |
| Edit details       | `apps/admin-web/src/features/employees/components/EditDetailsForm.tsx`  |
| Add manager login  | `apps/admin-web/src/features/staff/components/AddManagerModal.tsx`      |

- `limitMobileDigits` is exported from `features/auth/index.ts` (features import each other only
  through `index.ts`), so `src/shared/` is untouched. The app lead may move it to `src/shared/`
  later.
- Tests: `EmployeesPage.test.tsx` and `StaffPage.test.tsx`, new block "mobile box(es) take no
  more than 10 digits (BUG-001 follow-up)". Each types `9909779160000` and expects `9909779160`.
  All three failed before the fix.

### Not changed on purpose: the server keeps the last 10 digits

`MobileNumberInput` (`packages/admin-contracts/src/auth.ts`) checks #1 login, #44 and #45 employees
and #84 admin users, so the API itself still accepts `9909779160000` and uses `9779160000`. That is
the **written product rule**, not a code mistake:

- `docs/admin/pages/employees-and-salary.md`: "Enter a 10-digit mobile number." (last 10 digits of
  what is typed).
- 04 §C.1: `normaliseMobile` is digits only, last 10.

Rejecting extra digits on the server would change that rule. It is a product decision, and it would
need a contracts PR (SPEC_TECHNICAL/08 §4) agreed by the Admin backend and frontend owners. With all
four boxes limited, the Admin website can no longer send a too-long number.
