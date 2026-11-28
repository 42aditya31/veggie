# App shell, login and global chrome

The Admin Panel v3 is a single-screen back office for the Veggie Point owner and manager. This page documents everything that wraps the individual pages: the "Sign in to the back office" screen and its logo intro animation, the left sidebar menu (13 items), the top bar (page title, global search button, notification bell with the "Activity" panel), the role label, toasts and the real-time behaviour that keeps the panel in sync with the POS counters. Every page is listed, in sidebar order, in the [page index](README.md).

Source: Admin v3 template L48–73 (shell), L638–650 (login), L673 (toast); logic L677–718 (state, `componentDidMount`, `toast()`, `kpis()`, `onStore()`), `more()` L731–736 (role label, login, page flags), `renderVals()` L1322–1431 (nav, page titles, bell, events, toast bindings, merge of `more()` / `v2()` / `v3()` / `v4()`).

## Page summary

| Row | Detail |
|---|---|
| Page Name | No single page. Screen/area labels: "Sign in to the back office" (login), "Menu" (sidebar), "Activity" (bell panel). The header shows the current page's title (below). |
| Purpose | Authenticate an owner/manager, navigate between back-office pages, surface live activity from the POS and Admin, show feedback toasts. |
| Route | Unspecified. The prototype uses in-app state `page` (internal page key, default `'dashboard'`) and never changes the URL. Component props: `embedded` (boolean, default `false`) and `page` (enum `dashboard`, `orders`, `prices`, default `dashboard`) **[Confirmed]** L676, L693. |
| Layout | Full-height (`100vh`, or `100%` when embedded — `rootH`, L1325/L1410) two-column grid: 248 px white sidebar + main column. Main column = 64 px header + scrollable `main` area. Login is a full-screen overlay (z-index 90). |
| Sections | Login overlay · Sidebar (logo, "Menu", nav list, user footer) · Header (page title, search button, bell) · Main content (one page at a time) · Toast. |
| Components | Login card, nav buttons with sliding indicator, search button, bell + panel, toast. |
| Actions | "Sign in"; nav items; search button; bell. |
| Inputs | Login "Mobile number" / "PIN" (static). |
| Filters / Search | None functional (search is a demo button). |
| States | Signing in, intro, empty activity (below). |
| Validation | None. |
| Business rules | Below. |
| Dependencies | `vp-store-v2.js` (`window.VP`) must be loaded; `componentDidMount` polls every 50 ms until it exists **[Confirmed]** L689–696. Before it is ready the render returns only `pgDash: true` (L1325). |

## Layout and sections

### Sidebar (L50–60)
- Top: Veggie Point colour logo (`Logo`, size 24, no tagline).
- Section heading **"Menu"** (uppercase via CSS).
- Nav list: one pill button per item: icon, label, optional blue count badge; a 3 px active indicator slides to the active item (`navY` = index × 46 px, 180 ms) **[Confirmed]** L55–56, L1410.
- Footer: avatar **"AS"**, **"Anil Shah"**, and the current role (`roleLabel` = `state.role`: "Owner", "Manager" or "Cashier") **[Confirmed]** L59, L732.

**Nav items [Confirmed]** (`pages`, L1330), in order — label, internal page key, icon:

| # | Label (exact) | Page key | Icon | Doc |
|---|---|---|---|---|
| 1 | Dashboard | `dashboard` | dashboard | [dashboard.md](dashboard.md) |
| 2 | Prices & stock | `prices` | tag | [prices.md](prices.md) |
| 3 | Products | `products` | packet | [products.md](products.md) |
| 4 | Stock & wastage | `stock` | crate | [stock.md](stock.md) |
| 5 | Customers | `customers` | users | [customers.md](customers.md) |
| 6 | Invoices | `invoices` | receipt | [invoices.md](invoices.md) |
| 7 | Payments & day close | `payments` | cash | [payments.md](payments.md) |
| 8 | Reports | `reports` | chart | [reports.md](reports.md) |
| 9 | Employees & salary | `employees` | wallet | [employees-and-salary.md](employees-and-salary.md) |
| 10 | Expenses & advances | `expenses` | ledger | [expenses.md](expenses.md) |
| 11 | Cashiers & POS | `terminals` | monitor | [cashiers-and-pos-terminals.md](cashiers-and-pos-terminals.md) |
| 12 | Staff & roles | `staff` | user | [staff-and-roles.md](staff-and-roles.md) |
| 13 | Settings | `settings` | sliders | [settings.md](settings.md) |

