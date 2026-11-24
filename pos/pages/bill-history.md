# Page: "Bill history" (with "Edit bill" mode)

"Bill history" lists counter bills across "My bills", this counter and "All counters", shows the selected bill in detail with its edit history, and lets the cashier reprint, WhatsApp or edit it. Edit mode handles returns, refunds, extra collection and voids, with a manager PIN for restricted cases and revision checking against other counters.

Source: template L116–166; logic `histList()` L296–301, `selBill()` L302, `startEdit()` L303, `pinPress()` L304, `edCalc()` L305–316, `saveEdit()` L317–326, bindings L484–533, keyboard L416–423; store `editBill()` S349–381, `billCalc()` S348, `step()` S231, `setBillCustomer()` S333.

## Page summary

| Item | Detail |
|---|---|
| Page Name | "Bill history" |
| Purpose | Find any counter bill, view its lines, payments and edit history; reprint or WhatsApp it; edit it (return/refund/collect/void) under permission rules |
| Route | Unspecified. Shown when screen state `hist` is true and signed in (`histOpen`) **[Confirmed]** L486 |
| Layout | Overlay below the top bar (z-index 15), two columns: bill list (flexible) and bill detail (480 px) **[Confirmed]** T117 |

## Sections
1. **List header** — "Billing Esc" back button, title "Bill history", scope chips with counts.
2. **Search row** — search box, summary "{n} bills · ₹X".
3. **Table** — header "Bill · Time · Cashier · counter · Items · Payment · Amount" and rows.
4. **Detail header** — bill number, status chip, "Rev N", meta line, total (+ struck-through previous total), payment line.
5. **Detail body** — view mode (lines, totals, "Edit history") or edit mode.
6. **Detail footer** — "Reprint", "WhatsApp", "Edit bill" (view) or "Cancel", save (edit).

## Components — list
| Component | Content | Source |
|---|---|---|
| Back button | "Billing Esc" | T119 |
| Scope chips | "My bills 5" · "Counter 1 6" · "All counters 10" (sample data, Ramesh signed in on Counter 1; counts ignore search) | T120, L485–487 |
| Search | Placeholder "Bill number, customer or item" | T121 |
| Summary | "10 bills · ₹2,239" (sample data, "All counters"; sum excludes "Voided") | T121, L491 |
| Row | Bill no + chip ("Edited" amber / "Voided" red; none for Completed); time "7:42 PM" or "16/11 7:42 PM" if not today; "Ramesh · Counter 1" / customer or "Walk-in"; items = number of lines; payment "Cash", "UPI", "Cash + UPI", "Udhaar" (positive parts only); amount (grey for voided) | T124, L495 |
| Selected row | Light green background + dark left bar | L495 |
| Empty | "No bills here yet." | T125 |

## Components — detail (view mode)
| Component | Content | Source |
|---|---|---|
| Header | "VP-C-2627-000205", chip "Edited", "Rev 2" | T130, L502 |
| Meta | "3:58 PM · Pooja (CSH-002) · Counter 2 · Walk-in" (+ " · +91 …" when mobile) | T131, L502 |
| Total | "₹248" with struck-through "₹308" when the bill was edited (first log `from`) | T132, L503 |
| Payment | "UPI ₹248" / "Cash ₹500 · UPI refund ₹60" (negative parts shown as refunds) | T132, L494 |
| Lines | Full name, rate "₹80 / kg", qty, amount | T136, L504 |
| Void message | "All items were returned. This bill is void." | T137 |
| Totals | "Items 3 ₹248.00", "Round off +₹0.00" | T138, L505 |
| "Edit history" | Newest first. Title "Rev 2 · 4:02 PM · Pooja · Counter 2"; change "₹308 → ₹248"; detail "Removed Tomato 1.5 kg · Customer changed mind" (+ " · approved by Sunita Rao"); money "Refund ₹60 · UPI · credit note VP-R-2627-000044" (amber) / "Collected ₹30 · Cash" (blue) / "Total unchanged" | T139–141, L507–509 |
| No selection | "No bill selected", "—", "₹0", edit disabled | L511 |

