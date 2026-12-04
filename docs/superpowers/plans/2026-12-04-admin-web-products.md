# Admin web — Products (milestone 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the `/products` screen: the product table with filter chips and search, the Product drawer (new / edit / delete) and the Update margins drawer, against admin-api #13–#19.

**Architecture:** `features/products` grows from the categories query into a full feature: `api/` (keys, queries, mutations), `model/` (pure form and margins logic, unit-tested), `components/` (table, drawers, cards), `routes/ProductsPage.tsx` (URL state `filter`, `q`, `drawer`, `mcat`). New shared primitives: `Drawer` (on the `useOverlay` hook from the Prices fix pass), `ConfirmDialog`, a `suffix` on `TextField`.

**Tech Stack:** React 19, react-router 8 data router, TanStack Query 5, Zod 4, CSS Modules with `@vp/ui-tokens`, Vitest + Testing Library + MSW.

**Spec:** `docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md` §C.7 (plus B.8.2 keys, B.9 forms, B.14 Drawer/Modal, C.18.2 confirmations, D.4 errors); product copy `docs/admin/pages/products.md`; visual `ui-refrence/Admin v3.dc.html` L150–163, L469–496, L651–670.

## Global Constraints

- Copy exactly from C.7 / products.md / C.18.2; server `message` for business errors.
- Tokens only (no hex); no new dependency; strict TS (no `any`, `!`, unchecked `as`).
- Contract shapes only (`@vp/admin-contracts` products.ts); request bodies checked with the contract schema before sending.
- Manager (no `finance:view_cost_profit`) never sees cost/margin and never sends `costPaise` / `marginPct`.
- No commits; checkpoints only.

## Rulings

- Ruling: React Hook Form (ADR-008) is not installed and new dependencies need tech-lead approval — forms are controlled state with pure validators in `model/product-form.ts` (exact copy, design order, shown after the first save attempt, re-validated on change). Cost if wrong: swapping to RHF later touches the drawer only.
- Ruling: `ConfirmDialog` is a component the drawer renders, not an app-level `useConfirm()` service — one caller today. Cost: a small refactor when more callers arrive.
- Ruling: edit with no dirty field closes without a request (the spec is silent; a PATCH `{}` would bump nothing).
- Ruling: `?drawer=new` without `products:edit_pricing` drops the param silently (the button is hidden; C.7 names a toast only for margins).
- Ruling: a typed MRP that is not a valid amount shows the contract copy "Enter a valid MRP." after the C.7 rules.
- Ruling: the "Track stock" toggle is shown to every editor (`products:edit_details`); the "In stock" field only with `stock:adjust` (C.7).
- Ruling: an unmapped save error shows the server message on the form's error line (no silent failure).
- Ruling: margins drafts are page state keyed by product id (no RHF field array, same reason as above).

## Review Focus

1. A Manager save must never include `costPaise` or `marginPct`, even after typing in no pricing field.
2. `412` resets the form to `details.current` (and its version) so the next save uses the new `If-Match`.
3. "Save margins" with a blank margin in a category that is not shown must still be refused.
4. Esc in the "Discard changes?" confirm closes only the confirm, not the drawer under it.
5. Unknown / archived product id in `?drawer=` shows "This product was removed from the list." with Close.

## Tasks

### Task 1: shared primitives — Drawer, ConfirmDialog, TextField suffix

Files: `src/shared/ui/Drawer/{Drawer.tsx,Drawer.module.css}`, `src/shared/ui/ConfirmDialog/ConfirmDialog.tsx`, `src/shared/ui/TextField/*`, `src/shared/ui/index.ts`; tests in `src/shared/ui/controls.test.tsx`.

- `Drawer({ title, sub?, icon, width: 560|640|720|860, onClose, footer?, children })`: portal, scrim (`data-testid="drawer-scrim"`), `role="dialog"` `aria-modal` labelled by its title, X button "Close", `useOverlay`.
- `ConfirmDialog({ title, body, confirmLabel, tone: 'danger'|'primary', busy?, onConfirm, onCancel })`: Modal 420; Cancel first (focus starts there).
- `TextField` gains `suffix` ("%", unit).
- Tests: drawer is a labelled modal dialog with Close; Esc in a ConfirmDialog over a Drawer closes only the confirm; ConfirmDialog focus starts on Cancel.

