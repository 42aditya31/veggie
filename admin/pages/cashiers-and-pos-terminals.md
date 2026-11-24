# Cashiers & POS

The "Cashiers & POS" page (internal page key `terminals`) is where the owner or manager runs the shop's billing counters from the back office. It has three tabs: **"Live terminals"** (one card per Terminal "Counter N" with the signed-in cashier, today's bills and sales, an "Assigned cashier" select, "Sign out", "Bills" and "Lock"/"Unlock", plus a "Live counter activity" feed), **"Cashiers"** (POS logins `CSH-NNN` with a 4-digit PIN, "Reset PIN" and an Active toggle) and **"Billing history"** (every counter bill across all counters, filterable by cashier, counter and status, with the edit log of each edited bill). From here Admin writes directly to the same Terminal and Cashier records the POS reads, so locking a counter, signing a cashier out, reassigning a counter or disabling a cashier ends the running POS session on that device.

Source: Admin v3 template L303–305 (lock), L327–366 (page), L596–604 (Create cashier modal), L606–611 (Add POS terminal modal); logic `v2()` L1189–1192 (role gate), L1263–1319 (KPIs, tabs, terminal cards, feed, cashier rows, billing history, create cashier, add terminal); `renderVals()` L1330 (nav label "Cashiers & POS"), L1408/L1411 (`pageTitle`); store `vp-store-v2.js` L385–390 (`posSignIn`, `posSignOut`, `addCashier`, `updateCashier`, `addTerminal`, `updateTerminal`); POS v3 L264–293 (`initSession`, `onStore`, `signIn`, `signOut`), L312 (manager approval), L473–476 (sign-in lists).

Related pages: [Employees & salary](employees-and-salary.md) (an employee can get a POS login on "Add employee"; making an employee inactive disables their login) · [Staff & roles](staff-and-roles.md) (role preview, permission matrix) · [Invoices](invoices.md) (where a Billing-history row opens) · [Settings](settings.md) (shop configuration; note that the owner approval PIN `settings.mgrPin` and the edit limit `settings.editLimit` used by POS bill edits exist only in the store and have no Admin control) · POS: [Sign in to a counter](../../pos/pages/sign-in-to-a-counter.md), [Bill history](../../pos/pages/bill-history.md), [Cashier menu](../../pos/pages/cashier-menu.md), [Counter devices](../../pos/pages/counter-devices.md).

## Page summary

| Item | Detail |
|---|---|
| Page name | Sidebar label and header title **"Cashiers & POS"** (`pages` entry `['terminals', 'Cashiers & POS', 'monitor']`, `pageTitle = titles[s.page]`) **[Confirmed]** L1330, L1408, L1411. The permission-matrix row calls the same area "Cashiers & POS terminals" (L903) and the lock text says "cashier and terminal management" (L1191) **[Confirmed]** |
| Purpose | Monitor and control POS counters and cashier logins; audit bills and bill edits per cashier and counter **[Confirmed]** |
| Route | Unspecified. Internal page key `terminals`; tab state `posTab` (initial `'live'`) **[Confirmed]** L685 |
| Layout | KPI row (4 cards) → 3-way segmented tab bar with a context button on the right ("Add terminal" on Live terminals, "Create cashier" on Cashiers) → tab content **[Confirmed]** L327–333 |
| Sections | "Live terminals" tab: terminal cards + "Live counter activity". "Cashiers" tab: cashier table. "Billing history" tab: filter chips, KPI strip, bill table **[Confirmed]** |
| Components | KPI cards, segmented tabs, terminal cards (select + buttons), activity feed, cashier table (name button, "Reset PIN", toggle), filter chip rows, bill table with log lines, "Create cashier" modal, "Add POS terminal" modal **[Confirmed]** |
| Actions | Tabs; "Add terminal"; "Create cashier"; per terminal "Sign out", "Assigned cashier", "Bills", "Lock"/"Unlock"; per cashier name button, "Reset PIN", Active toggle; Billing history chips and row click **[Confirmed]** (details below) |
| Inputs | "Assigned cashier" select; modal fields (below) **[Confirmed]** |
| Filters | Billing history: "Cashier" chips, "Counter" chips, status chips **[Confirmed]** L1287–1290 |
| Search | None **[Confirmed]** |
| States | "No cashier signed in"; terminal status "Billing" / "Idle" / "Offline" / "Locked"; empty feed "Bills, edits and sign-ins from every counter appear here as they happen."; empty history "No bills for this filter."; Cashier role → "No access for this role" **[Confirmed]**. Loading/error: Not shown in design |
| Validation | Create cashier: 4 messages; Add POS terminal: 2 messages (below) **[Confirmed]** L1305, L1316 |
| Business rules | One cashier per terminal; lock/sign-out/reassign/disable end the POS session (below) **[Confirmed]** |
| Dependencies | Store `terminals`, `cashiers`, `employees`, `bills` (+ `log`), `events`, `counters.csh`, `counters.pos`; the POS reads the same records **[Confirmed]** |

