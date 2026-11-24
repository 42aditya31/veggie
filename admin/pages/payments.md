# Payments & day close

The "Payments & day close" page is where the owner or manager reconciles the day's money: it shows today's cash, UPI and udhaar totals, lets them count the cash drawer note-by-note and coin-by-coin, compares the count with the expected cash, forces a reason when there is a difference, and approves the day close. A second card lists today's UPI receipts so each can be ticked off against the bank app. In the prototype the expected cash, the drawer owner ("Counter 1 · Ramesh") and the UPI list are hard-coded, and the close is held in screen state only (nothing is written to the store).

Source: Admin v3 template L245–269; logic `more()` L839–861 (`denoms`, `expected`, `diffLabel`, `needReason`, `closeReasons`, `approveClose`, `dayClosed`, `reopenDay`, `upiRows`, `payKpis`); store `sales` object.

Related pages: [Dashboard](dashboard.md) ("Close the day", "Day not closed yet") · [Invoices](invoices.md) · [Customers](customers.md) (udhaar) · [Cashiers & POS](cashiers-and-pos-terminals.md) (counters and cashiers; no data link to the day close) · [Staff & roles](staff-and-roles.md) (matrix "Approve day close") · POS: [Payment](../../pos/pages/payment.md).

> **Page label [Confirmed].** Sidebar label and header title **"Payments & day close"** (`['payments', 'Payments & day close', 'cash']`) — `renderVals()` L1330, L1408, L1411. The Dashboard links here as "Close the day" / "Day not closed yet" (L1020, L1049; see [Dashboard](dashboard.md)).

## Page summary

| Item | Detail |
|---|---|
| Page name | "Payments & day close" **[Confirmed]** L1330, L1411; internal page key `payments`, flag `pgPayments` **[Confirmed]** |
| Purpose | Daily cash reconciliation and day-close approval; at-a-glance totals by payment mode; UPI matching **[Confirmed]** |
| Route | Unspecified; internal page key `payments` **[Confirmed]** |
| Layout | Row of 4 KPI cards; optional "day closed" banner; two columns: left = "Count the cash drawer"; right = "Expected vs counted" card above "UPI received today" card **[Confirmed]** |
| Sections | KPI cards · Day-closed banner · "Count the cash drawer" · "Expected vs counted" · "UPI received today" **[Confirmed]** |
| Components | KPI cards, denomination stepper rows, difference banner, reason chips, "Approve day close" button, closed banner with "Reopen · owner only", UPI tick list **[Confirmed]** |
| Actions | − / + per denomination (aria-labels "Less" / "More"), type count, choose reason chip, "Approve day close", "Reopen · owner only", tick/untick a UPI row **[Confirmed]** |
| Inputs | Count per denomination (number input; integers ≥ 0) **[Confirmed]** |
| Filters | None **[Confirmed]** |
| Search | None **[Confirmed]** |
| States | Balanced vs short vs excess (difference banner); reason required state; button disabled state; closed state (banner). Empty/loading/error: Not shown in design **[Confirmed]** |
| Validation | "Approve day close" is disabled until counted = expected **or** a reason chip is chosen. Label "Reason for the difference (required)". No error message text **[Confirmed]** |
| Business rules | See below |
| Dependencies | Store `sales.cash`, `sales.upi`, `sales.credit` (KPIs only). POS sales and udhaar receipts feed `sales` **[Confirmed]** |

## KPI cards

| Label (exact) | Value | Sub-text (exact) | Evidence |
|---|---|---|---|
| "Cash" | `sales.cash` | "counter sales + udhaar received" | **[Confirmed]** |
| "UPI" | `sales.upi` | "veggiepoint@okaxis" | **[Confirmed]** |
| "Total collected" | `sales.cash + sales.upi` | "cash + UPI today" | **[Confirmed]** |
| "Udhaar given" | `sales.credit` (amber when > 0) | "added to credit book today" | **[Confirmed]** |

- `sales.cash` grows with POS cash sales (`posSale`), udhaar repayments (`receivePayment` adds the amount to cash) and bill-edit deltas in cash mode (negative for refunds) **[Confirmed]** (store L312, L323, L368).
- `sales` is a single running total with no date; "today" is a label only. Daily reset / rollover is **[Unknown]**.
- Sample data: Cash ₹7,900, UPI ₹10,550, Total ₹18,450, Udhaar ₹0 **[Confirmed]** (seed L76).

## Count the cash drawer

Header "Count the cash drawer" with "Counter 1 · Ramesh" (hard-coded text — prototype) **[Confirmed]**.

| Denomination label | Kind pill | Default count (sample) |
|---|---|---|
| ₹500 | Note | 28 |
| ₹200 | Note | 15 |
| ₹100 | Note | 22 |
| ₹50 | Note | 14 |
| ₹20 | Note | 19 |
| ₹10 | Note | 15 |
| ₹5 | Coin | 6 |
| ₹2 | Coin | 7 |
| ₹1 | Coin | 6 |

- Kind rule: value ≥ 10 → "Note", < 10 → "Coin" (so ₹10 is counted as a note) **[Confirmed]**.
- Each row: label + kind pill, "−" button, number input, "+" button, row total (value × count) **[Confirmed]**.
- Count rules: `Math.max(0, v | 0)` — negatives become 0, decimals are truncated **[Confirmed]**.
- Footer: "Notes ₹X" and "Coins ₹Y"; then "Counted cash" ₹(notes + coins) **[Confirmed]**.
- Each change flashes the "Counted" figure in the comparison card **[Confirmed]**.
- With the default counts: Notes ₹20,430, Coins ₹50, Counted ₹20,480 **[Confirmed by calculation]**.
- Counts are component state (not saved); reload restores the defaults **[Confirmed]**. Which terminal/cashier is being counted, and whether each counter closes separately, is **[Unknown]**.

