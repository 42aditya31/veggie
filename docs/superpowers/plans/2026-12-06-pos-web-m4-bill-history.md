# POS Frontend M4: bill history, reprint and edits (plan)

> Executed natively (superpowers:executing-plans), test-first. Spec: `docs/superpowers/specs/2026-12-05-pos-web-counter-application-design.md`, which defers to spec 05.

**Goal:** A cashier opens Bill history (button or F6) and finds a bill by scope and search. They reprint it (DUPLICATE, recorded by the server) or edit it: return, refund, collect or void, with the manager or owner PIN when the confirmed rule asks for it. The saved edit prints the REVISED or VOIDED bill.

**Spec sections:** 05 §B.4.2 (`History`, `EditDraft`), §B.11.2 rows 5–7, §C.8, §D.6. Visual: POS v3 L114–165.

## Tasks

1. **Pure helpers** (tests first):
   - `bill-history/lib/edit-preview.ts`: new totals, delta, void and changed, all through `@vp/domain`;
   - `edit-draft.ts`: steps of 500/250/1000 milli, remove, undo, the request lines, the default settlement;
   - `bill-labels.ts`: row time, payment labels, edit history cards, delta card, save label, success toast;
   - `approver-text.ts`.
2. **UI store** history actions: `openHistory`, `closeHistory`, `setScope`, `setQuery`, `selectBill`, `startEdit`, `cancelEdit`, `patchDraft`, `finishEdit`. Scope and search are remembered for the session (05 §C.8.1). I2: opening history closes the weight modal; I4: and popovers; I7: scope, search and rows are inert while editing.
3. **API:**
   - `useBills(scope, q)`: infinite, 50 a page, `q` debounced 250 ms;
   - `useBill(billNo)`;
   - `reprintBill()` with one `Idempotency-Key` per press;
   - `saveEdit()`: one key per Save press, reused on automatic retries; the 05 §C.8.9 response table.
4. **UI:**
   - the Bill history overlay (lazy chunk): the list column (header, scope chips with counts, search with summary, table, the next page near the end);
   - the detail column: view mode and edit mode with the approval PIN block;
   - the top-bar "Bill history" button.
5. **Keyboard:** rows 5 (editing: Esc, Enter, PIN digits when the block shows), 6 (viewing: Esc/F6, E), 7 (F6 from billing, closing the weight modal first; also over the payment panel).
6. **Verification:** the full checks. Against the real backend:
   - find bills by scope and search, and reprint;
   - an own-bill refund within the limit (no PIN);
   - a void and a big refund (PIN needed: a wrong PIN, then the owner approval PIN);
   - a collect;
   - a revision conflict from a second browser.

## Decisions taken while planning

- **No virtualisation yet:** `@tanstack/react-virtual` is not approved (05 §E.10, PF-OQ-14), so the list pages 50 at a time and loads the next page when the end of the list scrolls into view.
- **Settlement default:** "UPI if the bill's sale payments were UPI only, else Cash" (05 §C.8.6), read from `payments.movements` with `direction: 'sale'`. Udhaar never appears in v1 (`hasCredit` is always false, OD-07).

---

## Rulings made during M4

Each line: what was decided, why, and the cost if it is wrong.

1. **The PIN-digit key row checks whether the PIN block is on screen** (a `data-pin-block` marker), rather than re-running the approval rule in the global key handler, which has no bill or session data. The block itself decides from `needsApproval` and the server's `APPROVAL_REQUIRED` details. If wrong: one snapshot field.
2. **`EditDraft` gains `pinShake`**, a counter that replays the PIN block's shake after a wrong or missing PIN. 05 §B.4.2's draft has no field for it. If wrong: one field.
3. **Reprinting lives in `shared/api/reprint.ts`.** Sale complete (in the first download) and Bill history (a lazy chunk) both use it, and sale complete must not import the lazy chunk. Same behaviour: one `Idempotency-Key` per press, 3 attempts.
4. **A print failure after an edit save shows "Printer not found. Check the printer and try again."** (05 §D.5's reprint and edit failure toast). The edit itself is already saved, and the success toast shows first.
5. **The approver line uses the server's approver names** (`GET /session` `edit.approverNames`). With no manager-role cashier in the test shop it reads "Ask Anil Shah." (the owner), as 05 §C.8.7 intends.

## M4 verification (2026-12-06)

- **Automated:** pos-web 256 tests, including 17 helper tests, 6 `saveEdit` cases and 7 Bill history journeys. A mutation check (the PIN guard) fails the void test. Typecheck, lint and Prettier clean; build OK, with Bill history in its own lazy chunk (`BillHistoryOverlay-*.js`); `check:bundle` 180.8 KB gzip. `lint:deps` (4 cruises) and `format:check` clean.
- **Real backend:**
  - F6 lists the 17 real bills: "My bills 17 · Counter 1 17 · All counters 17", "17 bills · ₹1,828".
  - Search "milk" gives "15 bills · ₹1,788".
  - Reprint answers 201, with "Reprinted VP-C-2627-000017 · marked DUPLICATE".
  - An own refund (3 packets → 2) has no PIN block, and the 201 gives "Saved · refund ₹68 in cash · VP-R-2627-000001" with the Edit history card.
  - A void shows the PIN block ("Removing every item voids the bill. Ask Anil Shah."). A wrong PIN gets 422 "Wrong PIN"; the owner approval PIN gets 201 "Bill voided · refund ₹68 by UPI · VP-R-2627-000002" (UPI by default after a UPI-only sale), and the bill shows Voided with "All items were returned. This bill is void."
  - A collect gives "Saved · collect ₹20 by UPI".
  - In the conflict case another edit answers 201, then the counter's stale save gets 409 and "This bill changed on another counter. Showing the latest.", back in view mode.
