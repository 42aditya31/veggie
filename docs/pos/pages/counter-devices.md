# Page: "Counter devices" (popover)

"Counter devices" is a popover opened from the top-bar scale chip or printer chip. It lists the three counter devices the design knows about — "Weighing scale", "Bill printer" and "WhatsApp bills" — with a status dot, a one-line status and actions to connect/disconnect the USB scale, switch to typed weights, print a test bill and send a test WhatsApp message. All state here is local to the POS screen; nothing is saved to the shared store.

Source: template L235–241; logic `connectScale()` L379–389, `disconnectScale()` L390, bindings L542–549.

## Page summary

| Item | Detail |
|---|---|
| Page Name | "Counter devices" |
| Purpose | Check and manage counter hardware and messaging without leaving billing |
| Route | Unspecified. Shown when `dev` is true (`devOpen`) **[Confirmed]** L544 |
| Layout | 420 px card at top-right (z-index 25) over a transparent click-catcher; heading then one card per device (icon tile, dot + name, status line, action buttons) **[Confirmed]** T236–239 |

## Sections and Components
| Device | Status line | Dot | Actions | Source |
|---|---|---|---|---|
| "Weighing scale" | "Demo scale · connect the real one over USB" / "Connected over USB · weight comes in by itself" / "Off · weights are typed by hand" | green when on, red when off | "Connect USB scale" or "Disconnect"; "Turn off · type weights" or "Turn on" | L546–547 |
| "Bill printer" | "80 mm thermal · USB · paper OK" (static) | green | "Print test bill" | L548 |
| "WhatsApp bills" | "Sent from +91 98200 12345 (Veggie Point)" (static) | green | "Send test message" | L549 |

## Actions
| Element | Behaviour | Source |
|---|---|---|
| Scale chip / printer chip | Toggle popover | T38–39, L544 |
| Click outside | Close | T236 |
| "Connect USB scale" | Web Serial port picker; on success: scale on, kind USB, popover closes, toast "Scale connected over USB", chime, live readings begin; on failure: toast "Scale not connected"; unsupported browser: toast "This browser can’t open USB scales. Use Chrome or Edge on the counter PC." | L379–389 |
| "Disconnect" | Close reader and port; kind demo; toast "Using the demo scale" | L390 |
| "Turn off · type weights" / "Turn on" | Toggle `sc.on`; scale chip turns red "Scale off" / green | L547 |
| "Print test bill" | Popover closes; printer chip "Printing" 1.2 s; toast "Test bill printed" | L548 |
| "Send test message" | Popover closes; toast "Test message sent to +91 98200 12345" | L549 |

## Inputs / Filters / Search
None (the browser's serial-port chooser is outside the design).

## States
| State | Behaviour |
|---|---|
| Scale demo (default) | "Scale ready" chip; demo status line |
| Scale USB | "Scale · USB" chip |
| Scale off | "Scale off" chip (red); weighed items open on "Type weight" |
| Printer printing | Printer chip "Printing" |
| Errors | Toasts only (see Actions) |
| Loading | Not shown in design (port picker is the browser's) |

## Validation
Browser capability check for Web Serial only **[Confirmed]** L380.

## Business Rules
- Serial settings: 9600 baud; parse number + optional "kg"/"g"; stable on "ST" token or 3 consistent readings (< 0.002 kg) **[Confirmed]** L382–387. Details in [../integrations.md](../integrations.md#1-weighing-scale).
- Scale on/off, USB/demo and tare are kept in screen state and reset on reload **[Confirmed]** L252.
- Printer and WhatsApp rows are static texts in the prototype; they do not reflect the Terminal's `device` field (e.g. Counter 2 "58 mm Bluetooth printer") **[Confirmed]** L548, S112.
- Test print and test message are simulated **[Confirmed]**.

## Dependencies
- Browser Web Serial API; POS scale state used by [weight-entry.md](weight-entry.md) and the scale chip on [billing.md](billing.md).
- Related: [../integrations.md](../integrations.md), [../workflows.md](../workflows.md#w12--set-up-the-weighing-scale).
