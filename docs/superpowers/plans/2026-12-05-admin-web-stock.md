# Admin web — Stock & wastage (milestone 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/stock?tab=&add=`: 4 KPI cards, Overview (levels + Add stock modal), Wastage (record form + today's log), Mismatches (count & correct), against admin-api #14, #20–#25.

**Architecture:** new `features/stock` (api keys/queries/mutations, model helpers, components, `routes/StockPage.tsx`). New shared pieces: `SegmentedControl` (tablist), `Select` (native), `StatCard`, `useIdempotencyKey`, `formatClock`, `wastageReasonLabel`.

**Tech Stack:** React 19, react-router 8, TanStack Query 5 (infinite query for the log), Zod 4, CSS Modules + tokens, Vitest + MSW.

**Spec:** `docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md` §C.8 (B.10.3 idempotency, B.14 SegmentedControl / StatCard); copy `docs/admin/pages/stock.md`; visual `ui-refrence/Admin v3.dc.html` L164–196, L612–622.

## Global Constraints

- Exact copy from C.8 / stock.md; tokens only; no new dependency; strict TS; contract shapes only.
- Every stock change (#21, #22, #25) sends an Idempotency-Key per user action (B.10.3).
- No commits until the milestone is verified; then one commit authored by the repo's git identity, no AI attribution.

## Rulings

- Ruling: wastage costs for the Manager — C.8 says visible (AB-OQ-12) but the contract leaves `wastageToday.costPaise`, row `costPaise` and `summary.totalCostPaise` out for the Manager (review PR #1, F-15). The UI shows what it gets: "₹ ••••" in the KPI and the total, the lock in rows. Cost if wrong: none — when the server sends the values they render.
- Ruling: StatCard without CountUp / FlashValue for now (Dashboard milestone adds them); the value renders statically.
- Ruling: the log loads further pages automatically when its end scrolls into view (IntersectionObserver); no "load more" copy is invented.
- Ruling: log rows use `productName` (the contract has no Hindi name there) and the product icon from #14 when known.
- Ruling: `?add=` for a product not in the overview (or without `stock:adjust`) is dropped from the URL.

## Review Focus

1. A retried submit after "No connection" reuses its Idempotency-Key; a changed body gets a new one.
2. Quantity input refuses negatives and over-precise decimals (kg/g ≤ 3, counted units whole).
3. Count & correct with a blank field toasts "Enter the counted quantity" and sends nothing.
4. Manager never sees a stock value; masked values never animate or show ₹0.
5. Add stock with `PRODUCT_NOT_TRACKED` / `PRODUCT_ARCHIVED` → server message toast and close.

## Tasks

1. Shared: `useIdempotencyKey`, `formatClock`, `wastageReasonLabel`, `SegmentedControl`, `Select`, `StatCard` — tests first.
2. `features/stock/api` (keys `['stock','overview']`, `['stock','wastage',date]`, `['stock','mismatches']`; 30 s), mutations invalidating `['stock']`, `['products']`, `['prices']`, `['dashboard']`.
3. Page + tabs + Add stock modal + wastage form/log + mismatches; route line; MSW; page tests (Owner, Manager).
4. Verify (tests ×3, typecheck, lint, deps, format, build), real backend in Chrome, fresh review, commit.

## Final review (fresh Opus reviewer) — outcome

No Critical. Fixed test-first (RED watched, then GREEN; stock suite 18/18):

- Final: fixed I-1 log stuck on the day the page opened (double wastage risk after midnight) — `follows the business date …` RED→GREEN (`useBusinessDate`: moves at IST midnight and on focus).
- Final: fixed I-2 form drifting to another product — `never drifts to another product …` RED→GREEN (first product chosen once; a vanished pick resets the quantity).
- Final: fixed I-3 Add stock silent on other refusals — `Add stock says why for any other refusal` RED→GREEN.
- Final: fixed M-1 (re-graded Important: endless silent retries) — `stops paging the log after a failed page …` RED→GREEN.
- Final: Ruling: the reviewer's "flaky StatusChip test" was a run that overlapped an in-progress edit of the shared test file — not a flake; the file passes on every run since.

Deferred minors:

- Final: minor (deferred): M-2 product list failure on the Wastage tab shows no ErrorState.
- Final: minor (deferred): M-3 KPI cards stay skeletons when the overview fails.
- Final: minor (deferred): M-4 FORBIDDEN on Count & correct shows two toasts.
- Final: minor (deferred): M-5 stock mutations should also invalidate `['reports','wastage']` (Reports milestone).
- Final: minor (deferred): M-6 tabpanel not labelled; Home/End keys; masked KPI read as bullets.
- Final: minor (deferred): M-7 Enter does not submit Add stock / Count & correct.
- Final: minor (deferred): M-8 closing Add stock leaves a duplicate history entry.
- Final: minor (deferred): M-9 success waits for the refetches before closing.