## Actions — list and view mode
| Element | Behaviour | Source |
|---|---|---|
| "Billing" / Esc / F6 | Close Bill history (and cancel edit) | L469, L419 |
| Scope chip | Change scope; clears selection; **cancels any edit** | L487 |
| Search | Live filter | L488 |
| Row | Select bill (ignored while editing) | L495 |
| "Reprint" | Printer animation 1.2 s; toast "Reprinted VP-C-2627-000205 · marked DUPLICATE" | L513 |
| "WhatsApp" | Bill has mobile → toast "Bill {no} sent on WhatsApp to {mobile}"; else [Customer mobile](customer-mobile.md) mode `hist` | L515 |
| "Edit bill" / E | Enter edit mode (not for voided) | L512, L420 |

## Inputs
| Input | Accepted values |
|---|---|
| Search | Any text |
| Scope | `mine`, `counter`, `all` |

## Filters
| Scope | Rule |
|---|---|
| "My bills" (default) | `bill.cashier === session cashier` |
| "{Counter N}" | `bill.terminal === session terminal` |
| "All counters" | All bills |

No date filter — all bills in the store are listed, newest first **[Confirmed]** L299.

## Search
Case-insensitive substring over: bill number, customer name (`cust`), and product names of the current lines **plus lines from every previous revision** (`log[].prevLines`), so a removed item still finds the bill. Mobile numbers, cashier names and amounts are not searched **[Confirmed]** L300.


## Edit mode

### Components
| Component | Content | Source |
|---|---|---|
| Info note (yellow) | Own bill or manager: "Change quantities or remove items. Stock, sales and the back office update when you save." Otherwise: "Billed by Pooja on Counter 2. A manager PIN is needed to save." | T144, L519 |
| Edit line | Name (struck through when removed); sub-text "₹80 / kg" / "Was 1.500 kg · ₹40 / kg" (amber) / "Removed · was 250 g"; controls − qty + and red ×; removed lines show "Undo" | T145–149, L520 |
| Delta panel | Label "No changes yet" / "Refund to customer" / "Collect from customer" / "Void bill · refund" / "No money change"; sub "Tap − or × to change the bill" / "New total ₹248 · items go back to stock"; amount "₹60" | T151, L521–523 |
| Mode chips | Title "Refund by" / "Collect by"; "Cash", "UPI", plus "Udhaar" only if the bill had credit | T152, L524–525 |
| Reason chips | "Customer changed mind" (default), "Wrong quantity", "Wrong item billed", "Damaged / not fresh" | T153, L526 |
| Manager PIN block | Lock icon, "Manager PIN needed", reason "Billed by Pooja. Ask Sunita or Anil.", 4 dots, 11 keys (1–9, 0, ⌫), message line; border amber → green when approved | T154–156, L527–530 |
| Footer | "Cancel" and save button | T162 |
| Save button label | "Save changes" (grey, disabled until changed) / "Save · refund ₹60" / "Save · collect ₹30" / "Void bill · refund ₹248" (red) / "Save changes" (changed, same total) | L531–532 |

### Actions
| Element | Behaviour | Source |
|---|---|---|
| − / + | qty ∓ step (kg: 0.5, g: 0.25 kg, others: 1); min 0; rounded to 2 decimals | L518, L520, S231 |
| × | Set qty 0 (removed) | L520 |
| "Undo" | Restore original qty | L520 |
| Mode chip | Set refund/collect mode | L525 |
| Reason chip | Set reason | L526 |
| PIN keys / digits | Append to PIN (max 4); ⌫ / Backspace delete | L304, L417 |
| "Cancel" / Esc | Leave edit mode, discard | L512, L417 |
| Save / Enter | `saveEdit()` | L317 |

