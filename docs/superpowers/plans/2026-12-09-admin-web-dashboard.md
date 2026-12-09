# Admin web Phase 6: Dashboard sales sections (plan and record)

> Design: `docs/superpowers/specs/2026-12-09-admin-web-completion-design.md`. Spec: 03 §C.5. Contracts: `dashboard.ts` (#4–#8).

**Goal:** The Dashboard becomes the one-screen money and operations summary, not just the "Needs attention" card. It shows a greeting with a range, quick actions, the four KPIs, the 8-tile strip, money in vs money out, the payment split, where the money went, top products today and sales by hour. The existing "Needs attention" card is kept unchanged.

## Tasks (as done)

1. `dashboard/model/dashboard-view.ts`, tests first (watched failing):
   - the greeting by IST hour and the range sub-label [Confirmed formats];
   - sales and expenses delta pills (up is good, or down is good; the expenses window named by its dates);
   - the KPI cards (negative net cash "− ₹X" in red; ‡ profit "₹ ••••" / "owner only") and the 8 strip tiles with their links (‡ values "₹ ••••");
   - the quick actions; money-flow columns and tooltips; hour labels and value labels; the payment-split legend.
2. `dashboard/api`: summary #4 and money flow #8 keep the previous range's data while a new one loads (shown dimmed); top products #6 and sales by hour #7 for today.
3. MSW `mocks/handlers/dashboard.ts` for #4–#8.
4. UI:
   - "Needs attention" moved unchanged into `AttentionCard.tsx` (its 2 tests still pass);
   - `Sections.tsx`: quick actions and strip as link navigation; KPIs; the paired-bar money flow with three totals boxes; an SVG donut payment split; the category bars; top products; sales by hour (current IST hour in the accent colour, zero hours grey).
   - Each card owns its query, skeleton and error, so a failing card never blanks the page.
   - A polite live region reads "Sales today ₹X" at most once per 30 s.
5. Page tests written first (6) and watched failing.

## Rulings

1. **The greeting and the Reports title are `h2`.** The shell's top bar already holds the page's `h1` (seen in the browser check: two `h1`s on one page). Reports had the same flaw from Phase 5, fixed here too.
2. **CSS Modules in this app expose camelCase class names only** (`localsConvention: 'camelCaseOnly'`). The first build used `dot_primary` / `tile_amber`, which came back `undefined`, so no dot or tile colour showed (caught in the screenshot, not by jsdom). They are now camelCase and looked up through maps. The other new features were scanned for the same pattern; none found.
3. **The strip's minimum tile width is 128 px** (design 150 px), so all eight tiles stay on one row beside the 248 px sidebar at 1440 px.
4. **The "Sales" count-up animation is not built**; the value updates in place, and the live region announces it. A cosmetic animation can follow.
5. **Quick actions and the strip are `<nav>` link groups**, since every item is a link (the spec's "links (Enter)").

## Verification (2026-12-09)

- **Automated:**
  - admin-web 550 tests in 57 files.
  - Three mutation checks fail their tests: the Manager's profit shown as ₹0, the expenses delta's good/bad flipped, and a failing card swallowing its error.
  - Typecheck, lint and Prettier clean; build OK, with `DashboardPage` a lazy chunk (7.3 KB gzip). `check:bundle` 195.4 KB of 200 KB; `lint:deps` 5 cruises clean.
- **Real backend**, Chrome 1440 × 900:
  - **Owner, Today:**
    - the greeting "Good evening, Anil · Wed, 09-12-2026 · live";
    - the quick actions "0 of 5 updated today" and "2 items running low";
    - the strip "Udhaar outstanding ₹1,000" (amber), "Salary still to pay ₹15,000" (red), "Stock value at cost ₹501", "Wastage today ₹30" (red);
    - Needs attention with 4 real rows.
  - **Owner, Last 7 days:** "₹1,780 · 16 bills & orders · Net cash ₹1,780 · Est. gross profit ₹318.81 (~18%)"; the sub-label "Thu 3 – Wed 9 Dec 2026"; money flow one pair of bars per day with Money in ₹1,780 / Money out ₹0 / Left over ₹1,780; the payment split donut Cash ₹1,172 (66%) / UPI ₹608 (34%).
  - **Manager:** profit "₹ •••• · owner only", and "₹ ••••" for salary still to pay, stock value at cost and wastage today; no salary row in Needs attention.
  - axe: no violations (beyond the shell logo findings already reported).
