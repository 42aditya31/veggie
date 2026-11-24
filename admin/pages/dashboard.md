# Dashboard

The Dashboard is the Admin Panel's landing page: a one-screen money and operations summary for the shop owner. It shows sales, expenses paid, net cash and estimated gross profit for a chosen range ("Today", "Last 7 days", "This month"), quick links to the four daily jobs, eight drill-down tiles, a money-in vs money-out chart, the payment split, top expense categories, a "Needs attention" to-do list, top products and sales by hour. Today's figures update live as POS counters bill. Estimated gross profit, salary still to pay and stock value are hidden from non-owners.

Source: Admin v3 template L74–123; logic `v4()` "dashboard" block L993–1050, `kpis()` L701–704, `onStore()` L705–718; `renderVals()` L1330 (nav label), L1353–1355 (`hourly`, `topProducts`), L1408–1411 (`pageTitle`, `pgDash`). Shell and live-sync behaviour: [App shell](app-shell-and-login.md).

> **Merge note [Confirmed].** `renderVals()` also builds older versions of `stats`, `attention` (including an online-order row "{n} new online order(s) waiting" and a "Day not closed yet" row that only toasts "Day close: next build") and the payment-split donut (L1334–1352), but `v4()` is spread last (L1430) and overrides all of them. Only `hourly` and `topProducts` on this page come from `renderVals()`. The online-order row therefore never appears in v3.

## Page summary

| Row | Detail |
|---|---|
| Page Name | Sidebar label and header title **"Dashboard"** **[Confirmed]** L1330, L1411. No in-page heading other than the greeting. Internal page key `dashboard` (default page) **[Confirmed]** L678. |
| Purpose | Daily overview of money in/out and things to act on; launch point into Prices, Expenses, Payments (day close), Stock, Customers, Invoices, Employees. |
| Route | Unspecified (internal page key `dashboard`). |
| Layout | Single column, max-width 1440 px, 28 px padding, 20 px gaps. Rows: greeting + range chips → 4 quick-action cards → 4 stat cards → 8-tile strip → two-column block (chart / payment split + expenses by category) → two-column block (needs attention / top products) → full-width sales-by-hour chart. Grids are `auto-fit` so cards wrap on narrow widths. |
| Dependencies | Store: `sales`, `hourly`, `products`, `customers`, `wastage`, `employees`, `orders`, `priceAt`; `VP.expenses()` (manual expenses + payroll), `VP.empPay()`, `VP.expCat()`, `VP.PAY_DUE`. Other pages it links to: [Prices & stock](prices.md), [Stock & wastage](stock.md), [Customers](customers.md), [Expenses & advances](expenses.md), [Payments & day close](payments.md), [Invoices](invoices.md), [Employees & salary](employees-and-salary.md). |

## Sections

1. **Greeting row** — **"Good afternoon, Anil"** (static text; not time- or role-aware **[Confirmed]** L76); sub-label `dashRangeLabel`: Today → **"Tue, 17-11-2026 · live"**, Last 7 days → **"Wed 11 – Tue 17 Nov 2026"**, This month → **"1 – 17 Nov 2026"** **[Confirmed]** L1023. Range chips on the right.
2. **Quick actions** (4 cards, L77; logic L1017–1021).
3. **Stat cards** (4, L79–83; logic L1007–1011).
4. **Strip** (8 clickable tiles, L85; logic L1015).
5. **"Money in vs money out"** chart (L87–92; logic L1024–1028).
6. **"Payment split"** donut (L94–98; logic L1030–1034).
7. **"Where the money went"** (L99–102; logic L1036–1040).
8. **"Needs attention"** list (L106–109; logic L1042–1050).
9. **"Top products today"** (L110–113; logic `renderVals()` L1355).
10. **"Sales by hour · today"** (L115–121; logic `renderVals()` L1353–1354).

## Components & interactions

### Range chips ("Today" / "Last 7 days" / "This month")
- **Does:** sets the reporting range `state.dash` = `today` | `week` | `month` (default `today`) **[Confirmed]** L686, L1022.
- **Appears:** always. Selected chip is dark green with white text.
- **Interaction:** click → re-computes stat cards, payment split, expenses-by-category, chart highlighting and the date label. The strip, quick actions and "Needs attention" are not range-dependent except "Average bill".
- **Range definition [Confirmed]** L999: Today = day 17; Last 7 days = Nov 11–17; This month = Nov 1–17. Comparison period: Today vs Nov 16; Last 7 days vs Nov 4–10; This month: sales has **no** comparison, expenses compare against Oct 1–17.
- **Reads / changes:** reads store; changes only `state.dash`. No validation/failure.

### Quick action cards
| Card title | Sub-text | Click result |
|---|---|---|
| "Enter today's costs" | "{done} of {N} updated today" (done = products with a `priceAt` timestamp) | Go to [Prices & stock](prices.md) |
| "Add an expense" | "With a photo of the bill" | Go to [Expenses & advances](expenses.md) (tab Overview) **and** open the "Add expense" form |
| "Close the day" | "Count cash and approve" | Go to [Payments & day close](payments.md) |
| "Stock & wastage" | "{n} items running low" (tracked items with stock ≤ 3, including ≤ 0) | Go to [Stock & wastage](stock.md), Overview tab |

