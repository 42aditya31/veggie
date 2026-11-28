# Reports

The Reports page is a hub of eight report cards. Three of them open a report detail view — "Daily sales", "Payment modes" and "Wastage" — each with four KPI cards, a 7-day bar chart and a table. The other five ("Product sales", "Customers", "Udhaar book", "GST summary", "Stock movement") only show a "next build" toast. In the prototype the figures for the previous six days are hard-coded sample numbers; only the "Today" column reads live store data, and the range chips and "Export Excel" do not change or export anything.

Source: Admin v3 template L271–290; logic `more()` L862–896 (`repCards`, `repHub`, `repOpen`, `repRanges`, `repExport`, `rep`).

Related pages: [Dashboard](dashboard.md) · [Stock & wastage](stock.md) (wastage entries) · [Payments & day close](payments.md) · [Settings](settings.md) (GST mode and the "GST summary" card).

> **Page label [Confirmed].** Sidebar label and header title **"Reports"** (`['reports', 'Reports', 'chart']`) — `renderVals()` L1330, L1408, L1411; the header title stays "Reports" while a report is open. "Reports" is also the back-button label inside a report (L275). Internal page key `reports`.

## Page summary

| Item | Detail |
|---|---|
| Page name | "Reports" — nav label, header title and back-button label **[Confirmed]** L1330, L1411, L275 |
| Purpose | Look back at sales, payment-mode mix and wastage over recent days; entry point to future reports **[Confirmed]** |
| Route | Unspecified; internal page key `reports`; sub-state `report` = `null` (hub) / `daily` / `modes` / `waste` **[Confirmed]** |
| Layout | Hub: 4-column grid of report cards. Detail: header bar (back, title, range chips, export) → 4 KPI cards → chart card (7 bars) → table **[Confirmed]** |
| Sections | Report hub (`repHub`); report detail (`repOpen`) **[Confirmed]** |
| Components | Report cards, back button, range chips, "Export Excel" button, KPI cards, bar chart with legend, data table **[Confirmed]** |
| Actions | Click a card; "Reports" (back); range chips "Today" / "Last 7 days" / "This month"; "Export Excel" **[Confirmed]** |
| Inputs | None **[Confirmed]** |
| Filters | Range chips (visual only — see rules) **[Confirmed]** |
| Search | None **[Confirmed]** |
| States | Hub vs detail. Unbuilt report → toast. Empty/loading/error: Not shown in design **[Confirmed]** |
| Validation | None **[Confirmed]** |
| Business rules | See per report below |
| Dependencies | Store `sales` (cash, upi, credit, bills) and `wastage` (cost) for the "Today" values **[Confirmed]** |

## Report hub cards

| Card title (exact) | Description (exact) | Key | Opens? | Evidence |
|---|---|---|---|---|
| "Daily sales" | "Bills, sales and average bill by day" | `daily` | Yes | **[Confirmed]** |
| "Payment modes" | "Cash and UPI, day by day" | `modes` | Yes | **[Confirmed]** |
| "Wastage" | "What spoiled, why, and what it cost" | `waste` | Yes | **[Confirmed]** |
| "Product sales" | "Best and slowest sellers" | `products` | No — toast "Product sales: next build" (info icon) | **[Confirmed]** |
| "Customers" | "New vs returning, top buyers" | `customers` | No — toast "Customers: next build" | **[Confirmed]** |
| "Udhaar book" | "Who owes what, by age" | `udhaar` | No — toast "Udhaar book: next build" | **[Confirmed]** |
| "GST summary" | "Shown when GST registered" | `gst` | No — toast "GST summary: next build" | **[Confirmed]** |
| "Stock movement" | "Received, sold, wasted, corrected" | `stockmv` | No — toast "Stock movement: next build" | **[Confirmed]** |

- The "GST summary" card is always visible, regardless of the GST setting, despite its description **[Confirmed]**. Intended rule: only shown/enabled when `settings.gst === 'regular'` **[Inferred]** (Settings copy: "GST summary report turns on" — see [settings.md](settings.md)).
- Contents of the five unbuilt reports are **[Unknown]** beyond their one-line descriptions.

## Report detail — shared elements

- Back button "Reports" (arrow icon) → returns to the hub (`report = null`) **[Confirmed]**.
- Title = report name **[Confirmed]**.
- Range chips "Today", "Last 7 days" (default), "This month": selecting a chip only changes the highlighted chip (`repRange`); **data, chart and table do not change** — every report always shows the same fixed 7 days **[Confirmed]**. Intended behaviour: re-scope the report to the chosen range **[Inferred]**.
- "Export Excel" → toast "Excel exported (demo)" (info icon); no file is produced **[Confirmed]**. File format and columns **[Unknown]**.
- The selected range is shared by all reports (one state value) **[Confirmed]**.
- Day axis (fixed): "Wed 11", "Thu 12", "Fri 13", "Sat 14", "Sun 15", "Mon 16", "Today" **[Confirmed]**. Bars animate up when the report opens.
- "Today" values are read from the store at render time and update live when a POS sells **[Confirmed]**.

## Daily sales (`daily`)

