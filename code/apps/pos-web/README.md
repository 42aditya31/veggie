# POS frontend: the counter app

For whoever runs, tests or extends the counter website (and their Claude). Status: 6 December 2026.

`pos-web` is the single-screen app the cashier uses at the counter: pair the counter, sign in with a PIN, bill (tiles, weights, customer mobile), take Cash / UPI / Cash + UPI, print the bill, and find, reprint or edit a bill. It is an installable PWA for Chrome or Edge on the counter PC.

The rules it follows are in [spec 05](../../../docs/SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md); labels and messages come from [docs/pos](../../../docs/pos). The backend is [pos-api](../pos-api/README.md); every call goes through `@vp/pos-contracts`.

More detail:

- [API integration](docs/api-integration.md): which endpoint each screen calls, retries, errors and live updates.
- [Hardware](docs/hardware.md): the weighing scale and the bill printer, and what a counter PC needs.
- [Offline behaviour](docs/offline.md): what happens when the network or the backend goes away.

## What is built

| Area                       | Screens and behaviour                                                                                                                    | Status                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Start-up                   | Boot, pairing (code from the back office), cashier sign-in with PIN, sign out, lock and forced sign-out, update prompt                   | Built, checked against pos-api                                                                  |
| Billing                    | Product tiles with live price and stock, search (F2), weight entry (scale or typed: kg, g, amount), customer mobile (F4), the bill panel | Built, checked against pos-api                                                                  |
| Payment                    | Cash with change, UPI, Cash + UPI; one `txn` per sale reused on every retry; a lost answer is looked up before the next payment          | Built, checked against pos-api (including a backend outage mid-sale)                            |
| Sale complete and printing | "₹248 received" from the server's bill; the receipt prints from the same bill; Print again marks it DUPLICATE                            | Built, checked against pos-api                                                                  |
| Bill history (F6)          | Scope and search, reprint, return / refund / collect / void, manager or owner PIN when needed, conflict handling                         | Built, checked against pos-api                                                                  |
| Counter devices            | Scale and printer chips in the top bar; the devices popover (connect or turn off the scale, print a test bill, sounds on or off)         | Built, checked in Chrome; a real USB scale is not yet tested (see [Hardware](docs/hardware.md)) |

Not in v1: offline billing ([ADR-007](../../../docs/SPEC_TECHNICAL/decisions/README.md)), WhatsApp bills ([ADR-010](../../../docs/SPEC_TECHNICAL/decisions/README.md)), udhaar.

## Prerequisites

- Node 24 (`.nvmrc`) and pnpm 10.34.9 (`corepack enable`).
- Chrome or Edge. Cookies are `Secure` and Web Serial exists only there; Safari may drop the cookies on `http://localhost`.
- For the real backend: PostgreSQL (`pnpm db:up`) and pos-api, as its [README](../pos-api/README.md) explains.

## Install and run

From `code/`:

```bash
pnpm install
cp apps/pos-web/.env.example apps/pos-web/.env    # optional: the defaults work locally
pnpm dev:pos                                      # website on :5174, pos-api on :4002
```

The website calls `/api/pos/v1/…` and Vite passes it to port 4002, so the cookies work.

To use the counter you need a counter, a cashier and a pairing code. The back office has no screen yet to create counters and cashiers (Admin #68–#74), so locally add the counter with SQL, add the cashier with the Admin employees screen ("Create POS login"), and make the pairing code with the Admin API (`createPairingCode`).

### Mock mode (no backend)

```bash
pnpm --filter @vp/pos-web dev:mock
```

MSW serves the contract fixtures for pairing, sign-in, session, catalogue, customer lookup, heartbeat and the event stream. Sales, Bill history and edits have no mock handlers yet, so use the real backend for those.

## Environment variables

Only `VITE_` variables reach the bundle, and none may hold a secret. `src/config/env.ts` checks them at start.

| Variable                 | Default       | Meaning                                                             |
| ------------------------ | ------------- | ------------------------------------------------------------------- |
| `VITE_API_BASE`          | `/api/pos/v1` | Where the API is. Locally Vite proxies it to pos-api.               |
| `VITE_GLITCHTIP_DSN`     | empty         | Error reporting. Empty turns it off.                                |
| `VITE_RELEASE`           | `pos-web@dev` | Release tag for error reports; CI sets it.                          |
| `VITE_API_MOCKS`         | `false`       | `true` = the MSW mock API. Refused in production builds.            |
| `VITE_ENABLE_DEMO_SCALE` | `false`       | `true` = a simulated scale for demos. Refused in production builds. |

## Commands

From `code/`, as `pnpm --filter @vp/pos-web <command>`:

| Command              | What it does                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| `dev` / `dev:mock`   | Vite dev server on port 5174 (real backend / mocks)                                               |
| `test`               | Vitest: unit, component and flow tests with MSW                                                   |
| `typecheck` / `lint` | TypeScript strict and ESLint                                                                      |
| `build`              | Production build into `dist/` (no mocks, no demo scale, no preview printer)                       |
| `build:test`         | Test build into `dist-test/` (fakes allowed), for end-to-end runs                                 |
| `check:bundle`       | First-download budget (250 KB gzip) and a check that no dev fake or WhatsApp code reached `dist/` |
| `preview`            | Serves `dist/` on port 4174                                                                       |

Before calling work done, run from `code/`: `pnpm verify`, `pnpm build`, `pnpm check:bundle` and `pnpm lint:deps`.

## How the code is laid out

- `src/app`: the composition root (start-up, screen host, billing screen, providers). The only place that wires features together.
- `src/features/<name>`: one folder per screen or panel. A feature exposes itself only through its `index.ts`.
- `src/hardware/scale`, `src/hardware/printer`: the device adapters (see [Hardware](docs/hardware.md)).
- `src/shared`: the API client, query keys, decimal parsing, preferences, small UI pieces.

There is no URL router: a Zustand store holds which screen and overlay is showing (spec 05 §B.4). Server data lives only in TanStack Query. The only thing saved in the browser is the per-counter preferences (scale on or off, sounds on or off).

## End-to-end tests

Spec 05 §E.8.4 asks for a Playwright suite against the test build and a demo seed. It is not in the repo yet, for two reasons:

- `@playwright/test` and `@axe-core/playwright` are approved in spec 05 §E.10 but are not in the workspace catalog, which the tech lead changes in a `chore(deps)` PR.
- There is no demo seed to set up shops, counters and cashiers.

Until then each milestone was checked by hand against the real backend in Chrome at 1366 × 768. The results are in `docs/superpowers/plans/2026-12-0*-pos-web-*.md` under "verification".

## Troubleshooting

| Symptom                                    | Cause and fix                                                                                              |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| "Can't reach the server" overlay at start  | pos-api is not running: `curl http://localhost:4002/readyz`                                                |
| Every call answers 401 `DEVICE_NOT_PAIRED` | This browser profile has no device cookie: pair again with a new code                                      |
| Signed in, but cookies vanish              | Use Chrome or Edge, not Safari                                                                             |
| The scale chip says "Scale off"            | The browser has no Web Serial (use Chrome or Edge), or the cashier turned the scale off in Counter devices |
| Printing opens the print dialog            | Chrome was started without `--kiosk-printing` (see [Hardware](docs/hardware.md))                           |
| `pnpm install` stops at argon2 on Windows  | `pnpm install --ignore-scripts`, as the main README explains                                               |
