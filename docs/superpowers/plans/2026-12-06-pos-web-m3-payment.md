# POS Frontend M3: payment, sale complete and printing (plan)

> Executed natively (superpowers:executing-plans), test-first. Spec: `docs/superpowers/specs/2026-12-05-pos-web-counter-application-design.md`, which defers to spec 05.

**Goal:** A cashier takes Cash, UPI or Cash + UPI. The sale goes to `POST /sales` with one `txn` that every retry reuses. The "₹248 received" overlay shows the server's answer, and the bill prints from that answer. A lost answer is resolved with `GET /sales/{txn}` before the next payment opens, so a bill is never made twice.

**Spec sections:** 05 §B.5.3 (payment store), §B.7.5 (same-`txn` retries, PF-OQ-10), §B.11.2 rows 3 and 9, §C.6, §C.7, §D.4–D.7. Visual: POS v3 L53–92 (payment, sale complete), Admin v3 L222–237 (receipt).

## Tasks

1. `@vp/receipt`: done in its own commit (`feat(receipt)`, 11 tests).
2. **Pure helpers** (tests first): `payment/lib/{txn,upi-payload,sale-request,cash,cart-fingerprint}.ts`, `sale-complete/lib/split-line.ts`, `hardware/printer/receipt-mapper.ts`, the page-length rule of `browser-print-printer.ts`.
3. **Stores:**
   - the payment store (B.5.3);
   - ui actions `showSaleComplete`, `setPrintStatus`, `holdSaleComplete` (I5: opening sale complete closes the modal and resets payment).
4. **Sale submission:** `completeSale()`:
   - three attempts with the same `txn` (0, 1 s, 2 s);
   - the 05 §C.6.7 error table;
   - on success: cache the bill, update the next-bill preview, invalidate lists, summary and catalogue, chime, sale complete, print.
   - `resolveUnresolvedSale()`: 200 → that bill's sale complete; 404 → a new `txn`; no answer → the connectivity state.
5. **Printer** (ADR-009):
   - `PrinterAdapter`, `print-jobs` (FIFO);
   - `BrowserPrintPrinter`: a hidden iframe with the page's stylesheets, `@page` sized to the receipt, `print()`;
   - `ScreenPreviewPrinter`: non-production only, kept out of production builds.
6. **UI:**
   - the payment panel: header, mode cards, BILL row with the customer chip, and the Cash, UPI and Cash + UPI bodies;
   - the UPI QR behind a `QrRenderer` (no approved encoder yet);
   - the sale complete overlay.
7. **Keyboard:** rows 3 (sale complete: any key is New bill) and 9 (payment: Esc, Enter, Alt+1–3, digits, Backspace; Esc and Enter ignored while submitting).
8. **Verification:** the full checks. Then real sales against pos-api:
   - cash with change, UPI, and split;
   - the bill number, the next-bill preview and the summary move;
   - the receipt text in the preview printer;
   - a stopped server mid-sale keeps the panel, and retrying reuses the `txn`;
   - a production build prints through the iframe.

## Decisions taken while planning

- **Which printer runs:** non-production builds (dev, `build:test`, Playwright) use `ScreenPreviewPrinter`; production uses `BrowserPrintPrinter`. 05 §D.4 names both, but only the five env variables of 07 §10.1 may exist, so the build mode decides.
- **UPI QR until an encoder is approved (OD-15, 05 §E.10):** the 240 × 240 area, labelled "UPI QR for ₹248", shows the shop's UPI ID and the amount as large text, so a customer can still pay by typing the ID. No new sentences are invented. The real encoder replaces one component (`QrRenderer`).
- **The printer chip in the top bar** arrives with Counter devices in M5. M3 shows print status on the sale complete overlay.

---

## Rulings made during M3

Each line: what was decided, why, and the cost if it is wrong.

