# Admin Panel v3 — Roles and Permissions

This document records what each role can do in the Admin Panel v3, taken from the actual role checks in the design's logic, then sets out the in-app "Staff & roles" permission matrix that the design displays and lists every contradiction between that matrix, the enforced logic and POS v3 behaviour. Anything the design does not establish is marked Unknown.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `ui-refrence/Admin v3.dc.html` line, `S` = `ui-refrence/vp-store-v2.js` line, `POS L` = `ui-refrence/POS v3.dc.html` line.

## How roles work in the design

| Aspect | Design behaviour | Evidence |
|---|---|---|
| Roles | "Owner", "Manager", "Cashier" | L898 |
| Where the role comes from | Screen state `role`, default `'Owner'`; changed only by the "View the panel as" switch on Staff & roles. Sign-in does not set it | L679, L899 |
| Check style | `owner = s.role === 'Owner'` (masks, owner-only buttons) and `s.role === 'Cashier'` (lock screens). No check distinguishes Manager from Owner except through `owner` | L731, L933, L1054, L1062, L1178, L1190 |
| Sign-in copy | "Owner and manager accounts only." | L642 |
| Sample people | Owner "Anil Shah" (footer, `by`, approvals); Manager "Sunita" / "Sunita Rao" (staff card, expense `by` for non-owner, Cashier CSH-004 role Manager); Cashiers "Ramesh", "Pooja" | L59, L901, L1170, S104–108 |
| Persistence | Role resets to Owner on reload | L679 |
| Production identity | **[Unknown]** — no user table, no mapping from sign-in to role | — |

Masking rule for non-owner: money shown as "₹ ••••" or a lock icon, note "Cost & profit hidden, shown as a lock" **[Confirmed]** L900, L1011, L1015, L1187.

## Enforced permission matrix (from logic)

Legend: ✅ allowed · 👁 visible but masked ("₹ ••••" / lock icon) · ❌ blocked (hidden control, lock toast or lock screen) · — not applicable · ❓ Unknown. "Not checked" = the design has no role check, so every role can do it.

| Module (sidebar) | Action | Owner | Manager | Cashier | Evidence |
|---|---|---|---|---|---|
| App shell | Sign in | ✅ | ✅ | ❓ (copy excludes cashiers; not enforced) | L642, L735 |
| App shell | Navigate all 13 pages, bell, search placeholder | ✅ | ✅ | ✅ (3 pages show lock screen) | L1330–1332 |
| Dashboard | View Sales, Expenses paid, Net cash | ✅ | ✅ | ✅ | L1007–1010 |
| Dashboard | Est. gross profit | ✅ | 👁 "owner only" | 👁 | L1011 |
| Dashboard | Strip "Salary still to pay", "Stock value at cost" | ✅ | 👁 | 👁 | L1015 |
| Dashboard | Strip "Staff advances", "Bills to pay", "Udhaar outstanding" | ✅ | ✅ (not masked) | ✅ | L1015 |
| Dashboard | Attention "Salary still to pay" | ✅ | ❌ hidden | ❌ hidden | L1046 |
| Prices & stock | View last cost, margin %, prices | ✅ | ✅ (not masked) | ✅ (not masked) | L946–947 |
| Prices & stock | Enter today's cost and save new prices | ✅ | ✅ | ✅ | L962 (not checked) |
| Prices & stock | Toggle loose-item availability | ✅ | ✅ | ✅ | L951 (not checked) |
| Prices & stock | "Edit margins" | ✅ | ❌ toast "Only the owner can change margins" | ❌ same | L964–965 |
| Products | View list | ✅ | 👁 cost/margin lock | 👁 | L971 |
| Products | Edit name, Hindi name, category, unit, MRP, track, stock | ✅ | ✅ | ✅ | L768 |
| Products | Edit cost, margin, price | ✅ | ❌ "Only the owner can change cost and margin." | ❌ | L760, L769 |
| Products | Add product / Delete product / Photos | Placeholder | Placeholder | Placeholder | L767, L494, L476 |
| Products | "Update margins" | ✅ | ❌ toast | ❌ toast | L964–966 |
| Stock & wastage | View KPIs incl. "Stock value at cost", wastage at cost | ✅ | ✅ (not masked) | ✅ (not masked) | L775 |
| Stock & wastage | Add stock, record wastage, count & correct | ✅ | ✅ | ✅ | L781, L787, L791 (not checked) |
| Customers | View directory, ledger | ✅ | ✅ | ✅ | not checked |
| Customers | Receive udhaar payment | ✅ | ✅ | ✅ | L814 (not checked) |
| Invoices | Search, preview, Reprint | ✅ | ✅ | ✅ | not checked |
| Invoices | PDF / WhatsApp / Return / Cancel | Placeholder | Placeholder | Placeholder | L838 |
| Payments & day close | Count drawer, approve day close | ✅ | ✅ | ✅ | L852 (not checked) |
| Payments & day close | "Reopen · owner only" | ✅ | ✅ (label says owner only) | ✅ | L853 (not checked) |
| Reports | View, open reports | ✅ | ✅ | ✅ | not checked |
| Employees & salary | Open page | ✅ | ✅ | ❌ lock screen | L1190 |
| Employees & salary | See salaries, payroll totals, salary account | ✅ | 👁 | ❌ | L1187, L1217 |
| Employees & salary | "Add employee" | ✅ | ❌ hidden | ❌ | L1200 |
| Employees & salary | "Edit" employee / deactivate | ✅ | ❌ hidden | ❌ | L1219 |
| Employees & salary | Pay salary / advance / bonus (drawer form) | ✅ (Active employees) | ❌ "Only the owner can see amounts and pay salaries." | ❌ | L1216, L532 |
| Employees & salary | Drawer "Pay advance" (opens Pay advance modal) | ✅ | ✅ (not checked) | ❌ (page locked) | L535, L1214 |
| Expenses & advances | Open page, view all amounts incl. payroll rows | ✅ | ✅ (not masked) | ❌ lock screen | L1062–1063 |
| Expenses & advances | Add / edit expense, mark bill paid, attach photo | ✅ | ✅ (entered by "Sunita Rao") | ❌ | L1170 |
| Expenses & advances | Delete expense | ✅ | ❌ hidden | ❌ | L1165 |
| Expenses & advances | "Edit budgets" | ✅ | ❌ hidden | ❌ | L1089 |
| Expenses & advances | "Pay advance" | ✅ | ✅ | ❌ | L1138–1150 (not checked) |
| Expenses & advances | Change monthly deduction (−/+) | ✅ | ❌ hidden | ❌ | L1133 |
| Expenses & advances | "Export CSV" | ✅ | ✅ | ❌ | L1117 |
| Cashiers & POS | Open page | ✅ | ✅ | ❌ lock screen | L1190 |
| Cashiers & POS | Add terminal, create cashier, assign, sign out, lock/unlock, enable/disable, reset PIN | ✅ | ✅ | ❌ | L1273–1318 (no owner check) |
| Staff & roles | Open page, switch preview role | ✅ | ✅ | ✅ | L898–899 (not checked) |
| Staff & roles | "Add staff" | Placeholder | Placeholder | Placeholder | L294 |
| Settings | View, switch GST mode, run wizard | ✅ | ✅ | ✅ | L906 (not checked) |
| Settings | Edit shop profile, UPI ID, owner PIN, edit limit | — no UI | — | — | L443, L448 |