All **[Confirmed]** L1017–1021. Navigation via `go()` also closes any open drawer/product form/customer drawer/report/employee (L1014).

### Stat cards
| Label | Value | Delta chip | Sub-text |
|---|---|---|---|
| "Sales" | Sum of daily sales in range | "▲/▼ {x}% vs yesterday" / "vs last week" / none for month; green when up | "{bills} bills & orders" |
| "Expenses paid" | Sum of **paid** expenses dated in range (manual + payroll) | "▲/▼ {x}% vs yesterday / last week / Oct 1–17"; green when **down** | "{n} payments" |
| "Net cash" | Sales − expenses paid; prefixed "− " and red if negative | none | "sales minus expenses paid" |
| "Est. gross profit" | Owner: `round(sales × gpPct)`; non-owner: **"₹ ••••"** | none | Owner: "~{gp}% of sales, from your margins"; non-owner: **"owner only"** |

Rules **[Confirmed]** L995–1011:
- Today's sales = live `kpis().sales` = `sales.cash + sales.upi + sales.credit` (+ online, hard-coded 0). Past days use a hard-coded array `HIST` (Nov 1–16, prototype sample). Past-day bills = `round(sales / 127)` (prototype).
- `gpPct = 1 − Σ(cost of all products) / Σ(price of all products)` — an unweighted average across the catalogue, not based on what was sold **[Confirmed]**.
- Delta = `round((current − previous) / previous × 100)`; hidden when previous is 0/absent.
- The "Sales" value flashes yellow and counts up when today's sales change while range is Today (see [live sync](app-shell-and-login.md)).
- **Udhaar edge case:** `sales.credit` counts udhaar sales at billing time and `receivePayment` later adds the same money to `sales.cash`, so "Sales" for today includes both **[Confirmed]** (vp-store-v2.js `posSale`, `receivePayment`). Whether this double count is intended is an open question.

### Strip tiles (8)
| Label | Value | Colour rule | Click → |
|---|---|---|---|
| "Average bill" | `sales / bills` in range | — | [Invoices](invoices.md) |
| "Udhaar outstanding" | Σ `customer.due` | amber if > 0 | [Customers](customers.md) with filter "Udhaar" |
| "Bills to pay" | Σ unpaid expenses (all dates) | red if any, else green | [Expenses & advances](expenses.md), Overview tab |
| "Salary still to pay" | Owner: Σ `empPay(e).left` for active employees; non-owner **"₹ ••••"** | red if > 0 | [Employees & salary](employees-and-salary.md) |
| "Staff advances" | Σ `employee.advance` | amber | [Expenses & advances](expenses.md), "Staff advances" tab |
| "Stock value at cost" | Owner: Σ max(0, stock) × cost of tracked products, rounded; non-owner **"₹ ••••"** | — | [Stock & wastage](stock.md) Overview |
| "Wastage today" | Σ cost of all wastage entries | red | [Stock & wastage](stock.md) Wastage tab |
| "Customers with udhaar" | count of customers with `due > 0` | — | [Customers](customers.md) with filter "Udhaar" |

All **[Confirmed]** L1012–1015. Note: "Staff advances" and "Bills to pay" are **not** masked for non-owners; "Wastage today" sums every wastage entry in the store, not only today's (the prototype has no date filter) **[Confirmed]**.

### "Money in vs money out" chart
- **Does:** paired bars per day — dark green "Sales", amber "Expenses paid" (legend labels **"Sales"**, **"Expenses paid"**).
- **Window [Confirmed]** L1024: Nov 11–17 for Today and Last 7 days; Nov 1–17 for This month. Days inside the selected range are dark; days outside are grey (`#C2CCC6`) — so in "Today" only the "Today" bar is dark.
- **Labels:** "Today" for day 17; otherwise "Wed 11" style (week) or day number (month).
- **Tooltip** (native `title`): "{Today | 15 Nov}: sales ₹X · expenses ₹Y".
- **Summary tiles below:** **"Money in"**, **"Money out"**, **"Left over"** (red with "− " if negative). These sum the **whole chart window**, not the selected range — for "Today" they show 7 days **[Confirmed]** L1027–1028.
- Bars grow in with a staggered animation. No click behaviour.

### "Payment split" donut
- **Does:** ring chart with centre label **"Collected"** and total; legend rows "Cash", "UPI", "Udhaar" with amount and percentage.
- **Rule [Confirmed]** L1030–1034: for past days in range, Cash = 44 % and UPI = 56 % of the hard-coded daily sales (prototype split); today's actual `sales.cash`, `sales.upi` are added when the range includes today; "Udhaar" = today's `sales.credit` only. "Collected" = Cash + UPI + Udhaar (it includes credit given).
- No click behaviour.

### "Where the money went"
- **Does:** top 6 expense categories by paid amount in range, each with colour dot, amount, % of total expenses paid, and a bar scaled to the largest category.
- **Button "All expenses"** → [Expenses & advances](expenses.md), "All expenses" tab (`expTab: 'list'`) **[Confirmed]** L1040.
- **Empty state:** **"No expenses paid in this period."** **[Confirmed]** L101.