- Active item: background `#F1F8F3`, text `#0F3D30`, weight 600; others weight 500 **[Confirmed]** L1332.
- **Badge:** `hasBadge: k === 'orders' && newCount > 0`, where `newCount` = online orders with status "Placed" not yet seen by Admin (L1329). There is no `orders` item in `pages`, so **no nav badge is ever shown in v3** **[Confirmed]**. `badgeAnim` depends on state `badge`, which nothing increments (L678, L1410) **[Confirmed]**.
- **No role filtering:** all 13 items are shown for Owner, Manager and Cashier previews; restricted pages show a lock card instead (Employees & salary, Expenses & advances, Cashiers & POS for Cashier) **[Confirmed]** L1332, L1062, L1190.
- Legacy keys with no nav item and no markup: `orders` (online orders board) and `store` (online-store settings) — see [the page index](README.md#not-part-of-v3).

### Header (L63–70)
- **Page title** (20 px bold) = `titles[s.page]`, built from the same `pages` list, so each page's header title is identical to its nav label (e.g. "Payments & day close", "Cashiers & POS") **[Confirmed]** L1408, L1411. For a page key outside the list (prop `page: 'orders'`) the title is blank, no nav item is highlighted and the indicator sits on the first item **[Confirmed]** L1331, L1410.
- Global search button: magnifier, text **"Search bills, products, customers"**, chip **"Ctrl K"**. Click → `demoToast` → toast **"Demo only"** (info icon) **[Confirmed]** L65, L1416. No search UI and no Ctrl K key listener exist **[Confirmed absent]**.
- Notification bell: `aria-label="Notifications"`; amber dot when `hasUnseen`; click → `toggleBell` (below) **[Confirmed]** L67, L1414.

### Main (L72)
Scrollable area. Exactly one page block is visible at a time, keyed by `state.page`. Each page fades/slides in (`vpPage` 200 ms).

## Components & interactions

### Login screen ("Sign in to the back office")
- **Does:** gates the panel behind a sign-in step. Prototype only — no credential check.
- **Appears when:** `showLogin = !s.authed && !emb` **[Confirmed]** L734. `authed` is initialised from `sessionStorage['vp-admin-auth']` (L679), so it reappears in a new browser session/tab but not on reload of the same tab. Never shown when `embedded`.
- **Content [Confirmed]** L640–647: colour logo (size 36); heading **"Sign in to the back office"**; sub-text **"Owner and manager accounts only."**; field **"Mobile number"** pre-filled `+91 98200 12345` (static); **"PIN"** as four filled dots (static); primary button **"Sign in"**; footer **"Demo: tap Sign in. Forgot PIN? Ask the owner to reset it."**
- **Interaction:** "Sign in" → `logging: true` (spinner) → after 700 ms `sessionStorage['vp-admin-auth'] = '1'`, `intro: true` (animated monogram logo) → at 1 300 ms `authed: true` → panel visible **[Confirmed]** L735.
- **Reads / changes:** nothing in the store; component state `logging`, `intro`, `authed`; `sessionStorage`.
- **Validation:** none; mobile and PIN are not read **[Confirmed]**. Production rules **[Unknown]**.
- **After success:** lands on the current `page` (default Dashboard) with `role` 'Owner' (L679). How a real login decides Owner vs Manager is **[Unknown]**. The Admin login is unrelated to the POS cashier PINs managed on [Cashiers & POS](cashiers-and-pos-terminals.md) **[Confirmed]** (no shared code path).
- **After failure:** no failure path **[Confirmed absent]**. **Sign out:** no control **[Confirmed absent]**.

```mermaid
stateDiagram-v2
  [*] --> LoginForm
  LoginForm --> Signing: tap Sign in
  Signing --> Intro: 700 ms
  Intro --> Panel: 1300 ms after tap
  Panel --> [*]
```

### Sidebar navigation
- **Does:** switches `state.page` **[Confirmed]** L1332.
- **Interaction:** click → `setState({ page: k, drawer: null, pf: null, cd: null, report: null, emp: null, payF: null, empEdit: null, xf: null, advF: null, budEdit: null, mg: null, photoView: null, review: false })` — i.e. changing page closes the product form, customer drawer, open report, employee drawer and its pay/edit forms, expense form, Pay advance modal, budget edit, margin drawer, bill-photo viewer and the price review modal. Unsaved Prices cost drafts (`edits`) are **kept** **[Confirmed]** L1332.
- In-page links use similar setters with extra state, e.g. Dashboard `go(page, extra)` (L1014) and the Cashiers & POS "Billing history" row that opens [Invoices](invoices.md) with a bill selected (L1298).
- **Validation / failure:** none.

### Role label
- Shows the role being previewed under "Anil Shah". Set only by "View the panel as" on [Staff & roles](staff-and-roles.md); toast **"Viewing as {role}"** + **" · cost and profit hidden"** for non-owners **[Confirmed]** L898–899.
- Most checks are `s.role === 'Owner'` (owner) vs anything else; the three Cashier lock screens are the only checks that distinguish Cashier from Manager **[Confirmed]** L731, L933, L1062, L1190.

### Notification bell and "Activity" panel **[Confirmed]** L67–68, L1407, L1414–1415
- **Click:** `toggleBell` → `bell = !bell` and `bellSeen` = number (`n`) of the newest event. Opening **or** closing marks everything seen. The panel does not close on outside click.
- **Unseen dot:** `hasUnseen` = newest event number > `bellSeen` (0 before the first click) and at least one event exists.
- **Panel:** 340 px wide, max 380 px tall, scrollable; title **"Activity"**; up to **12** newest events, **excluding** types `order` and `status` (online-order events); each row: icon by type, text, relative time ("just now", "{m} min ago", "{h} h {m} m ago").
- Icons by event type: `sale` receipt, `price` tag, `store` store, `reset` refresh, `expense` ledger, `staff` wallet, `pos` monitor; others (`edit`, `stock`) the info icon.
- **Empty:** **"No activity yet today."** when the store has no events at all (`!D.events.length`). Edge case: if the only events are `order`/`status`, the list is empty and the message is not shown **[Confirmed by code reading]**. Seed state has no events (`events: []`, store L79).
- **Event texts** (store `commit()` keeps the newest 40): "{n} price(s) updated", "Today's cost entered for {n} item(s) · prices updated", "Margins updated for {n} product(s)", "{product} updated", "Store paused"/"Store open", "Counter bill ₹{total} · {terminal}", "Udhaar payment ₹{amt} received", "Stock added: {name} +{qty}", "Wastage: {name} {qty} · {reason}", "{name} counted & corrected", "Bill {no} edited · …", "Bill {no} voided · …", "{cashier} signed in on {counter}", "{cashier} signed out of {counter}[ by admin]", "Cashier {name} created", "Cashier {id} updated", "Terminal {name} added", "{counter} updated", "{name} added to staff", "{name} updated", "Salary/Advance ₹{amt} paid · {name}", "Advance request ₹{amt} · {name}", "Advance {id} approved & paid/rejected · ₹{amt}", "Advance deduction changed · {name}", "Expense ₹{amt} · {cat}", "Expense {id} updated", "Expense {id} deleted", "Expense budgets updated", "Demo data reset" **[Confirmed]** vp-store-v2.js. Online-order events ("New order #…", "Order #… · {status}") are filtered out of the panel.

### Toast **[Confirmed]** L673, L700, L1429
- Dark pill bottom-right; `hasToast = !!state.toast`, text `toast.text`, icon `ic[toast.icon]`. Each call replaces the previous toast; auto-hides after **2 500 ms**.
- Icons used: `checkCircle` (default), `info`, `alert`, `lock`, `xCircle`.
- Note: some toasts carry information shown nowhere else — the generated POS PIN after "Create cashier", "Reset PIN" and "Add employee" ([Cashiers & POS](cashiers-and-pos-terminals.md), [Employees & salary](employees-and-salary.md)).

### Live sync with POS and other tabs
- The component subscribes to the store (`VP.subscribe`) and re-renders on every change **[Confirmed]** L692, L717.
- **KPI count-up:** `kpis()` = `{sales: cash+upi+credit+online, bills, cash, upi, online}` with `online` hard-coded `0` (L701–704). On change, displayed values animate over 500 ms and a `flash` counter increments per key (used by the Dashboard "Sales" card) **[Confirmed]** L708–716.
- `onStore()` computes the list of new events but does nothing with it (L706–707) **[Confirmed]**.
- Mechanism: prototype only — `localStorage` key `vp-proto-v1` + `BroadcastChannel('vp-proto')`. Production sync **[Unknown]**.

### Render merge order **[Confirmed]** L1409–1430
`renderVals()` returns `{ ...more(), ...v2(), ...v3(), <renderVals' own keys>, ...v4() }`. Keys defined in several places resolve to the **last** one: `v4()` wins for `prodRows` (over `more()`), and for `stats`, `attention`, `attnCount`, `donut`, `collected`, `split`, `priceRows`, `hasEdits`, `editsCount`, `editsLabel`, `hasBig`, `bigLabel`, `discard`, `reviewRows`, `savePrices` (over `renderVals()`'s own older versions — e.g. its `savePrices` calls `setPrices` with toast "… live on POS and app", which is therefore never used). `v3()` overrides `v2()`'s `lockOpen`/`lockText` only on the Expenses page.

## Actions (all shell controls)

| Control | Label | Handler | Behaviour |
|---|---|---|---|
| Button | "Sign in" | `signIn` | Spinner → intro → panel **[Confirmed]** |
| Nav item | 13 labels above | `n.go` | Change page, close overlays **[Confirmed]** |
| Button | "Search bills, products, customers" / "Ctrl K" | `demoToast` | Toast "Demo only" **[Confirmed]** |
| Icon button | aria "Notifications" | `toggleBell` | Open/close "Activity", mark seen **[Confirmed]** |

## States

| State | Shown? |
|---|---|
| Loading (store not ready) | Not shown in design — `ready` flag exists (L678); render falls back to the Dashboard flag only |
| Signing in | Spinner inside "Sign in" |
| Intro | Animated monogram logo |
| Empty activity | "No activity yet today." |
| Error | Not shown in design |

## Business rules
- Back-office access is described as "Owner and manager accounts only." **[Confirmed copy]**; [Staff & roles](staff-and-roles.md) can still preview a Cashier role **[Confirmed]**.
- Session flag survives reloads within the tab (`sessionStorage`) — prototype behaviour.

## Open questions
- Is there a real global search (scope: bills, products, customers) and Ctrl K shortcut?
- Should nav items be hidden per role rather than showing lock cards?
- Is there a sign-out, session timeout, or PIN reset flow for the back office?
- Is the online-orders badge (and online-order events in the bell) meant to return in a later version? See [Not part of v3](README.md#not-part-of-v3).