### Task 2: products api + model

Files: `features/products/api/{keys,queries,mutations}.ts`, `model/{product-form,margins}.ts` + tests.

- Keys per B.8.2: `productKeys.all/lists/list(f)/detail(id)`.
- `useProductsQuery(f)` (60 s, keepPreviousData), `useProductQuery(id)` (60 s, retry off for 404).
- Mutations: `useCreateProduct`, `useUpdateProduct` (If-Match), `useArchiveProduct`, `useSaveMargins`; each invalidates `['products']`, `['prices']`, `['dashboard']` (+ `['stock']` for create/update).
- `product-form.ts`: `formFromProduct`, `newProductForm(categoryId)`, `previewPrice`, `validateProduct` (first failing message), `toCreateRequest`, `toUpdateRequest` (dirty fields only; pricing only with `products:edit_pricing`; stock only with `stock:adjust`), `isFormDirty`.
- `margins.ts`: `marginValue`, `marginRowState`, `marginsStatus` ("{n} products missing a margin" / "{n} products changed · prices update on save" / "No changes yet", singular "1 product …"), `changedMargins`.

### Task 3: ProductsPage, table, drawers, route, MSW

Files: `features/products/components/*`, `routes/ProductsPage.tsx`, `src/app/routes.tsx` (one `PAGES` line), `src/mocks/handlers/products.ts`, `test/setup.ts` warm-up; tests `routes/ProductsPage.test.tsx`.

- Owner and Manager table rows (C.7 table), chips with counts, server search, empty "No products match.".
- Product drawer: new/edit, validation after first attempt, Save disabled while an error shows, PATCH dirty only + If-Match, 412 reset + toast, PRICE_ABOVE_MRP error line, MRP_BELOW_PRICE on the MRP field, delete → confirm → archive → "{name} removed", dirty close → "Discard changes?", removed-product state.
- Margins drawer: chips, bulk apply toasts, row inputs, status line, blank-anywhere refusal, save toast, PRICE_ABOVE_MRP row, Manager URL → lock toast + param removed.

### Task 4: verify

`pnpm --filter @vp/admin-web test` ×3, typecheck, lint, `pnpm lint:deps`, prettier check, build; real backend in Chrome at 1440×900; fresh Opus review.

## Final review (fresh Opus reviewer) — outcome

Fixed test-first (RED watched, then GREEN; products suite 53/53):

- Final: fixed C1 negative stock blocked every save and forced a fake count — `leaves an untouched negative stock alone …`, `saves a product whose stock went below zero …` RED→GREEN (stock validated only when changed).
- Final: fixed I1 form built from an older cached copy (false 412, deleted product reopening as editable) — `opens a product from fresh data …`, `shows a deleted product as removed …` RED→GREEN (`refetchOnMount: 'always'`, form only from data fetched after mount, saved product written to the cache, archived detail removed).
- Final: fixed I2 network/5xx shown as "removed" with retries off — `offers a retry, not "removed" …` RED→GREEN (B.10.2 retries back; "removed" only on NOT_FOUND; ErrorState otherwise).
- Final: fixed I3 refused margin row invisible — `brings a refused margin row into view and says why` RED→GREEN (toast, switch to "All products", focus the row).
- Final: fixed M4 (re-graded Important: shows the owner a false earning) — `does not show earnings while the margin is blank` RED→GREEN.
- Also: invalidations no longer hold the drawer close (M3, part).

Deferred minors:

- Final: minor (deferred): M1 closing a drawer leaves a duplicate history entry; Back skips "Discard changes?".
- Final: minor (deferred): M2 a save finishing after discard can close a different drawer.
- Final: minor (deferred): M3 focus lands on body after a delete (the row link is gone).
- Final: minor (deferred): M5 failing fields lack aria-invalid / aria-describedby (only MRP has it).
- Final: minor (deferred): M6 a 412 without readable details keeps the old version.
- Final: minor (deferred): M7 drawers stay on skeletons when categories / the margins list fail.
- Final: minor (deferred): M8 invalid `filter` / `drawer` values are not removed from the URL.