### "Needs attention" list
- **Header count:** "{n} items".
- **Rows (in this order, each only when its condition holds)** **[Confirmed]** L1042–1049:

| Title | Sub-text | Condition | Click → |
|---|---|---|---|
| "Today's cost not entered for {N} products" | "Prices stay at yesterday’s rate until you do" | some products have no `priceAt` | [Prices & stock](prices.md) |
| "{n} bill(s) due this week · ₹X" | payee names (text before " · ") joined by " · " | unpaid expenses with due date ≤ `2026-11-20` (hard-coded; includes overdue) | [Expenses & advances](expenses.md) Overview |
| "Salary still to pay · ₹X" | "Due by 05-11-2026" (`VP.PAY_DUE`) | salary left > 0 **and owner** | [Employees & salary](employees-and-salary.md) |
| "{n} stock mismatch(es)" | "{name} sold below zero" joined by " · " | products with `mismatch` | [Stock & wastage](stock.md) Mismatches tab |
| "{n} item(s) running low" | "{name} {qty}" joined by " · " | tracked, 0 < stock ≤ 3 | [Stock & wastage](stock.md) Overview |
| "Day not closed yet" | "Count notes and coins after 9 PM" | **always** (does not check whether the day was closed on Payments) | [Payments & day close](payments.md) |

- No empty state (the last row is always present).

### "Top products today"
- Rows: rank, product name, quantity, amount (grid L112). Not clickable.
- **Data [Confirmed]** L1355: a **hard-coded** list (prototype sample), not computed from bills, not range-dependent and not live: 1 "Tomato" "38 kg" ₹1,520 · 2 "Onion" "41 kg" ₹1,435 · 3 "Potato" "44 kg" ₹1,320 · 4 "Amul Taaza Milk 1 L" "18 pkt" ₹1,224 · 5 "Coriander" "96 bunch" ₹960. The production ranking rule is **[Unknown]**.

### "Sales by hour · today"
- Sub-label (static): **"Morning peak 8–11 AM · evening peak expected 6–8 PM"**.
- 14 bars with a value label above and a time label below; heights animate (600 ms grow, staggered 30 ms per bar; 400 ms height transition on change).
- **Data [Confirmed]** L1353–1354: store `hourly` (14 slots "7 AM" … "8 PM"; sample 7 AM ₹1,200 … 1 PM ₹1,800, later slots 0). Value label "{x.x}k" for ≥ ₹1,000, the plain number below that, blank for 0. Bar height = max(2 px, value ÷ largest slot × 140 px). Colour: slot index 6 ("1 PM", the prototype's "current hour") amber `#F2B600`; other non-zero slots dark green; zero slots light grey.
- In the prototype every POS bill adds to slot index 6 ("1 PM") regardless of time, and bill edits adjust the same slot **[Confirmed]** vp-store-v2.js `posSale` L314, `editBill` L372. Live: the chart re-renders on every store change. Not range-dependent.

## Actions
Range chips (3); quick-action cards (4); strip tiles (8); "All expenses"; "Needs attention" rows (up to 6). No other buttons. No forms.

## Inputs
None.

## Filters
Range chips only.

## Search
None on this page (global search: see [App shell](app-shell-and-login.md)).

## States

| State | Behaviour |
|---|---|
| Loading | Not shown in design |
| Empty | Only "Where the money went" has an empty text; others render zeros |
| Live update | Sales value counts up and flashes when POS bills arrive |
| Error | Not shown in design |

## Validation
None.

## Owner vs non-owner

| Element | Owner | Manager / Cashier |
|---|---|---|
| "Est. gross profit" | value + "~x% of sales, from your margins" | "₹ ••••", "owner only" |
| "Salary still to pay" tile | value | "₹ ••••" |
| "Stock value at cost" tile | value | "₹ ••••" |
| "Salary still to pay · ₹X" attention row | shown | hidden |
| Everything else | same | same |

Condition: `owner = s.role === 'Owner'` **[Confirmed]** L933. The Dashboard has no Cashier lock: a Cashier preview sees the same as a Manager **[Confirmed]** (no `lockOpen` for `dashboard`, L1062, L1190).

## Business rules (summary)
- All "today" logic uses the prototype's fixed date 17-11-2026 **[Confirmed]**; production should use the shop's current business day **[Proposed]**.
- Expense figures include payroll payments (salary, advance, bonus) derived from employee payment records, and exclude advance "Recovery" deductions **[Confirmed]** vp-store-v2.js `expenses()`.

## Open questions
- Production data and ranking rule for "Top products today" (the design hard-codes five rows): by amount or quantity? counter only or incl. online?
- Should "Day not closed yet" disappear after day close? Should "Wastage today" be date-filtered?
- Is the Sales KPI meant to include udhaar received (double counting credit)?
- Gross-profit method: unweighted catalogue average vs actual cost of goods sold.
- Should "Staff advances" / "Bills to pay" be visible to Managers?
- Greeting should vary by time of day / user name?
