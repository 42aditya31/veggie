# POS frontend: the scale and the bill printer

The counter has two devices: a USB weighing scale and a thermal bill printer. Screens never touch them directly. They go through two adapters in `src/hardware/` (spec 05 §D, ADR-009), so another device type means a new adapter, not changes to the screens.

**Status (6 December 2026):** both adapters are built and unit-tested, and checked in Chrome at 1366 × 768 against the real backend with the on-screen preview printer and no scale attached. **No real USB scale or thermal printer has been tested yet.** Spec 05 requires that manual check on a real counter PC before release; the device details it needs are listed at the end.

## Weighing scale

### The adapter

```ts
// src/hardware/scale/scale-adapter.ts
interface ScaleAdapter {
  readonly kind: 'webserial' | 'manual' | 'demo';
  readonly supported: boolean; // false → weights are typed by hand
  connect(opts: { interactive: boolean }): Promise<void>; // interactive = may show the port picker
  disconnect(opts: { forget: boolean }): Promise<void>;
  markUnstable(): void; // "Weigh again"
  subscribe(listener: (e: ScaleEvent) => void): () => void; // reading | connection | rawLine
}
```

At start (`src/app/start.ts` → `initScale()`), one adapter is chosen:

| Adapter          | When                                                     | Behaviour                                                                                                                                       |
| ---------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `DemoScale`      | Non-production builds with `VITE_ENABLE_DEMO_SCALE=true` | Simulates an item settling on the scale. Never in a production build: the build refuses the flag, and `check:bundle` fails if the code appears. |
| `WebSerialScale` | Chrome or Edge on a desktop (`'serial' in navigator`)    | Reads the scale over USB serial                                                                                                                 |
| `ManualScale`    | Any other browser (Firefox, Safari, Android tablet)      | Never reads; weighed products open "Type weight"                                                                                                |

The scale store (`scale-store.ts`) owns on/off and tare, not the adapter. "Turn off · type weights" is saved per counter in the browser preferences.

### WebSerialScale

| Topic                            | Rule                                                                                                                                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Port settings                    | 9600 baud, 8 data bits, 1 stop bit, no parity, no flow control                                                                                                                                                            |
| First connection                 | "Connect USB scale" in Counter devices opens Chrome's port picker                                                                                                                                                         |
| Later starts                     | Chrome remembers the granted port, so the app opens it without a picker. With several granted ports it picks the one last connected in this session, else the first.                                                      |
| Unplug and re-plug               | Unplug → "Scale not connected"; re-plugging a granted port reopens it by itself                                                                                                                                           |
| "Disconnect"                     | Closes the port and forgets it, so the next start does not reopen it                                                                                                                                                      |
| Reading                          | Text split into lines on CR or LF; a partial line waits for the next chunk; a line over 256 characters is dropped                                                                                                         |
| Parsing (`scale-line-parser.ts`) | The first number on the line, with an optional `kg` or `g`. **No unit means kg.** Grams are rounded half up to a whole gram. Negative values are kept and count as 0 net. Lines with no number (`OL`, `ERR`) are ignored. |
| Steady (`stability.ts`)          | Steady when the line has the word `ST`, or the last 3 readings are all within 0.002 kg of the newest. "Weigh again" makes the next 3 readings qualify again.                                                              |
| Net weight                       | Gross minus tare, never below 0, shown as "1.235 kg"                                                                                                                                                                      |
| Debugging                        | Non-production builds show the last raw line under the scale row in Counter devices                                                                                                                                       |

The parser is tested with 32 real-world line formats, such as `ST,GS,+001.235kg`, `US,GS,  0.865 kg`, `1235 g` and `W:+00.450kg ST`.

### What the cashier sees

| State                      | Top-bar chip                                                                       | Counter devices                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Connected over USB         | "Scale · USB" (green); the live net weight while the weight window reads the scale | "Connected over USB · weight comes in by itself"                                      |
| On, not connected          | "Scale not connected" (red)                                                        | "Not connected · connect the scale over USB"                                          |
| Turned off                 | "Scale off" (red)                                                                  | "Off · weights are typed by hand"                                                     |
| Browser without Web Serial | "Scale off" (red)                                                                  | "Off · weights are typed by hand"; "Connect USB scale" explains to use Chrome or Edge |

