# POS backend: what is built and how to call it

For whoever builds the POS counter website (and their Claude). Read this before building a screen.

**All 19 endpoints** of the POS contract are built and tested against real PostgreSQL. Status: 4 December 2026.

The code is the truth: `posContracts` in [`@vp/pos-contracts`](../../packages/pos-contracts/src/index.ts) lists every endpoint with its path, schemas, errors and auth. The rules behind each one are in [spec 06](../../../docs/SPEC_TECHNICAL/06_POS_BACKEND_SPEC.md). Sample requests and responses for mocks (MSW): `@vp/pos-contracts/fixtures`; they are checked against the schemas.

## Feature readiness

| Feature                 | Endpoints (`@vp/pos-contracts`)                     | Endpoint status | Database status                                       | Tests                                  | Frontend ready                             |
| ----------------------- | --------------------------------------------------- | --------------- | ----------------------------------------------------- | -------------------------------------- | ------------------------------------------ |
| Pair a counter          | `pairDevice` `getDevice` `heartbeat`                | Built           | `sales.terminal_devices` (migration `…1100`)          | Integration                            | Yes                                        |
| Sign in / out           | `getSessionOptions` `signIn` `getSession` `signOut` | Built           | `sales.terminal_sessions`, `sales.pin_failures`       | Integration + races (CC-4, CC-5)       | Yes                                        |
| My sales today          | `getSessionSummary`                                 | Built           | `sales.bills`, `sales.terminal_sessions`              | Integration                            | Yes                                        |
| Product grid            | `getCatalog` (ETag, 304)                            | Built           | reads Admin's `catalog`, `inventory`                  | Integration                            | Yes                                        |
| Customer lookup         | `lookupCustomers`                                   | Built           | reads/writes `customers.customers`                    | Integration                            | Yes                                        |
| Complete a sale         | `createSale` `getSaleByTxn`                         | Built           | `sales.bills`, `bill_lines`, `bill_payments`          | Integration + races (CC-1, 2, 6, 7, 8) | Yes                                        |
| Bill history and detail | `listBills` `getBill` `reprintBill`                 | Built           | same tables                                           | Integration                            | Yes                                        |
| Edit / refund / void    | `createBillEdit`                                    | Built           | `sales.bill_edits`, `bill_edit_lines`, `credit_notes` | Integration + races (CC-3, CC-9)       | Yes                                        |
| Set customer on a bill  | `setBillCustomer`                                   | Built, dormant  | `sales.bills`                                         | Integration                            | Not in v1 (PB-OQ-7, WhatsApp is postponed) |
| Live updates            | `eventStream` (SSE)                                 | Built           | `platform.app_events`                                 | Integration + unit                     | Yes                                        |
| Version check           | `getMeta`                                           | Built           | none (reads env `MIN_CLIENT_VERSION`, `RELEASE`)      | Integration                            | Yes                                        |
| Background jobs         | offline sweeper, session sweep, two cleanups        | Built           | —                                                     | Integration (CC-10)                    | n/a                                        |

## Run it

From `code/`. First time: copy `apps/pos-api/.env.example` to `.env` and fill `SESSION_PEPPER` (the file says how).

```bash
pnpm install
pnpm db:up
pnpm db:migrate                             # after every pull
pnpm --filter @vp/database seed:required    # after every pull: settings, bill number series
pnpm dev:pos                                # website on :5174 and backend on :4002
```

