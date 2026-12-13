# Live test findings: 13 December 2026

Open problems found while testing Admin and POS in a real Chrome window with Playwright, plus a hardware
check of the shop's printer and scale. Nothing here is fixed yet. Paths under `apps/` and `packages/`
are relative to `code/`.

## How it was tested

- **No database.** Docker and PostgreSQL are not installed on this PC, so admin-api and pos-api could not run.
- **Admin:** `pnpm dev:mock` (MSW mock API). Covered: sign-in checks, all 13 menu screens, every tab.
- **POS, screens:** `pnpm dev:mock`.
- **POS, printing and scale:** a **production build** (`vite build` + `vite preview`), because only the
  production build uses the real printer code (`BrowserPrintPrinter`). Playwright answered the API calls
  with the `@vp/pos-contracts` fixtures. Chrome ran with `--kiosk-printing`.
- **Scripts and screenshots** are kept outside the repo in `C:\Users\ASUS\.tools\pw\vp\` (`shots\` holds
  about 170 screenshots and accessibility snapshots).
- **Node:** the project needs Node 24 and the PC has Node 22, so a portable Node 24.24.0 sits in
  `C:\Users\ASUS\.tools\node24`.

## Summary

| # | Area | Problem | Severity |
|---|---|---|---|
| P-01 | Printer | The real bill printer (Bluetooth SP-POS894UED) has no Windows driver, so the POS cannot print to it | **Blocker** |
| P-02 | Printer | Sale and reprint receipts were laid out for an 80 mm roll but went to an A4 laser printer in the test | High (setup) |
| P-03 | Scale | Works in the POS: live weight, steady reading, tare and "Weigh again" all checked | Resolved |
| P-15 | Scale | Picking the wrong port in the picker still shows "Scale · USB", but no weight arrives | Medium (UX) |
| P-04 | Scale | The scale sends weights with no unit and no "steady" flag, so the app relies on its defaults | Medium (to confirm) |
| P-05 | POS | "Disc" (F9) does nothing except show a "Next build" toast | Medium |
| P-06 | POS | Esc ("Clear") empties the whole bill with no confirmation | Medium (UX) |
| P-07 | POS mock | Bill history fails (502): the mock has no `/bills`, `/sales` or reprint handlers | Medium (dev) |
| P-08 | POS | Bill history shows an empty table, not an error, when loading fails | Medium |
| P-09 | Admin | Invoices: the same page loads about 25 times and React warns about duplicate keys | Medium |
| P-10 | Admin mock | Mock figures disagree between screens, and dates are fixed in the past | Low (dev) |
| P-11 | Admin | A page reload in mock mode signs you out | Low (dev) |
| P-12 | Admin | Console warning: no `HydrateFallback` element on every route | Low |
| P-13 | POS | After a sale, the "Sale complete · PRINTED" screen was not seen | To verify |
| P-14 | Setup | Machine prerequisites are missing (Node 24, Docker, a thermal printer driver) | Setup |

## Printer

### P-01: The Bluetooth thermal printer cannot be used by the POS (BLOCKER)

- **Printers found:**
  - Two paired Bluetooth printers named **SP-POS894UED Printer**:

    | Bluetooth address | Port | Result |
    |---|---|---|
    | `00125B041C53` | COM6 | Accepted the test print |
    | `00125B0425CE` | COM8 | Timed out (switched off or out of range) |

  - A Brother DCP-L2540DW (A4 laser) on USB and on the network.
- **What works:** sending raw ESC/POS text straight to **COM6** at 9600 baud succeeded: 167 bytes, a short
  "VEGGIE POINT / Bluetooth test via COM6" slip, ending with a cut command. **Please confirm the slip
  came out.**
- **Problem:** the POS never talks to a printer directly. `BrowserPrintPrinter`
  (`apps/pos-web/src/hardware/printer/browser-print-printer.tsx`) calls `print()`, and Chrome sends the job
  to the **Windows default printer**. The SP-POS894UED is only a Bluetooth serial port and has **no
  Windows printer driver**, so it is not a Windows printer and the app cannot reach it.
- **Fix options:**
  1. **Install the maker's Windows driver** (SPRT / "POS-80" family) on the counter PC. Create the
     printer on the Bluetooth COM port (COM6), set the paper to 80 mm (or 58 mm), and make it the Windows
     default printer.
     - No official driver for the exact model "SP-POS894UED" could be found online. The nearest match is an
       SPRT SP-POS895 package on a third-party driver site
       (<https://oemdrivers.com/printer-sprt-sp-pos895>, `SP-DRV2157Win.exe`).
     - That installer was **not** run, because it is unverified. Get the driver from the printer's CD,
       the seller, or SPRT support.
  2. Better for a counter: connect the printer by **USB** if it has a USB port. A Bluetooth serial link
     drops when the PC sleeps or the printer goes out of range.
  3. Longer term, for spec 05 §D: a direct ESC/POS adapter over Web Serial or Web Bluetooth, used in place
     of the browser print dialog. That is a new adapter and needs tech-lead approval.
- **Note:** `apps/pos-web/docs/hardware.md` assumes a USB thermal printer. Add the Bluetooth case to its
  setup checklist.

### P-02: Receipts reached the printer queue, but on the wrong kind of printer

- **What was tested:** the production POS with the USB Brother laser set as the Windows default printer.
  Each action below left a job named **"Veggie Point POS"** in the Brother's print queue:
  - "Print test bill"
  - a completed cash sale
  - a reprint from Bill history

  So the print path works: hidden iframe, `@page` size, `print()`, and kiosk printing.
- **Problem:** the receipt is laid out for an 80 mm roll (`paper` from `GET /device`), so on A4 paper it
  prints as a small strip or is scaled by the driver. This is expected, but it shows the counter **must**
  use a thermal printer as the default printer (see P-01).
- **Change made for this test:** the Windows default printer was set to
  **"Brother DCP-L2540DW series (Copy 1)"**. Before that, no printer was the default. Change it back in
  *Settings → Bluetooth & devices → Printers & scanners*, or set it to the thermal printer once P-01 is
  done.
- **Still to check on the real thermal printer:**
  - The right edge is not cut off (an 80 mm head prints about 72 mm).
  - Hindi product names (टमाटर) print correctly.
  - The paper cuts after each bill.

## Weighing scale

### P-03: The scale works in the app (RESOLVED, tested 13-12-2026)

- **Hardware:** the scale is on a **Prolific PL2303GT USB-serial adapter, COM7** (USB VID `067B` = 1659,
  PID `23A3` = 9123). In Chrome's port picker it is listed as **"USB-Serial Controller (COM7)"**.
- **Result in the production POS:**

  | Check | Result |
  |---|---|
  | Connect | Chip "Scale · USB" (green) |
  | Weighing Tomato "From scale" | "USB scale · live · **STEADY 0.590 kg** → ₹23.60" |
  | Tare (T) | "Tare 0.590 kg (bag)", net 0.000 kg |
  | Tare again (T) | Tare cleared |
  | Weigh again (R) | Goes back to SETTLING, then follows the live weight |
  | Next start | Chrome remembers the port, so the POS reopens it by itself with no picker |

- **Port lock:** Windows lets only one program open COM7. Close any other program using it, such as the
  scale vendor's PC software or a serial monitor.

### P-15: Choosing the wrong port still shows the scale as connected (UX)

- **What happens:** the picker lists about 10 ports on this PC, most of them Bluetooth ("SP-POS894UED
  Printer", "JL_SPP (COM6)", "SPP (COM3)", …), and the order changes while Chrome is still finding them.
  When a Bluetooth port was picked by mistake, the chip still turned green ("Scale · USB"), but the weight
  stayed "EMPTY 0.000 kg" for ever, because no data arrived.
- **Cause:** `apps/pos-web/src/hardware/scale/web-serial-scale.ts` reports `connected` as soon as
  `open()` succeeds, before any line has been read.
- **To do:**
  - Show "Connected, no data from the scale" when nothing arrives within a few seconds.
  - Pass a `filters` list (for example the PL2303 vendor ID `0x067B`) to `requestPort()`, so the picker
    shows only USB scales.
  - Both changes need product sign-off (spec 05 §D.2).
- **Fix for the cashier today:** Counter devices → "Disconnect", then connect again and pick
  "USB-Serial Controller (COM7)".

### P-04: The scale's output format relies on the app's defaults

- **Raw output:** `+000.591\r\n` repeated (hex `2B 30 30 30 2E 35 39 31 0D 0A`). There is:
  - **no unit**, which the parser reads as kg, correct here (0.591 kg);
  - **no `ST` flag**, so "steady" means the last 3 readings agree within 0.002 kg.
- **Odd first line:** the first line after opening the port started mid-stream as `+000.591\r?+000.591`.
  The parser takes the first number, so this should be harmless.
- **To do:** add `+000.591` and `?+000.591` to the cases in
  `apps/pos-web/src/hardware/scale/scale-line-parser.test.ts`. Also record the make and model, as
  `hardware.md` § "Device details still needed" asks.

## POS (counter app)

### P-05: Discount (F9) is not built

- **What happens:** clicking "Disc ₹0 F9" only shows a toast reading "Next build". Nothing opens.
- **To do:** either build the discount flow or hide or disable the button until it exists.

### P-06: Esc clears the whole bill with no confirmation

- **What happens:** with one line and a customer on the bill, pressing **Esc** removed every line at once
  (customer kept, total back to ₹0). No "Clear this bill?" question appeared.
- **Risk:** Esc is also the usual key to close a popup, so one press too many loses the bill.
- **To do:** check this against the POS product docs (`docs/pos`). If it is not intended, add a
  confirmation or an undo.

### P-07: The POS mock is missing sales and bills handlers

- **What happens:** `apps/pos-web/src/mocks/handlers/` only answers meta, device, session and catalog
  requests. In `dev:mock`:
  - `GET /bills?scope=mine&limit=50` returns **502** (the request goes to the proxy, which has no
    pos-api behind it);
  - completing a sale or a reprint cannot work.
- **Fixtures already exist** (`salesFixtures`, `billsFixtures`, `editsFixtures`). Adding handlers for:
  - `POST /sales`
  - `GET /sales/{txn}`
  - `GET /bills`
  - `GET /bills/{billNo}`
  - `POST /bills/{billNo}/reprints`
  - `POST /bills/{billNo}/customer`
  - edits and refunds

  would make the whole counter flow testable without a database.

### P-08: Bill history hides a load failure

- **What happens:** when `GET /bills` failed (502), Bill history showed only the empty table header
  ("Bill Time Cashier · counter Items Payment Amount"). There was no error message and no "Try again".
- **Seen in:** screenshot `pos-e-history`.
- **To do:** show an error state the cashier can act on.

### P-13: The "Sale complete · PRINTED" screen was not seen (to verify)

- **What happens:** after a cash sale (`POST /sales` returned 201 and the receipt reached the printer
  queue), the screen was back on an empty bill about 3 seconds later. No "Sale complete" or "PRINTED"
  screen was captured.
- **To do:** check whether a good print is meant to close that screen automatically. `hardware.md` says
  the screen shows PRINTED, and that only a failed print keeps it open.
- **The sale request itself was correct:**

  ```json
  {"lines":[{"productId":1,"qtyMilli":1250,"unitPricePaise":4000,"entryMode":"typed_weight"}],
   "payment":{"mode":"cash","cashTenderedPaise":5000},"expectedTotalPaise":5000,
   "customer":{"mobile":"9833344556"},"delivery":"print"}
  ```

### Worked in the POS

- Pairing and session from fixtures.
- Product tile and weight popup (kg, grams, ₹ amount, quick weights).
- Customer lookup by mobile (F4).
- Pay screen: Cash, UPI, Cash + UPI, quick cash amounts, Exact.
- Cashier menu.
- Counter devices panel.
- `check:bundle` passes (187 KB gzip; no mocks, demo scale or preview printer in the production bundle).

## Admin (back office)

### P-09: Invoices loads the same page over and over, with duplicate React keys

- **What happens:** opening Invoices logged "Encountered two children with the same key" for
  `VP-C-2627-000213` and `VP-C-2627-000214` about 25 times.
- **Cause:** the mock `GET /bills` (`apps/admin-web/src/mocks/handlers/bills.ts`) always returns the same
  page with a non-null `nextCursor`, and ignores the `cursor` parameter. `useInfiniteQuery`
  (`apps/admin-web/src/features/invoices/api/queries.ts`) keeps fetching "the next page" and appends the
  same rows again.
- **Fix:** in the mock, return `nextCursor: null`, or a second page, when `cursor` is set. Optionally,
  `InvoicesPage` could also guard against duplicate `billNo` rows or a repeated cursor, so a backend bug
  cannot cause an endless loop.

### P-10: Mock figures do not match between screens

- **Examples:**
  - Dashboard says "38 of 42 updated today", but Prices & stock says "0 of 1 products updated today".
  - Dashboard says "2 items running low", but Stock says "RUNNING LOW 0".
  - The dashboard date is fixed to "Wed, 02-12-2026" (the test ran on 13-12-2026).
- **Impact:** mock data only; no effect on real data. It confuses demos and screenshots.

### P-11: Reloading the page in mock mode signs you out

- **What happens:** the mock session lives in memory (`apps/admin-web/src/mocks/handlers/auth.ts`), so
  any reload or direct URL returns `401 /auth/me` and the sign-in screen.
- **Impact:** by design for the mock, but worth knowing when testing. It could be kept in
  `sessionStorage` instead.

### P-12: Console warning on every route

- **Warning:** React Router logs "No `HydrateFallback` element provided to render during initial
  hydration" on each load.
- **Effect:** none visible, but it is noise in the console.

### Worked in Admin

- **Sign-in checks:**
  - an empty form shows "Enter a 10-digit mobile number.";
  - a wrong PIN shows "Wrong mobile number or PIN. Try again.";
  - PIN `123456` signs in as Anil Shah (Owner).
- **Screens:** all 13 menu screens open:
  - Dashboard, Prices & stock, Products, Stock & wastage, Customers, Invoices
  - Payments & day close, Reports, Employees & salary, Expenses & advances
  - Cashiers & POS, Staff & roles, Settings
- **Tabs:** every tab opens (Stock 3, Invoices 2, Expenses 3, Cashiers & POS 3). No crashes.

## Setup

### P-14: Missing on this PC

| Item | Status | Fix |
|---|---|---|
| Node 24 | PC has Node 22 (`engine-strict=true`) | Install Node 24 LTS, or use `C:\Users\ASUS\.tools\node24` |
| pnpm 10.34.9 | Works through `corepack pnpm` | `corepack enable` |
| Docker + PostgreSQL 17 | **Not installed**: admin-api and pos-api cannot start | Install Docker Desktop, then `pnpm db:up`, `pnpm db:migrate`, `pnpm --filter @vp/database seed:required` |
| `.env` files | Not created | Copy the five `.env.example` files and set `SESSION_PEPPER` |
| Thermal printer driver | **Not installed** | See P-01 |
| `argon2` install script | Skipped with `--ignore-scripts`, as the README advises for Windows | Check that sign-in works once the APIs run |

## Next test run, once Docker and the printer driver are in place

1. `pnpm db:up && pnpm db:migrate && pnpm --filter @vp/database seed:required && pnpm dev`.
2. Pair a counter from Admin → Cashiers & POS, sign a cashier in on the POS, and make a real sale.
3. Check that the sale shows up in Admin → Invoices and Payments & day close.
4. Set the thermal printer as the default and repeat: test bill, sale, reprint, edit. Check the 72 mm
   width, the Hindi names and the paper cut.
5. Connect the scale (COM7) and weigh with "From scale", including tare and "Weigh again".