## Bill printer

### The adapter

```ts
// src/hardware/printer/printer-adapter.ts
interface PrintJob {
  model: ReceiptModel;
  paper: ReceiptPaper;
  purpose: 'sale' | 'reprint' | 'edit' | 'test';
}
type PrintResult =
  { ok: true } | { ok: false; reason: 'no-printer' | 'blocked' | 'error'; detail?: string };
interface PrinterAdapter {
  readonly kind: 'browser-print' | 'screen-preview';
  print(job: PrintJob): Promise<PrintResult>; // resolves when the job reaches the OS spooler
}
```

Jobs run one at a time, first in first out (`print-jobs.ts`). The chip shows "Printing" for at least 1.2 s so the paper animation is seen. Every receipt is drawn by `<ThermalReceipt>` from `@vp/receipt`, from the server's bill, never from the cart.

| Adapter                | Builds                           | Behaviour                                                                                                                                                                                                                                                                     |
| ---------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BrowserPrintPrinter`  | Production                       | Renders the receipt into a hidden iframe with the app's own stylesheets and fonts, waits for the fonts (at most 1 s), sets `@page` to the paper width and the receipt's exact length (so a roll printer does not feed an A4 page), then calls `print()`. Gives up after 30 s. |
| `ScreenPreviewPrinter` | Development and test builds only | Shows the receipt in a side sheet for 2 s instead of printing                                                                                                                                                                                                                 |

The paper width (80 or 58 mm) comes from the terminal's settings in the back office (`GET /device`).

| Result                             | What the cashier sees                                                                                                               |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Printed                            | Sale complete says PRINTED; the chip goes back to "Ready"                                                                           |
| Failed sale print                  | Sale complete says NOT PRINTED and stays open; "Print again" prints the original                                                    |
| Failed reprint, edit or test print | Toast "Printer not found. Check the printer and try again."; the printer row in Counter devices turns red until the next good print |

## Setting up a counter PC

From spec 05 §D.8 and spec 12 §9:

1. Set the thermal printer as the Windows default printer, with the right roll width in its driver.
2. Open the counter site in Chrome or Edge and install it as an app.
3. Start it from a shortcut with `--app=https://pos.<domain> --kiosk-printing`. With `--kiosk-printing`, bills go straight to the default printer; without it, the print dialog opens each time.
4. In Chrome's print settings, set scaling to 100 % (kiosk printing reuses the last settings).
5. In the back office, set the counter's printer width.
6. Pair the counter, open Counter devices, "Connect USB scale", and pick the scale's port.
7. "Print test bill", and check the right edge is not cut off. An 80 mm head prints about 72 mm; fix it in the driver margins, not in the app.
8. Turn off Windows sleep.

To try kiosk printing locally: close Chrome, then run `"C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir=%TEMP%\vp-pos-kiosk --kiosk-printing --app=http://localhost:5174` with the thermal printer (or "Microsoft Print to PDF") as the default printer.

## Device details still needed

To finish and sign off the hardware check, the shop's devices must be confirmed:

| Device     | What we need                                                                  | Why                                                                                          |
| ---------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Scale      | Make and model                                                                | To match its documented output                                                               |
| Scale      | Its serial settings (baud rate, data bits, parity)                            | The adapter assumes 9600 8N1 (spec 05 §D.2); other settings are out of scope until confirmed |
| Scale      | A few raw lines it sends (Counter devices shows them in a development build)  | To add them to the parser tests                                                              |
| Scale      | Its USB-to-serial chip (vendor and product ID, shown in Chrome's port picker) | To be sure the right port is reopened at start                                               |
| Printer    | Make, model and roll width (80 or 58 mm)                                      | Paper width and driver margins                                                               |
| Counter PC | Windows version, Chrome or Edge version                                       | Web Serial and kiosk printing support                                                        |
