# POS frontend: how it talks to pos-api

Every call goes through one function, `request(descriptor, input)` in [`src/shared/api/client.ts`](../src/shared/api/client.ts), with a descriptor from [`@vp/pos-contracts`](../../../packages/pos-contracts/src/index.ts). No component calls `fetch` itself. The backend's side of each endpoint is in the [pos-api README](../../pos-api/README.md) and spec 06.

## Every request

| What         | Rule                                                                                                                                                                                                     |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base URL     | The contract path with its `/api/pos/v1` prefix replaced by `VITE_API_BASE`                                                                                                                              |
| Cookies      | `credentials: 'same-origin'`. The device cookie (`vp_pos_device`) comes from pairing; the cashier cookie (`vp_pos_sid`) comes from sign-in. The app never reads either.                                  |
| Headers      | `X-VP-Client: pos-web@<version>` and a new `X-Request-Id` on every call                                                                                                                                  |
| Timeouts     | 8 s for reads, 10 s for commands, 15 s for `POST /sales`                                                                                                                                                 |
| Request body | Checked against the contract's schema outside production builds                                                                                                                                          |
| Response     | Always parsed with the contract's schema (Zod). A response that does not match is an error, never used.                                                                                                  |
| Errors       | The server's envelope `{ error: { code, message, details?, requestId } }` becomes an `ApiError`. The `message` is shown as is, because it is the product copy. No answer becomes `NETWORK` or `TIMEOUT`. |

## Which screen calls what

| Endpoint (`@vp/pos-contracts`)    | Called from                                                   | Notes                                                                                      |
| --------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `getMeta`                         | `app/boot.ts`, the connectivity probe                         | Start-up and "is the server back?". `minClientVersion` drives the update prompt.           |
| `pairDevice`                      | `features/pairing`                                            | Sets the device cookie                                                                     |
| `getDevice`                       | `app/boot.ts`, `shared/api/queries.ts` (`ensureDeviceConfig`) | Shop header, paper width, terminal. Loaded right after pairing and always before printing. |
| `heartbeat`                       | `features/shell/heartbeat`                                    | Every 20 s while signed in. Also tells the counter a newer version exists.                 |
| `getSessionOptions`, `signIn`     | `features/sign-in`                                            | Cashier cards, then the PIN                                                                |
| `getSession`, `getSessionSummary` | `app/boot.ts`, `shared/api/queries.ts`                        | Who is signed in; "My sales today" and the next-bill preview                               |
| `signOut`                         | `features/cashier-menu`                                       |                                                                                            |
| `getCatalog`                      | `features/catalog/api/use-catalog.ts`                         | Sends `If-None-Match` when it has a cached copy; a 304 keeps the same data                 |
| `lookupCustomers`                 | `features/customer`                                           | From 4 digits, debounced 150 ms                                                            |
| `createSale`                      | `features/payment/api/complete-sale.ts`                       | See "Sales" below                                                                          |
| `getSaleByTxn`                    | `features/payment/api/complete-sale.ts`                       | Finds out whether a sale with a lost answer was saved                                      |
| `listBills`, `getBill`            | `features/bill-history`, `features/sale-complete`             | 50 bills a page; the search is debounced 250 ms                                            |
| `reprintBill`                     | `shared/api/reprint.ts`                                       | Used by sale complete and Bill history                                                     |
| `createBillEdit`                  | `features/bill-history/api/save-edit.ts`                      | Return, refund, collect, void                                                              |
| `eventStream`                     | `features/shell/sse`, started from `app/runtime.ts`           | Live updates, see below                                                                    |
| `setBillCustomer`                 | not used                                                      | Dormant in v1 (PB-OQ-7)                                                                    |

## Server data and the cache

Server data lives only in TanStack Query, under the keys in [`src/shared/api/query-keys.ts`](../src/shared/api/query-keys.ts). Zustand stores hold UI state (screen, overlays, cart, payment progress), never a copy of server data. After a sale or an edit the app writes the server's bill into the cache and invalidates the bill lists, the session summary and the catalogue.

Reads retry twice on `NETWORK`, `TIMEOUT`, `BUSY_RETRY` or a 5xx (after 0.5 s, then 1.5 s). Commands retry only where they are safe to repeat, as below.

## Sales: one `txn`, never two bills

1. When the payment panel opens, the app first checks whether an earlier sale lost its answer. If so it calls `GET /sales/{txn}`: a bill means it was saved (show sale complete); 404 means it was not.
2. Then it makes one `txn` (`POS-01-<time>-<4 chars>`) for this cart.
3. "Complete" sends `POST /sales` with that `txn`, up to 3 times (at once, after 1 s, after 2 s). A repeat answers 200 with `replayed: true` and the original bill.
4. If no answer comes at all, the sale is marked unknown and step 1 resolves it before any new payment.

Checked against the real backend: with pos-api stopped mid-sale, 4 attempts used 1 `txn` and produced exactly one bill.

## Edits and reprints

`createBillEdit` and `reprintBill` send an `Idempotency-Key`: a new UUID for each press, the same one on that press's automatic retries. An edit also sends `expectRev`; a stale one answers 409, and the app shows "This bill changed on another counter. Showing the latest." with the current bill.

## Authentication errors

[`src/shared/api/auth-router.ts`](../src/shared/api/auth-router.ts) sees every error before the caller does:

| Code                | What the counter does                                                                                                              |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `DEVICE_NOT_PAIRED` | Clears the cache and goes to pairing                                                                                               |
| `SESSION_ENDED`     | Back to sign-in with the server's reason (locked, signed out from the back office, signed in elsewhere). The cart stays in memory. |
| `UNAUTHENTICATED`   | Back to sign-in                                                                                                                    |

## Live updates (SSE)

`GET /events/stream` is read with `fetch` (so the `X-VP-Client` header can be sent), with `Last-Event-ID` on reconnect. Each event invalidates the matching queries:

| Event                              | Effect                                                                                  |
| ---------------------------------- | --------------------------------------------------------------------------------------- |
| `product.updated`, `stock.changed` | Catalogue refetch; a changed price flashes on its tile, cart lines keep their price     |
| `bill.completed`                   | Bill lists and the session summary                                                      |
| `bill.edited`, `bill.customer_set` | Bill lists and that bill (an edit also refreshes the summary)                           |
| `cashier.updated`                  | Sign-in cards and the current session (approver names)                                  |
| `terminal.updated`                 | Sign-in cards, the current session and the device config (paper width)                  |
| `terminal_session.changed`         | Sign-in cards                                                                           |
| `settings.updated`                 | The current session and the device config (shop header, UPI ID)                         |
| `customer.updated`                 | Customer lookups                                                                        |
| `session.ended`                    | Forced sign-out with the server's message, only when it is about this browser's session |

A stream that reconnects without a point to resume from refreshes every query.

## Not built on the frontend side

- A 504 from a proxy can mean a sale was saved. The app treats it as a definite failure today and keeps the panel open with the same `txn`, so pressing Enter again is still safe. Whether 502–504 should count as "unknown" is a question for the POS backend lead.
