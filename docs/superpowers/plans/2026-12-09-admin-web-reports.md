# Admin web Phase 5: Reports (plan and record)

> Design: `docs/superpowers/specs/2026-12-09-admin-web-completion-design.md`. Spec: 03 §C.12, §C.18.5 (charts). Contracts: `reports.ts` (#39–#41). Decision AB-OQ-12.

**Goal:** The owner and manager see sales, payment modes and wastage day by day for today, the last 7 days or this month. The Manager never sees wastage at cost: the server leaves the costs out, and the page shows a lock where a cost would be.

## Tasks (as done)

1. `reports/model/report-view.ts`, tests first (8, watched failing):
   - range dates; day labels ("Today", "Tue 1", the day number for a month); bar labels in thousands;
   - the change vs the previous period by range;
   - the KPI sets for the three reports. Wastage costs become `locked` when the server left them out.
2. `reports/api/queries.ts` for #39–#41; keys under `['reports']` (SSE `bill.*` / `stock.changed`).
3. MSW `mocks/handlers/reports.ts`.
4. UI:
   - the hub `/reports`: 3 linked reports and 5 "next build" cards (`aria-disabled`, still focusable, click or Enter toasts "{title}: next build");
   - `ReportLayout` (back link, title, range chips in `?range=`, KPIs, chart card with legend, table);
   - the pages `/reports/daily-sales`, `/reports/payment-modes` and `/reports/wastage`;
   - routes: the three report sub-routes now load their pages.
5. Page tests written first (7, watched failing), including the Manager's locks.

## Rulings

1. **Spec 03 §C.12 says "Reports show no Manager-hidden fields (wastage cost visible — AB-OQ-12)". That is out of date.** AB-OQ-12 was decided on 2026-12-04: the Manager may **not** see wastage at cost. The contract marks the costs ‡ (optional), and the real server leaves them out (checked below). The page follows the contract: a lock for each missing cost, and the cost chart replaced by a lock. It never works a cost out from other figures. Spec 03 should be updated by its owner. If wrong: the server would have to send the costs, and the page shows them unchanged.
2. **`StackedBarChart` gained an optional `rowHeader`** (default "Month", so Expenses is unchanged), so the reports' hidden data tables say "Day". One shared-UI prop.
3. **The Wastage "Today" card shows "—" when today is not in the period** (never in v1's ranges, which all end today), and a lock when the Manager's day has no cost.
4. **Daily sales and Payment modes say "No bills in this period."** when the period has no sales; their charts still show one zero bar per day, as the API returns them.

## Verification (2026-12-09)

- **Automated:**
  - admin-web 533 tests in 55 files.
  - Three mutation checks fail their tests: a Manager cost shown as ₹0, a 7-day range one day too long, and the "next build" toast removed.
  - Typecheck, lint and Prettier clean; build OK, with each report page a lazy chunk (about 1 KB gzip each). `check:bundle` 195.4 KB of 200 KB; `lint:deps` 5 cruises clean.
- **Real backend**, Chrome 1440 × 900:
  - **Owner, hub:** 8 cards; "GST summary" with Enter toasts "GST summary: next build".
  - **Owner, Daily sales (7 days):** "₹1,780 · 16 counter bills · Average ₹111.25 · Best day Sun 6"; the voided bill is not counted. The chart has one bar per day (1.8k on Sun 6). "This month" sends `from=2026-12-01`.
  - **Owner, Payment modes:** Cash ₹1,172 (66%), UPI ₹608 (34%), 2 split bills, per-day shares.
  - **Owner, Wastage:** one real entry recorded through `POST /stock/wastage` (Tomato 1 kg, spoiled). The page shows "₹30.00 · 1.7% of sales", the top item, the top reason, today's ₹30 and the cost chart.
  - **Manager** (a local login created through the real `POST /admin-users`): the server's wastage JSON for the Manager has **no cost fields at all** (`totals` = `{entries}`; products without `costPaise`; days with only `date`). The page shows 4 locks, no cost chart, and the product row "Tomato · 1 kg · Spoiled" with a lock for the cost.
  - axe: no violations on the hub, Daily sales or the Manager's Wastage (beyond the shell logo findings already reported).
