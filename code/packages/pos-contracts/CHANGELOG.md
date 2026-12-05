# @vp/pos-contracts changelog

Each contract change adds one line here: the date, whether it is additive or breaking, the endpoint, and a PR link (13 §10).

## Unreleased

- Bootstrap: empty registry (`posContracts`) and `POS_API_PREFIX`.
- 2026-12-04 · additive · Device (06 §C.1, §B.9 #1–#3): `pairDevice` `POST /device/pairing`, `getDevice` `GET /device`, `heartbeat` `POST /device/heartbeat`; `PairingCode` (normalised: case and dash ignored). PR: #2.
- 2026-12-04 · additive · Session (06 §C.2–C.4, §C.12 #4–#8): `getSessionOptions` `GET /session/options`, `signIn` `POST /session`, `getSession` `GET /session`, `signOut` `DELETE /session`, `getSessionSummary` `GET /session/summary`; `CashierRole`; ended sessions report a `SessionEndedReason` from `@vp/api-core`. PR: #2.
- 2026-12-04 · additive · Catalogue and customers (06 §C.5, §C.6 #9, #10): `getCatalog` `GET /catalog` (weak ETag, 304; no cost, margin or MRP), `lookupCustomers` `GET /customers/lookup?digits=`; `UNITS`, `WEIGHED_UNITS`, `ENTRY_MODES`. PR: #2.
- 2026-12-04 · additive · Sales (06 §C.7 #11, #19): `createSale` `POST /sales` (replay by body `txn`, 200 with `replayed: true`), `getSaleByTxn` `GET /sales/{txn}`; `Txn`, `SaleLine`, `SalePayment` (cash, UPI, split), `SaleResponse`. PR: #2.
- 2026-12-04 · additive · Bills (06 §C.8–C.10 #12–#15): `listBills` `GET /bills` (scopes, search, keyset cursor), `getBill` `GET /bills/{billNo}`, `setBillCustomer` `POST /bills/{billNo}/customer` (dormant in v1, PB-OQ-7), `reprintBill` `POST /bills/{billNo}/reprints` (both `idempotency: 'header'`); `BillDetail`, `BillListQuery`, `BillListResponse`. PR: #2.
- 2026-12-04 · additive · Edits (06 §C.11 #16): `createBillEdit` `POST /bills/{billNo}/edits` (`Idempotency-Key` plus `expectRev`); `EDIT_REASONS`, `CreateBillEditRequest`, `BillEditResponse` (`receiptMark` REVISED / VOIDED, OD-42). PR: #2.
- 2026-12-04 · additive · Live events and meta (06 §B.10, §C.14 #17, #18): `eventStream` `GET /events/stream` (`text/event-stream`, device auth, `?lastEventId=`), `getMeta` `GET /meta`. PR: #2.
- 2026-12-04 · additive · Example data for all 19 endpoints at `@vp/pos-contracts/fixtures`, checked against the schemas by `fixtures.test.ts`. PR: #2.