## Expected vs counted

- "Expected cash" ₹20,530 — **hard-coded** (`expected = 20530`) **[Confirmed]**. Caption "Opening ₹2,000 + cash sales − refunds" describes the intended formula **[Inferred]**; the prototype does not compute it, and the ₹2,000 opening float is not stored anywhere **[Confirmed]**.
- "Counted" = drawer total, caption "From the drawer count" **[Confirmed]**.
- Difference banner (exact text):
  - counted = expected → "Perfect close · counted matches expected" (green, star icon)
  - counted < expected → "Short ₹{diff}" (amber, alert icon)
  - counted > expected → "Excess ₹{diff}" (blue, alert icon) **[Confirmed]**
- Default sample: "Short ₹50" **[Confirmed by calculation]**.

### Reason chips
- Shown only when difference ≠ 0, under "Reason for the difference (required)" **[Confirmed]**.
- Options (single choice): "Wrong change given", "Petty expense", "Counting error", "Other" **[Confirmed]**. "Other" has no free-text field **[Confirmed]**.
- The chosen reason stays selected even if the count later balances or the day is reopened **[Confirmed]**.

### "Approve day close" button
- Enabled when `diff === 0 || closeReason` chosen; otherwise disabled and grey **[Confirmed]**.
- On click: `dayClosed = true` (screen state only); toast "Day closed · summary sent to owner" **[Confirmed]**. No summary is actually sent and nothing is written to the store **[Confirmed]**; the delivery channel for the "summary" is **[Unknown]**.

## Day-closed banner

Appears above the columns when `dayClosed` is true **[Confirmed]**.
- Title: "Perfect close · 17-11-2026" (diff 0, gold star) or "Day closed · 17-11-2026" (green check). Date hard-coded **[Confirmed]**.
- Sub-text: "Expected ₹20,530 · counted ₹{counted}" + (if diff) " · short ₹X (reason)" / " · excess ₹X (reason)" + " · approved by Anil Shah" **[Confirmed]**. Approver name is hard-coded **[Confirmed]**.
- Button "Reopen · owner only" → `dayClosed = false`; no toast **[Confirmed]**. **No role check** is applied in the prototype (any role can press it; the page itself is open to every role, including a Cashier preview — L1332) **[Confirmed]**. The Staff & roles matrix shows "Approve day close": Owner ✓, Manager lock "reopen", Cashier — ([staff-and-roles.md](staff-and-roles.md)), i.e. intended rule: Owner and Manager approve, only Owner reopens **[Inferred]**.
- While closed, the counting panel, chips and Approve button stay active; the banner recomputes live from the current counts **[Confirmed]** (edge case: editing counts after close changes the "closed" summary; if a non-zero diff has no reason the sub-text shows "()" ).

```mermaid
stateDiagram-v2
    [*] --> Counting
    Counting --> Balanced: counted equals expected
    Counting --> NeedsReason: counted differs
    NeedsReason --> ReadyToClose: reason chip chosen
    Balanced --> Closed: Approve day close
    ReadyToClose --> Closed: Approve day close
    Closed --> Counting: Reopen owner only
```

## UPI received today

- Header "UPI received today" with "{n} of 6 matched with the bank app" (green) **[Confirmed]**.
- Six hard-coded rows (ref · time · amount): "UPI 482913" 12:52 PM ₹186; "UPI 771204" 12:40 PM ₹412; "UPI 330981" 12:21 PM ₹95; "UPI 905512" 11:58 AM ₹260; "UPI 118734" 11:31 AM ₹1,250; "UPI 664020" 11:02 AM ₹78 **[Confirmed]** — sample data, not linked to `bills` or `sales.upi`.
- First three are ticked by default ("3 of 6 matched…") **[Confirmed]**.
- Clicking a row toggles its tick (green check box) **[Confirmed]**. State is not saved and does not affect closing **[Confirmed]**.
- No bank/UPI provider integration is shown; matching is manual against "the bank app" **[Confirmed]**. Source of UPI references in production **[Unknown]**.

## Components & interactions

| Component | Does | Appears when | Interaction result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| KPI cards | Show mode totals | Always | none (not clickable) | `sales.*` | — | — | — | — |
| Denomination row (−, input, +) | Set count for one denomination | Always | Count ±1 / typed value; totals and "Counted" update and flash | `state.den` | `state.den` (local) | clamp ≥ 0, integer | totals recompute | n/a |
| Difference banner | Show balance result | Always | — | counted, expected | — | — | — | — |
| Reason chips | Record why cash differs | diff ≠ 0 | Selected chip turns dark green; enables Approve | — | `state.closeReason` | single choice | Approve enabled | — |
| "Approve day close" | Close the day | Always (disabled until valid) | Banner appears; toast | counted, reason | `state.dayClosed = true` (local) | diff = 0 or reason set | Toast "Day closed · summary sent to owner" | Disabled button; no message |
| "Reopen · owner only" | Undo close | Banner visible | Banner disappears | — | `state.dayClosed = false` | none (no role check) | — | — |
| UPI row | Mark a UPI receipt as matched | Always | Toggle check; counter text updates | `state.upiTick` | `state.upiTick` (local) | — | — | — |

All **[Confirmed]** from L245–269 and L839–861.

## Open points (see notes)

- Real expected-cash formula, opening float, per-counter vs whole-shop close, persistence of the close, what "summary sent to owner" means, role enforcement — all **[Unknown]**.