## Access by role

| Role | Access | Evidence |
|---|---|---|
| Owner | Full page; every control **[Confirmed]** | L1192 |
| Manager | Full page and **every** control — no control on this page checks `owner` (create cashier, reset PIN, disable, lock, sign out, add terminal). Sales amounts are not masked (`V.inr`, not the masked `money()` helper) **[Confirmed]** | L1263–1319; matrix row "Cashiers & POS terminals" Manager ✓ (L903) |
| Cashier | Lock card: "No access for this role" / "Cashier accounts can’t open cashier and terminal management. Switch the role in Staff & roles to preview Owner or Manager." The sidebar item is still shown **[Confirmed]** | L1190–1192, L1332 |

Merge note: `renderVals()` returns `{...more(), ...v2(), ...v3(), …, ...v4()}` (L1410, L1430). `v3()` only writes `lockOpen` on the Expenses page, so the `lockOpen`/`lockText` set by `v2()` for this page always reach the template **[Confirmed]**.

## Header area

### KPI cards (`posKpis`, L1272)

Evidence: **[Confirmed]**

| Label (exact) | Value | Sub-text |
|---|---|---|
| "Terminals online" | "{online} of {all terminals}" where online = `online && !locked` | "{n} billing now" (n = terminals with a cashier and not locked) |
| "Cashier accounts" | count of active cashiers | "{n} on duty · {m} disabled" |
| "Counter sales today" | ₹ Σ `total` of all non-voided bills | "{n} bills across all counters" |
| "Bill edits today" | count of all edit-log entries on all bills (amber when > 0) | "₹X refunded to customers" (Σ negative deltas) |

"Today" is not date-filtered: the figures cover every bill in the store **[Confirmed]** L1271–1272 (prototype — the store holds one day of sample bills). Sample data: "2 of 3" / "2 billing now"; "4" / "2 on duty · 0 disabled".

### Tabs (`posTabs`, L1267–1269)

Evidence: **[Confirmed]**

Segments (exact): **"Live terminals"** (`live`), **"Cashiers"** (`cashiers`), **"Billing history"** (`history`). Click sets `posTab`. "Add terminal" (outlined, + icon) shows only on Live terminals; "Create cashier" (filled, + icon) only on Cashiers.

## "Live terminals" tab

### Terminal card (`terms`, L1273–1278; template L335–342)

Evidence: **[Confirmed]**

| Element | Content |
|---|---|
| Header | Monitor icon, `name` ("Counter 1"), `id` ("POS-01", monospace), `location`, status pill |
| Status | First match of: `locked` → **"Locked"** (red); `!online` → **"Offline"** (grey); has cashier → **"Billing"** (green); else **"Idle"** |
| Signed-in block (when the terminal has a `cashier`) | Initials, full name, "{CSH-id} · since {h:mm AM}", red **"Sign out"** button |
| No-cashier block | "No cashier signed in" |
| Tiles | "Bills" (non-voided bills on this terminal), "Sales" (₹ Σ their totals), "Last bill" (relative time of the newest bill, "—" if none) |
| "Assigned cashier" select | Options "— No cashier —" + every **active** cashier as "{short} · {CSH-id}", with " (on {Counter N})" appended when that cashier is on another terminal; current value = terminal's cashier |
| Footer | Device text; **"Bills"** button; lock-icon button labelled **"Lock"** or **"Unlock"** |

Note: a locked terminal keeps its `cashier` value (see lock below), so a Locked card can still show the cashier block and "Sign out" **[Confirmed]** L1273–1274, store L390.

Sample terminals **[Confirmed]** (seed): POS-01 "Counter 1", "Main counter · entrance", "Windows PC · 80 mm USB printer", CSH-001, online; POS-02 "Counter 2", "Fruits & dairy side", "Android tablet · 58 mm Bluetooth printer", CSH-002, online; POS-03 "Counter 3", "Express · weekends", "Windows PC · 80 mm USB printer", no cashier, offline.

