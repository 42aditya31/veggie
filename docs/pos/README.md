# Veggie Point POS v3 — Documentation

This is the product documentation for **POS v3**, the counter billing application of Veggie Point (a neighbourhood vegetable and grocery shop in Andheri, Mumbai). It is written from the POS v3 design (`pos-v3.html`, "POS v3.dc.html") and the shared prototype store (`vp-store-v2.js`), and is intended to let a developer or QA engineer rebuild and test POS behaviour without opening the design. Statements are tagged **[Confirmed]**, **[Inferred]**, **[Proposed]** or **[Unknown]**; prototype-only mechanics are labelled as such.

## Documentation structure

| File | Contents |
|---|---|
| [overview.md](overview.md) | What POS is, who uses it, business purpose, daily operations, relationship with Admin, product structure |
| [features.md](features.md) | All 35 features grouped by functional area |
| [functionality.md](functionality.md) | Component & interaction reference, keyboard map, POS functionality checklist |
| [data-model.md](data-model.md) | Entities, field tables, enums, bill lifecycle, relationships, ownership, proposed structure |
| [workflows.md](workflows.md) | 13 business workflows with flowcharts |
| [user-flows.md](user-flows.md) | Navigation per user type (Cashier, Manager, Owner, Customer) |
| [roles-permissions.md](roles-permissions.md) | Permission matrix, PIN rules, differences from Admin's role matrix |
| [integrations.md](integrations.md) | Weighing scale, printer, UPI, WhatsApp, shared store with Admin |
| [open-questions.md](open-questions.md) | Edge cases and open questions (business, technical, integration, UX) |
| [pages/README.md](pages/README.md) | Screen and overlay index |
| [diagrams/pos-diagrams.md](diagrams/pos-diagrams.md) | Navigation map, sale and edit sequences, state machines |

Cross-application documents:
- [../admin-pos-integration.md](../admin-pos-integration.md) — how Admin and POS exchange data.
- [../admin/README.md](../admin/README.md) — Admin Panel v3 documentation.

## Screen index

| Screen / overlay | Exact label | Doc |
|---|---|---|
| Sign-in | "Sign in to a counter" | [pages/sign-in-to-a-counter.md](pages/sign-in-to-a-counter.md) |
| Billing screen | "Billing" | [pages/billing.md](pages/billing.md) |
| Payment panel | "Payment" | [pages/payment.md](pages/payment.md) |
| Sale complete overlay | "₹X received" | [pages/sale-complete.md](pages/sale-complete.md) |
| Bill history + edit mode | "Bill history" / "Edit bill" | [pages/bill-history.md](pages/bill-history.md) |
| Weight entry modal | "From scale" / "Type weight" | [pages/weight-entry.md](pages/weight-entry.md) |
| Customer mobile modal | "Customer mobile" / "Send bill on WhatsApp" | [pages/customer-mobile.md](pages/customer-mobile.md) |
| Cashier menu popover | "Sign out · switch cashier" | [pages/cashier-menu.md](pages/cashier-menu.md) |
| Counter devices popover | "Counter devices" | [pages/counter-devices.md](pages/counter-devices.md) |

## Feature index

| Area | Features (see [features.md](features.md)) |
|---|---|
| Session & access | F1 Counter sign-in · F2 Session restore & forced sign-out · F3 Cashier menu & sign-out |
| Product discovery | F4 Category tabs & "Favourites" · F5 Search · F6 Product tiles |
| Cart | F7 Counted items · F8 "From scale" · F9 "Type weight" · F10 Lines & "Clear" · F11 Totals & "Round off" |
| Customer | F12 Customer mobile (mandatory) & lookup |
| Checkout | F13 "Cash" · F14 "UPI" · F15 "Cash + UPI" · F16 Bill delivery · F17 Sale completion · F18 Duplicate-sale protection |
| Bill history & after-sale | F19 Bill list · F20 Bill detail & "Edit history" · F21 "Reprint" · F22 "WhatsApp" · F23 "Edit bill" · F24 Void · F25 "Manager PIN needed" · F26 Edit conflict protection |
| Devices | F27 Weighing scale · F28 Bill printer · F29 "WhatsApp bills" · F30 Top-bar status |
| Cross-cutting | F31 Keyboard shortcuts · F32 Toasts & sounds · F33 Live sync with Admin |
| Placeholders (next build) | F34 Discount · F35 Hold bill |

## Diagram index

| Diagram | Location |
|---|---|
| Screen navigation map | [diagrams/pos-diagrams.md](diagrams/pos-diagrams.md#1-screen-navigation-map) |
| Counter sale sequence | [diagrams/pos-diagrams.md](diagrams/pos-diagrams.md#2-counter-sale-sequence) |
| Bill edit, refund and conflict sequence | [diagrams/pos-diagrams.md](diagrams/pos-diagrams.md#3-bill-edit-refund-and-conflict-sequence) |
| Session state machine | [diagrams/pos-diagrams.md](diagrams/pos-diagrams.md#4-session-state-machine) |
| Weight capture state machine | [diagrams/pos-diagrams.md](diagrams/pos-diagrams.md#5-weight-capture-state-machine) |
| Overlay stacking | [diagrams/pos-diagrams.md](diagrams/pos-diagrams.md#6-overlay-stacking) |
| Product structure | [overview.md](overview.md#product-structure-pos-screen-anatomy) |
| Counter Bill lifecycle (state) | [data-model.md](data-model.md#counter-bill-lifecycle) |
| Entity relationships (ER) | [data-model.md](data-model.md#relationships) |
| Workflow flowcharts (W1, W3, W4, W5, W10) | [workflows.md](workflows.md) |
| User-type flows | [user-flows.md](user-flows.md) |

## Key facts at a glance

- Single 1366 × 768 counter screen, keyboard-first (F2, F4, F6, F12, Esc, Enter, Alt+1–3) **[Confirmed]**.
- Bill numbers `VP-C-2627-NNNNNN`; credit notes `VP-R-2627-NNNNNN` **[Confirmed]**.
- Payment: "Cash", "UPI", "Cash + UPI" only; no discounts, GST, Udhaar checkout, card, hold, offline **[Confirmed]**.
- Customer mobile is mandatory for every bill **[Confirmed]**.
- Bill edits: cashiers edit their own bills freely up to a ₹500 refund (`settings.editLimit`); other cashiers' bills, voids and larger refunds need a Manager or owner PIN **[Confirmed]**.
- Prototype mechanics (localStorage/BroadcastChannel sync, demo scale, simulated printing/WhatsApp, demo PIN hints) are not production requirements.