| Element | Content (exact) | Evidence |
|---|---|---|
| KPI 1 | "Sales · 7 days" = sum of the 7 daily totals; sub "▲ 6% vs previous week" (hard-coded) | **[Confirmed]** |
| KPI 2 | "Bills" = sum of bills; sub "counter bills" | **[Confirmed]** |
| KPI 3 | "Average bill" = round(sales ÷ bills); sub "per bill" | **[Confirmed]** |
| KPI 4 | "Best day" "Sun 15", sub ₹27,300 — hard-coded (does not change even if today is higher) | **[Confirmed]** |
| Chart | "Sales by day"; legend "Sales" (dark green), "Today (live)" (gold); bar label `(value/1000).toFixed(1) + 'k'` | **[Confirmed]** |
| Table | Columns "Day", "Bills", "Sales", "Average bill"; 7 rows + bold "Total" row | **[Confirmed]** |

- Past days (sample data): sales ₹21,340 / 19,880 / 22,410 / 24,960 / 27,300 / 23,150; bills 168 / 157 / 175 / 191 / 214 / 182 **[Confirmed]**.
- Today: sales = `sales.cash + sales.upi + sales.credit`; bills = `sales.bills` **[Confirmed]**. With untouched seed data: ₹18,450 and 112 bills → 7-day total ₹1,57,490, 1,199 bills, average ₹131 **[Confirmed by calculation]**.
- Online orders are not included (online = 0 in `kpis()`) **[Confirmed]**.

## Payment modes (`modes`)

| Element | Content (exact) | Evidence |
|---|---|---|
| KPI 1 | "Cash" = sum of cash; sub "{n}% of sales" where n = cash ÷ (cash + UPI) | **[Confirmed]** |
| KPI 2 | "UPI" = sum of UPI; sub "{n}% · growing" ("growing" is fixed text) | **[Confirmed]** |
| KPI 3 | "Udhaar given" = `sales.credit` (today only); sub "today, on credit" | **[Confirmed]** |
| KPI 4 | "Split bills" "41"; sub "cash + UPI together" — hard-coded | **[Confirmed]** |
| Chart | "Cash vs UPI"; stacked bars, legend "Cash" (green), "UPI" (blue); bar label = day total in k | **[Confirmed]** |
| Table | "Day", "Cash", "UPI", "UPI share"; 7 rows, no total row | **[Confirmed]** |

- Past days (sample): cash ₹9,100 / 8,400 / 9,600 / 10,200 / 11,800 / 9,900; UPI ₹11,200 / 10,500 / 11,800 / 13,600 / 14,200 / 12,100; today = `sales.cash`, `sales.upi` **[Confirmed]**.
- Udhaar (credit) is excluded from the percentages and the chart **[Confirmed]**. An "online" series exists in code but is all zeros **[Confirmed]**.

## Wastage (`waste`)

| Element | Content (exact) | Evidence |
|---|---|---|
| KPI 1 | "Wastage · 7 days" = sum of daily wastage (2 decimals), red; sub "1.3% of sales" (hard-coded) | **[Confirmed]** |
| KPI 2 | "Top item" "Tomato"; sub "8.4 kg · mostly Spoiled" (hard-coded) | **[Confirmed]** |
| KPI 3 | "Top reason" "Spoiled"; sub "74% of wastage" (hard-coded) | **[Confirmed]** |
| KPI 4 | "Today" = sum of `wastage[].cost`; sub "{n} entries" | **[Confirmed]** |
| Chart | "Wastage at cost by day"; legend "Wastage ₹"; past bars red, today gold; label "₹{rounded}" | **[Confirmed]** |
| Table | "Product", "Quantity", "Main reason", "Cost" | **[Confirmed]** |

- Past days (sample): ₹310 / 260 / 190 / 420 / 280 / 350 **[Confirmed]**.
- "Today" sums **all** entries in `wastage` (the store keeps no per-day split); seed = ₹145.60 from 2 entries **[Confirmed]**.
- Table rows are hard-coded sample data: Tomato 8.4 kg Spoiled ₹235.20; Spinach 12 bunch Spoiled ₹168.00; Coriander 20 bunch Spoiled ₹140.00; Banana 2 dozen Damaged ₹84.00; Papaya 2 pc Damaged ₹77.00; Lemon 10 pc Free sample ₹42.00 **[Confirmed]**.
- Wastage cost = quantity × product cost price (`addWastage`: `cost = qty × p.cost`) **[Confirmed]** (store L321). Wastage entries are created on [Stock & wastage](stock.md) ("Wastage" tab).

## Components & interactions

| Component | Does | Appears when | Interaction result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Report card | Open a report | Hub | Built report: detail view opens. Unbuilt: toast "{name}: next build" | — | `state.report` | — | Detail shown | n/a |
| "Reports" back button | Return to hub | Detail | Hub shown | — | `state.report = null` | — | — | — |
| Range chips | Pick period | Detail | Chip highlight only | — | `state.repRange` | — | No data change | — |
| "Export Excel" | Export the report | Detail | Toast "Excel exported (demo)" | — | — | — | Toast | — |
| KPI cards / chart / table | Show figures | Detail | Not interactive (no tooltips, no sorting) | `sales`, `wastage` | — | — | — | — |

All **[Confirmed]**. Navigating to another page through the Dashboard's link helper resets `report` to `null` (hub) **[Confirmed]** (L1014 `go()`); sidebar navigation does the same — every nav click sets `report: null`, so clicking "Reports" while a report is open returns to the hub **[Confirmed]** (L1332).

## Role visibility

No role checks exist in the available report logic **[Confirmed]**. Reports show no cost/profit figures except wastage at cost **[Confirmed]**; Cashier can open Reports: the nav item is shown to every role and there is no lock for `reports` **[Confirmed]** (L1062, L1190, L1332). Whether non-owners should see wastage cost is an open question.