### Inputs
| Input | Accepted values |
|---|---|
| Line quantity | ≥ 0 in product steps; can exceed the original |
| Mode | `cash`, `upi`, `credit` (credit only if bill had credit) |
| Reason | One of the four reasons |
| Manager PIN | 4 digits |

### Rules
- **Delta** = new rounded total − current bill total. Default mode: Udhaar if the bill had credit, else UPI if paid only by UPI, else Cash **[Confirmed]** L314.
- **PIN required** (non-managers only), first match: other cashier's bill → "Billed by {short}"; all items removed → "Removing every item voids the bill"; refund > `editLimit` (₹500) → "Refund above ₹500" **[Confirmed]** L311. Shown only after a change.
- **Approver**: owner PIN `settings.mgrPin` → "Anil Shah (owner)"; or an active Manager cashier's PIN → their name **[Confirmed]** L312–313.
- **Save** sends lines, `by`, `terminal`, `reason`, `mode`, `expectRev` (revision when editing began), `approvedBy` (only if PIN required) to `editBill` **[Confirmed]** L321.
- **Store effects** (`editBill`): removes zero lines; recomputes `sub`, `total`, `off`; per product, tracked stock −= (new − old) so returns go back to stock and increases take stock; records `removed`/`added`; `pays[mode] += delta` (a cash refund on a UPI bill shows as negative cash); `sales[mode] += delta`; credit mode adjusts the Udhaar due and adds a ledger line "Bill edited {no} · udhaar reduced/added" (prototype: always Mr. Khan); credit note `VP-R-2627-NNNNNN` when delta < 0; `hourly` adjusted; void decrements `sales.bills`; log entry appended; `rev + 1`; status "Voided" (no lines) or "Edited"; event **[Confirmed]** S349–381.

### Validation and messages
| Condition | Message / behaviour | Source |
|---|---|---|
| No change | Save disabled; Enter does nothing | L318, L531 |
| PIN needed, none typed | "Enter the manager PIN to save" (red), shake, error sound | L319 |
| PIN needed, wrong | "Wrong PIN" (red), PIN cleared, shake | L319 |
| PIN approved | "Approved · Sunita Rao" (green) | L529 |
| Default PIN message | "Demo PINs: Sunita 4444 · owner 1234" (prototype) | L529 |
| Revision conflict | Edit closed; toast "This bill changed on another counter. Showing the latest." | L322 |
| Store errors | Toast "Bill not found" / "This bill is already voided" | L322, S351–352 |
| Success | Chime; print animation; toast "Saved · refund ₹60 by UPI · VP-R-2627-000045" / "Saved · collect ₹30 in cash" / "Bill voided · refund ₹248 in cash" / "Saved · total unchanged" | L323–325 |

## States
| State | Behaviour |
|---|---|
| View (default) | First bill of the list selected when none chosen |
| Empty list | "No bills here yet."; detail "No bill selected" |
| Voided bill | Grey amount in list; void message; edit button "Voided · cannot edit" (disabled) |
| Edit, no change | "No changes yet", save disabled |
| Edit, needs PIN | PIN block shown, amber border |
| Edit, approved | Green border, "Approved · …" |
| Loading | Not shown in design |

## Business Rules (summary)
- Every cashier can see all counters' bills **[Confirmed]**.
- Reprints are not recorded **[Confirmed]**.
- Edit mode cannot add new products **[Confirmed]**.
- Voided bills are final **[Confirmed]** S352.
- Leaving Bill history, changing scope, or a forced sign-out discards an unsaved edit **[Confirmed]** L469, L487, L275.

## Dependencies
- `bills[]`, `cashiers[]`, `terminals[]`, `products[]`, `customers[]` (Udhaar), `settings.editLimit`, `settings.mgrPin`.
- Store `editBill`, `setBillCustomer`, `saveCustomer`.
- Related: [../roles-permissions.md](../roles-permissions.md), [../workflows.md](../workflows.md#w10--edit-a-bill-return-refund-collect-void), [../diagrams/pos-diagrams.md](../diagrams/pos-diagrams.md).
