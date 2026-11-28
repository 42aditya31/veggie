# POS v3 — Roles and Permissions

This document records what each role may do in POS v3, exactly as the design's logic enforces it. POS has two login roles (Cashier records with `role` "Cashier" or "Manager") plus an owner PIN for approvals. Rules not specified by the design are marked Unknown. Where Admin v3's displayed role matrix disagrees with POS behaviour, the difference is called out.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. `L` = `pos-v3.html` logic line; `S` = `vp-store-v2.js` line.

## Identities

| Identity | Defined by | Authenticates with | Source |
|---|---|---|---|
| Cashier | Cashier record `role: 'Cashier'`, `active: true` | Own 4-digit PIN at sign-in | S104–107, L287 |
| Manager | Cashier record `role: 'Manager'`, `active: true` | Own 4-digit PIN at sign-in; same PIN approves edits | S108, L295, L312 |
| Owner | `settings.mgrPin` (no Cashier record) | Owner PIN typed into the edit approval pad only | S92, L313 |
| Inactive cashier | `active: false` | Cannot sign in (hidden); signed out instantly if deactivated | L476, L275 |

## Permission matrix

Legend: ✅ allowed · 🔒 allowed with manager/owner PIN · ❌ not allowed · — not applicable · ❓ Unknown

| Action | Cashier | Manager | Owner (PIN only) | Evidence |
|---|---|---|---|---|
| Sign in on an unlocked counter | ✅ | ✅ | — (no login) | L280–292 |
| Sign in on a locked counter | ❌ "This counter is locked by the owner" | ❌ | — | L284 |
| Take over a counter in use by someone else | ✅ (ends their session) | ✅ | — | L475, S385 |
| Be signed in on two counters at once | ❌ (older session cleared) | ❌ | — | S385 |
| Bill: add items, weigh, search | ✅ | ✅ | — | — |
| Sell a tracked product beyond shown stock | ✅ (warning, flags mismatch) | ✅ | — | L626, S311 |
| Sell an untracked unavailable ("OUT") product | ❌ | ❌ | — | L348 |
| Clear cart / remove lines before payment | ✅ (no PIN) | ✅ | — | L646 |
| Apply discount | ❌ (Not present — "next build") | ❌ | — | L445 |
| Take payment: Cash / UPI / Cash + UPI | ✅ | ✅ | — | L636 |
| Sell on Udhaar (credit) | ❌ (Not present at checkout) | ❌ | — | L636 |
| View "My bills" | ✅ | ✅ | — | L487 |
| View "{Counter N}" and "All counters" bills | ✅ | ✅ | — | L487 |
| Reprint any bill (DUPLICATE) | ✅ | ✅ | — | L513 |
| WhatsApp any bill / add mobile to a past bill | ✅ | ✅ | — | L515 |
| Edit own bill — reduce/remove some items, refund ≤ `editLimit` (₹500) | ✅ | ✅ | — | L311 |
| Edit own bill — refund > `editLimit` | 🔒 "Refund above ₹500" | ✅ | approves | L311 |
| Edit own bill — increase qty (collect any amount) | ✅ | ✅ | — | L311 (collect never needs PIN) |
| Edit own bill — quantity change with no money change | ✅ | ✅ | — | L311 |
| Void own bill (remove every item) | 🔒 "Removing every item voids the bill" | ✅ | approves | L311 |
| Edit another cashier's bill (any change) | 🔒 "Billed by Pooja" | ✅ | approves | L311 |
| Edit a voided bill | ❌ "Voided · cannot edit" | ❌ | — | L303, L510 |
| Approve another user's restricted edit | ❌ (own PIN does not approve) | ✅ via own PIN | ✅ via owner PIN | L312–313 |
| Choose refund/collect mode Udhaar | ✅ only on bills that already include credit | ✅ same | — | L525 |
| Connect/disconnect scale, turn scale off, test print, test WhatsApp | ✅ | ✅ | — | L546–549 |
| Sign out | ✅ | ✅ | — | L293 |
| Lock counter / deactivate cashier / change PINs / change `editLimit` | ❌ (Admin only) | ❓ in POS: not present; Admin rights per Admin docs | ❓ | — |

### PIN requirement rule (exact logic)
For a non-manager, the first matching reason applies; managers never need a PIN **[Confirmed]** L311:

1. Bill's `cashier` ≠ signed-in cashier → "Billed by {short}"
2. All lines removed → "Removing every item voids the bill"
3. Refund (−delta) > `settings.editLimit` (default 500) → "Refund above ₹500"

The block appears only once something has changed; the message reads "{reason}. Ask Sunita or Anil." (names hard-coded in the design) **[Confirmed]** L527.

### Approver rule
Approved when the 4 typed digits equal `settings.mgrPin` ("Anil Shah (owner)") or the `pin` of any **active** Cashier with role "Manager" (their full `name`) **[Confirmed]** L312–313. The approver is stored in the edit log `approvedBy` only when a PIN was required **[Confirmed]** L321. There is no attempt limit **[Confirmed absent]**.

## Differences from the Admin v3 role matrix

Admin v3 shows a role table (Admin v3 logic L903) with columns Owner / Manager / Cashier. Comparing with POS behaviour:

| Admin matrix row | Admin shows for Cashier | POS v3 behaviour | Status |
|---|---|---|---|
| "Bill at the counter" | ✅ | ✅ | Consistent |
| "Discount up to 5% or ₹50" | ✅ | Discount not implemented | Not present in POS v3 |
| "Bigger discounts" | PIN | Discount not implemented | Not present in POS v3 |
| "Cancel or return a bill" | PIN | Partial refunds of own bills up to ₹500 need **no** PIN; voids need PIN | Inconsistent — see [open-questions.md](open-questions.md) |
| "Edit a completed bill" | "own · PIN" | Own bill without PIN (within limits); others' bills with PIN | Consistent in spirit |

## Unknown / not specified

- PIN rotation, expiry, complexity, lockout after failed attempts **[Unknown]**.
- Whether an Owner login on POS exists **[Unknown]**.
- Whether "All counters" history visibility should be restricted for cashiers **[Unknown]** (design allows it).
- Whether the edit limit applies per edit or per bill cumulatively — the design checks **per edit** (several small refunds each ≤ ₹500 need no PIN) **[Confirmed]**; whether that is intended **[Unknown]**.
- Audit of reprints (no log written) **[Unknown]**.
