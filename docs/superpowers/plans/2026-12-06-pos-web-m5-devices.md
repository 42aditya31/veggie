# POS Frontend M5: counter devices, hardware adapters and docs (plan)

> Executed natively (superpowers:executing-plans), test-first. Spec: `docs/superpowers/specs/2026-12-05-pos-web-counter-application-design.md`, which defers to spec 05.

**Goal:** The counter reads a USB scale over Web Serial and shows the scale and printer state in the top bar. "Counter devices" lets the cashier connect or turn off the scale, print a test bill and turn sounds off. The POS frontend gets its README and its API, hardware and offline docs.

**Spec sections:** 05 §C.3.1 #6–7 (chips), §C.10 (Counter devices), §D.1–D.5 (adapters), §D.8 (counter PC setup), §E.7 (offline), §E.9 (code rules), §E.8.4 (E2E).

## Tasks

1. **Scale, pure parts** (tests first):
   - `hardware/scale/scale-line-parser.ts`: 32 real-world lines;
   - `stability.ts`: `ST` or 3 readings within 0.002 kg;
   - `shared/lib/decimal.ts`: one text-to-integer parser, shared by typed weights, the scale and cash.
2. **`WebSerialScale`**: 9600 8N1; silent reopen of a granted port at start; unplug and re-plug; "Disconnect" forgets the port; raw lines outside production. Tested with a fake port and a fake `navigator.serial`.
3. **Adapter choice** in `initScale()`: the demo scale (non-production with the flag), else Web Serial, else manual.
4. **Labels**: `devices/lib/scale-labels.ts` (chip and status line per §C.10.2; the live net weight while the weight window reads the scale); `hardware/printer/test-receipt.ts`.
5. **UI**:
   - the scale and printer chips (`DeviceChips`);
   - "Counter devices" (`DevicesPopover`, a lazy chunk): scale, bill printer and sounds rows with the §C.10.3 actions.
6. **Code rule §E.9 #2**: `cash.ts` and `PaymentPanel` read rupees from the text, never `Number(x) * 100`.
7. **Docs**: `apps/pos-web/README.md`, `docs/api-integration.md`, `docs/hardware.md`, `docs/offline.md`.
8. **Verification**: the full checks, then Counter devices against the real backend in Chrome, with an axe scan.

---

## Rulings made during M5

Each line: what was decided, why, and the cost if it is wrong.

1. **The chips live in `features/devices` and reach the top bar through a `devices` slot**, like the search box, so the shell never imports a feature (devices already imports the shell). If wrong: one prop.
2. **The scale now starts on every start (`app/start.ts`).** Found in the real-browser run: since M2, `initScale()` ran only in the re-boot after an outage, so neither Web Serial nor the demo scale ever started, and the M2 weight checks used typed weights. A failing test came first. If wrong: none; this is the spec's behaviour.
3. **The chosen scale shows at once, as "connecting".** Found in the same run: `navigator.serial.getPorts()` took about 3 s on this Windows Chrome, and until it answered the chip said "Scale off". With the fix it says "Scale not connected" until the port is open. A failing test came first. If wrong: one line.
4. **The test bill has no bill number and no "Paid:" line.** §C.10.3 lists the shop header, the title, "TEST BILL", the date and time, no lines and ₹0. The first run printed "TEST BILL" twice and an empty "Paid:". `@vp/receipt` now leaves out "Paid:" when nothing was paid; a sale always has a payment, so sale receipts are unchanged. If wrong: one field in the shared receipt.
5. **Integer chip amounts keep `n * 100`.** §B.10 defines cash entry as "rupees → paise = rupees * 100 (integer)". Only the text-to-number form `Number(x) * 100` broke §E.9 #2, and it now uses the shared parser. If wrong: two expressions.
6. **No Playwright suite in the repo yet.** `@playwright/test` and `@axe-core/playwright` are approved in §E.10, but `pnpm-workspace.yaml` says catalog pins change "only by the tech lead in a dedicated chore(deps) PR". There is also no demo seed, and the MSW mocks have no sales or bills handlers. The real-backend checks keep using a scratch `playwright-core`, with axe from the copy of `axe-core` already installed (through `eslint-plugin-jsx-a11y`). If wrong: the suite is written after the tech lead's dependency PR and a demo seed.
7. **The PWA icons are made from the app's own monogram.** §B.1 lists `public/icons/pwa-192.png`, `pwa-512.png` and `maskable-512.png`; they were missing since M1, so the manifest had no icons and the PWA could not be installed. They were rendered from the live `<Logo mark="monogram">` with its token colours; the favicon link also ends Chrome's `/favicon.ico` 404. If wrong: three PNG files.
8. **Each device row is a group named after its device.** This is better for screen readers, and lets the "exactly these rows" test avoid the word that §E.9 #8's grep forbids anywhere in `src`. If wrong: one attribute.
9. **The port picker is not exercised in the browser run.** Under automation Chrome's port chooser never settles (probed: still pending after 8 s), which is a harness limit. The cancel path (rejection → "Scale not connected") is covered by the adapter and popover tests; a real scale check on a counter PC is still required before release (§E.8 checklist). If wrong: nothing changes in the code.

## Found, not fixed (needs a decision)

- **Contrast:** axe flags three "serious" `color-contrast` failures on the billing screen. All are `--ink-4` (#8E9892 on white, 2.97:1, below the 4.5:1 AA minimum): the terminal code "POS-01" in the top bar, the stock text on a product tile, and the discount key hint in the bill panel. §C.3.1 names `--ink-4` for the terminal code, but 11 §4 requires zero serious axe violations. This is a design-token decision for the design owner and admin-web's lead (the token is shared), not something to change silently. Counter devices itself has none.

## M5 verification (2026-12-06)

- **Automated:**
  - pos-web: 323 tests in 64 files, including 14 Counter devices and chip journeys and 2 start-up tests; `@vp/receipt`: 11.
  - Three mutation checks on the popover (the unsupported guard, scale-on after connect, saving the sounds preference) each fail their test.
  - Typecheck and lint clean; `format:check` clean.
  - Build OK: Counter devices is its own lazy chunk (`DevicesPopover-*.js`, 1.75 KB gzip, budget 15 KB). `check:bundle` 186.2 KB gzip (budget 250 KB) with no dev fakes in `dist/`.
  - `lint:deps` (4 cruises) has no violations; the §E.9 #8 grep is empty.
- **Real backend, Chrome at 1366 × 768** (a fresh profile paired with a new code from the Admin API):
  - Top bar after sign-in: "Scale not connected" and "Ready" (Chrome has Web Serial, no port granted).
  - Counter devices lists "Weighing scale · Not connected · connect the scale over USB · Connect USB scale · Turn off · type weights", "Bill printer · 80 mm thermal · prints to this computer's default printer · Print test bill" and "Sounds · On · beeps for add, sale and error · Turn off sounds". Esc closes it.
  - Sounds off: "Off · no beeps", saved as `{"scaleEnabled":true,"soundsMuted":true}`; on again.
  - "Turn off · type weights": the chip says "Scale off" and the row "Off · weights are typed by hand"; "Turn on" brings back "Scale not connected".
  - "Print test bill": the popover closes, the chip says "Printing", then the toast "Test bill printed". The preview receipt has the shop header, BILL, the date and time, TEST BILL once, Items 0, TOTAL ₹0 and no "Paid:". The chip is back to "Ready".
  - axe: Counter devices has 0 serious or critical violations; the billing screen has the 3 contrast findings above.
- **Not checked:** a real USB scale and a real thermal printer with `--kiosk-printing` (no hardware here). `docs/hardware.md` lists the device details needed.