## In-app Staff & roles matrix

The Staff & roles page displays this table **[Confirmed]** L903 (✓ = check icon, 🔒 = lock icon with text, — = dash):

| Permission | Owner | Manager | Cashier |
|---|---|---|---|
| Bill at the counter | ✓ | ✓ | ✓ |
| Discount up to 5% or ₹50 | ✓ | ✓ | ✓ |
| Bigger discounts | ✓ | ✓ | 🔒 "PIN" |
| Cancel or return a bill | ✓ | ✓ | 🔒 "PIN" |
| Edit a completed bill | ✓ | ✓ | 🔒 "own · PIN" |
| Cashiers & POS terminals | ✓ | ✓ | — |
| Employees & salary | ✓ | 🔒 "view" | — |
| Change prices | ✓ | ✓ | — |
| See cost & profit | ✓ | — | — |
| Stock & wastage | ✓ | ✓ | 🔒 "view" |
| Approve day close | ✓ | 🔒 "reopen" | — |
| Staff & settings | ✓ | — | — |

The data defines a fourth column (all "—") that `cells.slice(0, 3)` drops; its meaning is **[Unknown]** L903. The matrix is display-only: nothing reads it to enforce access **[Confirmed]**.

## Contradictions

Each item compares the displayed matrix, the enforced Admin logic and POS v3. All verified against the full design file.

