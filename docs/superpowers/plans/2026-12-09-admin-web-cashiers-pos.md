# Admin web Phase 1: Cashiers & POS (plan and record)

> Design: `docs/superpowers/specs/2026-12-09-admin-web-completion-design.md`. Spec: 03 §C.15, §C.18.2 (confirmations), §C.18.3 (PIN once). Contracts: `pos-admin.ts` (#68–#81).

**Goal:** A shop sets up and runs its counters and cashiers from the back office, with no SQL. That covers adding, editing, pairing, locking and unpairing counters, assigning and signing out cashiers, and creating, enabling, disabling and resetting cashier logins.

## Tasks (as done)

1. `terminals/model/terminal-view.ts`, tests first (10): status chip, signed-in line, last bill, device line, assign options, the counter chip in Create cashier, the confirmations from C.18.2 (lock, sign out, unpair, disable, reset PIN, and assign or clear only when a live session ends), and the KPI cards.
2. `terminals/api`: queries #68 and #77 (polled every 30 s while live updates are down); mutations #69–#81. PIN and pairing answers are never cached (`gcTime: 0`). Every change refreshes terminals, cashiers, staff overview and the dashboard.
3. MSW handlers `mocks/handlers/terminals.ts`, built from `posAdminFixtures`. They answer with the counter that was asked for.
4. UI: the KPI cards; the segmented "Live terminals" / "Cashiers" tabs (`?tab=`); the terminal card; Live counter activity (#90, `sale,edit,pos` × 8, with a Live or Reconnecting dot); the cashier table; Add or Edit terminal (`?addTerminal`, `?editTerminal`); Pair device (`?pair`); Create cashier (`?createCashier`); the confirm dialog and the PIN-once dialog.
5. Page tests (13 journeys) written before the page; all failed against the placeholder first.

## Rulings

1. **Enabling a cashier shows the new PIN once** (#79 `EnableCashierResponse.pin`, AB-OQ-19 as decided in the contract). The toast "{short} enabled" is followed by the PIN-once dialog "New PIN for {short}". Spec 03 still describes the old 409; the backend developer's documentation follow-up covers spec 03 and 04. If wrong: one branch in `onToggle`.
2. **No pencil icon exists in `@vp/ui-tokens`.** The Edit button uses `sliders`, labelled "Edit {Counter}". Adding a pencil is a `@vp/ui-tokens` change for its owners. If wrong: one icon name.
3. **"Reset PIN" is disabled for a disabled cashier.** Enabling already gives a new PIN, so a reset there does nothing useful. If wrong: one condition.
4. **"Billing history" tab and the card's "Bills" button come in Phase 2** with Invoices, which shares the bill list (#31), table and edit-log line.
5. **The pairing dialog sees "Device paired" through the terminal list.** SSE `terminal_device.paired` already refreshes `['terminals']`; no new listener.
6. **A refused action shows the server's message as an error toast.** The global handler only toasts network and server faults (`toastRefusal`).

## Verification (2026-12-09)

- **Automated:**
  - admin-web 467 tests in 47 files: 10 model tests, 13 page journeys, the animation guard, and everything that existed before.
  - Two mutation checks fail their tests: lock without its confirmation, and an edit without `If-Match`.
  - Typecheck, lint and Prettier clean; build OK, with `TerminalsPage` a lazy chunk (8.9 KB gzip). `check:bundle` 195.6 KB of 200 KB (initial graph, unchanged by this lazy page). `lint:deps` 5 cruises clean.
- **Real backend** (admin-api on current `main` + PostgreSQL), Chrome 1440 × 900, as the Owner:
  - The KPIs read the server ("0 of 1", "1 on duty · 0 disabled").
  - Add terminal "Counter 2" gives "Counter 2 added · POS-02". The same name again is refused (409): "A counter with this name already exists."
  - Edit, paper to 58 mm: "Counter 2 updated" (PATCH with If-Match, 200).
  - Pair device shows a real one-time code with "Code expires in 15:01".
  - Lock shows "Lock Counter 2?" / "Nobody can sign in on this counter until you unlock it.", then "Counter 2 locked · cashier signed out" and the chip "Locked"; Unlock gives "Counter 2 unlocked".
  - Create cashier "Kiran Joshi" gives the PIN-once dialog "Cashier CSH-002 created", with the typed PIN.
  - Disable gives "Kiran disabled · signed out of all counters". Enable gives "Kiran enabled" plus a **new** PIN, different from the first. Reset PIN gives "New PIN for Kiran".
  - Assign gives "Kiran assigned to Counter 2"; clear gives "Counter 2 cleared".
  - Live counter activity lists the events as they happen, with the green "Live" dot.
- **Found and fixed during the browser check:**
  - the cashier table forced the whole page to scroll sideways (columns about 1260 px in a 1136 px area). The page grid is now `minmax(0, 1fr)` and the columns fit; nothing scrolls sideways at 1440 px;
  - "Last bill" wrapped onto two lines.
- **Local data note:** the first "Add terminal" answered 500 (`terminals_code_key`). The counter POS-01 had been inserted by SQL during the POS checks, so the POS number series still said "next is 1". That is a test-data artifact; a shop adding counters only through the app cannot get there. The local series row was aligned.
- **axe:** Cashiers & POS adds no violation. Two "serious" findings come from the existing shell logo: the "Point" accent `#F2B600` on white at 1.83:1, and the logo link's accessible name does not include its visible text. They go to the owner with the POS contrast question.
