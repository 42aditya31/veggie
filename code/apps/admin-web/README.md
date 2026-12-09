# Admin frontend: the back office

For whoever runs, tests or extends the back-office website (and their Claude). Status: 9 December 2026.

`admin-web` is the website the Owner and the Manager use away from the counter: prices and stock, products, customers and udhaar, invoices, payments and day close, reports, employees and salary, expenses, counters and cashiers, staff and settings. It runs in a desktop browser, at 1280 px and wider.

The rules it follows are in [spec 03](../../../docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md). Labels and messages come from [docs/admin](../../../docs/admin). The backend is [admin-api](../admin-api/README.md), whose README also lists what the Manager must not see. Every call goes through `@vp/admin-contracts`.

## What is built

Every page in the sidebar is built and was checked against admin-api in Chrome at 1440 × 900, as the Owner and as the Manager.

| Page (spec 03)              | Screens and behaviour                                                                                                                           |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Login and shell (C.4)       | Mobile + PIN sign-in, the sidebar, the top bar with search and notifications, session expiry, live updates over the event stream                |
| Dashboard (C.5)             | Greeting and KPIs, Needs attention, sales by hour, payment split, cash and money flow, quick actions                                            |
| Prices & stock (C.6)        | Today's cost grid with drafts, review and save                                                                                                  |
| Products (C.7)              | Catalogue as a table or cards, add and edit, margins                                                                                            |
| Stock & wastage (C.8)       | Stock overview, add stock, wastage, mismatches                                                                                                  |
| Customers (C.9)             | Directory with udhaar balances, the customer drawer, record a payment                                                                           |
| Invoices (C.10)             | Bills list with filters, the receipt preview, print, the edit log                                                                               |
| Payments & day close (C.11) | Today's payments, the UPI card, day close with differences and reasons, approve and reopen                                                      |
| Reports (C.12)              | Reports hub, Daily sales, Payment modes, Wastage                                                                                                |
| Employees & salary (C.13)   | Employees, add and edit, pay salary and advances, create a POS login                                                                            |
| Expenses & advances (C.14)  | Overview, expenses with bill photos, advances                                                                                                   |
| Cashiers & POS (C.15)       | Live counters, add and edit a counter, pair a device, lock / sign out / unpair / disable, cashiers (create, reset PIN, assign), billing history |
| Staff & roles (C.16)        | Staff cards with presence, a manager's Reset PIN and Deactivate login, create a manager login                                                   |
| Settings (C.17)             | Shop profile, GST, invoice series, UPI, counter rules, approval PIN, first-time setup                                                           |

What the Manager may see comes from the server: the page reads `me.permissions`, and admin-api leaves out what the Manager may not have. Values the Manager may not see show a lock ("Hidden" to a screen reader); wastage at cost is never sent to the Manager (AB-OQ-12).

Not in v1: a phone layout (AF-OQ-1), WhatsApp ([ADR-010](../../../docs/SPEC_TECHNICAL/decisions/README.md)), the dashboard number count-up.

## Prerequisites

- Node 24 (`.nvmrc`) and pnpm 10.34.9 (`corepack enable`).
- Chrome or Edge. Cookies are `Secure`; Safari may drop them on `http://localhost`.
- For the real backend: PostgreSQL (`pnpm db:up`) and admin-api, as its [README](../admin-api/README.md) explains, including `create-owner` for the first login.

## Install and run

From `code/`:

```bash
pnpm install
cp apps/admin-web/.env.example apps/admin-web/.env    # optional: the defaults work locally
pnpm dev:admin                                        # website on :5173, admin-api on :4001
```

The website calls `/api/admin/v1/…` and Vite passes it to port 4001, so the cookies work.

### Mock mode (no backend)

```bash
pnpm --filter @vp/admin-web dev:mock
```

MSW serves the contract fixtures for every page (`src/mocks/handlers/`). Use it for layout and copy work; check behaviour against the real backend.

## Environment variables

Only `VITE_` variables reach the bundle, and none may hold a secret. `src/config/env.ts` checks them at start.

| Variable             | Default         | Meaning                                                  |
| -------------------- | --------------- | -------------------------------------------------------- |
| `VITE_API_BASE`      | `/api/admin/v1` | Where the API is. Locally Vite proxies it to admin-api.  |
| `VITE_GLITCHTIP_DSN` | empty           | Error reporting. Empty turns it off.                     |
| `VITE_RELEASE`       | `admin-web@dev` | Release tag for error reports; CI sets it.               |
| `VITE_API_MOCKS`     | `false`         | `true` = the MSW mock API. Refused in production builds. |

## Commands

From `code/`, as `pnpm --filter @vp/admin-web <command>`:

| Command              | What it does                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `dev` / `dev:mock`   | Vite dev server on port 5173 (real backend / mocks)                                           |
| `test`               | Vitest: unit, component and page tests with MSW                                               |
| `typecheck` / `lint` | TypeScript strict and ESLint                                                                  |
| `build`              | Production build into `dist/` (no mocks)                                                      |
| `check:bundle`       | First-download budget (200 KB gzip) and a check that no WhatsApp or mock code reached `dist/` |
| `preview`            | Serves `dist/` on port 4173                                                                   |

Before calling work done, run from `code/`: `pnpm verify`, `pnpm --filter @vp/admin-web build`, `pnpm --filter @vp/admin-web check:bundle` and `pnpm lint:deps`.

## How the code is laid out

- `src/app`: the router (`routes.tsx`, one lazy page per sidebar item), the session guard and the error boundary.
- `src/features/<name>`: one folder per page, with `model/` (pure view logic, tested first), `api/` (TanStack Query keys, queries and mutations), `components/` and `routes/`. A feature exposes itself to the others only through its `index.ts`; `pnpm lint:deps` enforces this.
- `src/shared`: the API client (`apiRequest`, idempotency keys, retries), the event stream and the query keys each event refreshes, and the UI kit (`Button`, `Modal`, `DataTable`, `LockedValue`, charts, toasts).
- `src/mocks`: the MSW handlers for tests and mock mode.

Server data lives only in TanStack Query. Styles are CSS Modules using `@vp/ui-tokens` variables only (no hex values); class names are camelCase, and the shared keyframes are referenced with `global(vpX)` (a test checks this).

## End-to-end tests

Spec 03 asks for a Playwright suite (Owner and Manager projects) with axe. It is not in the repo yet:

- `@playwright/test` and `@axe-core/playwright` are approved in spec 03 but are not in the workspace catalog, which the tech lead changes in a `chore(deps)` PR.
- There is no demo seed to set up a shop, counters, cashiers and bills.

Until then each page was checked by hand against the real backend in Chrome at 1440 × 900, for both roles, with axe. The results are in `docs/superpowers/plans/2026-12-0*-admin-web-*.md` under "Verification".

## Troubleshooting

| Symptom                                            | Cause and fix                                                                                                               |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| "No connection. Check the internet and try again." | admin-api is not running: `curl http://localhost:4001/readyz`                                                               |
| Signed in, but cookies vanish                      | Use Chrome or Edge, not Safari                                                                                              |
| Live updates stop after many quick page reloads    | The event stream allows 10 connections a minute per user (04 §E.8); the page retries with backoff and catches up on its own |
| `pnpm install` stops at argon2 on Windows          | `pnpm install --ignore-scripts`, as the main README explains                                                                |