### Terminal actions — exact handlers

Evidence: **[Confirmed]**

| Control | Handler (L) | Store call | Toast | Effect on a POS using this terminal |
|---|---|---|---|---|
| "Sign out" | `signOut` L1278 | `VP.posSignOut(t.id, 'admin')` → `cashier = null`, `since = null`; activity "{short} signed out of {Counter} by admin" | "{short} signed out of {Counter}" | `onStore()` sees `terminal.cashier ≠ session cashier` → session ends, POS returns to "Sign in to a counter" with "You were signed out from the back office" (POS L275) |
| "Assigned cashier" → a cashier | `onAssign` L1276 | `VP.updateTerminal(t.id, { cashier, online: true })`; the store clears that cashier from every other terminal and sets `since = now`; activity "{Counter} updated" | "{short} assigned to {Counter}" | A POS signed in on this terminal as someone else is signed out ("You were signed out from the back office"); a POS where the moved cashier was signed in on another counter is signed out too. The assignment does **not** sign anyone in on the device: the POS still needs the cashier to pick their name and enter the PIN; until then the POS sign-in list shows the counter as "In use · {short}" (POS L473) |
| "Assigned cashier" → "— No cashier —" | `onAssign` | `VP.updateTerminal(t.id, { cashier: null })` | "{Counter} cleared" | Same as "Sign out" (session ends, "You were signed out from the back office") |
| "Lock" | `toggleLock` L1277 | `VP.updateTerminal(t.id, { locked: true })` (cashier field is **not** cleared) | "{Counter} locked · cashier signed out" (lock icon) | Running session ends with "Counter locked from the back office"; the counter shows "Locked" and is disabled on the POS sign-in list; sign-in attempts fail with "This counter is locked by the owner" (POS L275, L284, L473) |
| "Unlock" | `toggleLock` | `VP.updateTerminal(t.id, { locked: false })` | "{Counter} unlocked" (lock icon) | Counter selectable again on the POS |
| "Bills" | `viewBills` L1278 | none | none | Switches to "Billing history" with Counter = this terminal, Cashier "All", status "All" |

Edge cases **[Confirmed by code reading]**:
- After "Lock", the terminal still holds the previous `cashier` (the POS ends its session locally and does not call `posSignOut`). On "Unlock" the card shows that cashier and status "Billing" again although nobody is signed in on the device, and the POS sign-in list shows the counter as "In use · {short}". Use "Sign out" before or after locking to clear it.
- "Assigned cashier" sets `online: true` even for a counter whose device was never paired, so the card shows "Billing" for a counter that has no device. Nothing in the designs ever sets `online` back to false.
- Assigning works on a locked terminal (no check); the status stays "Locked".

### "Live counter activity" (`posFeed`, L1279–1280)

Evidence: **[Confirmed]**

- Header "Live counter activity" with a green "Live" indicator.
- Newest 8 store events of type `sale` (receipt icon), `edit` (refresh icon) or `pos` (monitor icon); each row shows text and relative time ("just now", "{m} min ago", "{h} h {m} m ago").
- Event texts: "Counter bill ₹{total} · {POS-id}"; "Bill {no} edited · refund ₹X" / "· collected ₹X" / "· no change in total"; "Bill {no} voided · refund ₹X"; "{short} signed in on {Counter}"; "{short} signed out of {Counter}" (+ " by admin" from this page); "Cashier {name} created"; "Cashier {id} updated"; "Terminal {name} added"; "{Counter} updated".
- Empty: "Bills, edits and sign-ins from every counter appear here as they happen."
- The store keeps only the last 40 events (prototype).

## "Cashiers" tab

Columns (exact): **Cashier · Role · Employee · Counter now · Bills · Sales · Avg bill · Edits · refunds · Active** **[Confirmed]** L347.

| Column | Content (L1281–1285) **[Confirmed]** |
|---|---|
| Cashier | Button: initials (green avatar for Manager, amber for Cashier), full name, "{CSH-id} · PIN ••••" |
| Role | "Cashier" or "Manager" |
| Employee | Linked `EMP-NNN` or "—" |
| Counter now | Name of the terminal that holds this cashier (green) or "—" |
| Bills / Sales / Avg bill | Non-voided bills whose `cashier` is this ID; ₹ total; ₹ average ("—" if none) |
| Edits · refunds | "{n} · ₹X" — edit-log entries and refunds on bills **made by** this cashier (whoever edited them), "—" if none |
| Active | "Reset PIN" button + toggle; disabled cashiers' rows are dimmed (opacity .55) |

