# Admin web Phase 3: Payments & day close (plan and record)

> Design: `docs/superpowers/specs/2026-12-09-admin-web-completion-design.md`. Spec: 03 §C.11, §C.18.2 (Reopen). Contracts: `day-close.ts` (#34–#38).

**Goal:** At the end of the day the owner or manager sees what came in (cash, UPI, udhaar) and counts the drawer note by note against the expected cash. They approve the close (with a reason when it is off), and the Owner can reopen a closed day to count again.

## Tasks (as done)

1. `payments/model/day-close.ts`, tests first (9): denominations, the count clamp `max(0, v|0)` capped at 100 000, notes and coins totals, the difference banner (perfect, short or excess), the approve rule (E18), "How it's worked out", reason labels, the closed banner (real approver, reason label), and the KPI cards.
2. `payments/api`:
   - queries #34, #35, #36 for today's business date;
   - `useApproveDayClose` (#37, one Idempotency-Key per press via `useIdempotencyKey`);
   - `useReopenDay` (#38).
   Both refresh payments, day close and dashboard. Keys match the SSE map.
3. MSW `mocks/handlers/payments.ts`.
4. UI `/payments`:
   - the KPI row; the closed banner with "Reopen · owner only" (`day_close:reopen`);
   - "Count the cash drawer" (9 rows with Note/Coin pills, a stepper with "Less" and "More", row totals, notes and coins, counted cash);
   - "Expected vs counted" (opening float, Expected cash and Counted boxes, "How it's worked out", the difference banner, the reason chips only while the difference is not 0, Approve);
   - "UPI received today" (local ticks, "Collected on edit" tag);
   - the reopened notice; the "sales after the close" notice; the Reopen dialog with "Reason (optional)".
5. Page tests written first (8). All failed against the placeholder.

## Rulings

1. **A closed day shows the stored figures, read-only** (counts, float, expected, counted): the frozen close, not a live recount. A reopened day starts from the stored counts and float with no reason chosen. The editable state is keyed to the server's status and approval time, so a new close or reopen resets it. If wrong: the component key.
2. **An opening float of ₹0 is accepted.** The shared amount parser refuses 0, and the contract allows `min(0)`. If wrong: one parser.
3. **The box label is "Expected cash"**, as the design reads (the spec's table says "Expected"). If wrong: one label.
4. **Reopen uses a Modal**, not `ConfirmDialog`: C.18.2 asks for an optional "Reason (optional)" field, which `ConfirmDialog` cannot hold. Same title, body and button.

## Verification (2026-12-09)

- **Automated:**
  - admin-web 501 tests in 51 files.
  - Three mutation checks fail their tests: approving without a reason, sending a reason on a perfect count, and Reopen shown to the Manager.
  - Typecheck, lint and Prettier clean; build OK, with `PaymentsPage` a lazy chunk (5.5 KB gzip). `check:bundle` 196.0 KB of 200 KB; `lint:deps` 5 cruises clean.
- **Real backend**, Chrome 1440 × 900, as the Owner, business date 09-12-2026, no sales today:
  - The KPIs read ₹0 with the UPI ID. UPI shows "No UPI payments yet today." and "0 of 0 matched with the bank app". The float is prefilled ₹2,000 from the server.
  - 4 × ₹500 gives "Perfect close · counted matches expected". Approve answers 201 with an Idempotency-Key and no reason sent, then "Perfect close · 09-12-2026 · Expected ₹2,000 · counted ₹2,000 · approved by Anil Shah".
  - Reopen with "Recount for the check" (200) gives the notice "Reopened by Anil Shah at 9:07 PM. Count and approve again." and ₹500 prefilled with 4.
  - Counting 3 gives "Short ₹500" with Approve disabled. "Counting error" then 201 gives "Day closed · 09-12-2026 · Expected ₹2,000 · counted ₹1,500 · short ₹500 (Counting error) · approved by Anil Shah"; the count is read-only.
  - The day was reopened again at the end, so the local data is left open.
  - axe: no violations on the page (beyond the shell logo findings already reported).
- **Not checked live:** the Manager view (no local manager login; covered by the page test) and the "sales after the close" notice (it needs a sale after a close).
