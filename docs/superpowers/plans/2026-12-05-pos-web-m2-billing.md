# POS Frontend M2: billing screen (plan)

> Executed natively (superpowers:executing-plans), test-first. Spec: `docs/superpowers/specs/2026-12-05-pos-web-counter-application-design.md`, which defers to spec 05.

**Goal:** On the billing screen a cashier finds products (tabs, Hinglish search), adds counted items and weighed items (typed weight, ₹ amount, or the scale), sees the cart with exact preview totals, and attaches the customer's mobile. Payment is M3.

**Spec sections:** 05 §B.5.2 (cart store), §B.5.4 (scale store), §B.6.3 (catalogue with ETag, lookup), §B.11.2 rows 2, 8, 10, §B.13, §C.3.2–C.3.7, §C.4, §C.5, §D.1, §D.3. Visual: POS v3 L44–112 and L192–239.

## Global constraints

Same as M1 (no `any`, `!` or unchecked `as`; tokens only; exact copy; money and quantity through `@vp/domain`). POS-only parsers (`parseDecimalToMilli`, `parseRupeesToPaise`) work on the string, never on floats (05 §B.13.3).

## Review focus

1. Typed-weight parsing never uses floats: "0.2505" → 251, "1.25" → 1250, a second "." is ignored. Test: typed-entry.
2. A ₹-amount line's amount is the **computed** `lineAmount`, not the typed rupees (OD-34). Test: weight-calc.
3. A counted product merges into its existing line; a weighed one always adds a new line (F7, D4). Test: cart store.
4. Search Enter adds only the first result and blurs, so a barcode wedge cannot add twice. Test: billing keyboard.
5. The catalogue answers 304 on refetch: the same objects come back, so tiles do not re-render or flash. Test: use-catalog.

## Tasks

1. **Pure helpers** (tests first):
   - `catalog/lib/{search,stock-label,price-flash}.ts`
   - `weight-entry/lib/{typed-entry,weight-calc,hints}.ts`
   - `customer/lib/mobile-entry.ts`
2. **Stores:**
   - cart store (B.5.2) with `selectTotals` and `selectQtyInCart`;
   - scale store (B.5.4) with the scale pref;
   - ui store modal and panel actions: `openWeight`, `patchModal`, `shakeModal`, `closeModal`, `openCustomer`, `openPayment`, `closePanel`.
3. **API:**
   - client support for `304` and response headers;
   - `useCatalog` with ETag, `If-None-Match` and the server clock offset;
   - `useCustomerLookup` (150 ms debounce, abort, keep previous).
4. **Hardware:** the `ScaleAdapter` interface, `ManualScale`, and `DemoScale` (non-production only, removed from production builds); adapter choice at start. `WebSerialScale` is M5.
5. **UI:** search in the top bar, category tabs, product grid and tiles, cart panel, weight entry modal, customer mobile modal; the billing body composition.
6. **Keyboard:** rows 2 (customer), 8 (weight), 9 (payment Esc only, until M3), 10 (billing: F2, F4, F8, F9, F12, Esc, Delete, search Enter).
7. **MSW:** catalogue and customer handlers.
8. **Verification:** the full checks, then the real backend. Products come from the real Admin `createProduct` and daily prices; pick tiles, type a weight and a ₹ amount, search "aloo", look up a customer.

## Decisions taken while planning

- **Stock label and stock warning** use the design's `qtyLabel` form ("18.5 kg", "500 g"), built from `@vp/domain` `formatQtyNumber` and `unitLabel`. Cart lines use `formatQty` ("1.250 kg"). This follows the POS v3 store (L252–253), where spec 05 §C.3.5 cites `formatQty` while showing "18.5 kg".
- **Customer button height 40 px** as drawn in POS v3 L95 (spec 05 §C.3.6 says 48 px; the design is the visual truth).
- **Pay with a customer** opens the payment panel state (`panel: payment`). The panel itself arrives in M3, and Esc returns from it.

---

## Rulings made during M2

Each line: what was decided, why, and the cost if it is wrong.

1. **Scale store actions are `setReading` and `setConnection`.** 05 §B.5.4 gives a state field and an action the same name (`reading`, `connection`), which one object cannot hold. If wrong: a rename.
2. **The stock warning shows what is left after the cart** ("Stock shows 1.5 kg" with 0.5 kg already in the bill), as POS v3 computes it (L621–626). 05 §C.4.3 writes `formatQty(unit, onHandMilli)`, the stock before the cart. The design is the visual and copy truth. If wrong: one argument in `hints.ts`.
3. **The price flash is judged on the catalogue response's `serverTime`**, the same moment 05 §C.3.5's `serverTime − Date.now()` offset measures, so render stays pure (React lint forbids `Date.now()` during render). Tiles are keyed by `priceChangedAt` instead of alternating `vpFlashA`/`vpFlashB`, so each new change remounts the tile and replays the flash. If wrong: the grid's flash expression.
4. **CSS Modules must reference the shared keyframes as `global(vpFade)`.** A bare `animation: vpFade` is renamed per module (`_vpFade_xt7xy_9`), so nothing animated, not even the spinner. Found in the real-browser check; `test/css-animations.test.ts` now guards it. **admin-web (merged) has the same defect**: reported to the user, and it is outside this branch.
5. **The top bar takes the search box as a slot** (`<TopBar search={<SearchBox/>}/>`). Shell would otherwise import the catalogue feature, which imports shell.
6. **Cart totals are computed with `useMemo` from `lines`.** A Zustand selector that returns a new object re-renders forever.
7. **Pay with a customer opens the payment panel state only.** The panel arrives in M3; Esc returns.

## M2 verification (2026-12-06)

- pos-web: 176 tests in 39 files, including 11 billing journeys. A mutation check (removing the search blur) fails the double-Enter test. Typecheck, lint and Prettier clean; build OK; `check:bundle` 171.1 KB gzip (budget 250). The demo scale is absent from the production JavaScript. `lint:deps` and `format:check` clean.
- Real backend (scratch). The products came from the real Admin `createProduct` and `setAvailability`.
  1. The favourites tiles show "₹30 / kg 1.5 kg", "₹40 / kg 18.5 kg" and "₹68 / pkt 20 pkt".
  2. Milk tapped twice gives "2 pkt ₹136.00".
  3. A typed 1.25 kg gives "→ 1.250 kg · ₹50.00".
  4. "adrak" plus Enter opens Ginger, and ₹25 gives "208 g · ₹24.96".
  5. Coriander is OUT and disabled.
  6. Round off "+₹0.04" and TOTAL "₹211" are right.
  7. F12 opens the customer modal; a new number takes the name "Asha"; the toast "… · now take payment" shows.
  8. An Admin price change (PATCH with If-Match) arrives over SSE: the tile goes ₹44 → ₹40 and flashes (`vpFlashA`), while the cart line keeps ₹44 (W13).