| # | Topic | Matrix says | Admin logic does | POS v3 does | Source |
|---|---|---|---|---|---|
| C1 | Change prices | Cashier — | Prices & stock has no role check: a Cashier preview can enter costs, save new prices (`setDailyCosts`) and toggle availability | POS cannot change prices | L938–962, L951 |
| C2 | Change prices (Manager) | Manager ✓ | Manager can change prices only through daily cost entry; margins and product pricing are owner only | — | L760, L964 |
| C3 | See cost & profit | Owner only | Prices grid shows "Last cost", margin % and the review modal cost to every role; Stock page "Stock value at cost" and wastage at cost are unmasked; Expenses "Stock purchases" unmasked. Only Products, product form and Dashboard mask | POS shows no cost | L946, L961, L775, L1084 |
| C4 | Employees & salary (Manager "view") | view only | Manager sees masked amounts and cannot pay/edit/add — but can pay an advance from the drawer "Pay advance" or from Expenses, and sees salaries in the Pay advance context line ("Salary ₹X · advance running ₹Y"), payroll rows and advance KPIs on Expenses | — | L535, L1148, L1074, L1128 |
| C5 | Stock & wastage (Cashier "view") | view only | No check: Cashier preview can add stock, record wastage and correct counts | POS reduces stock and flags mismatches on sale | L781–791 |
| C6 | Approve day close | Owner ✓, Manager "reopen", Cashier — | No check: any role can approve; "Reopen · owner only" is not checked; the banner always says "approved by Anil Shah" | POS has no day close or shift close | L852–856 |
| C7 | Staff & settings | Owner only | No check: Manager and Cashier can open Staff & roles (and switch themselves back to Owner) and Settings (and change GST mode, run the wizard) | — | L898–909 |
| C8 | Cashiers & POS terminals (sidebar label "Cashiers & POS") | Owner ✓, Manager ✓, Cashier — | Matches for Cashier (locked). Manager has every control with no owner check: lock/unlock, sign out, create cashiers (including role Manager), disable, and "Reset PIN" on any cashier — including a Manager's approval PIN or their own; sales amounts are not masked. The POS message still says "This counter is locked by the owner" | POS lock text names the owner | L1190, L1273–1318, POS L284 |
| C9 | Bill at the counter (Owner ✓) | Owner bills | — | Owner has no Cashier record in the sample, so cannot sign in to a counter; the owner only types `settings.mgrPin` to approve edits | S104–109, POS L313 |
| C10 | Discount up to 5% or ₹50 / Bigger discounts | allowed / PIN | — | No discount in POS v3 ("Disc ₹0" is "next build") | POS L445 |
| C11 | Cancel or return a bill (Cashier PIN) | always PIN | Invoices "Return"/"Cancel" are toasts for every role ("Needs manager PIN · number kept as cancelled") | Own-bill partial refunds up to ₹500 (`editLimit`) need no PIN; voids, other cashiers' bills and refunds above ₹500 need a Manager or owner PIN | L838; POS L310–313 |
| C12 | Edit a completed bill (Cashier "own · PIN") | own bills with PIN | Admin cannot edit bills | Own bills without PIN within limits; others' bills with PIN — consistent in spirit only | POS L311 |
| C13 | Manager approval PIN | Manager ✓ for edits | Create cashier labels the role "Manager · can approve edits" | Approval accepts any active Manager cashier's PIN or the owner PIN; a non-manager cashier whose PIN equals the owner PIN (`1234`) would approve as "Anil Shah (owner)" — Admin PIN checks do not exclude the owner PIN | L1305, POS L312–313 |
| C14 | Sign-in audience | — | Copy says "Owner and manager accounts only." yet the design offers a Cashier preview of the whole panel | — | L642, L898 |
| C15 | Expenses & advances | no matrix row | Enforced: Cashier locked; Manager can add/edit and pay advances, cannot delete or edit budgets/EMI | — | L1062, L1089, L1133, L1165 |
| C16 | POS controls in Settings | "Staff & settings" owner only | `settings.mgrPin` and `settings.editLimit`, which drive POS approvals, have no Admin UI at all | POS reads both live | S92, POS L310–313 |
| C17 | Dashboard masking | "See cost & profit" owner only | "Salary still to pay" masked but "Staff advances" amount is not; salary attention row hidden for non-owner | — | L1015, L1046 |

## Role summaries

- **Owner** — everything in the enforced matrix; sole holder of margins, product pricing, payroll payments, employee add/edit, budgets, EMI changes and expense deletion **[Confirmed]**.
- **Manager** — everything except the owner-only items above, with masked cost/profit/salary figures on Dashboard, Products and Employees; full Cashiers & POS control; full Expenses except delete/budgets/EMI **[Confirmed]**.
- **Cashier** — same as Manager except three lock screens: Employees & salary, Expenses & advances, Cashiers & POS **[Confirmed]**. Whether a cashier can sign in to Admin at all in production is **[Unknown]** (copy says no).

## Unknown / not specified

- Real authentication, role assignment, session timeout and sign-out **[Unknown]**.
- Whether Manager access is tied to the Manager cashier record (CSH-004 Sunita) **[Unknown]**.
- Who may change `mgrPin`, `editLimit`, shop profile and UPI ID **[Unknown]**.
- Meaning of the hidden fourth matrix column **[Unknown]**.
- Whether Admin needs field-level audit of who changed prices, stock or payroll (events carry no actor) **[Unknown]**.

Page-level role tables: [pages/README.md](pages/README.md) (visibility per page) and [pages/staff-and-roles.md](pages/staff-and-roles.md#role-model) (role model). For POS-side permissions see [../pos/roles-permissions.md](../pos/roles-permissions.md); for how Admin controls reach POS see [../admin-pos-integration.md](../admin-pos-integration.md).
