# Admin web Prices & stock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. No commits; checkpoints only.

**Goal:** the `/prices` page (03 §C.6): today's cost per product, live price preview, review and save,
availability toggle — for Owner and Manager.

**Spec:** 03 §C.6 (binding; detailed enough to be the design), §B.8.2–B.8.3, §B.9 money input, §B.7
masking, §B.14 primitives; product copy `docs/admin/pages/prices.md`; visual Admin v3 L126–146, L457–464.

## Global Constraints

- Endpoints only `listPrices`, `previewDailyCosts`, `saveDailyCosts`, `setAvailability`, `listCategories`.
- Owner sees `costPaise`/`marginPct`; Manager gets them omitted → lock icon `aria-label="Hidden"`,
  placeholder "Cost", prices from the debounced (400 ms) server preview. Never derive hidden values.
- Drafts persist across search, category and navigation. **Ruling:** the spec names Zustand, which is
  not in the catalog (new deps need tech-lead approval); a module store read with
  `useSyncExternalStore` gives the same behaviour with no dependency.
- Copy exact from C.6 / prices.md; explainer uses C.6's "rounded to the nearest rupee" (OD-30).
- Tokens only; no hex. No commits.

## Review Focus

1. Typing "28.", "abc", "0", "1,200" or pasting "₹ 1,200.50" must never crash or send a bad body.
2. A draft equal to the current cost is not counted (Owner) and is not sent.
3. `PRICE_ABOVE_MRP` keeps the modal open, marks that row red and disables save.
4. Availability toggle failure rolls back the optimistic flip and toasts the server message.
5. Manager never sees a cost (placeholder, lock, review cost column).

## Tasks

1. `shared/lib/format.ts`: `parseInrInput(text) → number | null` (paise; strips ₹, spaces, commas;
   `^\d+(\.\d{0,2})?$`; > 0 and ≤ MAX_UNIT_COST_PAISE else null), `formatQty(milli, unit)` ("18.5 kg",
   "12 pc"), `unitLabel(unit)` (kg→kg, g→kg, piece→pc, bunch, dozen, packet→pkt). `use-debounced-value.ts`.
2. Shared UI: `Toggle` (role switch), `ChipGroup` (radiogroup, roving tabindex, arrows), `SearchPill`
   (type search), `StickySaveBar` (region), `Modal` (dialog, aria-modal, labelled, Esc/scrim close,
   focus first focusable, restore focus), `EmptyState` compact, `ErrorState` ("Couldn't load this.",
   "Try again", "Ref {8}"), `Skeleton`, `LockedValue`. Tests in `primitives.test.tsx`.
3. `features/products/api`: `categoryKeys = ['categories']`, `useCategoriesQuery` (staleTime ∞).
4. `features/prices`: keys (`['prices','list',{categoryId,q}]`, `['prices','preview',hash]`), queries,
   mutations (save: Idempotency-Key per review, invalidate `prices`/`products`/`dashboard`;
   availability: optimistic patch of every `['prices','list',*]`, invalidate `['products','list']`),
   `model/drafts-store.ts`, `model/edits.ts` (counted edits + labels), components (header, toolbar,
   grid, row, save bar, review modal), `routes/PricesPage.tsx`, route line, MSW handlers.
5. Tests: model units; page integration for Owner (type → bar → review → save → toast; Enter moves
   down; big change chip; discard; MRP error; archived; availability rollback; edit margins navigates)
   and Manager (lock, placeholder, preview-priced row, lock toast on Edit margins).
6. Verify (test ×3, typecheck, lint, deps, format, build) + real backend in Chrome + review.

## Final review (fresh Opus reviewer) — outcome

No Critical. Important findings fixed test-first (RED watched, then GREEN; prices suite 42/42):

- Final: fixed save toast/draft clean-up lost when the save's refetch unmounts the review — `toasts and clears the drafts even when the refetch shows the saved cost first` RED→GREEN (`mutateAsync` instead of per-call callbacks).
- Final: fixed stale `?review=1` popping the review open on the next keystroke — `drops a stale ?review=1 …` RED→GREEN (param dropped with `replace` once rows load and nothing is reviewable; closing uses `replace`).
- Final: fixed availability rollback restoring a whole-list snapshot — `a failed toggle rolls back only its own row` RED→GREEN (flip back one row; lists invalidated on settle).
- Final: fixed Manager preview pricing a since-changed cost — `never shows the Manager a preview price for a cost they have since changed` RED→GREEN (preview items used only when placeholder-free and the draft still equals the asked cost; `typed` keyed on product ids).
- Final: fixed no `beforeunload` guard / drafts kept after sign-out — `asks before the tab closes while drafts exist`, `forgets every draft when the user signs out` RED→GREEN (`sessionEvents` gains `signedOut`, emitted by `useSignOut`, ignored by SessionWatcher).
- Final: fixed Modal escape hatch — `closes on Esc even when focus fell out of the dialog`, `makes the page behind inert …` RED→GREEN (shared `useOverlay`: document-level Esc/Tab for the top overlay only, `inert` background; the toast region is portalled to `<body>` with `data-overlay-keep`).
- Final: added the missing coverage — Manager review lock column, archived toast, `saved = 0`, "Prices are checked when you review.", Enter on the last row.

Deferred minors:

- Final: minor (deferred): archived draft never dropped (backend sends no `details.productId`).
- Final: minor (deferred): search box not synced from the URL on Back/Forward.
- Final: minor (deferred): row flash replays when rows remount.
- Final: minor (deferred): skeleton/empty/error children inside `role="table"` lack row/cell roles.
- Final: minor (deferred): "All" chip looks selected while categories load / unknown `cat`.
- Final: minor (deferred): category chip changes push history entries.
- Final: minor (deferred): search has no 80-character cap (server 400 → ErrorState).
- Final: minor (deferred): review title briefly "0 costs entered" after a save (preview refetched by the `['prices']` invalidation).