1. **Every path that opens the payment panel goes through `startPayment()` on the panel's mount.** Pay/F12 and the customer modal's "go to payment" both only set `panel: payment`; the panel resolves an unresolved sale first (PF-OQ-10), then makes the `txn`. One place owns 05 §C.6.1. If wrong: two callers to change.
2. **The fingerprint is mobile + lines** (mode left out, since the mode is chosen after the `txn` exists). 05 §B.7.5 lists the mode too, but a `txn` is made before the cashier picks one. If wrong: one argument.
3. **A lost sale lookup with no answer closes the panel and shows the blocking state.** The cashier presses Pay again after recovery, and the `txn` is still unresolved, so the lookup runs again. 05 §B.7.5 says "the blocking state until the lookup succeeds"; this keeps the panel from holding a half-known state. If wrong: the panel stays open on a "checking" state.
4. **A 5xx after the three attempts (for example, a proxy's 502) is a definitive failure.** The panel stays open with the same `txn`, so Enter is replay-safe. Only `NETWORK`/`TIMEOUT` mark the outcome unknown, per 05 §B.5.3. Observed in the real outage run: the dev proxy answered 502, and heartbeats raised the blocking state. *Follow-up worth asking the POS backend lead:* a 504 from nginx can mean the sale committed; treating `502–504` as unknown would make closing the panel safer too.
5. **Device config is ensured, not assumed, before printing** (`ensureDeviceConfig`), and pairing loads it at once. Found in the real-browser run: right after pairing nothing had fetched `GET /device`, so the first sale reported NOT PRINTED. A failing test came first.
6. **Boot acts, and retries, only while the screen is "booting".** Found in the real-browser run: on an unpaired device, the auth router's cache clear cancelled boot's own query, boot retried 3 s later and called `toBilling()`, which closed a fresh sale complete overlay without starting a new bill. A failing test came first.
7. **`react-dom/server` is kept out of the initial vendor chunk.** The `react` group's pattern also matched `react-dom/server`, so the print renderer was pulled into the first download (171 KB → 238 KB). The print renderer is a lazy 63 KB chunk, prefetched after sign-in (05 §B.13.4).
8. **`lint:deps` cruises pos-web with its own tsconfig.** Without it no `@/` import is resolved, so the boundary rules never saw them (shown up by a false "orphan" warning on `update.ts`). With it: 260 modules, no violations. admin-web has the same gap; it is not changed here.
9. **The receipt sets `text-align: left` itself**, so a host (the preview button, an Admin panel) cannot centre its rows. Checked visually: jsdom does not compute CSS Module styles.

## M3 verification (2026-12-06)

- **Automated:** pos-web 220 tests, including 8 sale submission tests and 8 payment and sale complete journeys; `@vp/receipt` 11. Typecheck, lint and Prettier clean; build OK; `check:bundle` 179.4 KB gzip. No dev fakes in the production JavaScript. `lint:deps` (4 cruises) clean. Two mutation checks (the short-cash guard; the search blur from M2) fail their tests.
- **Real backend, dev build:**
  - Cash ₹136 with ₹200 gives "Return ₹64": "₹136 received · Cash ₹136 · Return ₹64", the bill number, PRINTED, and the preview receipt from the server bill.
  - Auto-advance after 3.2 s gives a clean new bill; the next-bill number moves; "My bills today" and "My sales" move.
  - A known customer is offered ("Use Asha · go to payment").
  - UPI shows the shop UPI ID after an Admin settings change arrives live: "UPI ₹20".
  - Split "Cash ₹100 + UPI ₹104" is balanced.
  - Print again gives a real `POST /bills/{no}/reprints` (201), the toast "Reprinted … · marked DUPLICATE", a DUPLICATE line on the receipt, and the overlay held.
- **Real backend, production build:** the sale prints through `BrowserPrintPrinter`. The hidden iframe holds the server bill at 302 px, with `@page { size: 80mm 102mm; margin: 0 }`, and the overlay says PRINTED.
- **Outage mid-sale:** pos-api is stopped with the UPI panel open, and Enter gives 3 attempts (502) and "Something went wrong. Try again." with the blocking state from the heartbeats. After the restart the overlay hides, the panel is still open, and Enter gives 201 and sale complete. **4 attempts, 1 distinct `txn`, one bill.**