Sample cashiers **[Confirmed]** (seed): CSH-001 Ramesh Yadav (EMP-002, Cashier, PIN 1111), CSH-002 Pooja Kadam (EMP-003, Cashier, 2222), CSH-003 Imran Shaikh (EMP-004, Cashier, 3333), CSH-004 Sunita Rao (EMP-001, **Manager**, 4444); all active. PINs are stored in clear text in the prototype; production storage **[Unknown]**.

### Cashier actions — exact handlers

Evidence: **[Confirmed]**

| Control | Handler (L) | Store call | Toast | Effect on POS |
|---|---|---|---|---|
| Name button | `history` L1285 | none | none | Switches to "Billing history" with Cashier = this ID, Counter and status "All" |
| "Reset PIN" | `resetPin` L1284 | Random 4-digit PIN (1000–9999); `VP.updateCashier(id, { pin })`; activity "Cashier {id} updated" | "New PIN for {short}: {PIN}" (lock icon) | Running session is **not** ended; the next POS sign-in and (for a Manager) the next edit approval need the new PIN. The PIN is shown only in this 2.5-second toast. No uniqueness check (unlike "Create cashier") |
| Active toggle → off | `toggle` L1283 | `VP.updateCashier(id, { active: false })`; the store clears this cashier from every terminal | "{short} disabled · signed out of all counters" (info icon) | Session ends with "You were signed out from the back office"; the cashier disappears from the POS sign-in list (POS L476); a disabled Manager's PIN no longer approves bill edits (POS L312) |
| Active toggle → on | `toggle` | `VP.updateCashier(id, { active: true })` | "{short} enabled" (info icon) | Cashier is listed on the POS sign-in screen again |

## "Billing history" tab

- Filters **[Confirmed]** L1287–1290 (all start "All", L685):
  - "Cashier": "All cashiers" + every cashier (including disabled) as "{short} · {CSH-id}".
  - "Counter": "All counters" + every terminal name.
  - Status: "Any status", "Completed", "Edited", "Voided".
  - Filters combine (AND) on the bill's `cashier`, `terminal` and `status`.
- KPI strip (`histStrip`, L1292), over the filtered bills, voided excluded unless stated: **"Bills"**, **"Sales"**, **"Cash (net)"**, **"UPI (net)"**, **"Udhaar"**, **"Edits · refunds"** ("{n} · ₹X", voided included) **[Confirmed]**.
- Table columns (exact): **Bill · Time · Cashier · Counter · Items · Payment · Amount · Status** **[Confirmed]** L360. Values: bill number; time "h:mm AM"; "{short} · {CSH-id}"; terminal name; number of lines; modes with a positive amount joined by " + " ("Cash", "UPI", "Udhaar", e.g. "Cash + UPI", "—" if none); ₹ total (grey when Voided); status pill (Completed green, Edited amber, Voided red) L1295–1296.
- Edit-log line (when the bill has `log` entries), one segment per revision joined by "  |  " **[Confirmed]** L1297:
  `Rev {rev+1} · {time} · {editor short}: removed {product} {qty}, added {product} {qty} · ₹{from} → ₹{to}` + " · refund ₹X {Cash|UPI|Udhaar}" or " · collected ₹X" + " · {credit note no.}" + " · approved by {name}" + " · {reason}".
  Sample: VP-C-2627-000205 → "Rev 2 · … · Pooja: removed Tomato 1.5 kg · ₹… → ₹… · refund ₹… UPI · VP-R-2627-000044 · Customer changed mind".
- Row click (`open`, L1298) → switches to the [Invoices](invoices.md) page with that bill selected (`page: 'invoices', inv: b.no`, filter "All", search cleared) **[Confirmed]**.
- Empty: "No bills for this filter." **[Confirmed]**.

Bill and edit data come from the POS ([Bill history](../../pos/pages/bill-history.md) "Edit bill" mode → store `editBill`): Counter Bill fields `no, at, cashier, terminal, lines, pays {cash, upi, credit}, total, status, rev, log[]`; Bill Edit Log entry `rev, at, by, terminal, approvedBy, reason, from, to, delta, removed[], added[], cn, refunds[[mode, amt]], prevLines` **[Confirmed]**. Approval rule (POS L310–313): a manager/owner PIN is needed when the bill belongs to another cashier, when every item is removed (void), or when the refund exceeds `settings.editLimit` (₹500 sample); the approver can be the owner PIN `settings.mgrPin` ("Anil Shah (owner)") or the PIN of an **active** cashier whose role is "Manager" **[Confirmed]**.