- The website calls `/api/pos/v1/…`; Vite passes it to port 4002, so cookies work. `curl http://localhost:4002/readyz` says whether the backend is ready.
- On Windows, `pnpm install` may stop at argon2's install script: use `pnpm install --ignore-scripts`, as the [main README](../../../README.md) explains.
- Use Chrome or Edge: the cookies are `Secure`, and Safari may not keep them on `http://localhost`.
- To pair, the Owner makes a pairing code in Admin (`createPairingCode`). Admin has no screen yet to create counters and cashiers (Admin #68–#74), so locally add them with SQL.
- Sample calls: [`requests/pos.http`](requests/pos.http).

## Rules for every call

| What              | Rule                                                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Device            | `pairDevice` sets cookie `vp_pos_device` (400 days, HttpOnly). Every call except pairing and `getMeta` needs it, else 401 `DEVICE_NOT_PAIRED`.                                               |
| Cashier           | `signIn` sets cookie `vp_pos_sid`. `auth: 'session'` endpoints need it; when the session has ended they answer 401 `SESSION_ENDED` with `details.reason`.                                    |
| POST, DELETE      | Header `X-VP-Client: pos-web@<version>`, else 403. Send requests with `credentials: 'same-origin'`.                                                                                          |
| Sale retries      | Make `txn` once per sale (`POS-01-<time>-<4 chars>`) and send the same one on every retry. A repeat answers 200 with `replayed: true` and the original bill.                                 |
| Edit retries      | Header `Idempotency-Key`: one new UUID per edit, the same one on a retry. Body `expectRev` = the bill's `rev`; a stale one answers 409 with the current bill.                                |
| Money, quantities | Whole paise (`…Paise`) and thousandths of a unit (`…Milli`). Format with `@vp/domain`. The server works out totals; `expectedTotalPaise` only checks yours agrees.                           |
| Errors            | `{ error: { code, message, details?, requestId } }`. Show `message` as is: it is the product copy.                                                                                           |
| Live updates      | `GET /events/stream` with the device cookie. Send `Last-Event-ID` on reconnect; on `resync.required` reload the catalogue and session. `session.ended` goes only to the counter it is about. |

The server never sends cost, margin or PIN fields to a counter, in responses or in events.

## Decisions the code follows

Defaults from spec 06 that are still open questions. Each is one place in the code, so a change is small.

| Id      | Default built                                                                         |
| ------- | ------------------------------------------------------------------------------------- |
| PB-OQ-1 | Pairing a counter again unpairs its earlier browser.                                  |
| PB-OQ-2 | A browser signs in only on its own counter; others show read-only.                    |
| PB-OQ-3 | A counter assigned to another cashier refuses sign-in (`TERMINAL_ASSIGNED_TO_OTHER`). |
| PB-OQ-4 | "My sales" counts today's business date only.                                         |
| PB-OQ-5 | Bill history has no date window; it pages.                                            |
| PB-OQ-6 | A ₹0 bill is refused (`BILL_TOTAL_ZERO`).                                             |
| PB-OQ-8 | Wrong approval PINs: 5 per counter in 10 min locks for 5 min.                         |
| PB-OQ-9 | Edits adjust stock by the product's current "track stock" setting.                    |
| OD-07   | No udhaar at the counter: credit settlement answers `SETTLEMENT_MODE_NOT_ALLOWED`.    |
| OD-08   | Resetting a cashier's PIN does not end their session.                                 |
| OD-42   | After an edit the receipt shows REVISED / VOIDED and the credit note number.          |

## Known limitations

- `/readyz` checks the database and the event listener, not migrations: the `vp_pos_app` role cannot read `platform.applied_migrations`. Run `pnpm db:migrate` after every pull.
- `jobs/scheduler.ts` is the same as Admin's and is tested there, not here.
- WhatsApp receipts are postponed; nothing for them is built.

## Tests

```bash
pnpm --filter @vp/pos-api test        # unit + integration; needs `pnpm db:up`
```

Integration tests make a scratch database `vp_pos_api_test`, migrate it, run as `vp_pos_app` (the real grants) and drop it after. They include the race tests CC-1 to CC-10 from spec 06 §F.6 and a test that produces every D.3 error code with its exact message. Unit tests cover the sale builder, the edit maths and the smaller rules. Most tests use a fast fake PIN checker; one file uses real Argon2 hashes, and one runs real requests through the app's own logger and checks no PIN, token, pairing code or mobile number reaches the log. Coverage: 92 % of lines; money, stock and session code at 90 % or more.
