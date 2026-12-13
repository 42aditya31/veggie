# Admin backend: what is built and how to call it

For whoever builds the Admin website (and their Claude). Read this before building a screen.

**94 of 94 endpoints** are built and tested: all of them. Status: 13 December 2026 (product photos `uploadProductPhoto` and `getProductPhoto` added on a local branch, spec 16; owner PIN reset with the setup key `recoverOwnerPin`, spec 17).

**Readiness** (the states of the completion plan): the 60 endpoints in `main` are **READY FOR FRONTEND**. The last 31 are **INTEGRATION TESTED**: their contracts are in review in PR #14 and the code in PR #15. They become READY FOR FRONTEND when both are merged; until then build against the contracts and fixtures of PR #14.

| Task                 | Endpoints (spec 04 #) | State              |
| -------------------- | --------------------- | ------------------ |
| Cashiers & POS       | #68–#74, #76–#80      | INTEGRATION TESTED |
| Invoices             | #31–#33               | INTEGRATION TESTED |
| Payments & day close | #34–#37               | INTEGRATION TESTED |
| Customers            | #26–#29               | INTEGRATION TESTED |
| Dashboard            | #4, #6–#8             | INTEGRATION TESTED |
| Reports              | #39–#41               | INTEGRATION TESTED |
| Staff cards          | #82                   | INTEGRATION TESTED |

The code is the truth: `adminContracts` in [`@vp/admin-contracts`](../../packages/admin-contracts/src/index.ts) lists every built endpoint with its path, schemas, errors and permission. The rules behind each one are in [spec 04](../../../docs/SPEC_TECHNICAL/04_ADMIN_BACKEND_SPEC.md); look for "**As built**" for decisions made while building.

## Which screens can be built now

| Screen               | Built: use these from `@vp/admin-contracts`                                                                                                                                                                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in, shell       | `login` `logout` `me` `recoverOwnerPin`                                                                                                                                                                                                                                                                                                                 |
| Bell, live updates   | `listActivity` `streamEvents`                                                                                                                                                                                                                                                                                                                           |
| Dashboard            | `getDashboardSummary` `getDashboardAttention` `getTopProducts` `getSalesByHour` `getMoneyFlow`                                                                                                                                                                                                                                                          |
| Prices & stock       | `listPrices` `previewDailyCosts` `saveDailyCosts` `setAvailability`                                                                                                                                                                                                                                                                                     |
| Products             | `listCategories` `listProducts` `getProduct` `createProduct` `updateProduct` `archiveProduct` `updateMargins` `uploadProductPhoto` `getProductPhoto`                                                                                                                                                                                                    |
| Stock & wastage      | `getStockOverview` `receiveStock` `recordWastage` `listWastage` `listMismatches` `countStock`                                                                                                                                                                                                                                                           |
| Customers            | `listCustomers` `getCustomer` `getCustomerLedger` `listCustomerBills` `receiveUdhaarPayment`                                                                                                                                                                                                                                                            |
| Invoices             | `listBills` `getBill` `reprintBill`                                                                                                                                                                                                                                                                                                                     |
| Payments & day close | `getPaymentsSummary` `listUpiReceipts` `getDayClose` `approveDayClose` `reopenDayClose`                                                                                                                                                                                                                                                                 |
| Reports              | `getDailySalesReport` `getPaymentModesReport` `getWastageReport`                                                                                                                                                                                                                                                                                        |
| Employees & salary   | `listEmployees` `getEmployee` `addEmployee` `updateEmployee` `payEmployee` `setAdvanceEmi` `listPayPeriods` `openPayPeriod`                                                                                                                                                                                                                             |
| Expenses & advances  | `getExpensesOverview` `listExpenses` `getExpense` `createExpense` `updateExpense` `markExpensePaid` `deleteExpense` `findExpenseDuplicate` `exportExpensesCsv` `uploadExpensePhoto` `getExpensePhoto` `listExpenseCategories` `getExpenseBudgets` `updateExpenseBudgets` `payAdvance` `listAdvances` `listRunningAdvances` `listAdvanceEmployeeOptions` |
| Cashiers & POS       | `listTerminals` `createTerminal` `updateTerminal` `assignTerminalCashier` `lockTerminal` `unlockTerminal` `signOutTerminal` `createPairingCode` `unpairTerminal` `listCashiers` `createCashier` `enableCashier` `disableCashier` `resetCashierPin`                                                                                                      |
| Staff & roles        | `getStaffOverview` `getPermissionMatrix` `createManagerLogin` `resetManagerPin` `deactivateManager`                                                                                                                                                                                                                                                     |
| Settings             | `getSettings` `updateSettings` `changeOwnerApprovalPin`                                                                                                                                                                                                                                                                                                 |

Sample requests and responses for mocks (MSW): `@vp/admin-contracts/fixtures`. They are checked against the schemas.

## Run it

From `code/`. First time: copy the `.env.example` files as in the [main README](../../../README.md#first-time-setup).

```bash
pnpm install
pnpm db:up
pnpm db:migrate                             # after every pull: the server refuses to start without it
pnpm --filter @vp/database seed:required    # after every pull: categories, budgets, first pay month
pnpm --filter @vp/admin-api cli create-owner --name "Your Name" --mobile 98xxxxxxxx   # once
pnpm dev:admin                              # website on :5173 and backend on :4001
```

- The website calls `/api/admin/v1/…`; Vite passes it on to port 4001, so cookies work. `curl http://localhost:4001/readyz` says whether the backend is ready.
- Use Chrome or Edge. The session cookie is `Secure`, and Safari may not keep it on `http://localhost`.
- There is no demo data yet: lists start empty. Add some with [Postman](postman/README.md) or `requests/*.http`.
- `PUBLIC_ORIGIN` in `.env` must be the website's address (`http://localhost:5173`), or every save answers 403.

## Rules for every call

| What                                    | Rule                                                                                                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in                                 | A cookie the browser keeps (12 hours idle, 7 days at most). Send requests with `credentials: 'same-origin'`. No tokens in the page.                           |
| POST, PUT, PATCH, DELETE                | Header `X-VP-Client: admin-web@<version>`, else 403.                                                                                                          |
| `idempotency: 'header'` in the contract | Header `Idempotency-Key`: one new UUID v4 per user action, the same one on a retry. The same key with other details answers 409.                              |
| `ifMatch: true` in the contract         | Header `If-Match: "<version>"`, with the `version` you last read. Old version: 412 with the current data in `details.current`.                                |
| Money, quantities                       | Whole paise (`…Paise`) and thousandths of a unit (`…Milli`: 1.25 kg = 1250). Format with `@vp/domain`; never calculate totals in the page.                    |
| Dates                                   | `YYYY-MM-DD` for shop days (India time), ISO UTC for moments (`…At`), `YYYY-MM-01` for pay months.                                                            |
| Long lists                              | `listExpenses`, `listAdvances`, `listWastage`, `listActivity`, `listBills` give `nextCursor`; send it back as `cursor`. It is opaque. Other lists come whole. |
| Errors                                  | `ErrorEnvelope` from `@vp/api-core`. Show `error.message` as it is: it is the product copy. Form errors are in `error.details.fieldErrors`, by field.         |

| Status  | Means                                                    |
| ------- | -------------------------------------------------------- |
| 400     | A field is wrong (`details.fieldErrors`)                 |
| 401     | Signed out, or wrong mobile/PIN on `login`               |
| 403     | Not allowed for this role, or a header is missing        |
| 404     | Not there                                                |
| 409     | A clash: already exists, already done, or a repeated key |
| 412     | Someone else changed it (`details.current`)              |
| 413/415 | The photo is over 5 MB / is not a JPG or PNG             |
| 422     | A business rule says no                                  |
| 423     | Sign-in is locked until `details.until`                  |
| 429     | Too many requests; wait for `Retry-After`                |
| 503     | Someone else is saving this; try again                   |

## What the Manager gets

`me` returns the user's `permissions`. Use them only to hide buttons; the server decides. The role rules are in [`permissions.ts`](src/shared/permissions.ts), and [`rbac-matrix.test.ts`](test/integration/rbac-matrix.test.ts) lists every endpoint as "anyone", "signed in" or "owner only".

- **Hidden fields are missing, not null.** Show "₹ ••••" or a lock when the key is not there. The exact list is in [`field-omission.test.ts`](test/integration/field-omission.test.ts): product cost, margin and earnings; stock value and wastage cost (also in the wastage report and the Dashboard strip); the Dashboard's estimated gross profit and salary still to pay; every salary, advance and payment amount on the Employees endpoints; the salary in `listAdvanceEmployeeOptions`.
- **Text is hidden too.** Payment notes and `staff` lines of the bell come as "Salary ₹ •••• paid · Pooja". Show them as they are.
- **Expenses show amounts to the Manager**, salary rows included. That is by design.
- The same endpoint can differ by input: `payEmployee` lets the Manager pay an advance but not a salary or bonus; `updateProduct` lets them change details and stock but not cost or margin (403).

## Live updates

`streamEvents` (`GET /events/stream`) sends server-sent events. Read it with `fetch`, not `EventSource` (03 §B.10.6).

- Each message is an `SseEnvelope` (`@vp/api-core`). Treat it as a hint: refetch the lists it touches (03 §B.8.4) and ignore types you don't know.
- The backend sends today: `settings.updated` `staff.changed` `expense.changed` `product.updated` `stock.changed` `customer.updated` `day_close.changed` `cashier.updated` `terminal.updated`, and `resync.required` (refetch everything).
- After a drop, reconnect with `Last-Event-ID`. A `: ping` comes every 15 seconds; none for a while means the connection is dead. Up to 5 open streams per user.

## Good to know

- **Opening a pay month** (`openPayPeriod`): send the `month` the screen shows (`YYYY-MM-01`). A second click then answers 409 instead of opening the month after.
- **Changing a product's unit** is refused (422 `PRODUCT_HAS_STOCK`) while its counted stock isn't 0.
- **Saving without a change** (product, employee, expense, settings, budgets) succeeds and writes nothing: same version, no event.
- **PINs and pairing codes appear once**, in the answer that makes them: `addEmployee` (with a POS login), `createCashier`, `enableCashier`, `createManagerLogin`, `resetManagerPin`, `resetCashierPin`, `createPairingCode` (15 minutes). Show them then; there is no way to read them again.
- **Bills:** read only; amounts are the POS's stored values, never added up again. `listBills.summary` covers the whole filter, not the page. Net per mode can be below 0 after a refund in another mode. `include=edits` adds each bill's edit history; `getBill` always has it. A search of 3 or more digits also matches the customer's mobile. `reprintBill` records the reprint (`reprintCount`): print "DUPLICATE" when it is above 0.
- **Dashboard:** `range` is `today`, `last_7_days` or `this_month`. Sales are the billed value of bills not voided; `deltaPct` and `compare` are null when there is nothing to compare ("This month" sales never compare). `getMoneyFlow` always gives at least 7 days; `inRange` marks the days of the chosen range. `getTopProducts` and `getSalesByHour` take `?date=` (today when left out).
- **Customers:** customers are made by the POS; the Admin only reads them and takes udhaar payments. A search with 3 or more digits looks in the mobile (its last 10 digits), anything else in the name. `filter=udhaar` is the "Udhaar" tag, not "owes money". `summary` counts every customer, whatever the filter. The ledger comes oldest first (at most the newest 1,000 rows); `runningBalancePaise` covers the whole history.
- **Reports:** send `from` and `to` (business dates, both included, at most 92 days, `to` not after today). Every day comes back, with zeros. The Manager gets the wastage report without any cost (`costPaise`, `pctOfSales`).
- **Staff cards** (`getStaffOverview`, owner only): `backOffice[].lastSeenAt` is the last use of a session not signed out; `counter` lists active cashiers, with `billing` while they are signed in on a counter.
- **Day close:** `getDayClose` gives `expected.expectedExcludingFloatPaise`; add the typed float for the live preview. `approveDayClose` works expected, counted and the difference out again on the server and needs an `Idempotency-Key`; a difference without `differenceReason` answers 422 `DAY_CLOSE_REASON_REQUIRED`, a closed day 409 `DAY_ALREADY_CLOSED`. A closed day's figures are frozen: later sales show only in `expected`. After the owner reopens it, the day is closed again with the same call. `getPaymentsSummary` and `listUpiReceipts` take `?date=` (today when left out); `listUpiReceipts.summary` covers every UPI receipt of the day, the list at most 1,000.
- **Counters:** `status` is worked out by the server (locked, else offline when no device was seen for 60 s, else billing when a cashier is signed in, else idle); show it as it comes. Assigning a cashier does not sign them in. `signOutTerminal`, clearing the cashier (`cashierCode: null`) and `lockTerminal` end the open session on the POS; `unpairTerminal` stops every paired device. Lock, unlock, enable and disable answer 200 and change nothing when already in that state.
- **Cashiers:** `createCashier` needs a name or an `employeeCode`; leave out `pin` and the server picks one. A PIN another cashier uses (or the owner approval PIN) answers 409 without saying whose. `today` counts bills the cashier made; edits and refunds on those bills count for them whoever made the edit. `enableCashier` gives the cashier a **new PIN** (shown once); an already active cashier comes back without `pin`. `nextTerminalCode` and `nextCashierCode` are previews only.
- **Counts and summaries ignore filters and search** (`listProducts`, `listPrices`, `listEmployees`). `listExpenses.summary` is for the filtered rows.
- **Stock:** `onHandMilli` is `null` when a product's stock is not tracked. `setAvailability` is only for those; tracked ones answer 422.
- **Prices:** the server computes every price. In a batch, `PRICE_ABOVE_MRP` names the product in `details.productId` and nothing is saved.
- **Expenses:** salary and advance rows have `version: null` and are read-only. A likely duplicate answers 409 with `details.duplicateOf`. A budget of 0 means no budget.
- **Photos:** send the file as multipart field `photo` to `uploadExpensePhoto`, then put its `fileId` in the expense as `photoFileId`.
- **Product photos (spec 16):** crop in the browser, then send two JPEGs to `uploadProductPhoto`: field `photo` (1 024 px square) and `thumb` (256 px). Put the returned `{ fileId, thumbFileId }` in the product's `photos` list (main first, at most 3) on `createProduct` / `updateProduct`; the list replaces the old one. Show them with `getProductPhoto` (any signed-in user; cached for a year, since a file never changes).
- **Owner PIN reset with the setup key (spec 17 §2):** the public `recoverOwnerPin` takes `{ newPin, confirmPin, setupKey }` and answers 204; then send the owner to sign in. A wrong key is a 400 on the `setupKey` field. A 403 has `details.reason`: `recovery_off`, `key_used`, `key_switched_off` or `no_owner`; show its message. 3 tries an hour per address (429).
- **Platform key (spec 17 §3):** in production nginx adds `X-VP-Platform-Key` to every API request, and the API refuses any request without it (403). The website does nothing for it. Locally `PLATFORM_KEYS` is empty and the check is off.
- **Category icons and colours are temporary**, until the design's own values arrive. Use what the API sends (`icon` is a name, `color` a hex value) and fall back as 03 says. Nothing to change in the website later.

## Known limitations

- Query plans were checked only against the indexes in the migrations, not on shop-sized data. The customer list sorts without an index on `last_seen_at`; fine for one shop's customers, worth an index if the list grows to many thousands.
- AB-OQ-12: the Manager gets no wastage cost in the wastage report or the Dashboard strip (review F-15). Spec 03 still says these are visible; if the owner decides otherwise, the fields only need to stop being left out.
- Enabling a cashier gives a new PIN (AB-OQ-19): the old one cannot be checked against the others, as PINs are stored hashed.

## Rules for working together

- Don't edit `apps/admin-api` from the website's side. Need another field or endpoint? Ask the backend developer; contracts change first (13 §10), then both sides.
- What changed in the contracts: [CHANGELOG](../../packages/admin-contracts/CHANGELOG.md).
- Product questions answered with a default for now: "AB-OQ" in spec 04.
- Working on the backend itself: [CLAUDE.md](CLAUDE.md).