## "Create cashier" modal

- **Opens:** "Create cashier" on the Cashiers tab (`newCashier`, L1301). Prefill: no employee link, empty name, a random 4-digit PIN, role "Cashier", no counter **[Confirmed]**.
- **Template** (L596–604, dialog 560 px): title "Create cashier"; sub "Gets the next ID: **CSH-NNN**. Every bill and edit is logged to it." (next ID from `counters.csh`, sample CSH-005).
- **Fields** **[Confirmed]** L1306–1309:
  - "Link to employee" chips: "Not on staff list" + every **active** employee that has no cashier record yet, as "{first name} · {EMP-id}". Picking an employee fills Name with the employee's full name and sets Role to "Manager" if the employee's role is "Store manager", else "Cashier".
  - "Name" (text, placeholder "Full name").
  - "4-digit PIN" (plain text, prefilled random; shown in clear).
  - "Role" chips: "Cashier", "Manager · can approve edits".
  - "Assign to counter (optional)" chips: "Not now" + every **unlocked** terminal, with " · replaces {short}" when it already has a cashier.
- **Validation** (shown after the first "Create cashier" press; cleared when Name/PIN/employee changes) **[Confirmed]** L1305, in order:
  1. "Enter a name or link an employee."
  2. "PIN must be 4 digits."
  3. "An active cashier with this name already exists." (case-insensitive)
  4. "Pick a different PIN. Another cashier uses it." (against active cashiers)
- **On success** (`saveAc`, L1310): `VP.addCashier({ name, short: first word, emp or null, role, pin })` → new `CSH-NNN`, `active: true`, `created: '17-11-2026'` (fixed), activity "Cashier {name} created"; if a counter was chosen, `VP.updateTerminal(term, { cashier: id, online: true })` (the replaced cashier's POS session on that counter ends). Modal closes, tab switches to "Cashiers", toast **"Cashier {CSH-id} created · PIN {PIN}"** **[Confirmed]**.
- **On failure:** error line, modal stays open. "Cancel" or backdrop closes without saving.

## "Add POS terminal" modal

- **Opens:** "Add terminal" on the Live terminals tab (`newTerm`, L1313). Prefill: Counter name "Counter {number of terminals + 1}" (sample "Counter 4"), Location and Device empty **[Confirmed]**.
- **Template** (L606–611, dialog 480 px): title "Add POS terminal"; sub "Gets the next ID: **POS-NN**. Open the POS on the new device and pick this counter to pair it." (sample POS-04); fields "Counter name", "Location in shop" (placeholder "e.g. Near the billing exit"), "Device" (placeholder "e.g. Android tablet · 58 mm printer").
- **Validation** **[Confirmed]** L1316: "Name the counter." (blank) · "A counter with this name already exists." (case-insensitive match on existing terminal names).
- **On success** (`saveAt`, L1318): `VP.addTerminal({ name, location: location || 'Not set', device: device || 'Not paired yet' })` → `POS-NN`, `cashier: null`, `online: false`, `locked: false`; activity "Terminal {name} added"; modal closes; toast **"{name} added · {POS-id}"** **[Confirmed]**.
- **Result on POS:** the new counter appears on the POS "Sign in to a counter" list as "Free"; it shows "Offline" in Admin until a cashier signs in on it (sign-in sets `online = true`). "Pairing" in the copy means picking this counter on the POS sign-in screen; there is no pairing code or device registration in the designs **[Confirmed]**. Production device pairing **[Unknown]**.

## Store rules for terminals and cashiers

Evidence: **[Confirmed]** (vp-store-v2.js L385–390)

- A Terminal has one `cashier` (CSH id or null) and `since`. POS sign-in (`posSignIn`), `updateTerminal({ cashier })` and `posSignOut` write the same field.
- One cashier per terminal: `posSignIn` and `updateTerminal` with a cashier clear that cashier from every other terminal.
- `updateCashier(id, { active: false })` clears that cashier from every terminal.
- `posSignIn` and Admin assignment set `online = true`; nothing sets it back to false.
- No Admin action deletes a cashier or a terminal (no delete control) **[Confirmed absent]**.

## POS reactions

Evidence: **[Confirmed]** (POS v3 L264–293)

```mermaid
flowchart TD
  A["Admin action"] --> B{"Which change?"}
  B -->|"Lock"| C["terminal.locked = true"]
  B -->|"Sign out or clear or reassign"| D["terminal.cashier changes"]
  B -->|"Disable cashier"| E["cashier.active = false and removed from terminals"]
  B -->|"Reset PIN"| F["cashier.pin changes"]
  C --> G["POS onStore ends session: Counter locked from the back office"]
  D --> H["POS onStore ends session: You were signed out from the back office"]
  E --> H
  F --> I["Session continues; new PIN needed at next sign-in"]
```

- On start the POS restores its session only if the terminal still holds that cashier and is not locked; otherwise it shows sign-in with the first free, unlocked counter pre-selected.
- POS sign-in fails with "This counter is locked by the owner" on a locked counter, "Wrong PIN. Try again." on a wrong PIN; only active cashiers are listed.

## Components & interactions

| Component | Does | Appears when | Interaction result | Reads | Changes | Validation | After success | After failure |
|---|---|---|---|---|---|---|---|---|
| Tabs | Switch tab | Page allowed | Content + context button change | `posTab` | `posTab` | — | — | — |
| "Add terminal" | Open modal | Live terminals tab | Modal with "Counter {n+1}" | terminals | `addTerm` (UI) | — | — | — |
| Add POS terminal modal | Create terminal | `addTerm` set | Save → `addTerminal` | terminals, `counters.pos` | `terminals`, `events` | "Name the counter." / "A counter with this name already exists." | Close; toast "{name} added · POS-NN" | Error line |
| "Sign out" | End counter session | Terminal has cashier | `posSignOut(id, 'admin')` | terminal | `terminals`, `events` | — | Toast "{short} signed out of {Counter}"; POS signed out | — |
| "Assigned cashier" | Put cashier on counter / clear | Every card | `updateTerminal` | cashiers, terminals | `terminals`, `events` | — | Toast "… assigned to …" / "… cleared" | — |
| "Lock" / "Unlock" | Block / allow the counter | Every card | `updateTerminal({ locked })` | terminal | `terminals`, `events` | — | Toast "… locked · cashier signed out" / "… unlocked"; POS signed out on lock | — |
| "Bills" | Filter history by counter | Every card | Tab → Billing history | — | `posTab`, `ht`, `hc`, `hs` | — | — | — |
| "Create cashier" | Open modal | Cashiers tab | Modal with random PIN | employees, cashiers, terminals | `addCsh` (UI) | — | — | — |
| Create cashier modal | Create POS login | `addCsh` set | `addCashier` (+ `updateTerminal`) | as above | `cashiers`, `terminals`, `events` | 4 messages above | Close; Cashiers tab; toast "Cashier CSH-NNN created · PIN NNNN" | Error line |
| Cashier name button | Filter history by cashier | Cashiers tab | Tab → Billing history | — | `posTab`, `hc`, `ht`, `hs` | — | — | — |
| "Reset PIN" | New random PIN | Cashiers tab | `updateCashier({ pin })` | cashier | `cashiers`, `events` | none | Toast "New PIN for {short}: NNNN" | — |
| Active toggle | Enable / disable login | Cashiers tab | `updateCashier({ active })` | cashier | `cashiers`, `terminals`, `events` | none (no confirmation) | Toast "… disabled · signed out of all counters" / "… enabled" | — |
| History chips | Filter bills | Billing history | Live filter | bills | `hc`, `ht`, `hs` | — | Rows + strip update | "No bills for this filter." |
| History row | Open bill | Billing history | Go to Invoices with bill selected | bill | `page`, `inv`, `invF`, `invQ` | — | [Invoices](invoices.md) receipt preview | — |

## Open questions

- Should locking a counter also clear its `cashier` (today the stale assignment reappears on unlock)?
- Should "Assigned cashier" exist at all, given that it does not sign the cashier in on the device? Is it meant as a roster or as a remote sign-in?
- Should Reset PIN / Add employee check PIN uniqueness like "Create cashier" does, and how is a new PIN delivered to the cashier (today: a 2.5 s toast only)?
- Should a Manager be able to create cashiers, reset PINs (including the Manager approval PIN) and lock counters (no owner check today; matrix says Manager ✓)?
- Real "online/offline" detection (heartbeat) and device pairing are **[Unknown]**.
- "today" KPIs are not date-filtered in the prototype.
