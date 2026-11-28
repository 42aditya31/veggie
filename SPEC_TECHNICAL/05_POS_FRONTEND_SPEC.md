# 05 — POS Frontend Specification (`apps/pos-web`)

> **Status:** Draft for review → becomes the approved v1 baseline once the POS Frontend lead, POS Backend lead and tech lead sign off · **Owner:** POS Frontend team · **Packages:** `@vp/pos-web` (`apps/pos-web`), `@vp/receipt` (`packages/receipt`) · **Talks to:** POS Backend only, base path `/api/pos/v1`
>
> **This spec is the implementation authority for `apps/pos-web` and `packages/receipt`.** It implements and refines [02 System Architecture](02_SYSTEM_ARCHITECTURE.md), [13 API Contract Strategy](13_API_CONTRACT_STRATEGY.md), [07 Workspace Architecture](07_PNPM_WORKSPACE_ARCHITECTURE.md), [11 Engineering Standards](11_ENGINEERING_STANDARDS.md) and the ADRs in [decisions/](decisions/README.md), and consumes the API defined in [06 POS Backend](06_POS_BACKEND_SPEC.md) exactly as written there (paths, fields, error codes, events). It never contradicts those documents silently: every place where this spec needs one of them to change is listed in [Appendix Z](#appendix-z--proposed-changes-to-foundation-documents-or-to-06). Until such a change is merged, the behaviour stated here is what the POS Frontend builds.
>
> **Product sources** (the only source of requirements): [POS docs](../pos/README.md) including every page in [pos/pages/](../pos/pages/README.md), [Admin ↔ POS integration](../admin-pos-integration.md) §3 and §6. **Visual source:** `ui-refrence/POS v3.dc.html` and `ui-refrence/Veggie Point Design System.dc.html`, via the shared design-truth file `.interface-design/system.md` and the tokens in `@vp/ui-tokens`. v1/v2 and demo design files are ignored. The v3 design is implemented faithfully; every deviation carries a reason ([Decision] or an open decision id).
>
> **WhatsApp is excluded in v1** ([ADR-010](decisions/README.md#adr-010--whatsapp-excluded-from-v1)). Bill delivery is **Print only**. The customer mobile stays **mandatory** before payment (confirmed business requirement, [Confirmed] A9).

**Evidence tags** (same discipline as the product docs, [01 §4](01_PROJECT_OVERVIEW.md#4-requirement-classification) and [06](06_POS_BACKEND_SPEC.md)):

| Tag | Meaning |
|---|---|
| **[Confirmed]** | Established by the product documentation (which cites the v3 design). UI copy tagged [Confirmed] is rendered **character for character** (watch "·", "’", "…", "₹", "−"). |
| **[Inferred]** | Strongly implied by the product documentation. |
| **[Decision]** | Production design choice. With an ADR id when it comes from a foundation document, with a 06 section when it is the backend's contract, otherwise a choice made **in this spec** (rationale inline). |
| **[Open]** | Pending product decision — global id `OD-nn` ([01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register)), backend id `PB-OQ-n` ([06](06_POS_BACKEND_SPEC.md#open-decisions-affecting-this-app)) or local id `PF-OQ-n` ([Open decisions](#open-decisions-affecting-this-app)). The build implements the stated default and references the id in a code comment (`// PF-OQ-4 default: …`). |
| **[Proposed]** | Recommended in the product docs but not designed; adopted here only where stated. |
| **[Unknown]** | Not established anywhere; this spec states what the build does meanwhile. |

---

## Contents

- [A. POS overview](#a-pos-overview)
- [Ownership & Responsibility Boundaries](#ownership--responsibility-boundaries)
- [B. Frontend architecture](#b-frontend-architecture)
  - [B.1 Folder structure](#b1-folder-structure) · [B.2 Vite, PWA and env](#b2-vite-configuration-pwa-and-environment) · [B.3 TypeScript config](#b3-typescript-configuration) · [B.4 Screen & overlay state machine](#b4-screen-and-overlay-state-machine) · [B.5 Zustand stores](#b5-zustand-stores) · [B.6 TanStack Query](#b6-tanstack-query-server-state) · [B.7 API client](#b7-api-client) · [B.8 SSE client](#b8-sse-client) · [B.9 Global error handling](#b9-global-error-handling-and-forced-sign-out) · [B.10 Forms & validation](#b10-form-handling-and-validation) · [B.11 Keyboard system](#b11-keyboard-shortcut-system) · [B.12 Fixed canvas](#b12-the-fixed-1366--768-canvas) · [B.13 Performance architecture](#b13-performance-architecture) · [B.14 Version & update prompt](#b14-minclientversion-and-the-update-prompt) · [B.15 GlitchTip](#b15-glitchtip-and-pii-scrubbing)
- [C. POS user experience](#c-pos-user-experience)
  - [C.0 Cross-cutting UI rules](#c0-cross-cutting-ui-rules) · [C.1 Pairing](#c1-pairing-screen-new-od-06) · [C.2 Sign-in](#c2-sign-in-to-a-counter) · [C.3 Billing](#c3-billing-screen) · [C.4 Weight entry](#c4-weight-entry-modal) · [C.5 Customer mobile](#c5-customer-mobile-modal) · [C.6 Payment](#c6-payment-panel) · [C.7 Sale complete](#c7-sale-complete-overlay) · [C.8 Bill history & edit](#c8-bill-history-overlay-and-edit-mode) · [C.9 Cashier menu](#c9-cashier-menu-popover) · [C.10 Counter devices](#c10-counter-devices-popover) · [C.11 Toasts & sounds](#c11-toasts-and-sounds) · [C.12 Connectivity state](#c12-cant-reach-the-server-blocking-state-adr-007) · [C.13 Forced sign-out](#c13-forced-sign-out-and-unpairing) · [C.14 Prototype-only items removed](#c14-prototype-only-items-and-whatsapp-items-not-rendered) · [C.15 Responsive & Android tablet](#c15-responsive-behaviour-and-the-android-tablet) · [C.16 New copy register](#c16-register-of-new-ui-copy-introduced-by-this-spec) · [C.17 Product open-question decisions](#c17-decisions-on-the-product-open-questions-b1b20-d1d13)
- [D. Hardware integration](#d-hardware-integration)
  - [D.1 ScaleAdapter](#d1-scaleadapter) · [D.2 WebSerialScale](#d2-webserialscale) · [D.3 ManualScale & DemoScale](#d3-manualscale-and-demoscale) · [D.4 PrinterAdapter](#d4-printeradapter) · [D.5 BrowserPrintPrinter](#d5-browserprintprinter) · [D.6 What is printed when](#d6-what-is-printed-when) · [D.7 `@vp/receipt`](#d7-the-vpreceipt-package) · [D.8 Counter PC setup](#d8-counter-pc-setup)
- [E. Frontend engineering](#e-frontend-engineering)
  - [E.1 API contracts consumed](#e1-api-contracts-consumed) · [E.2 State synchronisation](#e2-state-synchronisation) · [E.3 Interaction handling](#e3-user-interaction-handling) · [E.4 Performance budgets](#e4-performance-budgets-and-measurement) · [E.5 POS UI primitives](#e5-component-reuse-inside-pos-pos-owned-primitives) · [E.6 Data persistence](#e6-data-persistence) · [E.7 Offline behaviour](#e7-offline-behaviour-adr-007) · [E.8 Testing strategy](#e8-testing-strategy) · [E.9 POS code-quality rules](#e9-code-quality-rules-specific-to-pos) · [E.10 Dependencies](#e10-runtime-dependencies)
- [F. Developer workflow](#f-developer-workflow)
- [Definition of Done for POS Frontend features](#definition-of-done-for-pos-frontend-features)
- [How to Work with AI Coding Agents](#how-to-work-with-ai-coding-agents)
- [Open decisions affecting this app](#open-decisions-affecting-this-app)
- [Appendix Z — Proposed changes to foundation documents or to 06](#appendix-z--proposed-changes-to-foundation-documents-or-to-06)

---

## A. POS overview

### A.1 Business purpose

Veggie Point is one neighbourhood vegetable and grocery shop in Andheri, Mumbai, selling loose produce by weight and packaged goods by count, priced in ₹. The POS is the **counter billing** application that runs on "Counter 1", "Counter 2" and "Counter 3" ([overview](../pos/overview.md)). Its job, in order of importance:

1. **Fast, accurate billing** of weighed (kg / g) and counted (pc, bunch, dozen, pkt) goods from product tiles, Hinglish search and a USB weighing scale [Confirmed].
2. **Accountability per cashier** — "Each cashier bills under their own ID. Bills and edits are logged to it." [Confirmed].
3. **Customer capture** — a 10-digit mobile number for every bill [Confirmed].
4. **Taking payment** by "Cash", "UPI" or "Cash + UPI" and **printing the bill** on a thermal printer [Confirmed; Print only per ADR-010].
5. **Controlled after-sale corrections** — reprint (DUPLICATE), edit, refund, collect, void, with a manager/owner approval PIN where the confirmed rule demands it [Confirmed].
6. **Live obedience to the back office** — prices, availability, stock, cashier/counter control changes appear immediately; a lock or sign-out from Admin ends the counter session at once [Confirmed].

### A.2 Target users

| User | How they use the POS | Notes |
|---|---|---|
| **Cashier** (`role: 'cashier'`) | Signs in with a 4-digit PIN on the paired counter; bills; edits own bills within the confirmed limits | Sample: Ramesh, Pooja, Imran |
| **Manager-role cashier** (`role: 'manager'`) | Bills like a cashier; never needs an approval PIN; types her own PIN on another cashier's screen to approve a restricted edit | Sample: Sunita |
| **Owner** | **Never signs in to POS.** Types the owner approval PIN into the edit approval pad only | Sample: Anil Shah |
| **Customer** | Passive: gives the mobile number, pays, receives the printed bill | — |
| **Back-office user** | Indirect: Admin changes reach the counter through the POS Backend's SSE stream | — |

Permission matrix: [roles-permissions](../pos/roles-permissions.md). The frontend only **previews** permissions; the POS Backend decides ([02 §7.2](02_SYSTEM_ARCHITECTURE.md#72-pos-permissions)).

### A.3 POS workflows implemented

| # | Workflow | Product doc | Screens in this spec |
|---|---|---|---|
| W0 | Pair the counter device (new, [Open] OD-06) | [02 §6.2](02_SYSTEM_ARCHITECTURE.md#62-pos-terminals-and-cashiers-decision--adr-006) | [C.1](#c1-pairing-screen-new-od-06) |
| W1 | Open a counter (sign in) | [workflows W1](../pos/workflows.md#w1--open-a-counter-sign-in) | [C.2](#c2-sign-in-to-a-counter) |
| W2 | Sign out / switch cashier | [W2](../pos/workflows.md#w2--sign-out--switch-cashier) | [C.9](#c9-cashier-menu-popover) |
| W3 | Forced sign-out from the back office | [W3](../pos/workflows.md#w3--forced-sign-out-from-the-back-office) | [C.13](#c13-forced-sign-out-and-unpairing) |
| W4 | Counter sale end-to-end | [W4](../pos/workflows.md#w4--counter-sale-end-to-end) | [C.3](#c3-billing-screen) → [C.7](#c7-sale-complete-overlay) |
| W5 | Add a weighed item | [W5](../pos/workflows.md#w5--add-a-weighed-item) | [C.4](#c4-weight-entry-modal) |
| W6 | Attach the customer mobile | [W6](../pos/workflows.md#w6--attach-the-customer-mobile) | [C.5](#c5-customer-mobile-modal) |
| W7 | Take payment | [W7](../pos/workflows.md#w7--take-payment) | [C.6](#c6-payment-panel) |
| W8 | Deliver the bill after sale (**print only** in v1) | [W8](../pos/workflows.md#w8--deliver-the-bill-after-sale) | [C.7](#c7-sale-complete-overlay), [D.6](#d6-what-is-printed-when) |
| W9 | Find or reprint a past bill (WhatsApp part not rendered) | [W9](../pos/workflows.md#w9--find-reprint-or-whatsapp-a-past-bill) | [C.8](#c8-bill-history-overlay-and-edit-mode) |
| W10 | Edit a bill (return, refund, collect, void) | [W10](../pos/workflows.md#w10--edit-a-bill-return-refund-collect-void) | [C.8 edit mode](#c86-edit-mode) |
| W11 | Concurrent edit conflict | [W11](../pos/workflows.md#w11--concurrent-edit-conflict) | [C.8.9](#c89-edit-save-flow-and-responses) |
| W12 | Set up the weighing scale | [W12](../pos/workflows.md#w12--set-up-the-weighing-scale) | [C.10](#c10-counter-devices-popover), [D.2](#d2-webserialscale) |
| W13 | Price or availability change during billing | [W13](../pos/workflows.md#w13--price-or-availability-change-during-billing) | [C.3.5](#c35-product-tiles), [E.2](#e2-state-synchronisation) |

### A.4 Application boundaries

| Inside `apps/pos-web` | Outside (never in this app) |
|---|---|
| One fixed 1366 × 768 screen with overlays, keyboard-first and touch | Any Admin page or Admin API call ([ADR-001](decisions/README.md#adr-001--two-backends-one-postgresql-database-schema-ownership), [02 §2](02_SYSTEM_ARCHITECTURE.md#2-the-four-applications)) |
| Cart, weight capture, customer capture, payment UI — all as **client state until the sale is sent** | Bill numbers, amounts of record, stock decisions, approval decisions ([02 §9](02_SYSTEM_ARCHITECTURE.md#9-financial-correctness-rules)) |
| Scale (Web Serial) and printer (browser print) adapters ([02 §10](02_SYSTEM_ARCHITECTURE.md#10-hardware-boundary-pos)) | ESC/POS, QZ Tray, WebUSB printing (future adapters) |
| Receipt rendering from the **server's bill response** through `@vp/receipt` | Receipt rendering from cart data |
| PWA app-shell caching and update prompt | Offline billing, IndexedDB catalogue or sale queue ([ADR-007](decisions/README.md#adr-007--no-offline-billing-in-v1)) |
| UPI QR **image** generation from `shop.upiId` + server amount ([Open] OD-15) | UPI gateway, auto-confirmation, card payments |

### A.5 Relationship with the POS Backend

- The POS Backend (`apps/pos-api`) is the **only** server this app calls: same-origin `https://pos.<domain>/api/pos/v1` ([ADR-012](decisions/README.md#adr-012--deployment-and-observability)). Every endpoint, field and error code used here is defined in [06 §D](06_POS_BACKEND_SPEC.md#d-api-contracts) and typed by `@vp/pos-contracts`.
- Authentication is two HttpOnly cookies set by the backend: `vp_pos_device` (paired device) and `vp_pos_sid` (cashier session). The frontend never reads or stores them ([06 F.1](06_POS_BACKEND_SPEC.md#f1-device-token-and-cashier-session-cookies)).
- **Frontend totals, approval hints and stock warnings are previews.** The backend recomputes everything; what is displayed after a sale/edit and what is printed is the **server's response** ([02 §9 F4](02_SYSTEM_ARCHITECTURE.md#9-financial-correctness-rules), [06 C.7](06_POS_BACKEND_SPEC.md#c7-complete-sale)).
- Live data arrives as **invalidation hints** over SSE (`GET /events/stream`); `session.ended` is the only event acted on immediately ([13 §7](13_API_CONTRACT_STRATEGY.md#7-real-time-event-contracts-sse)).
- Responsibilities the backend expects from this app ([06 Ownership](06_POS_BACKEND_SPEC.md#other-teams-responsibilities-this-backend-depends-on)): one `txn` per payment-panel opening reused on every retry; one `Idempotency-Key` per user action; receipts rendered only from server responses; SSE events treated as hints except `session.ended` (acted on only when `payload.sessionId` equals the current session); heartbeat every 20 s. All five are specified below.

### A.6 Relationship with shared packages

| Package | How `pos-web` uses it | Rule |
|---|---|---|
| `@vp/pos-contracts` | Request/response Zod schemas, endpoint descriptors, fixtures (MSW) | Read-only for this team; changes via contract PR co-reviewed by POS FE ([13 §1](13_API_CONTRACT_STRATEGY.md#1-contract-first-principle)) |
| `@vp/api-core` | `ErrorEnvelope`, `ERROR_CODES`, `SseEnvelope` + event payload schemas, primitives (`Paise`, `QtyMilli`, `BillNo`, `MobileNumber`) | Read-only |
| `@vp/domain` | `lineAmount`, `billTotals`, `needsApproval`, `formatInr`, `formatQty`, `businessDate`, mobile formatting, units | Read-only; **never re-implement** a calculation locally ([11 §3](11_ENGINEERING_STANDARDS.md#3-architecture-rules) R3) |
| `@vp/ui-tokens` | `tokens.css` incl. `[data-density="pos"]`, `fonts.css` (self-hosted), icons (1.75 stroke), `Logo` | Co-owned with Admin FE; token changes via joint PR |
| `@vp/receipt` | `<ThermalReceipt>` + `ReceiptModel` for printing | **Owned by this team**; Admin FE reuses it for Invoices previews ([D.7](#d7-the-vpreceipt-package)) |
| `@vp/admin-contracts`, `@vp/database`, `@vp/server-core` | — | Forbidden imports (dependency-cruiser `no-cross-contracts`, `no-frontend-to-server`, [07 §5.2](07_PNPM_WORKSPACE_ARCHITECTURE.md#52-forbidden-ci-fails)) |

---

## Ownership & Responsibility Boundaries

### Owns

| Object | Kind | Notes |
|---|---|---|
| `apps/pos-web/**` | Application code, tests, MSW handlers, Playwright E2E, PWA manifest | Feature folders per [08 §2.2](08_TEAM_COLLABORATION_GUIDELINES.md) (B.1) |
| `packages/receipt/**` (`@vp/receipt`) | Shared package: `ReceiptModel`, `<ThermalReceipt>`, print CSS | Changes in their own PR; Admin FE is a required reviewer ([07 §12.4](07_PNPM_WORKSPACE_ARCHITECTURE.md#124-codeowners-initial)) |
| POS-owned UI primitives | Button, Chip, SegmentedControl, Keypad, PinDots, Modal, Popover, Toast, Notice, EmptyState, StatusChip, Kbd | Not shared with Admin ([ADR-011](decisions/README.md#adr-011--shared-package-policy)) |
| Scale and printer adapters | `ScaleAdapter`, `WebSerialScale`, `ManualScale`, `DemoScale` (non-production), `PrinterAdapter`, `BrowserPrintPrinter`, `ScreenPreviewPrinter` (non-production) | [ADR-009](decisions/README.md#adr-009--pos-hardware-behind-adapters) |
| Client UI state machine and stores | `session`, `cart`, `payment`, `scale`, `ui` Zustand stores | [ADR-008](decisions/README.md#adr-008--frontend-stack) |
| The POS E2E suite | Playwright journeys 2–8 of [11 §7.1](11_ENGINEERING_STANDARDS.md#71-pyramid) | Uses Admin UI in a second browser context where a journey needs it |
| `vp-pos-web` GlitchTip project configuration (client side) | DSN, release, scrubbing | [02 §13](02_SYSTEM_ARCHITECTURE.md#13-observability-glitchtip) |
| `.interface-design/system.md` | Design-truth file | Co-owned with Admin FE ([ADR-014](decisions/README.md#adr-014--ai-assisted-development-workflow)) |

### Consumes

| Endpoint (06 D.1 #) | Used for |
|---|---|
| 1 `POST /device/pairing` | Pairing screen |
| 2 `GET /device` | Printer width, shop header, UPI id |
| 3 `POST /device/heartbeat` | 20 s liveness, session-state backstop, `minClientVersion` |
| 4 `GET /session/options` | Sign-in counters and cashiers |
| 5 `POST /session` · 8 `DELETE /session` | Sign-in · sign-out |
| 6 `GET /session` · 7 `GET /session/summary` | Session restore + edit policy · cashier menu stats + next-bill preview |
| 9 `GET /catalog` | Tiles, search, weight modal, stock warning |
| 10 `GET /customers/lookup` | Customer mobile matches |
| 11 `POST /sales` | Complete sale |
| 19 `GET /sales/{txn}` | Resolve an unknown sale outcome before the next payment panel opens (PF-OQ-10) |
| 12 `GET /bills` · 13 `GET /bills/{billNo}` | Bill history list · detail |
| 15 `POST /bills/{billNo}/reprints` | Reprint (DUPLICATE) + audit |
| 16 `POST /bills/{billNo}/edits` | Edit / refund / collect / void |
| 17 `GET /events/stream` | Live invalidation, `session.ended` |
| 18 `GET /meta` | `minClientVersion`, connectivity probe |

Endpoint **14 `POST /bills/{billNo}/customer` is not called in v1**: its only design entry points are WhatsApp actions, which are not rendered (06 C.8 "dormant in v1", ADR-010).

| Package | Consumed parts |
|---|---|
| `@vp/pos-contracts` | All descriptors above + fixtures |
| `@vp/api-core` | Error envelope/registry, SSE envelope and event payload schemas, primitives |
| `@vp/domain` | Money, quantity, bill, approval, dates, mobile, units ([B.13](#b13-performance-architecture) lists the functions) |
| `@vp/ui-tokens` | Tokens, fonts, icons, Logo |

### Exposes

| Surface | Consumer | Contract |
|---|---|---|
| `@vp/receipt` (`ReceiptModel`, `<ThermalReceipt>`, `receiptTitle()`, `receipt-print.css`) | Admin Frontend (Invoices thermal preview) | [D.7](#d7-the-vpreceipt-package); breaking changes follow [13 §10](13_API_CONTRACT_STRATEGY.md#10-contract-change-process-and-compatibility)-style expand/contract with an Admin FE review |

Nothing else. `pos-web` publishes no API, no events and no other package.

### Must never implement

| Never | Owner / reason |
|---|---|
| **Amount authority** — sending client totals as truth, displaying a client-computed total after the server answered, printing from cart data | POS BE ([02 §9 F4](02_SYSTEM_ARCHITECTURE.md#9-financial-correctness-rules)); FE shows previews with the same `@vp/domain` functions and then the server response |
| **Bill numbering** — reserving or inventing a bill or credit-note number (the top-bar number is a preview from the server) | POS BE ([06 C.7](06_POS_BACKEND_SPEC.md#c7-complete-sale), [Confirmed] B4) |
| **Permission decisions** beyond a preview — e.g. skipping a save because "the user is not allowed", verifying an approval PIN locally, hard-coding approver names | POS BE ([06 C.11](06_POS_BACKEND_SPEC.md#c11-bill-edit--refund--collect--void)) |
| PIN comparison, PIN storage, demo PIN hints | POS BE / Admin ([Confirmed] D11, B13) |
| Admin features: prices, stock adjustments, cashier/terminal management, pairing-code generation, settings | Admin FE/BE |
| WhatsApp: any UI, code, dependency, `wa.me` link or test message | Excluded ([ADR-010](decisions/README.md#adr-010--whatsapp-excluded-from-v1)) |
| Direct database access, calls to the Admin API, imports from other apps | [ADR-001](decisions/README.md#adr-001--two-backends-one-postgresql-database-schema-ownership), [07 §5.2](07_PNPM_WORKSPACE_ARCHITECTURE.md#52-forbidden-ci-fails) |
| Offline billing: queued sales, provisional numbers, IndexedDB catalogue | [ADR-007](decisions/README.md#adr-007--no-offline-billing-in-v1) |
| Discounts, hold bill, card payments, udhaar sales at checkout, GST computation | Out of scope ([02 §14](02_SYSTEM_ARCHITECTURE.md#14-explicitly-out-of-scope), OD-07, OD-14, OD-32) |
| Storing tokens, PINs or customer data in `localStorage`/`sessionStorage`/IndexedDB | [11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules) Security |

### Other teams' responsibilities this app depends on

| Team | Responsibility |
|---|---|
| **POS Backend** | Endpoints, error codes and messages exactly as [06 §D](06_POS_BACKEND_SPEC.md#d-api-contracts); fixtures per status in `@vp/pos-contracts`; `session.ended` targeting; replay semantics for `txn` and `Idempotency-Key`; `nextBillNoPreview` in the sale response and summary; `edit.approverNames` and `edit.limitPaise` in `GET /session`. |
| **Admin Backend / Admin Frontend** | Pairing-code generation ("Pair device") and display as `XXXX-XXXX`; terminal `printer_width_mm`; shop profile and UPI id; reviewing `@vp/receipt` changes and mapping their invoice DTO → `ReceiptModel`. |
| **Tech lead** | `@vp/domain` functions listed in [B.13](#b133-domain-functions-used); `@vp/api-core` event payload schemas; `@vp/ui-tokens` POS density tokens (jointly); CI jobs for bundle budget and E2E with the POS test build ([Appendix Z](#appendix-z--proposed-changes-to-foundation-documents-or-to-06) Z-7). |

### Contracts to agree before implementation

| # | Contract | With | Content |
|---|---|---|---|
| FK1 | `@vp/pos-contracts` schemas + fixtures for 06 D.1 #1–#13, #15–#18 | POS BE | As 06 §D, plus Appendix Z-3/Z-4 field requirements (`cashier.shortName`, line `nameHi`) |
| FK2 | Event payload schemas for the POS audience ([06 B.10](06_POS_BACKEND_SPEC.md#b10-sse-stream)) | Tech lead | `session.ended {sessionId, terminalCode, reason, message}` and the others used in the invalidation map ([B.8.4](#b84-event--invalidation-map)) |
| FK3 | `@vp/domain` API used by the FE preview | Tech lead | Signatures in [B.13.3](#b133-domain-functions-used) |
| FK4 | `ReceiptModel` (`@vp/receipt`) | Admin FE | [D.7](#d7-the-vpreceipt-package) |
| FK5 | New UI copy introduced by production behaviour | Product owner | [C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec) (PF-OQ-1) and the [Decision] strings of 06 D.3 (PB-OQ-12) |

---

## B. Frontend architecture

Stack ([ADR-008](decisions/README.md#adr-008--frontend-stack)): React 19 + Vite + TypeScript strict; **no URL router** — one screen with overlays driven by a typed UI state machine in Zustand stores `session`, `cart`, `payment`, `scale`, `ui`; TanStack Query v5 for server state; CSS Modules + `@vp/ui-tokens` with `data-density="pos"`; `vite-plugin-pwa` (app shell + update prompt); Vitest + Testing Library + MSW; Playwright; `@sentry/react` → GlitchTip.

### B.1 Folder structure

Follows [07 §3.1](07_PNPM_WORKSPACE_ARCHITECTURE.md#31-application-skeletons-summary--each-spec-details-its-own) and the feature list of [08 §2.2](08_TEAM_COLLABORATION_GUIDELINES.md). A feature exposes its public surface only through `index.ts` (ESLint `no-restricted-imports` `@/features/*/*`, dependency-cruiser `no-deep-feature-import`).

```text
apps/pos-web/
├── package.json                     # @vp/pos-web; scripts: dev, dev:mock, build, build:test, preview, test, e2e, typecheck, lint, check:bundle
├── index.html                       # <html lang="en-IN" data-density="pos">, <div id="root">, theme-color #0F3D30
├── vite.config.ts                   # B.2
├── vitest.config.ts                 # jsdom, setupFiles test/setup.ts, coverage thresholds (E.8)
├── playwright.config.ts             # viewport 1366×768, chromium, webServer = preview of the test build
├── tsconfig.json                    # B.3
├── .env.example                     # 07 §10.1 variables with comments
├── CLAUDE.md                        # ≤ 15 lines: allowed paths + commands (10 §3)
├── public/
│   ├── manifest.webmanifest         # name "Veggie Point POS", display standalone, orientation landscape, start_url "/"
│   └── icons/                       # pwa-192.png, pwa-512.png, maskable-512.png (from @vp/ui-tokens Logo monogram)
├── scripts/
│   └── check-bundle.mjs             # gzip-size of initial chunks from dist/.vite/manifest.json; fails > 250 KB (E.4)
├── src/
│   ├── main.tsx                     # env parse → initGlitchTip → (mocks in non-prod) → createRoot → <App/>
│   ├── config/
│   │   └── env.ts                   # Zod EnvSchema over import.meta.env (B.2.3)
│   ├── app/
│   │   ├── App.tsx                  # <Providers><Canvas><ScreenHost/><OverlayHost/><BlockingHost/></Canvas></Providers>
│   │   ├── providers.tsx            # QueryClientProvider, top-level ErrorBoundary
│   │   ├── query-client.ts          # QueryClient defaults (B.6.1)
│   │   ├── boot.ts                  # bootstrap sequence (B.4.4)
│   │   ├── glitchtip.ts             # @sentry/react init + scrubbing (B.15)
│   │   ├── pwa.ts                   # registerSW (prompt mode) → ui store updateAvailable (B.14)
│   │   ├── version.ts               # APP_VERSION (define), compareVersions()
│   │   └── fakes.ts                 # HW_FAKES_ALLOWED = import.meta.env.MODE !== 'production' (D.3)
│   ├── features/
│   │   ├── shell/                   # top bar, canvas, overlay host, toasts, keyboard, SSE, heartbeat, connectivity
│   │   │   ├── index.ts
│   │   │   ├── components/          # Canvas.tsx(.module.css) TopBar.tsx CounterButton.tsx ScaleChip.tsx PrinterChip.tsx
│   │   │   │                        # NextBillNo.tsx UpdatePill.tsx ToastHost.tsx ConnectivityOverlay.tsx OverlayHost.tsx
│   │   │   │                        # ScreenHost.tsx OverlayErrorBoundary.tsx
│   │   │   ├── stores/ui-store.ts   # B.5.5 (+ ui-store.test.ts)
│   │   │   ├── keyboard/            # keymap.ts (pure resolver), use-global-keys.ts, keymap.test.ts
│   │   │   ├── sse/                 # sse-client.ts (fetch-based), sse-parser.ts, sse-invalidation.ts, *.test.ts
│   │   │   ├── heartbeat/use-heartbeat.ts
│   │   │   ├── connectivity/        # connectivity.ts (probe loop), use-connectivity.ts
│   │   │   ├── sounds/sound.ts      # WebAudio tick/chime/bop (C.11)
│   │   │   └── hooks/use-fit-scale.ts
│   │   ├── pairing/                 # C.1
│   │   │   ├── index.ts  components/PairingScreen.tsx(.module.css)  api/use-pair-device.ts  lib/pairing-code.ts(+test)
│   │   ├── sign-in/                 # C.2, C.13
│   │   │   ├── index.ts  components/SignInScreen.tsx CounterCard.tsx CashierCard.tsx PinPanel.tsx
│   │   │   ├── api/ session-keys.ts use-session-options.ts use-sign-in.ts use-sign-out.ts use-current-session.ts
│   │   │   ├── stores/session-store.ts (+test)      # B.5.1
│   │   │   └── lib/ ended-reasons.ts (+test) sign-in-validation.ts (+test)
│   │   ├── catalog/                 # C.3.4–C.3.5 tabs, tiles, search
│   │   │   ├── index.ts  components/CategoryTabs.tsx ProductGrid.tsx ProductTile.tsx(.module.css) NoMatch.tsx
│   │   │   ├── api/ catalog-keys.ts use-catalog.ts (ETag)  lib/ search.ts(+test) stock-label.ts(+test) price-flash.ts(+test)
│   │   ├── cart/                    # C.3.6 cart panel
│   │   │   ├── index.ts  components/CartPanel.tsx CartLine.tsx CartFooter.tsx CustomerButton.tsx
│   │   │   ├── stores/cart-store.ts (+test)          # B.5.2
│   │   │   └── lib/ cart-totals.ts(+test)            # preview via @vp/domain
│   │   ├── weight-entry/            # C.4
│   │   │   ├── index.ts  components/WeightEntryModal.tsx ScalePanel.tsx ManualPanel.tsx
│   │   │   └── lib/ weight-calc.ts(+test) typed-entry.ts(+test) hints.ts(+test)
│   │   ├── customer/                # C.5
│   │   │   ├── index.ts  components/CustomerMobileModal.tsx MatchList.tsx
│   │   │   ├── api/ customer-keys.ts use-customer-lookup.ts  lib/ mobile-entry.ts(+test)
│   │   ├── payment/                 # C.6
│   │   │   ├── index.ts  components/PaymentPanel.tsx CashBody.tsx UpiBody.tsx SplitBody.tsx UpiQr.tsx
│   │   │   ├── stores/payment-store.ts (+test)       # B.5.3
│   │   │   ├── api/use-complete-sale.ts (+test)      # txn retry policy (B.7.5)
│   │   │   └── lib/ txn.ts(+test) upi-payload.ts(+test) sale-request.ts(+test) cart-fingerprint.ts
│   │   ├── sale-complete/           # C.7
│   │   │   ├── index.ts  components/SaleCompleteOverlay.tsx  lib/split-line.ts(+test)
│   │   ├── bill-history/            # C.8 (lazy chunk)
│   │   │   ├── index.ts             # exports lazy(() => import('./BillHistoryOverlay'))
│   │   │   ├── BillHistoryOverlay.tsx
│   │   │   ├── components/ BillList.tsx BillRow.tsx BillDetail.tsx EditHistoryCard.tsx EditMode.tsx EditLine.tsx
│   │   │   │               DeltaCard.tsx ApprovalPinBlock.tsx
│   │   │   ├── api/ bill-keys.ts use-bills.ts use-bill.ts use-reprint.ts use-save-edit.ts
│   │   │   └── lib/ edit-draft.ts(+test) edit-preview.ts(+test) bill-labels.ts(+test) approver-text.ts(+test)
│   │   ├── cashier-menu/            # C.9
│   │   │   ├── index.ts  components/CashierMenu.tsx  api/use-session-summary.ts
│   │   └── devices/                 # C.10 (lazy chunk)
│   │       ├── index.ts  DevicesPopover.tsx  api/device-keys.ts use-device-config.ts
│   ├── hardware/
│   │   ├── scale/                   # D.1–D.3
│   │   │   ├── index.ts  scale-adapter.ts  web-serial-scale.ts  manual-scale.ts  demo-scale.ts  scale-line-parser.ts
│   │   │   ├── stability.ts  scale-store.ts (B.5.4)  use-scale.ts  *.test.ts
│   │   └── printer/                 # D.4–D.6
│   │       ├── index.ts  printer-adapter.ts  browser-print-printer.ts  screen-preview-printer.ts
│   │       ├── receipt-mapper.ts (BillDetail → ReceiptModel)  print-jobs.ts  use-printer.ts  *.test.ts
│   ├── shared/
│   │   ├── api/                     # B.7
│   │   │   ├── client.ts  api-error.ts  retry.ts  idempotency.ts  headers.ts  auth-router.ts  *.test.ts
│   │   ├── ui/                      # POS-owned primitives (E.5), one component per file + .module.css
│   │   ├── lib/                     # format.ts (thin wrappers over @vp/domain + Asia/Kolkata time), prefs.ts (B.5.6), ids.ts
│   │   └── types/                   # branded re-exports, global.d.ts (__APP_VERSION__)
│   └── mocks/                       # MSW (13 §9)
│       ├── browser.ts  handlers/ (device, session, catalog, customers, sales, bills, edits, events, meta)
│       ├── db.ts                    # stateful in-memory fixtures built from @vp/pos-contracts fixtures
│       └── sse-scripts.ts           # scripted event sequences (e.g. lock after 10 s)
└── test/
    ├── setup.ts  factories.ts  render.tsx (providers + MSW server)
    └── e2e/                         # Playwright journeys (E.8.4) + axe helper + admin-context helpers
```

### B.2 Vite configuration, PWA and environment

#### B.2.1 `vite.config.ts`

```ts
// apps/pos-web/vite.config.ts
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';
import pkg from './package.json' with { type: 'json' };

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (mode === 'production' && (env.VITE_API_MOCKS === 'true' || env.VITE_ENABLE_DEMO_SCALE === 'true')) {
    throw new Error('Mocks and the demo scale are not allowed in a production build');   // D.3
  }
  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',                         // update only when the cashier accepts (B.14)
        injectRegister: false,                          // registered from src/app/pwa.ts
        manifest: false,                                // public/manifest.webmanifest is the source
        workbox: {
          globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}'],   // app shell + self-hosted fonts
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [],                           // nothing from /api is ever cached (ADR-007)
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },   // calendar version, e.g. "2026.12.5" (B.14)
    css: { modules: { localsConvention: 'camelCaseOnly' } },
    server: {
      port: 5174, strictPort: true,
      proxy: { '/api/pos': { target: 'http://localhost:4002', changeOrigin: false } },   // same-origin cookies (07 §10.1)
    },
    preview: {
      port: 4174, strictPort: true,
      proxy: { '/api/pos': { target: 'http://localhost:4002', changeOrigin: false } },
    },
    build: {
      target: 'es2022',
      sourcemap: 'hidden',                              // uploaded to GlitchTip by CI, never served (02 §13)
      manifest: true,                                   // used by scripts/check-bundle.mjs
      rollupOptions: {
        output: { manualChunks: { react: ['react', 'react-dom'], query: ['@tanstack/react-query'] } },
      },
    },
  };
});
```

Notes:
- `Secure` cookies work on `http://localhost` in Chrome/Edge (localhost is a secure context), so the dev proxy keeps the production cookie model.
- The SSE stream passes through the Vite proxy unbuffered; no compression middleware is added.
- Modes: `development` (dev server), `test` (`vite build --mode test` — used by Playwright; hardware fakes allowed, [D.3](#d3-manualscale-and-demoscale)), `production`.

#### B.2.2 Path aliases

`@/*` → `src/*` (mirrored in `tsconfig.json`). Shared packages are imported by name (`@vp/domain`), never by relative path into `packages/`.

#### B.2.3 Environment validation

```ts
// src/config/env.ts — parsed once at module load; a parse failure throws before React renders
import { z } from 'zod';
const Bool = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');
const EnvSchema = z.object({
  VITE_API_BASE: z.string().startsWith('/').default('/api/pos/v1'),
  VITE_GLITCHTIP_DSN: z.union([z.string().url(), z.literal('')]).default(''),   // '' = GlitchTip disabled
  VITE_RELEASE: z.string().min(1).default('pos-web@dev'),
  VITE_API_MOCKS: Bool,
  VITE_ENABLE_DEMO_SCALE: Bool,
});
export const env = EnvSchema.parse(import.meta.env);
```

Only the five variables of [07 §10.1](07_PNPM_WORKSPACE_ARCHITECTURE.md#101-variables) exist; all are non-secret. `VITE_API_MOCKS` and `VITE_ENABLE_DEMO_SCALE` are honoured only when `HW_FAKES_ALLOWED` ([D.3](#d3-manualscale-and-demoscale)).

#### B.2.4 PWA

- Installable app shell (Chrome/Edge "Install app"; Android Chrome "Add to home screen"). `display: standalone`, `orientation: landscape`, `background_color #E8EDE9`, `theme_color #0F3D30`.
- Precache: built JS/CSS/HTML, self-hosted fonts from `@vp/ui-tokens`, icons. **No API caching** (`/api/**` is network-only by default and excluded from navigation fallback) — [ADR-007](decisions/README.md#adr-007--no-offline-billing-in-v1).
- Update: `registerType: 'prompt'`; `src/app/pwa.ts` calls `registerSW({ onNeedRefresh })` and sets `ui.updateAvailable = true`; the update pill is specified in [B.14](#b14-minclientversion-and-the-update-prompt).

### B.3 TypeScript configuration

```jsonc
// apps/pos-web/tsconfig.json
{
  "extends": "@vp/tsconfig/react.json",       // strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, … (07 §7)
  "compilerOptions": {
    "noEmit": true,
    "baseUrl": ".",
    "paths": { "@/*": ["./src/*"] },
    "types": ["vite/client", "vite-plugin-pwa/client", "@testing-library/jest-dom"]
  },
  "include": ["src", "test", "vite.config.ts", "vitest.config.ts", "playwright.config.ts"]
}
```

`src/shared/types/global.d.ts` declares `declare const __APP_VERSION__: string;`. No flag of `@vp/tsconfig/base.json` is weakened ([11 §2](11_ENGINEERING_STANDARDS.md#2-typescript)).

### B.4 Screen and overlay state machine

#### B.4.1 Layers and z-order (from the design)

The POS is one fixed canvas with **layers**. Each layer holds at most one thing; layers stack in the design's z-order ([pages/README](../pos/pages/README.md), design extraction A.8). Two layers are new in production.

| z | Layer | Contents | Covers |
|---|---|---|---|
| 0 | `screen` | `booting` · `pairing` (new) · `signIn` · `billing` | Whole canvas (pairing/sign-in render at z 40) |
| 5 / 6 | `panel` | `payment` (5) · `saleComplete` (6) | Product area only — the cart stays visible |
| 15 | `history` | `view` · `edit` | Below the top bar, full width |
| 20 / 21 | `modal` (weight) | `weightEntry` scrim 20 / card 21 | Canvas |
| 24 / 25 | `popover` | `cashierMenu` · `devices` (click-catcher 24 / card 25) | Canvas |
| 26 / 27 | `modal` (customer) | `customerMobile` scrim 26 / card 27 | Canvas |
| 30 | `toast` | one toast | Top centre |
| 40 | `screen` (auth) | `pairing` · `signIn` | Whole canvas |
| 45 | `blocking` (new) | `connectivity` | Whole canvas ([C.12](#c12-cant-reach-the-server-blocking-state-adr-007)) |

Weight entry and customer mobile share the `modal` layer (only one can be open — the design's keyboard handler never allows both); they render at their designed z-indices.

#### B.4.2 Typed state (discriminated unions)

```ts
// src/features/shell/stores/ui-store.ts (types)
export type Screen =
  | { kind: 'booting' }
  | { kind: 'pairing'; notice: string | null }            // notice: pill after an unpair (C.13)
  | { kind: 'signIn'; notice: string | null }             // notice: forced sign-out pill (C.13)
  | { kind: 'billing' };

export type PrintStatus = 'printing' | 'printed' | 'failed';
export type Panel =
  | { kind: 'none' }
  | { kind: 'payment' }                                    // data lives in the payment store (B.5.3)
  | { kind: 'saleComplete'; billNo: BillNo; changePaise: number; print: PrintStatus; held: boolean };

export type BillScope = 'mine' | 'counter' | 'all';
export interface EditDraft {
  billNo: BillNo;
  expectRev: number;                                       // rev shown when edit mode opened
  qtyByLine: Readonly<Record<number, number>>;             // lineNo → new qtyMilli (absent = unchanged)
  settlementMode: 'cash' | 'upi' | null;                   // null = use the confirmed default (C.8.6)
  reason: EditReason;                                      // 'customer_changed_mind' default
  pin: string;                                             // 0–4 digits, never persisted, never logged
  pinMessage: { text: string; tone: 'error' | 'neutral' } | null;
  approval: { reasonText: string; approverNames: readonly string[] } | null; // from APPROVAL_REQUIRED (C.8.9)
  idempotencyKey: string | null;                           // set on Save press, reused on auto-retry (B.7.5)
  saving: boolean;
}
export type History =
  | { kind: 'closed' }
  | { kind: 'view'; scope: BillScope; q: string; selected: BillNo | null }
  | { kind: 'edit'; scope: BillScope; q: string; selected: BillNo; draft: EditDraft };

export type WeightMode = 'kg' | 'g' | 'amt';
export type Modal =
  | { kind: 'none' }
  | { kind: 'weightEntry'; productId: number; source: 'scale' | 'manual'; mode: WeightMode; entry: string; shake: number }
  | { kind: 'customerMobile'; mode: 'bill' | 'pay'; digits: string; name: string; error: string | null; shake: number };

export type Popover = { kind: 'none' } | { kind: 'cashierMenu' } | { kind: 'devices' };
export type Blocking = { kind: 'none' } | { kind: 'connectivity'; since: number; probing: boolean };

export interface UiState {
  screen: Screen; panel: Panel; history: History; modal: Modal; popover: Popover; blocking: Blocking;
  toast: { id: number; text: string } | null;
  updateAvailable: boolean;  updateRequired: boolean;      // B.14
}
```

Rules enforced by the store's actions (not by components):

| # | Invariant |
|---|---|
| I1 | `screen.kind !== 'billing'` ⇒ `panel`, `history`, `modal`, `popover` are all closed. Entering `pairing`/`signIn` resets them (forced sign-out closes payment, Bill history, edit, menu — [Confirmed] F2). |
| I2 | `history.kind !== 'closed'` ⇒ `modal.kind !== 'weightEntry'` (opening Bill history closes the weight modal — [Decision] PF-OQ-11). |
| I3 | `modal.kind === 'customerMobile'` can coexist with `panel.kind === 'payment'` (opened from the payment customer chip). |
| I4 | Opening any popover closes the other popover; opening Bill history closes popovers ([Confirmed] L423 `menu:false`). |
| I5 | `panel.kind === 'saleComplete'` ⇒ `modal.kind === 'none'` and payment store reset. |
| I6 | `blocking.kind === 'connectivity'` freezes interaction (global key handler only accepts Enter = "Try again") but **does not clear** any layer or store: the cart, payment draft and txn survive ([ADR-007](decisions/README.md#adr-007--no-offline-billing-in-v1)). |
| I7 | `history.kind === 'edit'` ⇒ scope chips, search and row selection are inert ([Decision] PF-OQ-7, fixes D7). |

#### B.4.3 State diagram

```mermaid
stateDiagram-v2
    [*] --> Booting
    Booting --> Pairing : GET /device 401 DEVICE_NOT_PAIRED
    Booting --> SignIn : GET /session 401 UNAUTHENTICATED or SESSION_ENDED
    Booting --> Billing : GET /session 200
    Pairing --> SignIn : POST /device/pairing 201
    SignIn --> Billing : POST /session 201
    Billing --> SignIn : Sign out or session.ended or 401 SESSION_ENDED
    Billing --> Pairing : 401 DEVICE_NOT_PAIRED
    SignIn --> Pairing : 401 DEVICE_NOT_PAIRED

    state Billing {
        [*] --> Base
        Base --> Payment : Pay or F12 with customer
        Base --> CustomerMobile : F4 or Pay without customer
        CustomerMobile --> Payment : save in pay mode
        CustomerMobile --> Base : save in bill mode or Esc
        Payment --> CustomerMobile : customer chip
        Payment --> Base : Back or Esc
        Payment --> SaleComplete : POST /sales 201 or 200
        SaleComplete --> Base : 3.2 s, any key, click, New bill
        Base --> WeightEntry : tap kg or g tile
        WeightEntry --> Base : Add or Esc
        Base --> HistoryView : Bill history or F6
        Payment --> HistoryView : F6
        HistoryView --> HistoryEdit : Edit bill or E
        HistoryEdit --> HistoryView : Save 201, Cancel, Esc, conflict
        HistoryView --> Base : Billing, Esc or F6
        Base --> CashierMenu : counter button
        Base --> Devices : scale or printer chip
        CashierMenu --> Base : click outside
        Devices --> Base : click outside
    }

    note right of Billing
        z-order: Payment 5, SaleComplete 6, History 15,
        WeightEntry 20-21, Menu and Devices 24-25,
        CustomerMobile 26-27, Toast 30, Pairing and SignIn 40,
        Connectivity 45 overlays any state and keeps all state
    end note
```

#### B.4.4 Bootstrap sequence (`src/app/boot.ts`)

| Step | Call | Result |
|---|---|---|
| 1 | `GET /meta` | Store `minClientVersion`; if the app is older → `updateRequired` ([B.14](#b14-minclientversion-and-the-update-prompt)). Network failure → `blocking: connectivity`, retry loop, then continue. |
| 2 | `GET /device` | `401 DEVICE_NOT_PAIRED` → `screen: pairing`. `200` → cache `deviceKeys.config`; start SSE ([B.8](#b8-sse-client)) and heartbeat ([E.2](#e2-state-synchronisation)). |
| 3 | `GET /session` | `200` → `session.signedIn(sessionId)`, `screen: billing`, prefetch `GET /catalog` and `GET /session/summary`. `401 UNAUTHENTICATED` → `screen: signIn` (no notice). `401 SESSION_ENDED` → `screen: signIn` with the reason's message ([C.13](#c13-forced-sign-out-and-unpairing)). |
| 4 | `GET /session/options` | Prefetched whenever `screen = signIn`. |

The `booting` screen renders the canvas background and the reversed monogram tile centred (no text, no spinner for the first 400 ms; after 400 ms a 24 px `vpSpin` spinner) — [Decision] (design shows no loading state, [billing](../pos/pages/billing.md) "Loading: not shown in design").

### B.5 Zustand stores

Rules ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules)): **server data stays in TanStack Query** — stores hold client state and identifiers only. Each store is created with `create<State & Actions>()(…)` without middleware except `subscribeWithSelector` where the SSE/keyboard code subscribes outside React. Components select narrowly (`useCartStore((s) => s.lines)`), never the whole store. Every action is a pure state transition unit-tested in `*-store.test.ts`.

#### B.5.1 `session` store (`features/sign-in/stores/session-store.ts`)

```ts
type SessionStatus = 'unknown' | 'unpaired' | 'signedOut' | 'signedIn';
interface SessionState {
  status: SessionStatus;
  sessionId: number | null;            // compared with session.ended payload.sessionId (06 B.7)
  terminalCode: string | null;         // paired terminal (from GET /device or session) — used for txn prefix
}
interface SessionActions {
  pairedAs(terminalCode: string): void;          // after POST /device/pairing or GET /device
  signedIn(sessionId: number, terminalCode: string): void;
  signedOut(): void;                              // own sign-out
  ended(message: string | null): void;            // forced: status signedOut + ui.toSignIn(message) (C.13)
  unpaired(notice: string | null): void;          // DEVICE_NOT_PAIRED: clear queries, ui.toPairing(notice)
}
```

Cashier, terminal and shop **data** come from `useCurrentSession()` (`GET /session`) and `useDeviceConfig()` (`GET /device`), not from this store.

#### B.5.2 `cart` store (`features/cart/stores/cart-store.ts`)

```ts
type Unit = 'kg' | 'g' | 'piece' | 'bunch' | 'dozen' | 'packet';
type EntryMode = 'scale' | 'typed_weight' | 'typed_amount' | 'count';
interface CartLine {
  key: string;                    // local id (crypto.randomUUID), React key only — never sent
  productId: number;
  name: string; nameHi: string | null; unit: Unit;   // snapshot for display while the line lives
  unitPricePaise: number;         // price captured when the line was added ([Confirmed] L335, 02 §9 F5)
  qtyMilli: number;               // integer milli-units (02 §9 F2)
  entryMode: EntryMode;
}
interface Customer { mobile: string; name: string | null; nameKnown: boolean }  // nameKnown = stored real name
interface CartState { lines: readonly CartLine[]; selectedKey: string | null; customer: Customer | null }
interface CartActions {
  addCounted(p: CatalogProduct): void;            // +1000 milli; merges with an existing line of the product ([Confirmed] F7)
  addWeighed(p: CatalogProduct, qtyMilli: number, entryMode: Exclude<EntryMode, 'count'>): void;  // always a new line (D4)
  select(key: string): void;
  removeSelected(): void;  remove(key: string): void;
  clearLines(): void;                             // "Clear" / Esc — customer kept ([Confirmed] L646)
  setCustomer(c: Customer): void;
  resetForNewBill(): void;                        // lines, selection AND customer (New bill, [Confirmed] L370)
  resetForSignIn(): void;                         // lines, selection AND customer ([Decision] fixes B5/B6)
}
```

Derived selectors (not stored): `selectTotals` → `billTotals(lines.map(l => lineAmount(l.unitPricePaise, l.qtyMilli)))` from `@vp/domain`; `selectLineCount`; `selectQtyInCart(productId)` (stock warning). The `unitPricePaise` captured at add time is what `POST /sales` sends; later price changes never reprice the line (W13).

#### B.5.3 `payment` store (`features/payment/stores/payment-store.ts`)

```ts
type PaymentMode = 'cash' | 'upi' | 'split';
type Submission =
  | { status: 'idle' }
  | { status: 'submitting'; attempt: 1 | 2 | 3 }
  | { status: 'failed'; message: string; outcome: 'definitive' | 'unknown' };  // unknown = no server answer
interface PaymentState {
  txn: string | null;              // generated when the panel opens; reused for every retry (B.7.5)
  mode: PaymentMode;
  tenderedRupees: string;          // digits only, ≤ 6, leading zeros stripped ([Confirmed] L438)
  splitCashRupees: string;         // digits only, ≤ 6
  submission: Submission;
  unresolved: { txn: string; fingerprint: string } | null;   // last panel whose outcome is unknown (PF-OQ-10)
}
interface PaymentActions {
  open(terminalCode: string, fingerprint: string): void; // txn = unresolved?.fingerprint === fingerprint ? unresolved.txn : newTxn()
  close(): void;                     // refused while submitting; keeps `unresolved` when outcome unknown
  setMode(m: PaymentMode): void;     // amounts kept when switching ([Confirmed] L636)
  typeDigit(d: string): void;  backspace(): void;
  setTendered(rupees: number): void; setSplitCash(rupees: number): void;   // chips replace, not add
  submitting(attempt: 1 | 2 | 3): void;  failed(message: string, outcome: 'definitive' | 'unknown'): void;
  succeeded(): void;                 // clears txn, amounts, unresolved
}
```

`txn` format (`lib/txn.ts`): `` `${terminalCode}-${Date.now().toString(36)}-${random4}` `` where `random4` is 4 chars of base36 from `crypto.getRandomValues` — matches the server regex `^POS-\d{2}-[0-9a-z]{6,12}-[0-9a-z]{4}$` ([06 C.7](06_POS_BACKEND_SPEC.md#c7-complete-sale)). Unit test asserts the regex for 10 000 generated values.

#### B.5.4 `scale` store (`hardware/scale/scale-store.ts`)

```ts
type ScaleKind = 'webserial' | 'manual' | 'demo';
type ScaleConnection = 'unsupported' | 'disconnected' | 'connecting' | 'connected' | 'error';
interface ScaleState {
  kind: ScaleKind;
  enabled: boolean;               // "Turn off · type weights" / "Turn on" — persisted pref (B.5.6)
  connection: ScaleConnection;
  reading: { grossMilli: number; stable: boolean; at: number } | null;
  tareMilli: number;              // kept across items of one bill; cleared at New bill and sign-out (PF-OQ-5)
  lastRawLine: string | null;     // non-production builds only (12 §7 debugging)
}
interface ScaleActions {
  setEnabled(on: boolean): void;  toggleTare(): void;  clearTare(): void;
  reading(r: { grossMilli: number; stable: boolean }): void;  markUnstable(): void;   // "Weigh again"
  connection(c: ScaleConnection, kind: ScaleKind): void;
}
```

Derived: `netMilli = max(0, grossMilli − tareMilli)`; `status = netMilli <= 0 ? 'EMPTY' : stable ? 'STEADY' : 'SETTLING'` ([Confirmed] L555). `scaleReady = enabled && connection === 'connected'`.

#### B.5.5 `ui` store

State as in [B.4.2](#b42-typed-state-discriminated-unions). Actions (each enforces I1–I7):

| Action | Effect |
|---|---|
| `toPairing(notice)`, `toSignIn(notice)`, `toBilling()` | Screen change; resets layers per I1 |
| `openPayment()`, `closePanel()`, `showSaleComplete(billNo, changePaise)`, `setPrintStatus(s)`, `holdSaleComplete()` | Panel layer |
| `openHistory()`, `closeHistory()`, `setScope(s)`, `setQuery(q)`, `selectBill(no)`, `startEdit(bill)`, `cancelEdit()`, `patchDraft(p)`, `finishEdit()` | History layer |
| `openWeight(productId, source, mode)`, `openCustomer(mode, prefill)`, `patchModal(p)`, `shakeModal()`, `closeModal()` | Modal layer |
| `togglePopover(kind)`, `closePopover()` | Popover layer |
| `showConnectivity()`, `hideConnectivity()` | Blocking layer |
| `toast(text)` | Replaces any current toast; auto-clears after **2600 ms** ([Confirmed] L328) |
| `setUpdateAvailable()`, `setUpdateRequired()` | [B.14](#b14-minclientversion-and-the-update-prompt) |

#### B.5.6 Persisted preferences (`shared/lib/prefs.ts`)

The **only** client persistence ([E.6](#e6-data-persistence)): `localStorage['vp.pos.prefs.v1'] = { scaleEnabled: boolean, soundsMuted: boolean }`, read/written inside `try/catch`, parsed with Zod (invalid → defaults `{ scaleEnabled: true, soundsMuted: false }`).

### B.6 TanStack Query (server state)

#### B.6.1 Client defaults (`src/app/query-client.ts`)

```ts
new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: true,                     // cheap: catalogue answers 304
      refetchOnReconnect: true,
      retry: (count, err) => isRetryableRead(err) && count < 2,        // B.7.5
      retryDelay: (attempt) => [500, 1500][attempt] ?? 1500,
    },
    mutations: { retry: false },                      // mutation retries are explicit (B.7.5)
  },
});
```

#### B.6.2 Query keys (per-feature factories)

```ts
export const metaKeys     = { meta: ['meta'] as const };
export const deviceKeys   = { config: ['device', 'config'] as const };
export const sessionKeys  = {
  all: ['session'] as const,
  options: ['session', 'options'] as const,
  current: ['session', 'current'] as const,
  summary: ['session', 'summary'] as const,
};
export const catalogKeys  = { all: ['catalog'] as const };
export const customerKeys = { lookup: (digits: string) => ['customers', 'lookup', digits] as const };
export const billKeys     = {
  all: ['bills'] as const,
  lists: ['bills', 'list'] as const,
  list: (scope: BillScope, q: string) => ['bills', 'list', { scope, q }] as const,
  detail: (billNo: BillNo) => ['bills', 'detail', billNo] as const,
};
```

#### B.6.3 Queries

| Hook | Endpoint | Key | Options | Used by |
|---|---|---|---|---|
| `useMeta` | `GET /meta` | `metaKeys.meta` | `staleTime: Infinity`; refreshed by heartbeat | boot, B.14 |
| `useDeviceConfig` | `GET /device` | `deviceKeys.config` | `staleTime: Infinity` (SSE-driven) | top bar, devices, printer, UPI |
| `useSessionOptions` | `GET /session/options` | `sessionKeys.options` | enabled only on sign-in screen; `staleTime: 0` | C.2 |
| `useCurrentSession` | `GET /session` | `sessionKeys.current` | `staleTime: Infinity` (SSE + heartbeat) | top bar, edit preview, receipt mapping |
| `useSessionSummary` | `GET /session/summary` | `sessionKeys.summary` | `staleTime: 0` when the menu opens; also feeds next-bill preview | C.3.2, C.9 |
| `useCatalog` | `GET /catalog` (ETag) | `catalogKeys.all` | `staleTime: Infinity`, `select` builds indexes (B.13) | C.3, C.4 |
| `useCustomerLookup(digits)` | `GET /customers/lookup?digits=` | `customerKeys.lookup(digits)` | enabled when `digits.length >= 4`; `placeholderData: keepPreviousData`; `staleTime: 30_000`; `retry: false`; 150 ms debounce | C.5 |
| `useBills(scope, q)` | `GET /bills` | `billKeys.list(scope, q)` | `useInfiniteQuery`, `getNextPageParam: p => p.nextCursor`, `limit=50`; `q` debounced 250 ms | C.8 |
| `useBill(billNo)` | `GET /bills/{billNo}` | `billKeys.detail(billNo)` | enabled when a bill is selected | C.8 |

**Catalogue with ETag** (`features/catalog/api/use-catalog.ts`): TanStack Query has no conditional-request support, so the query function keeps the last `ETag` in a module-level `let lastEtag: string | null` and sends `If-None-Match` only when `queryClient.getQueryData(catalogKeys.all)` exists. `304` → return the cached data object unchanged (structural sharing keeps every product object identical, so memoised tiles do not re-render). `200` → store the new `ETag` and return the parsed body. If the cache was garbage-collected, `lastEtag` is cleared first. The request uses `cache: 'no-store'` so the browser HTTP cache never answers on our behalf.

#### B.6.4 Mutations

| Hook | Endpoint | Idempotency | On success | Invalidates |
|---|---|---|---|---|
| `usePairDevice` | `POST /device/pairing` | exempt | `session.pairedAs`; `setQueryData(deviceKeys.config)` is **not** done (shapes differ) → refetch `GET /device`; `ui.toSignIn(null)` | `deviceKeys.config` |
| `useSignIn` | `POST /session` | exempt | `session.signedIn`; `cart.resetForSignIn()`; `scale.clearTare()`; toast; `ui.toBilling()` | `sessionKeys.all`, `catalogKeys.all` (prefetch) |
| `useSignOut` | `DELETE /session` | exempt | `session.signedOut`; local reset happens **before** the request resolves ([C.9](#c9-cashier-menu-popover)) | `sessionKeys.all` |
| `useCompleteSale` | `POST /sales` | body `txn` | `setQueryData(billKeys.detail(billNo), bill)`; `setQueryData(sessionKeys.summary, s => ({...s, nextBillNoPreview}))`; print; `ui.showSaleComplete` | `billKeys.lists`, `sessionKeys.summary`, `catalogKeys.all` |
| `useResolveSale` | `GET /sales/{txn}` | — | 200 → `setQueryData(billKeys.detail(billNo), bill)`, print, `ui.showSaleComplete`, clear cart; 404 → clear `unresolved` | `billKeys.lists`, `sessionKeys.summary` |
| `useReprint` | `POST /bills/{billNo}/reprints` | `Idempotency-Key` per press | print with DUPLICATE; toast | — |
| `useSaveEdit` | `POST /bills/{billNo}/edits` | `Idempotency-Key` per Save press + `expectRev` | `setQueryData(billKeys.detail(no), res.bill)`; print REVISED/VOIDED; toast | `billKeys.lists`, `sessionKeys.summary`, `catalogKeys.all` |

`catalogKeys.all` is invalidated after a sale/edit because stock labels change; the SSE `stock.changed` would do it too — the explicit invalidation makes the counter that sold see its own stock change without waiting for the event round-trip.

### B.7 API client

#### B.7.1 Responsibilities (`src/shared/api/client.ts`)

One function, `request(descriptor, input)`, used by every hook (components never call `fetch`, [11 §3](11_ENGINEERING_STANDARDS.md#3-architecture-rules)):

```ts
interface RequestInput {
  params?: Record<string, string>;        // path params, URL-encoded
  query?: Record<string, string | readonly string[] | undefined>;
  body?: unknown;                         // validated with descriptor.request.body before sending
  idempotencyKey?: string;                // required when descriptor.idempotency === 'header'
  ifNoneMatch?: string;
  signal?: AbortSignal;
  timeoutMs?: number;                     // default per endpoint class (B.7.4)
}
export async function request<D extends PosDescriptor>(d: D, input: RequestInput): Promise<ResponseOf<D>>;
```

| Concern | Rule |
|---|---|
| URL | `env.VITE_API_BASE + d.path` with `{param}` substitution (`encodeURIComponent`); query params skip `undefined`, repeat arrays (`status=edited&status=voided`) |
| Cookies | `credentials: 'same-origin'`; the app never touches `document.cookie` |
| Headers (every request) | `Accept: application/json`; `X-Request-Id: crypto.randomUUID()` (one per attempt); `X-VP-Client: pos-web@${__APP_VERSION__}` (sent on every request; 13 §3 and 06 require it on mutating requests) |
| Headers (conditional) | `Content-Type: application/json` when a body is sent; `Idempotency-Key` when given; `If-None-Match` for the catalogue |
| Request validation | `d.request.body.parse(body)` in development and test builds (catches client drift before the server's `.strict()` schema does) |
| Response parsing | `204` → `undefined`; `304` → `{ notModified: true }`; `2xx` → JSON parsed with `d.response[status]` (Zod, [11 §2](11_ENGINEERING_STANDARDS.md#2-typescript) trust boundary). A Zod failure becomes `ApiError { code: 'BAD_RESPONSE' }` and is captured to GlitchTip with the `requestId`. |
| Error parsing | Non-2xx with a JSON body → `ErrorEnvelope.parse` → `ApiError`. Non-JSON body (e.g. an nginx `502` HTML page) → `ApiError { code: 'INTERNAL', message: 'Something went wrong. Try again.' }`. |
| Network / timeout / abort | `TypeError` from `fetch` → `NETWORK`; timeout → `TIMEOUT`; caller abort → `ABORTED` (never shown, never retried) |
| Auth routing | Before throwing, `UNAUTHENTICATED`, `SESSION_ENDED`, `DEVICE_NOT_PAIRED` are passed to `authRouter` ([B.9](#b9-global-error-handling-and-forced-sign-out)) |
| Connectivity | `NETWORK`/`TIMEOUT` on a **user-initiated** request after its retries → `connectivity.reportFailure()` ([C.12](#c12-cant-reach-the-server-blocking-state-adr-007)) |

#### B.7.2 `ApiError`

```ts
export type ClientErrorCode = 'NETWORK' | 'TIMEOUT' | 'ABORTED' | 'BAD_RESPONSE';
export class ApiError extends Error {
  constructor(
    readonly status: number,                       // 0 for client-side codes
    readonly code: ErrorCode | ClientErrorCode,    // ErrorCode from @vp/api-core ERROR_CODES
    override readonly message: string,             // safe to show; exact product copy for business codes
    readonly requestId: string | null,
    readonly details: unknown,                     // narrowed per code with the code's details schema
  ) { super(message); }
}
```

Client-side messages: `NETWORK`/`TIMEOUT`/`BAD_RESPONSE` → "Something went wrong. Try again." (02 §8.2 5xx copy, reused so the cashier sees one sentence for any failure).

#### B.7.3 Idempotency handling (`shared/api/idempotency.ts`)

- `newIdempotencyKey()` = `crypto.randomUUID()`; created **once per user action** (one Save press, one Reprint press) by the mutation hook and passed to every automatic retry of that action ([13 §6](13_API_CONTRACT_STRATEGY.md#6-idempotency-and-concurrency)). A new press after a definitive failure creates a new key.
- `POST /sales` uses the body `txn` instead (exempt from the header, [06 D.4](06_POS_BACKEND_SPEC.md#d4-pagination-filtering-and-idempotency-summary)).
- Exempt endpoints (pairing, sign-in, sign-out, heartbeat) never send the header ([06 Appendix Z-7](06_POS_BACKEND_SPEC.md#appendix-z--proposed-changes-to-foundation-documents)).
- `409 IDEMPOTENCY_KEY_REUSED` with `details.inProgress === true` → wait 1 s and retry with the same key (max 3 times); without `inProgress` → definitive failure (client bug, GlitchTip capture).

#### B.7.4 Timeouts and retries per endpoint class (`shared/api/retry.ts`)

| Class | Endpoints | Timeout | Automatic retry | Retried on |
|---|---|---|---|---|
| Reads | `GET /meta`, `/device`, `/session`, `/session/options`, `/session/summary`, `/catalog`, `/bills`, `/bills/{no}` | 8 s | TanStack `retry` 2× (500 ms, 1500 ms) | `NETWORK`, `TIMEOUT`, `503 BUSY_RETRY`, `5xx` |
| Lookup | `GET /customers/lookup` | 5 s | none (the next keystroke supersedes it) | — |
| **Sale** | `POST /sales` | 15 s | **3 attempts total, same `txn`** (delays 1 s, 2 s) | `NETWORK`, `TIMEOUT`, `503`, `5xx` |
| Idempotent commands | `POST /bills/{no}/edits`, `POST /bills/{no}/reprints` | 10 s | 2 retries, **same `Idempotency-Key`** (1 s, 2 s); in-progress 409 rule (B.7.3) | `NETWORK`, `TIMEOUT`, `503`, `5xx` |
| Credential | `POST /device/pairing`, `POST /session` | 10 s | **none** (a retry could consume a single-use code or a PIN attempt) | — |
| Sign-out | `DELETE /session` | 5 s | 1 retry (naturally idempotent) | `NETWORK`, `TIMEOUT`, `5xx` |
| Heartbeat | `POST /device/heartbeat` | 5 s | none (next tick in 20 s) | — |

4xx responses are never retried (except the in-progress 409). `429 RATE_LIMITED` shows the server message; no retry.

#### B.7.5 Sale submission with the same `txn`

```ts
// features/payment/api/use-complete-sale.ts (logic, abridged)
async function submitSale(req: CreateSaleRequest, signal: AbortSignal): Promise<SaleResponse> {
  for (const [i, delay] of [[1, 0], [2, 1000], [3, 2000]] as const) {
    if (delay) await sleep(delay, signal);
    paymentStore.submitting(i);
    try {
      return await request(createSale, { body: req, signal, timeoutMs: 15_000 });   // req.txn unchanged
    } catch (e) {
      if (!(e instanceof ApiError) || !isRetryableCommand(e) || i === 3) throw e;
    }
  }
  throw new Error('unreachable');
}
```

- The `txn` is fixed when the panel opens and **every** attempt (automatic or a later Enter press while the panel stays open) sends it again ([06 C.7](06_POS_BACKEND_SPEC.md#c7-complete-sale) failure table). `200 replayed: true` is treated exactly like `201`.
- After the third failure: `payment.failed('Something went wrong. Try again.', outcome)`; the panel stays open; the next Enter/Complete re-runs `submitSale` with the same `txn`. `outcome = 'unknown'` when no HTTP response was received (`NETWORK`/`TIMEOUT`) — the sale may have committed.
- If the panel is closed while `outcome === 'unknown'`, the store keeps `unresolved = { txn, fingerprint }`. **Before the next payment panel opens**, the POS resolves it with `GET /sales/{txn}` ([06 D.1 #19](06_POS_BACKEND_SPEC.md#d1-endpoint-summary)): `200` → the sale **did** commit — show the Sale complete overlay for that bill, print it from the response, clear the cart and `unresolved`; `404` → it did not commit — clear `unresolved` and open the panel with a **new** `txn`; network failure → the blocking connectivity state ([ADR-007](decisions/README.md#adr-007--no-offline-billing-in-v1)) until the lookup succeeds. The `fingerprint` (stable string of `customer.mobile + lines + mode`) is kept only to show "Checking the last bill…" against the right cart while the lookup is pending ([Decision] PF-OQ-10). A normal new opening gets a new `txn` ([Confirmed] F18).

#### B.7.6 Request cancellation

- Every query receives TanStack's `signal`; changing Bill history scope/search, leaving the customer modal or typing another digit aborts the in-flight request.
- Mutations pass an `AbortController` owned by the hook; the sale controller is aborted **only** when the app unmounts (never by closing UI — the panel cannot close while submitting).
- The SSE client owns its own controller ([B.8](#b8-sse-client)).

### B.8 SSE client

#### B.8.1 Transport choice

`GET /api/pos/v1/events/stream` (auth: device cookie, [06 B.10](06_POS_BACKEND_SPEC.md#b10-sse-stream)). The client is a **small fetch-based SSE reader** (`features/shell/sse/sse-client.ts`, ≈ 120 lines, no dependency) instead of the browser `EventSource` — [Decision], because:

1. `EventSource` silently drops comment lines, so the server's `: ping` every 15 s is invisible and dead-stream detection after 45 s ([13 §7](13_API_CONTRACT_STRATEGY.md#7-real-time-event-contracts-sse)) is impossible;
2. a re-created `EventSource` cannot send `Last-Event-ID`, so a client-initiated reconnect (after dead-stream detection or `online`) would lose the replay;
3. `EventSource.onerror` does not expose the HTTP status, so `401 DEVICE_NOT_PAIRED` before the stream opens could not route to pairing.

The protocol is unchanged (`text/event-stream`, `id`/`event`/`data` fields, `Last-Event-ID` request header), so no backend change is needed. GET requests need no `X-VP-Client` (Z-16 of 06), but the client sends it anyway for log correlation.

#### B.8.2 Lifecycle

```ts
interface SseClient { start(): void; stop(): void; readonly state: 'connecting' | 'open' | 'backoff' | 'stopped' }
// started after GET /device succeeds (paired), stopped on DEVICE_NOT_PAIRED and on unmount.
```

| Topic | Rule |
|---|---|
| Request | `fetch(base + '/events/stream', { headers: { Accept: 'text/event-stream', 'Last-Event-ID': lastId ?? undefined }, credentials: 'same-origin', cache: 'no-store', signal })` |
| Status | `401 DEVICE_NOT_PAIRED` → `authRouter` (pairing), stop. Other non-200 → backoff. |
| Parsing | `body.pipeThrough(new TextDecoderStream())` → line splitter (`\r\n`, `\n`, `\r`) → SSE field parser (`sse-parser.ts`, unit-tested against the HTML spec examples). `data` is `JSON.parse`d and validated with `SseEnvelope` from `@vp/api-core`; the payload is validated with that type's schema. Invalid → dropped + GlitchTip breadcrumb (never crashes the app). |
| `lastId` | Updated from every `id:` field; kept in memory only (a page reload starts fresh because every query refetches anyway). |
| Heartbeat watchdog | Any received bytes (event **or** `: ping` comment) reset a 45 s timer; on expiry → abort → reconnect. |
| Backoff | 1 s, 2 s, 4 s, 8 s, then 15 s cap, ±20 % jitter; reset to 1 s after the stream has been open for 60 s. Immediate reconnect on `window` `online` and on `visibilitychange` → visible. |
| Unknown event types | Ignored ([13 §7](13_API_CONTRACT_STRATEGY.md#7-real-time-event-contracts-sse) versioning rule). |
| Connectivity | The SSE state alone never shows the blocking overlay (C.12) — only failed user actions or failed heartbeats do. |

#### B.8.3 Sequence

```mermaid
sequenceDiagram
    participant UI as POS UI (stores)
    participant S as SSE client
    participant API as POS Backend
    participant Q as TanStack Query
    S->>API: GET /events/stream (Last-Event-ID n, device cookie)
    alt 401 DEVICE_NOT_PAIRED
        API-->>S: 401
        S->>UI: authRouter, pairing screen
    else stream open
        API-->>S: id 4812, event product.updated, data envelope
        S->>Q: invalidateQueries catalog
        Q->>API: GET /catalog (If-None-Match)
        API-->>S: comment ping every 15 s
        API-->>S: id 4813, event session.ended {sessionId 9412}
        alt payload.sessionId equals current sessionId
            S->>UI: session.ended(payload.message), sign-in screen with pill
        else older session (takeover on this device)
            S->>S: ignore
        end
        API-->>S: event resync.required
        S->>Q: invalidateQueries all, then GET /session revalidation
    end
    Note over S: no bytes for 45 s, abort, backoff 1-15 s, reconnect with Last-Event-ID
```

#### B.8.4 Event → invalidation map

`features/shell/sse/sse-invalidation.ts` holds this table as a typed `Record<PosEventType, Handler>`; a unit test asserts every type in the 06 B.10 allowlist has an entry.

| Event (06 B.10 allowlist) | Query keys invalidated | Immediate action |
|---|---|---|
| `product.updated` | `catalogKeys.all` | Tiles flash on the refetched `priceChangedAt` (C.3.5). Cart lines keep their captured price (W13). |
| `stock.changed` | `catalogKeys.all` | — |
| `cashier.updated` | `sessionKeys.options`, `sessionKeys.current` (approver names may change) | — (a disabled signed-in cashier receives `session.ended`) |
| `terminal.updated` | `sessionKeys.options`, `sessionKeys.current`, `deviceKeys.config` (printer width) | — (locks/sign-outs arrive as `session.ended`) |
| `settings.updated` | `sessionKeys.current` (edit limit, approver names), `deviceKeys.config` (shop, UPI id, GST mode) | — |
| `bill.completed` | `billKeys.lists`, `sessionKeys.summary` (next-bill preview) | — |
| `bill.edited` | `billKeys.lists`, `billKeys.detail(payload.billNo)`, `sessionKeys.summary` | If edit mode is open on that bill, the draft is **kept**; the server rejects a stale save with `BILL_REVISION_CONFLICT` ([Confirmed] W11). |
| `bill.customer_set` | `billKeys.lists`, `billKeys.detail(payload.billNo)` | — |
| `customer.updated` | `['customers']` prefix | — |
| `terminal_session.changed` | `sessionKeys.options` | — |
| `session.ended` | — | If `payload.sessionId === session.sessionId` → forced sign-out with `payload.message` ([C.13](#c13-forced-sign-out-and-unpairing)); else ignore ([06 B.7](06_POS_BACKEND_SPEC.md#b7-device-authentication-and-the-session-validator)). |
| `resync.required` | **all** queries (`queryClient.invalidateQueries()`) | Revalidate `GET /session` first (it may answer `401 SESSION_ENDED`). |

### B.9 Global error handling and forced sign-out

`shared/api/auth-router.ts` is the single place that reacts to authentication errors from **any** request, the heartbeat body or SSE:

| Signal | Route | Message shown |
|---|---|---|
| `401 DEVICE_NOT_PAIRED` (any request or SSE open) | `session.unpaired(notice)` → clear all queries, stop SSE/heartbeat, `screen: pairing` | Pill "You were signed out from the back office" if a cashier was signed in (device revoked = Admin "Unpair device", 06 B.7 row 3); none otherwise |
| `401 SESSION_ENDED` (`details.reason`) | `session.ended(messageFor(reason))` → `screen: signIn` | Per table below |
| `session.ended` SSE (matching `sessionId`) | same | `payload.message` (server text, identical table) |
| Heartbeat `session.state === 'ended'` | same | `body.session.message` |
| `401 UNAUTHENTICATED` | `session.signedOut()` → `screen: signIn` | none |

`features/sign-in/lib/ended-reasons.ts` (used when only a reason is available):

| `reason` | Pill text | Source |
|---|---|---|
| `terminal_locked` | "Counter locked from the back office" | [Confirmed] |
| `admin_signed_out`, `cashier_disabled`, `reassigned`, `device_revoked`, `pin_reset` | "You were signed out from the back office" | [Confirmed] |
| `taken_over`, `signed_in_elsewhere` | "Signed in on another counter" | [Decision] 02 §6.3 (fixes [Confirmed] B11) |
| `signed_out` | — (no pill) | [Confirmed] W2 |
| any other value | "You were signed out from the back office" | [Decision] safe default |

**Forced sign-out effects** ([Confirmed] F2, W3): close payment (the `txn` is dropped — nothing was committed or the server answered `SESSION_ENDED`), Bill history and any unsaved edit, weight/customer modals, popovers, sale-complete overlay (treated as New bill); **keep cart lines and customer in memory** ([Confirmed] B5 / 06 C.7 "cart kept in memory") until the next successful sign-in, which empties them ([Confirmed] L290, extended to the customer — [Decision], fixes B5/B6). Sign-in preselects the paired counter.

**Other errors** (branch on `code`, never on `message`, [11 §6](11_ENGINEERING_STANDARDS.md#6-error-handling-standard)):

| Code | Default handling (screens may override as specified in C) |
|---|---|
| Business 4xx with product copy | Show `error.message` inline where the screen specifies, else as a toast |
| `VALIDATION_FAILED` | Field errors mapped to the owning control (sign-in: `fieldErrors.terminalCode/cashierCode/pin`); unknown path → toast `message` + GlitchTip (client/contract drift) |
| `RATE_LIMITED` | Toast `message` |
| `INTERNAL`, `BUSY_RETRY`, `BAD_RESPONSE`, `5xx` | Toast "Something went wrong. Try again." — for reads, the owning view shows its error state with a "Try again" action and the request id in a details line ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules) States) |
| `NETWORK`, `TIMEOUT` | Retries per B.7.4, then [C.12](#c12-cant-reach-the-server-blocking-state-adr-007) |

**React error boundaries**: one per overlay (`OverlayErrorBoundary` wraps payment, sale complete, Bill history, weight, customer, menu, devices) and one top-level. Fallback inside the overlay area: Notice (danger) "Something went wrong. Try again." with buttons "Close" (closes that layer) and "Reload" (`location.reload()`, disabled while the cart has lines — then "Close" only). The error is captured to GlitchTip. The cart panel is outside every overlay boundary, so an overlay crash never loses the bill.

### B.10 Form handling and validation

There are no free-form forms on the POS ([ADR-008](decisions/README.md#adr-008--frontend-stack)): inputs are keypads, chips and two text fields (search, new-customer name; plus the pairing code). Rules:

| Input | Representation | Validation | Where |
|---|---|---|---|
| PIN (sign-in, approval) | `string` of 0–4 digits in the ui store / sign-in local state | digits only, max 4 | keypad + physical digits |
| Mobile | `string` of digits, leading zeros dropped, max 10 ([Confirmed] L394) | `MobileNumber` from `@vp/api-core` (`^[6-9]\d{9}$`) on save → "Enter a 10-digit mobile number starting with 6, 7, 8 or 9." | `features/customer/lib/mobile-entry.ts` |
| Typed weight entry | `string`, max 7 chars, at most one "." ([Decision] fixes B9) | parsed to integer milli **from the string** (no float arithmetic, B.13.3) | `weight-entry/lib/typed-entry.ts` |
| Cash tendered / split cash | `string` digits, max 6, leading zeros stripped | rupees → paise = `rupees * 100` (integer) | payment store |
| Pairing code | free text | normalise upper-case, strip spaces/hyphens, `^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$` → else "Enter the 8-character code from the back office." ([06 C.1](06_POS_BACKEND_SPEC.md#c1-device-pairing)) | `pairing/lib/pairing-code.ts` |
| New customer name | free text, trimmed, 1–80 chars or omitted | `z.string().trim().min(1).max(80)` | customer modal |
| Search | free text | none | catalog search |

Client validation mirrors the server's **first-failing-message** order where the design defines one (sign-in [C.2.6](#c26-validation-and-server-errors)); the server re-validates and its message wins.

### B.11 Keyboard shortcut system

#### B.11.1 Architecture

- **One** global `keydown` listener on `window` (`features/shell/keyboard/use-global-keys.ts`), installed once in `App`. It reads the stores synchronously (`useUiStore.getState()` …), calls the pure resolver `resolveKey(event, snapshot): KeyAction | null` (`keymap.ts`) and dispatches the action. The resolver is pure and exhaustively unit-tested (one test per row below).
- **First matching context wins** in the priority order below ([Confirmed] functionality Part 2), with production contexts added at the top.
- Every handled key calls `preventDefault()`. Keys with `e.repeat === true` are ignored for Enter, F-keys, Alt+1–3 and Delete (no double completion from a held key — [Decision]).
- Buttons carry `aria-keyshortcuts` and show the designed hint suffix (`Enter`, `Esc`, `F12`, …) at `500 12–14px`, opacity .65–.7.
- "Typing" = `document.activeElement` is an `<input>`/`<textarea>` (search, customer name, pairing code, tender inputs on touch devices).

#### B.11.2 Keymap

| Priority | Context | Key | Action |
|---|---|---|---|
| 0 | Blocking connectivity overlay | Enter | "Try again" (probe now) — every other key ignored |
| 1 | Pairing screen | Enter | Pair (input keeps all other keys) |
| 2 | Customer modal open | Esc | Close modal |
| | | Enter | Save |
| | | 0–9, Backspace | Mobile digits — **ignored while the name field has focus** ([Confirmed] L406–413) |
| 3 | Sale complete overlay | any key except Shift/Ctrl/Alt/Meta | New bill ([Confirmed] L414) |
| 4 | Not signed in (sign-in screen) | 0–9, Backspace | PIN |
| | | Enter | Sign in |
| 5 | Bill history, editing | Esc | Cancel edit |
| | | Enter | Save edit |
| | | 0–9, Backspace | Approval PIN (only when the PIN block is shown) |
| 6 | Bill history, viewing | Esc or F6 | Close Bill history |
| | | E (not typing) | Edit selected bill |
| 7 | Billing (any layer below) | F6 | Open Bill history — closes the weight modal first ([Decision] PF-OQ-11); works over the payment panel ([Confirmed] L423) |
| 8 | Weight modal | T | Tare / clear tare (From scale only) |
| | | R | Weigh again (From scale only) |
| | | 0–9, "." | Switch to Type weight and append (a second "." is ignored — B9 fix) |
| | | Backspace | Delete last character |
| | | Enter | Add to bill |
| | | Esc | Close modal |
| 9 | Payment panel | Esc | Back to billing (ignored while submitting) |
| | | Enter | Complete (ignored while submitting) |
| | | Alt+1 / Alt+2 / Alt+3 | Cash / UPI / Cash + UPI |
| | | 0–9, Backspace | Cash tendered (Cash) or cash part (Cash + UPI); ignored in UPI |
| 10 | Billing screen | F2 | Focus search |
| | | F4 | Customer mobile (mode `bill`) |
| | | F8 | Toast "Hold bill: next build" ([Confirmed], PF-OQ-15) |
| | | F9 | Toast "Discount: next build" ([Confirmed], PF-OQ-15) |
| | | F12 | Pay (if the cart has lines) |
| | | Esc | Clear search if any, otherwise clear the cart ([Confirmed], no confirmation — D2 kept) |
| | | Delete | Remove the selected line — **only when not typing in the search box** ([Decision] fixes B10; while typing, Delete keeps its normal text meaning) |
| | | Enter (search focused) | Add first search result and blur the box |

Popovers (cashier menu, devices) have no keys of their own; Esc closes an open popover before falling through to priority 10 ([Decision] — the design closes them by click-outside only; Esc is an accessibility addition that never conflicts because popovers cannot coexist with modals).

#### B.11.3 Focus management

- Modals and popovers are `role="dialog"` with `aria-modal="true"` (modals) and a focus trap; focus moves to the primary control on open and returns to the opener on close.
- Because digits are routed by the global handler (not by focus), cashiers can type into the PIN pad, weight entry, mobile display and tender amount without clicking first — exactly like the design.
- The search box blurs after Enter-adds-first ([Confirmed] L448) so the next digits are not typed into it.

### B.12 The fixed 1366 × 768 canvas

- `features/shell/components/Canvas.tsx` renders the designed canvas: `position:absolute; width:1366px; height:768px; transform: scale(var(--fit)); transform-origin: 0 0`, centred on a `var(--surface-3)` (`#E8EDE9`) backdrop, canvas background `var(--bg)`, `grid-template-rows: 56px 1fr` ([Confirmed] design C.1).
- `use-fit-scale.ts`: `scale = Math.min(1, (innerWidth - 16) / 1366, (innerHeight - 16) / 768)` on `resize` (rAF-throttled) — **never scales up** ([Confirmed] L261). The outer wrapper is sized `1366 * scale × 768 * scale` so the scaled canvas is centred.
- Pointer coordinates need no correction (CSS transforms are hit-tested by the browser). Modals/popovers are rendered **inside** the canvas (no portals to `body`) so they scale with it.
- `html, body { overflow: hidden; overscroll-behavior: none; touch-action: manipulation }`; user zoom is not disabled (accessibility) — `maximum-scale` is not set.

### B.13 Performance architecture

#### B.13.1 Re-render isolation

| Hot path | Technique |
|---|---|
| Tap a tile → line appears | Tiles subscribe to nothing in the cart store; `ProductTile` is `memo` with props `(product, flashKey, onTap)` where `onTap` is one stable callback from the grid (`useCallback` with `productId` read from `data-id`). Adding a line re-renders only `CartPanel` lines list + footer ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules) profiler check). |
| Catalogue refetch | Structural sharing keeps unchanged product objects identical → memoised tiles skip render; only changed tiles re-render (and flash). |
| Scale readings (up to ~10/s) | Only `ScaleChip` and the weight modal's `ScalePanel` subscribe to `scale.reading`; selectors return primitives (`netMilli`, `status`). |
| Toast / printer chip | Isolated components with their own selectors. |
| Payment typing | Only payment bodies subscribe to `tenderedRupees` / `splitCashRupees`. |

#### B.13.2 Search and tile grid

- `useCatalog({ select })` derives once per catalogue change: `byCategory: Map<categoryId, Product[]>`, `favourites: Product[]`, `searchIndex: { product, key: (name + ' ' + (nameHi ?? '')).toLowerCase() }[]` — Hinglish search on `name` + `nameHi`; Devanagari (`nameDev`) is **not** searched ([Confirmed] L452).
- The search input value is local state; the grid filters with `useDeferredValue(search)` so typing never waits on rendering. Filtering 500 products is a linear `includes` scan (< 2 ms).
- 5-column CSS grid, `overflow-y: auto`; no virtualisation (≤ 500 tiles, each a light button) — measured in E.4.

#### B.13.3 Domain functions used

All money/quantity maths and formatting come from `@vp/domain` (FK3). The POS FE calls:

| Function (expected signature) | Use |
|---|---|
| `lineAmount(unitPricePaise, qtyMilli): Paise` | Cart line, weight modal result, edit preview |
| `billTotals(amounts: Paise[]): { subtotalPaise, roundOffPaise, totalPaise }` | Cart TOTAL / Round off, edit delta |
| `needsApproval({ actorRole, actorCashierCode, billCashierCode, isVoid, refundPaise, limitPaise }): null \| 'billed_by_other' \| 'void' \| 'refund_above_limit'` | Edit PIN preview |
| `formatInr(paise, { decimals: 'auto' \| 2 })` | "₹248", "₹37.50", "₹1,25,000"; `'auto'` = no decimals when whole ([Confirmed] `inr`) |
| `formatSignedInr(paise)` | Round off "+₹0.40" / "−₹0.25" (U+2212) |
| `formatQty(unit, qtyMilli)` | "1.250 kg" / "250 g" / "2 pc" (POS rule: weighed < 1 kg as grams, else 3 decimals) |
| `unitLabel(unit)` | "kg" for kg and g, "pc", "bunch", "dozen", "pkt" |
| `formatMobile(digits)` | "+91 98333 44556" |
| `businessDate(instant)` | "today" test for Bill history date prefix |
| `fullName(name, nameHi)` | "Potato (Aloo)" |

If any is missing or differs, the POS FE requests it from the tech lead (Appendix Z-5) — it is **not** re-implemented in `pos-web`. POS-only helpers that the backend never needs live in `pos-web` and are 100 % unit-tested:

- `parseDecimalToMilli(text: string): number | null` — "1.25" → 1250, "0.2505" → 251 (round half up on the 4th decimal), works on the **string** so no float arithmetic touches quantities.
- `amountToQtyMilli(amountPaise, unitPricePaise): number` = `roundHalfUp(amountPaise * 1000 / unitPricePaise)` using integer arithmetic (`Math.floor((2 * a * 1000 + p) / (2 * p))`) — the OD-34 conversion that 06 C.7 assigns to the client.

#### B.13.4 Code splitting

Initial chunk: shell, pairing, sign-in, catalog, cart, weight entry, customer, payment, sale complete, scale/printer adapters. Lazy (`React.lazy` + prefetch on idle after sign-in): `bill-history` (incl. virtualiser), `devices`, `@vp/receipt` print renderer (prefetched immediately after sign-in so the first print never waits), MSW (non-production only). Budget: [E.4](#e4-performance-budgets-and-measurement).

### B.14 `minClientVersion` and the update prompt

- `__APP_VERSION__` = `apps/pos-web/package.json` `version`, set at release to the calendar version used by the backend's `MIN_CLIENT_VERSION` (e.g. `2026.12.5`). `compareVersions(a, b)` compares dot-separated integers.
- Sources of `minClientVersion`: `GET /meta` at boot and every heartbeat response ([06 D.2 #3](06_POS_BACKEND_SPEC.md#3-post-deviceheartbeat)).
- Two states, one control — the **update pill** in the top bar, placed between the printer chip and the next-bill number (36 px pill, tonal `--leaf-100` / `--tonal-ink`; amber `--amber-50` / `--amber-text` when required), label "Update available · reload" ([13 §10](13_API_CONTRACT_STRATEGY.md#10-contract-change-process-and-compatibility) copy):

| State | Trigger | Behaviour |
|---|---|---|
| `updateAvailable` | Service worker `onNeedRefresh` (new bundle deployed) | Pill shown. Click → `updateSW(true)` (activates the new worker and reloads). **Disabled** while the cart has lines or any panel/modal/history is open (a reload would drop the bill — the cart is not persisted, E.6). |
| `updateRequired` | `APP_VERSION < minClientVersion` | Pill shown in amber. Same click behaviour; additionally the app reloads **automatically** the next time the canvas is idle (cart empty, no layer open, not submitting) — the old bundle may no longer match the API contract. |

On the sign-in and pairing screens (no cart) the pill click reloads immediately; `updateRequired` reloads at once there.

### B.15 GlitchTip and PII scrubbing

`src/app/glitchtip.ts` (`@sentry/react`, project `vp-pos-web`, [02 §13](02_SYSTEM_ARCHITECTURE.md#13-observability-glitchtip)):

```ts
Sentry.init({
  dsn: env.VITE_GLITCHTIP_DSN || undefined,          // '' disables
  release: env.VITE_RELEASE,
  environment: import.meta.env.MODE,
  tracesSampleRate: 0,                               // tracing off in v1
  sendDefaultPii: false,
  integrations: [Sentry.breadcrumbsIntegration({ console: false, dom: true, fetch: true, history: false })],
  beforeBreadcrumb: scrubBreadcrumb,                 // strip query strings from fetch URLs; drop input values
  beforeSend: scrubEvent,
});
```

| Rule | Implementation |
|---|---|
| Never send PINs, approval PINs, pairing codes | `scrubEvent` deletes keys matching `/pin|approvalPin|pairingCode/i` anywhere in `extra`, `contexts`, breadcrumbs `data`; request bodies are never attached |
| Never send customer mobiles | Replace `/\+?91[ -]?\d{5}[ -]?\d{5}/g` → `+91 XXXXX XXXXX` and `/\b[6-9]\d{9}\b/g` → `XXXXXXXXXX` in every string; strip `?digits=…` from URLs |
| Never send customer names | Breadcrumb DOM text is not recorded (`dom: true` records selectors only); toasts are not logged |
| Cookies / headers | Not attached (`sendDefaultPii: false`); `X-Request-Id` added as tag `request_id` when an `ApiError` is captured |
| Tags | `terminal` = terminal code (`POS-02`), `cashier` = cashier code (`CSH-001`) when signed in — codes only, never names |
| Captured | Unhandled errors, error-boundary errors, `BAD_RESPONSE`, `PAYMENT_MISMATCH` (client-bug signal), `IDEMPOTENCY_KEY_REUSED` without `inProgress`, SSE envelope parse failures (rate-limited to 1/min) |
| Not captured | Expected business 4xx (wrong PIN, conflicts, price changed), `NETWORK`/`TIMEOUT` (would flood during an outage; counted in a breadcrumb instead) |

Source maps are built `hidden` and uploaded by CI, never served ([02 §13](02_SYSTEM_ARCHITECTURE.md#13-observability-glitchtip)).

---

## C. POS user experience

Every screen below is built from the v3 design (`ui-refrence/POS v3.dc.html`, extraction notes section C) through `@vp/ui-tokens` and `.interface-design/system.md` — **no hex values in component CSS** ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules)). Sizes quoted in px are design-canvas px (before the fit scale). Line references (`T`/`L`) point into the product docs' citations.

### C.0 Cross-cutting UI rules

| Topic | Rule |
|---|---|
| Density | `<html data-density="pos">` activates the POS token overrides: base text 15–16 px, controls 44/48/52–56/64/72/96 px, motion ≤ 120 ms linear for transitions ([02 §11](02_SYSTEM_ARCHITECTURE.md#11-shared-packages), design A.11). |
| Typography | Inter for UI; Plus Jakarta Sans for prices, totals, keypad digits, headings; JetBrains Mono for bill numbers, IDs, mobile display, scale readout; Noto Sans Devanagari for local names; `font-feature-settings: 'tnum' 1` on every number container. Fonts are self-hosted (`@vp/ui-tokens/fonts.css`). |
| Radii | Pills 999 (buttons, chips, search); 24 modals/sign-in card; 20 popovers/QR panel/scale card; 14 tiles, inputs, toasts, list cards; 10 PIN keys; 6 kbd chips. |
| Colour semantics | Primary forest (`--primary`) for primary actions, selected chips, TOTAL; leaf for success/steady; amber fill only for accents/dots, `--amber-text` for warning text; danger red for errors, remove, void, OUT. Bill status chips: Edited `--amber-50`/`--amber-text`, Voided `--danger-bg`/`--danger` (Completed has no chip in lists). |
| Motion | Modal enter `vpModal` scale .98 → 1, 100 ms linear; payment `vpSlideL` translateX(−24 px), 120 ms linear; sale-complete fade 100 ms; segmented thumb 100 ms linear. **Decorative feedback animations keep their designed durations** because they never gate input: tile price flash `vpFlashA/B` 1 s, error shake `vpShakeA/B` 300 ms, printer paper `vpPrint` 400 ms, success check draw 200 ms, spinner 700 ms (Appendix Z-6). No keystroke ever waits for an animation: actions apply state synchronously and animations play on the result. |
| Reduced motion | `@media (prefers-reduced-motion: reduce)` **and** `[data-reduce]` set `animation-duration: 1ms; transition-duration: 1ms` (the design's POS rule; the media query is added for WCAG — [Decision]). |
| Touch targets | ≥ 36 px minimum (top-bar chips, selected-line ×) as designed; primary flows 44–96 px ([Confirmed] design C.11). `touch-action: manipulation` removes the double-tap delay. |
| Accessibility | WCAG 2.2 AA ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules)): visible focus ring `2px solid var(--leaf-500)`, offset 2 px; every icon-only button has `aria-label` (design labels: "Remove line", "Close", "Less", "More", "Remove item"); TOTAL and the toast region are `aria-live="polite"`; status never by colour alone (chips carry text). |
| Numbers & dates | Money/qty through `@vp/domain` (B.13.3); times "7:42 PM" in `Asia/Kolkata` via `Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })` (the `en-IN` locale would print "pm"); dates "28-11-2026"; Bill history prefix "dd/mm". |
| Loading | Network-driven controls show a width-locked 20 px spinner in place of their label while in flight and are disabled; no skeleton screens on the billing canvas (the design has none) except the first catalogue load (C.3.5). |

### C.1 Pairing screen (new, OD-06)

**Why it exists:** [Open] OD-06 default "build pairing" ([02 §6.2](02_SYSTEM_ARCHITECTURE.md#62-pos-terminals-and-cashiers-decision--adr-006), [ADR-006](decisions/README.md#adr-006--authentication-and-authorization-model)). Not in the design — it reuses the sign-in screen's visual language so it looks native to v3. All copy here is new ([C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec), PF-OQ-1) except the two server messages.

| Item | Detail |
|---|---|
| Shown when | `screen.kind === 'pairing'`: `GET /device` → `401 DEVICE_NOT_PAIRED` (first install, after Admin "Unpair device", after re-pairing on another browser — PB-OQ-1) |
| Layer | Full canvas, z 40, backdrop `radial-gradient(120% 70% at 50% 0%, var(--leaf-100) 0%, var(--bg) 55%)` (same as sign-in) |
| Card | 520 px wide, radius 24, padding 28, `--surface`, login-card shadow |
| Header | 48 px forest tile with the reversed monogram (`Logo mark="monogram" variant="reversed"`), title "Pair this counter" (`700 22px` Jakarta), sub-title "Type the code from the back office: Cashiers & POS → this counter → Pair device." (`500 14px`, `--ink-3`); optional amber notice pill (C.13) |
| Code field | One 64 px input, radius 14, `--surface-2`, `700 28px` JetBrains Mono, letter-spacing .12em, centred, placeholder "XXXX-XXXX"; `autocapitalize="characters"`, `autocomplete="off"`, `spellcheck=false`, `inputMode="text"`; as the user types, the value is normalised (upper-case, stripped of spaces/hyphens) and displayed as `XXXX-XXXX`; max 8 significant characters |
| Error line | Red `500 14px` under the field; field border 2 px `--danger` + shake 300 ms |
| Button | 56 px primary pill, full width: "Pair counter" + hint "Enter"; spinner while pairing |

**Interactions & API**

| Action | Behaviour |
|---|---|
| Type / paste | Normalise; clear the error |
| Enter / button | Client check (B.10) → "Enter the 8-character code from the back office." if invalid; else `POST /device/pairing { pairingCode }` |
| `201 { terminal }` | `session.pairedAs(terminal.code)`; toast "Paired with {terminal.name}" (e.g. "Paired with Counter 1"); refetch `GET /device`; start SSE + heartbeat; `screen: signIn` with that counter preselected |
| `422 PAIRING_CODE_INVALID` | Error line = server message "This code is wrong or has expired. Ask for a new code." ([Decision] 06); field selected for retyping |
| `400 VALIDATION_FAILED` | Error line = server message |
| `429 RATE_LIMITED` | Error line = server message (no auto-retry) |
| Network failure | [C.12](#c12-cant-reach-the-server-blocking-state-adr-007); the typed code is kept |

**States:** initial (empty, button enabled), typing, invalid (client), submitting, server error, success (screen leaves), unpaired-notice. No keypad (codes contain letters; counter PCs have keyboards; the Android tablet shows its soft keyboard for the focused input).

### C.2 Sign in to a counter

Product page: [sign-in-to-a-counter](../pos/pages/sign-in-to-a-counter.md). API: `GET /session/options`, `POST /session` ([06 C.2–C.3](06_POS_BACKEND_SPEC.md#c2-list-sign-in-options)).

#### C.2.1 Layout

Full-window overlay z 40 with the radial backdrop; centred white card **960 px**, radius 24, two columns under a header row ([Confirmed] T178–180).

| Region | Content |
|---|---|
| Header | 48 px forest monogram tile · "Sign in to a counter" (`700 22px` Jakarta) · "Each cashier bills under their own ID. Bills and edits are logged to it." (`500 14px`) · right-aligned amber message pill (`--amber-50` / `--amber-text`, `600 13px`) when `screen.notice` is set |
| Left column "1 · Counter" | Overline `600 12px` `.06em` uppercase; one card per terminal: 2 px border (`--hairline`, `--primary` when selected, bg `--leaf-50` when selected), name `700 17px` Jakarta, mono code, location `500 13px`, status dot + text "Free" (`--leaf` dot) / "In use · {shortName}" (amber dot) / "Locked" (red dot, card opacity .55, disabled) ([Confirmed] L473); takeover note below the list when applicable |
| Right column "2 · Cashier" | 2-column grid of cards: 36 px initials avatar (Manager `--leaf-100`/`--primary`; Cashier `--amber-100`/`--amber-text`), short name `600 16px`, "CSH-001 · Cashier" / "CSH-004 · Manager" `500 13px` |
| Right column "3 · PIN" | Overline + hint; 4 PIN boxes 52 × 48 with 12 px dots (`--ink` filled / `--line-strong` empty) and the red error text to their right; 6-column keypad `1 2 3 4 5 6 / 7 8 9 C 0 ⌫`, keys 44 px, radius 10, `600 18px` Jakarta; button 56 px full width |

#### C.2.2 Production adaptations (from 06)

| Topic | Behaviour | Source |
|---|---|---|
| Terminals listed | All terminals from `GET /session/options` (status for each) | [Confirmed] all terminals listed |
| Selectable | Only cards with `selectable: true` (the paired terminal, unlocked) can be picked; other terminals are shown read-only (disabled, normal opacity unless locked) so the cashier still sees who is where | [Decision] PB-OQ-2 |
| Preselection | The paired terminal (`pairedTerminalCode`) is always preselected — on first load, after sign-out and after forced sign-out (it replaces the prototype's "first free counter" rule because a paired device can only sign in on its own terminal) | [Decision] 02 §6.2 |
| Cashiers | `cashiers[]` (active only — the server filters) in server order | [Confirmed] L476 |
| Takeover note | When the selected terminal has `inUseBy` and `inUseBy.cashierCode !== selectedCashierCode`: alert icon + "Signing in here ends {inUseBy.shortName}’s session on {terminal.name}." (typographic ’) | [Confirmed] L474–475 |
| PIN hint | "Pick your name first" when no cashier selected; **empty** once a cashier is selected. The prototype's "Demo PIN for Ramesh: 1111" is never rendered — the API has no field to build it | [Confirmed] D11 |
| Button label | "Sign in as {shortName} on {terminal.name}" + "Enter" when counter and cashier are picked, else "Sign in"; dark `--primary` when counter + cashier + 4 digits, `--ink-4` otherwise; **never disabled** (validates on press) | [Confirmed] L481–482 |
| Live updates | SSE `terminal.updated`, `cashier.updated`, `terminal_session.changed` → refetch options (new cashiers appear, locked status changes) | 06 C.2 |

#### C.2.3 Interactions

| Element | Behaviour |
|---|---|
| Counter card | Select (if selectable); clear the error |
| Cashier card | Select; clear PIN and error |
| Keys 0–9 (pad or physical) | Append digit (max 4) |
| "C" | Clear PIN (on-screen only) |
| ⌫ / Backspace | Delete last digit |
| Button / Enter | Validate (C.2.6) → `POST /session { terminalCode, cashierCode, pin }` |

#### C.2.4 Success

`201` → `session.signedIn(session.id, terminal.code)`; `setQueryData(sessionKeys.current, …)` from the response; `cart.resetForSignIn()` (lines **and** customer, [Decision] fixes B5/B6); `scale.clearTare()`; chime; toast "{cashier.shortName} signed in on {terminal.name}" ("Ramesh signed in on Counter 1", [Confirmed]); `screen: billing`; prefetch catalogue and summary.

#### C.2.5 States

| State | Rendering |
|---|---|
| Loading options | Card frame renders with header; the two columns show 3 placeholder cards each (`--surface-2`, no text) for up to the options request; keypad disabled |
| Options error | Notice (danger) inside the card: "Something went wrong. Try again." + "Try again" button + request id details line |
| Initial / after manual sign-out | Paired counter preselected, no cashier, no message |
| After forced sign-out | Same + message pill (C.13) |
| No active cashiers | Right column shows EmptyState "No cashiers yet. Add one in the back office." ([C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec)) |
| Paired counter locked | Its card renders "Locked" (disabled); pressing Sign in shows "This counter is locked by the owner" |
| Ready | Button dark |
| Submitting | Button spinner; keypad disabled |
| Error | Red text right of the dots, PIN cleared, dots shake 300 ms, `bop` |
| Locked out | Error text "Too many tries. Wait 5 minutes or ask the manager." (server, [Decision] 02 §6.2) |
| Success | Screen closes; toast; chime |

#### C.2.6 Validation and server errors

Client checks in the confirmed order ([Confirmed] L283–287); the first failing one is shown without calling the server:

| # | Condition | Message |
|---|---|---|
| 1 | No terminal selected | "Pick a counter" |
| 2 | Selected terminal locked | "This counter is locked by the owner" |
| 3 | No cashier selected | "Pick your name" |
| 4 | PIN shorter than 4 | "Enter your 4-digit PIN" |

Server responses (`POST /session`, [06 C.3](06_POS_BACKEND_SPEC.md#c3-cashier-sign-in)) — the error text is **`error.message` verbatim**:

| Response | Message |
|---|---|
| `400 VALIDATION_FAILED` | "Pick a counter" / "Pick your name" / "Enter your 4-digit PIN" |
| `403 TERMINAL_NOT_PAIRED` | "This device is paired with {Counter 1}." ([Decision] 06) |
| `423 TERMINAL_LOCKED` | "This counter is locked by the owner" |
| `409 TERMINAL_ASSIGNED_TO_OTHER` | "This counter is assigned to {short}. Ask the manager." ([Decision] PB-OQ-3) |
| `423 LOCKED` | "Too many tries. Wait 5 minutes or ask the manager." |
| `422 WRONG_PIN` | "Wrong PIN. Try again." |
| `429 RATE_LIMITED`, `503 BUSY_RETRY` | Server message |

Every failure clears the PIN, shakes the dots and plays `bop`. There is no client-side attempt counter (the server owns lockout).

### C.3 Billing screen

Product page: [billing](../pos/pages/billing.md). Canvas rows: 56 px top bar + body; body `grid-template-columns: 1fr 430px; gap: 8px; padding: 8px` on `--bg` ([Confirmed] T30–43).

#### C.3.1 Top bar (56 px, `--surface`, bottom hairline, `padding: 0 16px; gap: 16px`)

| # | Component | Content / behaviour | Data |
|---|---|---|---|
| 1 | Logo tile | 40 px, radius 12, `--primary`, reversed monogram (22) | — |
| 2 | Counter / cashier button | Line 1 "Counter 1" `700 15px` Jakarta + mono "POS-01" `500 12px` `--ink-4` + chevron; line 2 "Ramesh · cashier · CSH-001" `500 13px` `--ink-3` (role lower-case). Toggles [cashier menu](#c9-cashier-menu-popover) | `GET /session` (`terminal.name/code`, `cashier.shortName/role/code`) |
| 3 | Search | Flex 1, max 520 px, 44 px pill `--surface-2`, search icon 20 px, input `500 16px`, placeholder "Search product… (aloo, paneer)", kbd chip "F2" (28 px, radius 6, white, hairline) | local state |
| 4 | Spacer | — | — |
| 5 | "Bill history" | 36 px pill, receipt icon 18 px, "Bill history" + "F6" (opacity .65); white with hairline, **`--primary` bg / white text while open** | ui store |
| 6 | Scale chip | 36 px pill: 8 px dot + scale icon + label; on: `--success-bg`/`--success`, dot `--leaf`; off/not connected: `--danger-bg`/`--danger`, red dot. Opens [Counter devices](#c10-counter-devices-popover) | scale store (labels C.10.2) |
| 7 | Printer chip | 36 px pill `--surface-2`/`--ink-2`: printer icon 20 px (+ paper animation `vpPrint` 400 ms while printing) + "Ready" / "Printing". Opens Counter devices | printer job state |
| 8 | Update pill | Only when an update is available/required ([B.14](#b14-minclientversion-and-the-update-prompt)) | ui store |
| 9 | Next bill number | `500 14px` JetBrains Mono `--ink-3`: "VP-C-2627-000213" — a **preview** from `nextBillNoPreview` ([Confirmed] B4) | `GET /session/summary`, refreshed by each sale response and SSE `bill.completed`; renders "—" until loaded |

#### C.3.2 Product panel (white card, radius 14, hairline)

- **Category tabs** (`padding: 10px; gap: 6px`, horizontal scroll, bottom hairline): 48 px pills `600 16px`; "Favourites" first with an 8 px amber dot, then categories from `GET /catalog` `categories` ordered by `sortOrder` ("Vegetables", "Leafy", "Fruits", "Dairy", "Staples", "Oil & Ghee", "Snacks" in the seed). Selected: `--primary` bg, white; unselected: white with hairline. While a search is active **no tab is highlighted** ([Confirmed] L608). Tapping a tab clears the search.
- **Tile grid**: `repeat(5, minmax(0,1fr))`, gap 8, padding 10, `overflow-y: auto` (`.vp-thin` scrollbar). Default tab: Favourites.
- **Panel overlays** (payment z 5, sale complete z 6) render `position:absolute; inset:0` inside this card.

#### C.3.3 Filters and search

| Mode | Products shown |
|---|---|
| Search text non-empty | All products whose `(name + ' ' + nameHi).toLowerCase()` contains the trimmed lower-cased query, across all categories ([Confirmed] L452) |
| "Favourites" | `favourite === true` |
| Category | `categoryId === tab` |

Search interactions: live filtering per keystroke; **Enter** in the box adds the first result (counted → +1, weighed → weight modal) and blurs the box ([Confirmed] L448); **Esc** clears a non-empty search, a second Esc clears the cart ([Confirmed] L446).

#### C.3.4 Empty and loading states (product panel)

| State | Rendering |
|---|---|
| First catalogue load | 15 placeholder tiles (`--surface-2`, radius 14, 104 px, `vpBreathe`-style opacity pulse disabled under reduced motion) |
| Catalogue error (no cached data) | Panel centre Notice (danger) "Something went wrong. Try again." + "Try again" (refetch) + request id details |
| No search results | "No product matches “{search}”." (`500 16px` `--ink-3`, padding 60, typographic quotes) ([Confirmed] T50) |
| Tab with no products (incl. empty Favourites) | "No products here yet." ([Decision] fixes B17 — the prototype printed "No product matches “”.") |

#### C.3.5 Product tiles

| Element | Spec ([Confirmed] design C.2, L610–615) |
|---|---|
| Box | `min-height: 104px; padding: 12px`, radius 14, hairline border, white; `:active` bg `--surface-3`; column flex `justify-content: space-between; gap: 8px` |
| Name | `600 16px/1.2` Inter, `padding-right: 10px` (room for the dot) |
| Local name | `nameDev` in `500 13px/1.3` Noto Sans Devanagari, `--ink-3` (omitted when null) |
| Price | `formatInr(pricePaise)` `700 17px` Jakarta + " / {unitLabel}" `500 13px` `--ink-3` — kg and g both "/ kg" |
| Stock label (tracked only, `onHandMilli !== null`) | `500 12px`, right-aligned: "Stock 0" when `onHandMilli <= 0`, else `formatQty(unit, onHandMilli)` ("18.5 kg" style per `formatQty`, "20 dozen", "3 pkt"); colour `--amber-text` when `onHandMilli <= 2000`, else `--ink-4` |
| Favourite dot | 8 px amber at top 8 / right 8 |
| OUT | When `out === true` (`!trackStock && !available`, server-computed): opacity .5, `disabled`, red diagonal ribbon "OUT" (110 px, `rotate(35deg)`, `--danger` bg, white `700 12px/22px`, `.06em`) at top 16 / right −28. Tracked products at "Stock 0" stay tappable ([Confirmed] D10) |
| Price flash | When the catalogue data changes a product's `priceChangedAt` and `(Date.now() + clockOffset) − priceChangedAt < 2500 ms`, the tile plays `vpFlashA` or `vpFlashB` (alternated so it retriggers) for **1 s** from `--flash` to transparent ([Confirmed] L612). `clockOffset = serverTime − Date.now()` measured at each catalogue response ([06 C.5](06_POS_BACKEND_SPEC.md#c5-catalogue-fetch)), so a wrong counter clock never breaks the rule. |
| Tap — counted unit | `cart.addCounted(product)` (+1, merges), selects the line, `tick` sound |
| Tap — weighed unit (kg, g) | Opens [weight entry](#c4-weight-entry-modal): source "From scale" when `scaleReady`, else "Type weight" ([Confirmed] L349) |

#### C.3.6 Cart panel (430 px white card, radius 14)

| Region | Spec ([Confirmed] design C.4, T94–113) |
|---|---|
| Header (`padding: 12px 16px`) | **Customer button** (48 px pill, "F4" hint): no customer → amber `--amber-50` bg, 1 px `--accent` border, `--amber-text` text, user icon, "Customer mobile · required"; with customer → `--leaf-100` bg, `--leaf-300` border, `--primary` text, "Asha Patil · 98333 44556" (name omitted when unknown: "98333 44556"). Right: line count "0 lines" / "1 line" / "3 lines" `500 13px` |
| Lines (scroll, `.vp-thin`) | Empty: 40 px receipt icon in the one-off `#C2CCC6` (token requested in Appendix Z-6) + "Tap a product, or press **F2** to search." Row: `min-height: 60px`, grid `1fr auto auto`; name `fullName` `600 16px` + rate "₹30 / kg" `500 13px` `--ink-3`; qty `formatQty` `500 16px` `--ink-2`; amount `formatInr(lineAmount, {decimals: 2})` `600 16px`, min-width 76. Selected row: 3 px left bar `--primary`, bg `--leaf-50`, 36 px red × button (`--danger-bg`/`--danger`, `aria-label="Remove line"`) |
| Footer (top border `--line-strong`, `padding: 14px 16px 16px`) | Row "Items {n}" (counts lines) + button "Disc ₹0" + "F9" (PF-OQ-15); row "Round off" + `formatSignedInr(roundOffPaise)` ("+₹0.40" / "−₹0.25"); "TOTAL" (`600 14px .06em` `--ink-3`) + amount `800 56px/1` Jakarta `-0.02em` `--primary` (`aria-live="polite"`); buttons grid `120px 1fr`: **Clear** (64 px secondary, "Esc" hint) and **Pay** (64 px primary `700 20px`, "Pay ₹248" + "F12", or "Add mobile · Pay ₹248" without a customer; pressed `--primary-press`; grey `--ink-4` and disabled when the cart is empty) |

Interactions:

| Element | Behaviour |
|---|---|
| Line row | Select |
| × / Delete (not typing) | Remove the selected line, clear selection |
| Clear / Esc (search empty) | Empty all lines; **customer kept** ([Confirmed] L646); no confirmation (D2 kept) |
| Customer button / F4 | Customer modal, mode `bill`, prefilled with the current customer ([Confirmed] L565) |
| "Disc ₹0" | Toast "Next build" ([Confirmed] L647) |
| Pay / F12 | Empty cart → ignored. Preview total `0` → toast "Bill total is ₹0. Add an item or remove this one." without calling the server ([Decision] B18, same copy as the server's `BILL_TOTAL_ZERO`). No customer → customer modal mode `pay`. Else → open payment ([C.6](#c6-payment-panel)) |

**Cart inert during payment and sale complete** ([Decision] PF-OQ-6, fixes D6): while `panel.kind !== 'none'` the lines are not selectable, × / Delete / Clear / Pay are disabled and the customer button is inert (the payment panel has its own customer chip). The cart remains **visible** as designed. Rationale: the prototype let "Clear" empty the bill under an open payment panel, which in production would desynchronise the `expectedTotalPaise` and `txn` from what the customer is paying.

Totals are **previews** computed with `@vp/domain` (`lineAmount`, `billTotals`) — identical to the server's computation, so `PAYMENT_MISMATCH` only fires on a bug.

#### C.3.7 Billing states summary

| State | Behaviour |
|---|---|
| Empty cart | Empty-state text; Pay grey/disabled; TOTAL "₹0"; "0 lines" |
| Lines, no customer | Amber customer button; "Add mobile · Pay ₹X" |
| Lines with customer | Green customer button; "Pay ₹X" |
| No search results / empty tab | C.3.4 |
| Price just changed | Tile flash 1 s |
| Low stock | Amber stock label |
| OUT | Ribbon, .5 opacity, disabled |
| Printing | Printer chip "Printing" + paper animation |
| Payment / sale complete open | Cart inert (PF-OQ-6) |
| Connectivity lost | Blocking overlay over everything; cart intact ([C.12](#c12-cant-reach-the-server-blocking-state-adr-007)) |

### C.4 Weight entry modal

Product page: [weight-entry](../pos/pages/weight-entry.md). Scrim z 20 (`--scrim`), card z 21: **520 px**, radius 24, padding 20, `vpModal` 100 ms linear, modal shadow ([Confirmed] design C.3).

#### C.4.1 Structure

| Region | Spec |
|---|---|
| Header | `fullName` `700 22px` Jakarta (e.g. "Tomato (Tamatar)") + "₹40 / kg" (always per kg) + 48 px round close button (`aria-label="Close"`) |
| Source segmented control | 44 px items, 4 px padded track `--surface-2`, sliding white thumb (100 ms linear): "From scale" (scale icon) / "Type weight" (tag icon) |
| **From scale** panel | Dark card radius 20 `--primary`, white text: source label (`--leaf-300`) "USB scale · live" + status pill "EMPTY" (translucent white 16 %, text in the muted-on-forest one-off `#CDE8D7`, token requested in Appendix Z-6) / "SETTLING" (`--accent` bg, forest-950 text) / "STEADY" (`--leaf-300` bg, `--primary` text); weight `700 64px` JetBrains Mono, 3 decimals + "kg" (opacity .7 while settling); divider row "No tare" / "Tare 0.120 kg (bag)" and amount "→ ₹49.40" `700 24px` Jakarta. Below: buttons (52 px) "Tare (zero the bag)" / "Clear tare" + "T", and "Weigh again" (refresh icon) + "R"; help text "Put the item on the scale. The weight comes in by itself. Typing a number switches to manual." / "Weight is steady. Press Enter to add it to the bill." |
| **Type weight** panel | Mode segmented control (3 items) "kg" / "grams" / "₹ amount"; display 76 px `--surface-2` radius 14: entry `700 32px` Jakarta + suffix (" kg", " g", " ₹") and result "→ 1.250 kg · ₹50.00" `600 20px` `--primary`; shakes on invalid add; preset chips 48 px "250 g", "500 g", "1 kg", "2 kg", "5 kg"; 3×4 keypad keys 64 px radius 14 `--surface-2` `600 24px` Jakarta (`1 2 3 / 4 5 6 / 7 8 9 / . 0 ⌫`), active `--surface-3` |
| Unit hint | Amber notice **button** (tappable): "Did you mean {v} g? Tap to switch to grams." |
| Stock warning | Amber notice: "Stock shows {qty}. Sell anyway? Enter adds it and flags a count check." |
| Add button | 64 px primary: "Add to bill · 1.250 kg · ₹50.00" + "Enter"; not ready (scale): grey disabled "Waiting for a steady weight…" / "Put the item on the scale" |

#### C.4.2 Calculation (`weight-entry/lib/weight-calc.ts`, pure)

| Source / mode | `qtyMilli` | Line amount shown | `entryMode` sent |
|---|---|---|---|
| From scale | `max(0, grossMilli − tareMilli)` | `lineAmount(price, qtyMilli)` | `scale` |
| kg | `parseDecimalToMilli(entry)` | same | `typed_weight` |
| grams | `parseDecimalToMilli(entry) / 1000` — i.e. grams parsed to integer grams with half-up rounding of decimals | same | `typed_weight` |
| ₹ amount | `amountToQtyMilli(parseRupeesToPaise(entry), price)` | `lineAmount(price, qtyMilli)` — **the computed amount, not the typed one** ([Decision] OD-34 / 06 C.7; fixes [Confirmed] B1: the prototype kept the typed ₹ as the line amount, which the stored bill then contradicted) | `typed_amount` |

`price` is the product's **current** `pricePaise` when the modal computes; the line captures it at Add ([Confirmed] W13 "price read when the line is created"). Default mode on open: "grams" for unit `g`, "kg" otherwise ([Confirmed] L341). Entry max 7 characters; a second "." is ignored ([Decision] B9). Chips switch to kg and set 0.25 / 0.5 / 1 / 2 / 5 (`entry` = "0.25" … "5").

Example (₹ amount): Ginger ₹120/kg, typed "25" → `qtyMilli = round(2500 × 1000 / 12000) = 208` → result "→ 208 g · ₹24.96" → Add button "Add to bill · 208 g · ₹24.96".

#### C.4.3 Hints and warnings

| Rule | Condition | Source |
|---|---|---|
| Grams hint | Mode `kg` and parsed value ≥ 50 → "Did you mean {entry} g? Tap to switch to grams." Tap switches mode to grams keeping the typed text. No equivalent warning in grams mode (D9 kept as designed). | [Confirmed] L623–625 |
| Stock warning | Product tracked and `onHandMilli − qtyInCart(productId) − qtyMilli < 0` → warning with `{qty}` = `formatQty(unit, onHandMilli)`. Non-blocking: Enter adds the line. Counted items have no warning (D8 kept). | [Confirmed] L621–626 |

#### C.4.4 Interactions

| Element | Behaviour |
|---|---|
| "From scale" tab | If scale off/not connected → toast "Scale is off. Turn it on from the scale button at the top." ([Confirmed] L552) — also shown when connected = false (C.10.2); else clear entry and mark the reading unstable |
| "Type weight" tab | Clear entry |
| Tare button / T | `scale.toggleTare()`: tare = current gross, or 0 ([Confirmed] L558) |
| "Weigh again" / R | `scale.markUnstable()` — the next readings must re-qualify as stable |
| Mode toggle | Switch mode, clear entry |
| Chip | Mode kg + preset value |
| Keypad / digits / "." | Append; typing on "From scale" switches to Type weight with a fresh entry ([Confirmed] L427) |
| ⌫ / Backspace | Delete last character |
| Unit hint | Switch to grams |
| Add / Enter | From scale not ready → `bop` + toast "Wait for the weight to settle" (net > 0) or "Put the item on the scale" (net = 0). Typed `qtyMilli <= 0` → shake + `bop`, nothing added. Else `cart.addWeighed(product, qtyMilli, entryMode)` (always a new line, D4), `tick`, close |
| × / scrim / Esc | Close without adding |

#### C.4.5 States

| State | Rendering |
|---|---|
| Open, scale ready | "From scale"; status from readings (EMPTY → SETTLING → STEADY) |
| Open, scale off / not connected / unsupported | "Type weight" with the default mode |
| Empty / settling / steady | Status pill + add button state as above |
| Typed 0 / empty | Result "0 g · ₹0.00"; add disabled |
| Grams hint / stock warning | Notices shown |
| Product became OUT while open | On the next catalogue refetch the modal closes with toast "{name} is out of stock" (same copy as the server's `PRODUCT_UNAVAILABLE`, [Decision]) |
| Error | Toasts + shake as above |

### C.5 Customer mobile modal

Product page: [customer-mobile](../pos/pages/customer-mobile.md). Scrim z 26, card z 27, **520 px**, radius 24, `vpModal`.

#### C.5.1 Modes rendered in v1

| Mode | Opened from | Title | Sub-title | Save label |
|---|---|---|---|---|
| `bill` | Cart customer button, F4, payment-panel customer chip | "Customer mobile" | "Needed for every bill." | known: "Use {firstName}" · new: "Add to bill" |
| `pay` | Pay / F12 without customer | "Customer mobile" | "Needed for every bill." | known: "Use {firstName} · go to payment" · new: "Continue to payment" |

The design's sub-title continues "The bill goes to this number on WhatsApp." — **dropped in v1** because no WhatsApp message is sent (ADR-010); keeping it would promise a delivery that never happens ([Decision], PF-OQ-1). Modes `send` and `hist` ("Send bill on WhatsApp") are **not rendered** ([ADR-010](decisions/README.md#adr-010--whatsapp-excluded-from-v1)).

#### C.5.2 Components

| Component | Spec |
|---|---|
| Number display | 72 px, radius 14, `--surface-2`, 2 px border (transparent; `--leaf` at 10 digits; `--danger` on error): "+91" + digits `700 30px` JetBrains Mono padded with "·" and grouped 5 + 5 ("98333 44···"; grey `--ink-4` when empty "····· ·····") + counter "7/10" |
| Matches (≤ 3) | From `GET /customers/lookup?digits=` once ≥ 4 digits. Card: initials avatar, name, formatted mobile, amber pill "Udhaar ₹1,200" when `udhaarDuePaise > 0` (informational only, no credit sale — OD-07); `exact` match outlined 2 px `--primary` on `--leaf-50`. Tap → fill digits and name |
| New-customer name | Only at 10 digits when no `exact` match **or** the exact match has `nameIsPlaceholder: true`: label "New customer · name (optional)", 52 px input, placeholder "e.g. Asha" |
| Keypad | 3×4, 56 px keys `600 22px`: `1 2 3 / 4 5 6 / 7 8 9 / C 0 ⌫` |
| Error | Red text: "Enter a 10-digit mobile number starting with 6, 7, 8 or 9." |
| Buttons | "Cancel" (60 px secondary) and save (60 px; `--primary` at 10 digits, `--ink-4` otherwise; never disabled) + "Enter" |

#### C.5.3 Behaviour and API

| Step | Rule |
|---|---|
| Typing | Digits only, leading zeros dropped, max 10 ([Confirmed] L394); Backspace ignored while the name field has focus |
| Lookup | `useCustomerLookup(digits)` enabled at ≥ 4 digits, debounced 150 ms, previous request aborted, previous matches kept while loading; on error the match list simply hides (lookup is an aid, never blocking) |
| Known customer | `exact` match with `nameIsPlaceholder === false` → its stored name wins over anything typed ([Confirmed] L398) |
| Save | Validate `^[6-9]\d{9}$` → error + red border + shake + `bop`. Else `cart.setCustomer({ mobile, name: known ? known.name : (typed.trim() || null), nameKnown: !!known })`; `tick`; close; toast "{name or Customer} · +91 98333 44556 added to the bill" (`bill`) or "{name or Customer} · +91 98333 44556 · now take payment" (`pay`, then the payment panel opens) ([Confirmed] L399) |
| Persistence | Nothing is written to the server here; the customer is created/updated by `POST /sales` ([Confirmed] L361) |
| Cancel / × / scrim / Esc | Close without change; in `pay` mode payment does not open (no skip path, [Confirmed] A9) |

States: empty, typing (< 4), matches, known (green border, "Use Asha"), new (green border, name field), error, prefilled (mode `bill` with an existing customer).

### C.6 Payment panel

Product page: [payment](../pos/pages/payment.md). Covers the product panel (z 5, `vpSlideL` 120 ms linear); cart visible but inert (PF-OQ-6).

#### C.6.1 Opening

`payment.open(terminalCode, fingerprint)` generates the `txn` (after any unresolved `txn` has been looked up — PF-OQ-10), mode "Cash", empty amounts ([Confirmed] L294). The panel is never opened without a customer (routes to the customer modal in `pay` mode).

#### C.6.2 Layout

| Row | Spec |
|---|---|
| Header (`padding: 14px 16px`, bottom hairline) | "Back" (44 px secondary pill, arrow-left icon, "Esc" hint) · "Payment" `700 22px` Jakarta · spacer · total `800 40px` Jakarta `--primary` (preview total) |
| Mode cards (`padding: 12px 16px`, 3 columns, gap 8) | 96 px, radius 14, 26 px icon + "Cash" "Alt+1" / "UPI" "Alt+2" / "Cash + UPI" "Alt+3"; selected `--primary` bg white; others white with `--line-strong` border |
| "Bill" row (`padding: 0 16px 10px`) | Overline "BILL" (`600 13px .06em` uppercase `--ink-3`) followed by the **customer chip** (44 px pill, `--leaf-100` bg, 1.5 px `--leaf-300` border, `--primary` text, user icon): "Asha Patil · +91 98333 44556 · change" (name omitted when unknown). Tap → customer modal mode `bill`. **The receipt-choice chips "Print + WhatsApp", "WhatsApp only", "Print only" are not rendered** ([ADR-010](decisions/README.md#adr-010--whatsapp-excluded-from-v1)): v1 always prints, and `delivery: 'print'` is sent. The row keeps its 44 px height so the layout matches v3. |
| Body (`padding: 4px 16px 16px`) | Mode body below |

#### C.6.3 Cash (default)

| Component | Spec |
|---|---|
| "Cash tendered" | Label + 72 px display `700 36px` Jakarta: "₹0" grey or "₹500" |
| Note chips (56 px) | "₹200", "₹500", "₹2,000", "Exact" — **replace** the tendered value (Exact = total rupees) |
| Hint | "Type the amount on the keyboard · Enter to complete" |
| Result box | "Return" + `800 56px` amount on `--success-bg` when tendered ≥ total; "Still due" + amount on `--amber-50` / `--amber-text` otherwise |
| Complete | 64 px primary "Cash received · Complete" + "Enter"; grey and **disabled while short**; Enter while short → `bop` only (no message) ([Confirmed] L356) |

Request: `payment: { mode: 'cash', cashTenderedPaise: tenderedRupees * 100 }`.

#### C.6.4 UPI

| Component | Spec |
|---|---|
| QR panel | Radius 20, hairline: total `700 32px`; **240 × 240 QR** (`role="img"`, `aria-label="UPI QR for ₹248"`); "{shop.upiId} · Scan with any UPI app" (e.g. "veggiepoint@okaxis · Scan with any UPI app"); "GPay PhonePe Paytm BHIM" |
| Instruction | "Wait for the customer's payment screen to show success, then confirm." |
| Button | 72 px tonal (`--leaf-100` / `--tonal-ink`, `700 20px`): check icon + "Payment received" + "Enter" — manual confirmation ([Confirmed]) |

**QR payload** ([Open] OD-15, `payment/lib/upi-payload.ts`): `upi://pay?pa={upiId}&pn={shop.name}&am={rupees with 2 decimals, e.g. 248.00}&cu=INR`, each value percent-encoded with `encodeURIComponent`. The transaction note `tn` is omitted in v1 (the bill number is only allocated at commit, so a preview number on the QR could be wrong — [Confirmed] B4). `am` is the **preview total**, which equals the server total (same `@vp/domain` maths; `expectedTotalPaise` guards it). The QR image is rendered as inline SVG by a small MIT QR encoder ([E.10](#e10-runtime-dependencies)); no network. If `shop.upiId` is missing → the UPI body shows Notice (amber) "UPI is not set up. Ask the owner to add the UPI ID in the back office." and "Payment received" is disabled ([C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec)).

Request: `payment: { mode: 'upi' }`.

#### C.6.5 Cash + UPI

| Component | Spec |
|---|---|
| Rows | 120 px label column with dots (cash `--leaf`, UPI `--info`): "Cash" editable amount (bordered, highlighted, `700 28px`) and "UPI" computed remainder |
| Chips | "Cash ₹100", "Cash ₹200", "Cash ₹300" (replace) |
| Bar | 10 px split bar, cash `--leaf` / UPI `--info` proportion |
| Balance line | "Balanced · cash + UPI = ₹248" |
| Complete | 64 px primary "Both received · Complete" + "Enter" — always enabled ([Confirmed] L358) |

Cash part capped at the total ([Confirmed] L358): `cashPaise = min(totalPaise, splitCashRupees * 100)`; UPI = total − cash; either may be 0. Request: `payment: { mode: 'split', cashPaise }`.

#### C.6.6 Touch-only devices (Android tablet, D1)

The tendered display and the split cash amount are rendered as `<input inputMode="numeric" pattern="[0-9]*" readOnly={hasPhysicalKeyboard}>` styled exactly like the designed displays. On a touch-only device a tap focuses the input and the OS numeric keypad appears; on counter PCs typing goes through the global handler as designed ([Decision] PF-OQ-9, fixes D1 without adding an on-screen keypad the design does not have). `hasPhysicalKeyboard` = `matchMedia('(pointer: fine)').matches`.

#### C.6.7 Completing the sale

```mermaid
sequenceDiagram
    actor C as Cashier
    participant Cart as cart store
    participant Pay as payment store
    participant API as POS Backend
    participant Pr as PrinterAdapter
    C->>Cart: tiles, weight, customer
    C->>Pay: Pay or F12, open panel
    Pay->>Pay: txn = POS-01-mf3k2a9c-x7q2 (or unresolved txn for an identical cart)
    C->>Pay: mode, amounts, Enter
    Pay->>Pay: guard: not submitting, cash not short
    Pay->>API: POST /sales with txn, lines (productId, qtyMilli, unitPricePaise, entryMode), payment, expectedTotalPaise, customer, delivery print
    alt 201 new bill or 200 replayed
        API-->>Pay: BillDetail + nextBillNoPreview
        Pay->>Pay: succeeded, cache bill, update next-bill preview
        Pay->>Pr: print(ReceiptModel from the RESPONSE, paper from GET /device)
        Pay->>C: Sale complete overlay with server total, split, change, bill number
    else 503, 5xx, network, timeout
        Pay->>API: retry with the SAME txn (1 s, then 2 s)
        Note over Pay: after 3 failures the panel stays open with Something went wrong. Try again. and the next Enter reuses the txn
    else 409 PRICE_CHANGED or 422 PRODUCT_UNAVAILABLE
        API-->>Pay: message + details.productId
        Pay->>Cart: close panel, refetch catalogue, select the line, toast message
    else 401 SESSION_ENDED
        API-->>Pay: details.reason
        Pay->>C: forced sign-out, cart kept in memory
    end
```

Request body (`payment/lib/sale-request.ts`):

```ts
{
  txn,                                            // from the payment store, unchanged across retries
  lines: cart.lines.map(l => ({ productId: l.productId, qtyMilli: l.qtyMilli, unitPricePaise: l.unitPricePaise, entryMode: l.entryMode })),
  payment,                                        // C.6.3–C.6.5 (discriminated union, 06 D.2 #11)
  expectedTotalPaise: totals.totalPaise,          // the TOTAL the customer was shown (preview)
  customer: { mobile: cart.customer.mobile, ...(cart.customer.nameKnown || !cart.customer.name ? {} : { name: cart.customer.name }) },
  delivery: 'print',                              // only v1 value (ADR-010)
}
```

Guards: Enter/Complete ignored while `submission.status === 'submitting'` (double-submit guard, plus `e.repeat` filter); Back/Esc ignored while submitting; mode switching allowed. The Complete button shows a width-locked spinner while submitting ([Decision] — the design has no in-flight state because the prototype store was synchronous).

**Error handling (06 D.2 #11):**

| Response | UI |
|---|---|
| `201` / `200 replayed: true` | Success path (identical) |
| `409 PRICE_CHANGED` | Close the panel (definitive — nothing was committed, so the `txn` is dropped), refetch catalogue, select the first cart line with `details.productId`, `bop`, toast "Price of {name} changed. Check the bill." (server message). The cashier removes the line (Delete) and re-adds it at the new price. |
| `422 PRODUCT_UNAVAILABLE` | Same as above with "{name} is out of stock" |
| `422 BILL_TOTAL_ZERO` | Close panel, toast server message |
| `422 PAYMENT_MISMATCH` | Keep panel, inline error line above Complete with the server message "Payment doesn't match the total.", GlitchTip capture (indicates a client/server maths drift) |
| `400 VALIDATION_FAILED` | `fieldErrors['customer.mobile']` → open the customer modal (`bill` mode) with that message; anything else → toast + GlitchTip |
| `401 SESSION_ENDED` | Forced sign-out ([C.13](#c13-forced-sign-out-and-unpairing)); cart kept in memory |
| `409 IDEMPOTENCY_KEY_REUSED` | Keep panel, toast server message, GlitchTip (cannot happen with a valid prefix) |
| `503` / `5xx` / network / timeout | Retries per B.7.5 → inline error line "Something went wrong. Try again." above Complete; network/timeout also raise [C.12](#c12-cant-reach-the-server-blocking-state-adr-007) after the last retry |

#### C.6.8 States

Opened (Cash, "₹0", "Still due ₹{total}", Complete disabled) · Cash short · Cash enough · UPI · UPI not set up · Split (always balanced) · Submitting · Failed (inline error, retry with same txn) · Success (panel closes → sale complete).

### C.7 Sale complete overlay

Product page: [sale-complete](../pos/pages/sale-complete.md). Covers the product panel, z 6, `--leaf` background, white, `vpFade` 100 ms. The cart panel keeps showing the sold lines until reset.

**Every value on this overlay comes from the server's sale response** (`billKeys.detail(billNo)` written from `POST /sales`), never from the cart ([Decision] 06 C.7; fixes [Confirmed] B2).

| Component | Spec / source |
|---|---|
| Check | 88 px: ring at 35 % white, check path stroke-draw 200 ms (`vpCheck`) |
| Headline | "{formatInr(bill.totalPaise)} received" `800 56px` ("₹248 received") |
| Split line (`500 20px`) | Cash: "Cash ₹248" + (" · Return ₹252" when `payments.changePaise > 0`); UPI: "UPI ₹248"; split: "Cash ₹200 + UPI ₹48" — from `payments.net` and `payments.changePaise` ([Confirmed] L638) |
| Bill number | `bill.billNo` in JetBrains Mono |
| Status row (480 px wide, 52 px, `rgba(255,255,255,.14)`-token) | Printer icon + "Bill printed · {printerWidthMm} mm printer" + badge "PRINTING…" (translucent) → "PRINTED" (white bg, `--success` text); on failure badge "NOT PRINTED" (white bg, `--danger` text) ([C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec)) |
| Actions (52 px pills) | "Print again" (ghost white outline, printer icon) · **"New bill"** (white filled, `--primary` text, plus icon) |
| Hint | "New bill in 3 s or press any key" / "Press any key for a new bill" (held) |

**Not rendered in v1** ([ADR-010](decisions/README.md#adr-010--whatsapp-excluded-from-v1)): the WhatsApp status row ("WhatsApp bill to +91 …" SENDING…/SENT/ADD NUMBER), the "Send on WhatsApp" / "Open chat" / "Add number & send" action, the "Customer wants the bill on WhatsApp…" hint, and the unreachable "No bill given · SKIPPED" row (D5).

| Behaviour | Rule |
|---|---|
| Auto-advance | New bill **3.2 s** after the overlay appears ([Confirmed] L368) — printing continues in the background |
| Any key (not Shift/Ctrl/Alt/Meta) / click anywhere | New bill ([Confirmed] L414, L658) |
| "Print again" | Holds the overlay (no auto-advance; hint "Press any key for a new bill"). If the first print **failed** → prints the original again (no DUPLICATE, no API call). If it succeeded → `POST /bills/{billNo}/reprints` (audit, OD-38) and prints with the DUPLICATE mark ([Decision] PF-OQ-2) |
| Print failure | Holds the overlay automatically so the cashier sees "NOT PRINTED" and can press "Print again" ([Decision]) |
| "New bill" | `cart.resetForNewBill()` (lines, selection, customer), clear search, payment reset, `scale.clearTare()` (PF-OQ-5), close overlay |
| Sounds | `chime` when the overlay appears ([Confirmed] L362) |

States: auto-advance · held · printing · printed · not printed.

### C.8 Bill history overlay and edit mode

Product page: [bill-history](../pos/pages/bill-history.md). Lazy chunk. Overlay below the top bar (z 15), `grid-template-columns: 1fr 480px`, on `--bg` with the two white cards ([Confirmed] T117).

#### C.8.1 Opening and closing

- "Bill history" button or F6 toggles; opens on the last-used scope (initially "My bills"), search kept from the last time within the session, first bill of the list selected when none chosen ([Confirmed] L469).
- Closing ("Billing" + "Esc", Esc, F6) discards any unsaved edit ([Confirmed] L469).

#### C.8.2 List column

| Component | Spec |
|---|---|
| Header | "Billing" back button (44 px secondary, arrow-left, "Esc" hint) · "Bill history" `700 22px` · scope chips (40 px): "My bills {n}" · "{terminal.name} {n}" (e.g. "Counter 1 6") · "All counters {n}" with counts at opacity .6 from `scopeCounts` (counts ignore search, [Confirmed]) |
| Search row | 44 px pill, search icon, placeholder "Bill number, customer or item"; right: summary "{summary.count} bills · {formatInr(summary.totalPaise)}" (voided excluded server-side, [Confirmed] L491) |
| Table header | Overline row on `--surface-2` with `--line-strong` bottom border: "Bill · Time · Cashier · counter · Items · Payment · Amount"; columns `170px 76px 1fr 56px 110px 90px` |
| Row (56 px) | Bill no (JetBrains Mono) + status chip only for "Edited" (amber) / "Voided" (red); time "7:42 PM" or "16/11 7:42 PM" when `businessDate` ≠ today; "Ramesh · Counter 1" over customer name (`customerName`, "Walk-in" when the server says so); items = `itemCount`; payment = `paymentModes` mapped Cash/UPI/Udhaar joined " + " ("—" when empty); amount `700 16px` Jakarta (`--ink-4` when voided). Selected: `--leaf-50` bg + 3 px `--primary` left bar |
| Empty | "No bills here yet." ([Confirmed] T125) |
| Paging | `useInfiniteQuery`, 50 per page; next page fetched when the last 10 rows enter the viewport; rows are virtualised (E.10) because a full day can exceed 200 rows ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules)) |

Scope chips map to `scope=mine|counter|all`; search to `q` (debounced 250 ms, trimmed, 1–60 chars, empty → omitted). The server searches bill number, customer name and product names on **any revision** (removed items included) — not mobiles, cashiers or amounts ([Confirmed] L300). No date window (PB-OQ-5).

States: loading (6 placeholder rows), error (Notice + "Try again" + request id), empty, list, loading more (spinner row), selected.

#### C.8.3 Detail column — view mode

Data: `GET /bills/{billNo}` (`BillDetail`).

| Component | Spec |
|---|---|
| Header | Mono bill number · status chip ("Completed" leaf / "Edited" amber / "Voided" red) · spacer · "Rev {rev}" |
| Meta | "{time} · {cashier.shortName} ({cashier.code}) · {terminal.name} · {customer.name}" + " · {formatMobile(customer.mobile)}" when a mobile exists ([Confirmed] L502) |
| Total | `800 36px` `formatInr(totalPaise)` + struck-through `formatInr(originalTotalPaise)` when not null ([Confirmed] L503) |
| Payment line | From `payments.net`: each non-zero mode "Cash ₹500" / negative "UPI refund ₹60", joined " · " ([Confirmed] L494) |
| Lines | `fullName` + rate "₹80 / kg" (`unitPricePaise`), qty `formatQty`, amount 2 decimals |
| Void message | "All items were returned. This bill is void." when `status === 'voided'` |
| Totals | "Items {itemCount}" + `formatInr(subtotalPaise, {decimals:2})`; "Round off" + signed |
| "Edit history" | Cards (`--surface-2`, radius 14), newest first (`edits[]`): title "Rev {toRev} · {time} · {editedBy.shortName} · {terminal.name}"; change "{from} → {to}"; what: `changes` → "Removed {name} {formatQty(unit, −changeMilli)}" / "Added {name} {formatQty(unit, changeMilli)}" joined " · ", + " · {reason}", + " · approved by {approvedByName}" when not null; money (amber for refund, `--info` for collect, `--ink-2` otherwise): "Refund ₹60 · UPI · credit note VP-R-2627-000044" / "Collected ₹30 · Cash" / "Total unchanged" ([Confirmed] L507–509) |
| No selection | "No bill selected", "—", "₹0", Edit disabled |
| Footer | "Reprint" (printer icon) · **"Edit bill"** + "E" (primary) — label "Edit bill · manager PIN" when `cashier.code ≠ me` and I am not a manager; disabled "Voided · cannot edit" for voided bills ([Confirmed] L510). **The "WhatsApp" button is not rendered** ([ADR-010](decisions/README.md#adr-010--whatsapp-excluded-from-v1)). |

Detail states: loading (header skeleton), error (Notice + "Try again"), `404` ("Bill not found" Notice; list refetched), loaded, voided.

#### C.8.4 Reprint

`Reprint` → `useReprint` with a new `Idempotency-Key` → `POST /bills/{billNo}/reprints` → on `201` print `response.bill` with mark `DUPLICATE` (any status, including voided — [Confirmed] F21) and toast "Reprinted VP-C-2627-000208 · marked DUPLICATE" ([Confirmed] L513). Printing waits for the server so every reprint is audited (OD-38). Errors: `404` → toast "Bill not found"; network → retries then C.12; no print happens without a successful response.

#### C.8.5 Entering edit mode

`Edit bill` / E (viewing, not typing, bill not voided) → `ui.startEdit(bill)`: draft with `expectRev = bill.rev` ([Confirmed] S353), every line at its current `qtyMilli`, `reason: 'customer_changed_mind'`, `settlementMode: null`, empty PIN. Scope chips, search and rows become inert (PF-OQ-7).

#### C.8.6 Edit mode

| Component | Spec ([Confirmed] T143–162, L516–533) |
|---|---|
| Info note (amber strip) | Own bill or manager: "Change quantities or remove items. Stock, sales and the back office update when you save." Otherwise: "Billed by {cashier.shortName} on {terminal.name}. A manager PIN is needed to save." |
| Edit line | `fullName` (struck through, opacity .45 when removed); sub "₹80 / kg" / amber "Was 1.500 kg · ₹40 / kg" (changed) / amber "Removed · was 250 g"; controls: 40 px round "−" (`aria-label="Less"`), qty, "+" (`aria-label="More"`), amount, red × (`aria-label="Remove item"`); removed lines show "Undo" (refresh icon) instead of the stepper; changed line bg the one-off `#FFFDF5` (token requested in Appendix Z-6), removed line bg `--bg` |
| Steps | − / + by **500 milli** (kg), **250 milli** (g), **1000 milli** (counted); minimum 0; maximum unbounded (raising collects money, [Confirmed]); × sets 0; Undo restores the original — all in integer milli ([Decision] fixes B8: 1235 + 500 = 1735, no 2-decimal rounding) |
| Delta card | Label "No changes yet" / "Refund to customer" / "Collect from customer" / "Void bill · refund" / "No money change"; sub "Tap − or × to change the bill" / "New total ₹248" + " · items go back to stock" when refunding; amount `800 30px` `formatInr(|delta|)`; bg `--surface-2` (no change / zero) / `--amber-50` refund / `--info-bg` collect |
| Settlement chips | Only when changed and delta ≠ 0: title "Refund by" / "Collect by"; chips "Cash", "UPI" (Udhaar only when `bill.hasCredit` — never true in v1, OD-07). Default selection: Udhaar if `hasCredit`, else UPI if the bill's sale payments were UPI only, else Cash ([Confirmed] L314) |
| Reason chips | "Customer changed mind" (default), "Wrong quantity", "Wrong item billed", "Damaged / not fresh" → enum `customer_changed_mind` / `wrong_quantity` / `wrong_item_billed` / `damaged_not_fresh` |
| Approval PIN block | See C.8.7 |
| Footer | "Cancel" (secondary) and save button + "Enter": "Save changes" (grey, disabled until changed) / "Save · refund ₹60" / "Save · collect ₹30" / "Void bill · refund ₹248" (`--danger` bg) / "Save changes" (changed, same total) ([Confirmed] L531–532) |

Preview maths (`bill-history/lib/edit-preview.ts`, pure): new lines = lines with `newQty > 0`; amounts `lineAmount(unitPricePaise, newQty)` (captured price kept); `{totalPaise} = billTotals(...)`; `delta = newTotal − bill.totalPaise`; `isVoid = no line left`; `changed = any newQty ≠ original`. Identical to the server's `edit-calc` (06 C.11), so the delta shown is the delta saved.

#### C.8.7 Approval preview (PIN block)

- `needsApproval({ actorRole, actorCashierCode, billCashierCode: bill.cashier.code, isVoid, refundPaise: max(0, −delta), limitPaise: session.edit.limitPaise })` from `@vp/domain` — the **same function the server re-runs**; the server decides ([02 §7.2](02_SYSTEM_ARCHITECTURE.md#72-pos-permissions)).
- Shown only after something changed and when a reason is returned ([Confirmed] L311). Reason text: `billed_by_other` → "Billed by {bill.cashier.shortName}"; `void` → "Removing every item voids the bill"; `refund_above_limit` → "Refund above {formatInr(limitPaise)}" ([Confirmed]).
- Block: lock icon, "Manager PIN needed", line "{reasonText}. Ask {names}." where `names` = `session.edit.approverNames` joined "A or B" / "A, B or C" (`approver-text.ts`) — replaces the hard-coded "Ask Sunita or Anil." ([Confirmed] A17 gap). E.g. "Billed by Pooja. Ask Sunita or Anil Shah." (owner name from `store_settings.owner_approver_name`). 4 dot indicators, 11-key row (40 px keys `1–9, 0, ⌫`), message line, 1.5 px amber border.
- **Not rendered:** the prototype's demo line "Demo PINs: Sunita 4444 · owner 1234" ([Confirmed] D11) and the pre-save "Approved · Sunita Rao" / green border: the PIN can only be verified by the server at save time, so the frontend cannot know the approver earlier ([Decision] PF-OQ-8). The approver appears after saving in the "Edit history" card ("· approved by Sunita Rao").
- PIN digits come from the keypad or physical digits (global handler priority 5). The PIN is sent **only** when a reason is shown (the server ignores an unneeded PIN anyway, 06 C.11); it is cleared after every save attempt and never stored outside the draft.

#### C.8.8 Edit approval flow

```mermaid
flowchart TD
    A["Edit bill or E"] --> B["Draft: expectRev = rev, quantities, reason default"]
    B --> C{"Any change?"}
    C -- No --> C1["Save disabled, No changes yet"]
    C -- Yes --> D["Preview: billTotals, delta, isVoid via @vp/domain"]
    D --> E{"needsApproval preview"}
    E -- "null (manager, own bill within limit, collect)" --> S["Save or Enter"]
    E -- reason --> P["PIN block: reason. Ask names."]
    P --> Q{"4 digits typed?"}
    Q -- No --> Q1["Enter: Enter the manager PIN to save, shake, bop"]
    Q -- Yes --> S
    S --> R["POST /bills/{no}/edits with Idempotency-Key, expectRev, lines, reason, settlementMode, approvalPin?"]
    R --> R1{"Server answer"}
    R1 -- "201 or 200 replay" --> OK["Chime, print REVISED or VOIDED, toast, view mode on new rev"]
    R1 -- "409 BILL_REVISION_CONFLICT" --> X1["Leave edit, show details.bill, toast This bill changed on another counter. Showing the latest."]
    R1 -- "422 APPROVAL_REQUIRED" --> X2["Show PIN block with server reasonText and approverNames"]
    R1 -- "422 APPROVAL_PIN_INVALID" --> X3["Wrong PIN, clear PIN, shake"]
    R1 -- "423 LOCKED" --> X4["Too many tries. Wait 5 minutes or ask the manager."]
    R1 -- "409 BILL_ALREADY_VOIDED" --> X5["Leave edit, toast Voided · cannot edit"]
```

#### C.8.9 Edit save flow and responses

Save / Enter: if not changed → nothing. If the PIN block is shown and fewer than 4 digits → PIN message "Enter the manager PIN to save" (red), shake, `bop` ([Confirmed] L319). Else create the `Idempotency-Key` (once per press), set `draft.saving`, send:

```ts
POST /bills/{billNo}/edits   // Idempotency-Key: <uuid>
{
  expectRev: draft.expectRev,
  lines: changedLines.map(l => ({ lineNo: l.lineNo, qtyMilli: draft.qtyByLine[l.lineNo] })),   // only changed lines; 0 = removed
  reason: draft.reason,
  ...(delta !== 0 ? { settlementMode: draft.settlementMode ?? defaultMode } : {}),
  ...(pinBlockShown ? { approvalPin: draft.pin } : {}),
}
```

| Response (06 D.2 #16) | UI |
|---|---|
| `201` / `200` (replay) | `chime`; `setQueryData(billKeys.detail(no), res.bill)`; invalidate lists + summary + catalogue; print `res.bill` with `receiptMark` ([D.6](#d6-what-is-printed-when)); leave edit mode on the new revision (its "Edit history" card now shows); toast from `res.edit` (below) |
| `409 BILL_REVISION_CONFLICT` | `bop`; leave edit mode; `setQueryData(billKeys.detail(no), details.bill)`; toast "This bill changed on another counter. Showing the latest." ([Confirmed] W11) |
| `409 BILL_ALREADY_VOIDED` | `bop`; leave edit; refetch detail; toast "Voided · cannot edit" |
| `404 NOT_FOUND` | `bop`; leave edit; toast "Bill not found"; refetch list |
| `422 APPROVAL_REQUIRED` | Keep edit; store `details.reasonText` / `details.approverNames` in the draft so the PIN block shows (covers a stale preview, e.g. limit changed); message "Enter the manager PIN to save" |
| `422 APPROVAL_PIN_INVALID` | Keep edit; PIN cleared; message = server text "Wrong PIN" ([Confirmed] L319); shake; `bop` |
| `423 LOCKED` | Keep edit; PIN cleared; message = server text "Too many tries. Wait 5 minutes or ask the manager." (PB-OQ-8) |
| `422 EDIT_NO_CHANGE` / `EDIT_ADDS_ITEM` / `SETTLEMENT_MODE_REQUIRED` / `SETTLEMENT_MODE_NOT_ALLOWED` | Keep edit; toast server message; GlitchTip capture (the UI prevents these) |
| `401 SESSION_ENDED` | Forced sign-out; the unsaved edit is lost ([Confirmed] W3) |
| `503` / `5xx` / network | Automatic retries with the **same** `Idempotency-Key` (B.7.4); then toast "Something went wrong. Try again."; edit kept; a new Save press uses a new key (the server's `bill_edits.idempotency_key` + `expectRev` still prevent double application) |

**Success toasts** ([Confirmed] L323–325; mode words `cash` → "in cash", `upi` → "by UPI"):

| Case | Toast |
|---|---|
| `status === 'voided'` | "Bill voided · refund ₹248 in cash · VP-R-2627-000046" — credit-note number appended ([Decision] fixes B15; 06 returns `creditNoteNo` for voids) |
| `deltaPaise < 0` | "Saved · refund ₹60 by UPI · VP-R-2627-000045" |
| `deltaPaise > 0` | "Saved · collect ₹30 in cash" |
| `deltaPaise === 0` | "Saved · total unchanged" |

States covered: edit no change · refund · collect · void · no money change · PIN needed · wrong PIN · locked out · conflict · saving.

### C.9 Cashier menu popover

Product page: [cashier-menu](../pos/pages/cashier-menu.md). Transparent click-catcher z 24; card z 25: **300 px**, radius 20, at top 60 / left 64, popover shadow.

| Component | Spec / data |
|---|---|
| Name line | "{cashier.name} · {cashier.code}" ("Ramesh Yadav · CSH-001") `700 16px` |
| Sub-line | "{terminal.name} ({terminal.code}) · {terminal.location} · since {time(session.startedAt)}" ("Counter 1 (POS-01) · Main counter · entrance · since 7:15 AM") |
| Stats (2 boxes, `--surface-2`, radius 14) | "My bills today" → `billsToday`; "My sales" → `formatInr(salesTodayPaise)` — `GET /session/summary`, refetched every time the menu opens; today's business date, voided excluded ([Decision] PB-OQ-4: the prototype counted all-time despite the label, A16) |
| Button | "Sign out · switch cashier" (48 px, `--danger` text) |

Loading: stat values show "—" until the summary arrives; error → "—" and a small "Try again" text button under the stats.

**Sign out** ([Confirmed] W2, no confirmation even with items in the cart, D2 kept): immediately and locally — `cart.resetForSignIn()` (lines **and** customer, [Decision] fixes B6), payment reset, `scale.clearTare()`, close every layer, `session.signedOut()`, `screen: signIn` with the paired counter preselected and no message; then `DELETE /session` in the background (1 retry). A failed sign-out request is harmless: the next sign-in on this device takes the session over (06 C.3).

### C.10 Counter devices popover

Product page: [counter-devices](../pos/pages/counter-devices.md). Lazy chunk. Click-catcher z 24, card z 25: **420 px**, radius 20, top-right under the chips. Heading "Counter devices"; one card per device (icon tile, dot + name, status line, action buttons 40 px).

#### C.10.1 Rows rendered in v1

| Device | Status line | Dot | Actions |
|---|---|---|---|
| "Weighing scale" | Per C.10.2 | green when ready, red otherwise | "Connect USB scale" / "Disconnect"; "Turn off · type weights" / "Turn on" |
| "Bill printer" | "{printerWidthMm} mm thermal · prints to this computer's default printer" ([C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec)) — paper width from `GET /device` (OD-12) replaces the static "80 mm thermal · USB · paper OK", whose USB/paper claims the browser cannot verify ([Confirmed] C1 gap) | green; red after a failed print until the next success | "Print test bill" |
| "Sounds" (new, PF-OQ-4) | "On · beeps for add, sale and error" / "Off · no beeps" | green on / grey off | "Turn off sounds" / "Turn on sounds" |

**Not rendered:** "WhatsApp bills · Sent from +91 98200 12345 (Veggie Point)" and "Send test message" ([ADR-010](decisions/README.md#adr-010--whatsapp-excluded-from-v1)).

#### C.10.2 Scale states and labels

| State | Top-bar chip | Devices status line | Actions |
|---|---|---|---|
| On, USB connected | "Scale · USB" (green) — while the weight modal reads the scale: live net weight "1.235 kg" | "Connected over USB · weight comes in by itself" [Confirmed] | "Disconnect", "Turn off · type weights" |
| On, not connected (no port granted / unplugged) | "Scale not connected" (red) [Decision] | "Not connected · connect the scale over USB" [Decision] | "Connect USB scale", "Turn off · type weights" |
| Off (cashier turned it off) | "Scale off" (red) [Confirmed] | "Off · weights are typed by hand" [Confirmed] | "Connect USB scale" or "Disconnect", "Turn on" |
| Unsupported browser (Android tablet, Firefox) | "Scale off" (red) | "Off · weights are typed by hand" | "Connect USB scale" (shows the unsupported toast) — "Turn on" hidden |
| Demo (non-production builds only, D.3) | "Scale ready" (green) [Confirmed] | "Demo scale · connect the real one over USB" [Confirmed] | as designed |

The design's "Scale ready" label belonged to the demo scale, which production does not ship (D.3); production therefore needs the "not connected" pair above ([C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec)).

#### C.10.3 Actions

| Action | Behaviour |
|---|---|
| "Connect USB scale" | No Web Serial → toast "This browser can’t open USB scales. Use Chrome or Edge on the counter PC." Else `WebSerialScale.connect()` (port picker). Success → scale on, popover closes, toast "Scale connected over USB", `chime`. Cancel/failure → toast "Scale not connected" ([Confirmed] L379–389) |
| "Disconnect" | Close reader and port, forget the port (`port.forget()` where supported); toast "Scale disconnected · weights are typed by hand" ([Decision] — the confirmed "Using the demo scale" describes a fallback production does not have; [C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec)) |
| "Turn off · type weights" / "Turn on" | `scale.setEnabled(!enabled)`, persisted pref (B.5.6); chip updates |
| "Print test bill" | Popover closes; printer chip "Printing"; prints a test `ReceiptModel` (shop header from `GET /device`, title, the text "TEST BILL", date/time, no lines, total ₹0) at the terminal's paper width; on success toast "Test bill printed" ([Confirmed] L548); on failure toast "Printer not found. Check the printer and try again." ([C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec)) |
| "Turn off sounds" / "Turn on sounds" | Toggle `soundsMuted` pref |

### C.11 Toasts and sounds

**Toast** ([Confirmed] design A.11, L328): dark pill `--toast` / `--on-toast`, radius 14, 44 px tall, info icon `--leaf-300`, `600 15px`, **top-centre at top 66 px**, `vpFade` 100 ms, visible **2600 ms**; a new toast replaces the current one; container `role="status" aria-live="polite"`.

Confirmed toasts used in v1: "{short} signed in on {Counter}" · "{name} · +91 … added to the bill" · "{name} · +91 … · now take payment" · "Wait for the weight to settle" · "Put the item on the scale" · "Scale is off. Turn it on from the scale button at the top." · "This browser can’t open USB scales. Use Chrome or Edge on the counter PC." · "Scale connected over USB" · "Scale not connected" · "Test bill printed" · "Reprinted {billNo} · marked DUPLICATE" · edit toasts (C.8.9) · "This bill changed on another counter. Showing the latest." · "Next build" · "Hold bill: next build" · "Discount: next build". Server messages (06 D.3) are shown verbatim as toasts where C says so.

**Sounds** — [Decision] **kept**, PF-OQ-4: the design implements three feedback sounds (`VP.sound`, extraction C.13) and the overview lists them among prototype behaviour with "production audio [Unknown]". They are kept because audible confirmation of an added item, a completed sale and an error is useful at a noisy counter where the cashier looks at the produce, and they cost no dependency (WebAudio, `features/shell/sounds/sound.ts`, the design's exact parameters):

| Sound | When | WebAudio |
|---|---|---|
| `tick` | Line added (tile, weight Add, customer saved) | sine 1800 Hz, 30 ms, gain .04 |
| `chime` | Sale complete, sign-in, edit saved, scale connected | sine 880 Hz 140 ms (gain .12) then 1320 Hz 220 ms (gain .14) |
| `bop` | Validation error, failed save, wrong PIN | triangle 180 Hz, 160 ms, gain .2 |

The `AudioContext` is created lazily on the first user gesture (autoplay policy). Mute: Counter devices "Sounds" row ([C.10](#c10-counter-devices-popover)), persisted per counter (B.5.6). The unused `alert` sound is not implemented.

### C.12 "Can't reach the server" blocking state (ADR-007)

[ADR-007](decisions/README.md#adr-007--no-offline-billing-in-v1): connectivity is required; transient failures are retried; if the server stays unreachable the POS shows a **blocking** state with retry, **keeping the cart**. No offline UI exists in the design ([Confirmed] `offlineTop` always 0), so the layout reuses the DS offline notice language (`--offline-bg` / `--offline`).

| Item | Spec |
|---|---|
| Trigger | (a) a **user-initiated** request ends in `NETWORK`/`TIMEOUT` after its retries (sale, edit, reprint, sign-in, pairing, catalogue first load, lookup excluded), or (b) **two consecutive** heartbeats fail (≈ 40 s). SSE failures alone never trigger it. |
| Layer | z 45 over the whole canvas; scrim `--scrim`; centred card 480 px, radius 24 |
| Content | Wi-fi-off icon 32 px in a 64 px `--offline-bg` circle · title "Can't reach the server" (`700 22px`, ADR-007 wording) · body "Check the shop internet. This bill is kept on the screen." · status line "Trying again…" while probing / "Last tried {time}" · primary 56 px button "Try again" + "Enter" ([C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec), PF-OQ-1) |
| Probe | `GET /meta` immediately, then every 3 s for 30 s, then every 10 s; "Try again" probes at once |
| Recovery | First successful probe → hide the overlay; `queryClient.invalidateQueries()`; restart SSE if stopped; run one heartbeat (which also catches a session that ended meanwhile) |
| What is kept | Everything: cart, customer, payment panel and its `txn` + amounts, Bill history draft. After recovery a failed sale shows the inline "Something went wrong. Try again." and the cashier presses Enter again → same `txn` (replay-safe). The overlay never resubmits a sale by itself (the customer may have left; a human decides). |
| Keyboard | Enter = Try again; all other keys ignored (B.11.2 priority 0) |

### C.13 Forced sign-out and unpairing

| Cause (Admin action, [02 §6.3](02_SYSTEM_ARCHITECTURE.md#63-how-admin-controls-end-a-pos-session)) | Signal reaching the counter | Screen | Pill text |
|---|---|---|---|
| Lock counter (A12) | SSE `session.ended` `terminal_locked`; or `401 SESSION_ENDED`; or heartbeat | Sign-in | "Counter locked from the back office" [Confirmed] |
| Sign out (A13), disable cashier (A9), assign another cashier (A11) | same, reasons `admin_signed_out` / `cashier_disabled` / `reassigned` | Sign-in | "You were signed out from the back office" [Confirmed] |
| Same cashier signs in on another counter / another cashier takes over this counter from a different device | `signed_in_elsewhere` / `taken_over` | Sign-in | "Signed in on another counter" [Decision] (fixes B11) |
| Unpair device (Admin), or this terminal paired on another browser (PB-OQ-1) | `401 DEVICE_NOT_PAIRED`; SSE stream closed by the server | **Pairing** | "You were signed out from the back office" when a cashier was signed in |

Detection latency: SSE (sub-second), else the next request, else the heartbeat within 20 s ([06 B.9](06_POS_BACKEND_SPEC.md#b9-heartbeat-and-offline-sweeper)). Effects: [B.9](#b9-global-error-handling-and-forced-sign-out). A `session.ended` whose `sessionId` is not the current one (an older session on this device, e.g. after a takeover here) is ignored.

The pill stays until the next successful sign-in (or until the user picks another cashier — it does not disappear on keypad presses), matching the design's single `lgMsg`.

### C.14 Prototype-only items and WhatsApp items not rendered

| Item in the design | v1 | Reason |
|---|---|---|
| "Print + WhatsApp" / "WhatsApp only" / "Print only" chips | Not rendered; always print (`delivery: 'print'`) | ADR-010 |
| WhatsApp status row, "Send on WhatsApp" / "Open chat" / "Add number & send", WhatsApp hint on sale complete | Not rendered | ADR-010 |
| Customer modal modes `send`/`hist` ("Send bill on WhatsApp"), WhatsApp sentence in the sub-title | Not rendered / dropped | ADR-010 |
| Bill history "WhatsApp" button | Not rendered | ADR-010 |
| Counter devices "WhatsApp bills" row + "Send test message" | Not rendered | ADR-010 |
| `wa.me` links, bill text (`billText`) | Not implemented | ADR-010 |
| Demo PIN hints ("Demo PIN for Ramesh: 1111", "Demo PINs: Sunita 4444 · owner 1234") | Never rendered; no data exists to build them | [Confirmed] D11, [11 §8](11_ENGINEERING_STANDARDS.md#8-code-review-requirements) R8 |
| Demo scale | Development/test builds only (D.3) | ADR-009 |
| Simulated print/WhatsApp timers | Replaced by real print jobs | ADR-009 |
| `sessionStorage` session, `localStorage` store, `BroadcastChannel` | Replaced by cookies + API + SSE | 02 §5–6 |
| "Card: demo only", "No bill given · SKIPPED", dashed "Add customer mobile" chip | Not implemented (unreachable, D5) | [Confirmed] D5 |
| `embedded` mode (auto session on POS-01) | Not implemented | Prototype only |
| Hard-coded "Ask Sunita or Anil.", "Anil Shah (owner)", "80 mm" texts | Built from server data | [Confirmed] A17, C1 |
| Sounds `tick`/`chime`/`bop` | **Kept** with a mute (C.11) | PF-OQ-4 |
| "Disc ₹0" / F8 / F9 "next build" placeholders | Kept as designed | PF-OQ-15 |

### C.15 Responsive behaviour and the Android tablet

- **Fixed canvas everywhere** ([B.12](#b12-the-fixed-1366--768-canvas)): no breakpoints; smaller windows scale the 1366 × 768 canvas down, never up. Portrait phones are not a target.
- **Counter PCs** (Windows, Chrome/Edge, PWA in `--app` window, `--kiosk-printing`): keyboard-first, mouse/touch secondary.
- **Android tablet counter** (sample Counter 2, [Inferred] C2):
  - Web Serial is unavailable → `ScaleAdapter` = `ManualScale`; weighed tiles always open "Type weight" ([Open] OD-13 default "manual weight entry"); the scale chip shows "Scale off".
  - Printing goes through Android's print service: `window.print()` opens the system print dialog (no kiosk printing on Android); the print row stays "PRINTING…" until `afterprint`. If no compatible print service exists the cashier uses "Print again" later from another counter's Bill history ([Open] OD-12/OD-13, 12 §9).
  - Touch: 16 px minimum font in inputs (no auto-zoom), `touch-action: manipulation`, tender inputs open the OS numeric keypad (C.6.6), the pairing code input uses the soft keyboard; `100dvh` sizing for the outer wrapper; safe-area insets padded on the backdrop only (the canvas is untouched). Verified on a real tablet (mobile-native skill, [09 §7](09_CLAUDE_CODE_SKILLS_GUIDE.md#7-pos-frontend-developer)).
  - Installed as a PWA from Chrome ("Add to home screen"), landscape orientation.

### C.16 Register of new UI copy introduced by this spec

All strings below are **[Decision]** pending product approval (PF-OQ-1). They follow the brand voice ("plain, warm, short"). Changing one is a docs PR to this table plus the code.

| Where | String |
|---|---|
| Pairing title / sub-title | "Pair this counter" / "Type the code from the back office: Cashiers & POS → this counter → Pair device." |
| Pairing field placeholder / button | "XXXX-XXXX" / "Pair counter" |
| Pairing success toast | "Paired with {terminal name}" |
| Sign-in empty cashiers | "No cashiers yet. Add one in the back office." |
| Empty category / Favourites | "No products here yet." |
| Customer modal sub-title | "Needed for every bill." (shortened design string) |
| UPI not configured | "UPI is not set up. Ask the owner to add the UPI ID in the back office." |
| Sale complete print badge on failure | "NOT PRINTED" |
| Scale chip / devices line (not connected) | "Scale not connected" / "Not connected · connect the scale over USB" |
| Scale disconnect toast | "Scale disconnected · weights are typed by hand" |
| Printer devices line | "{80} mm thermal · prints to this computer's default printer" |
| Print failure toast | "Printer not found. Check the printer and try again." |
| Sounds row | "Sounds" · "On · beeps for add, sale and error" / "Off · no beeps" · "Turn off sounds" / "Turn on sounds" |
| Connectivity overlay | "Can't reach the server" · "Check the shop internet. This bill is kept on the screen." · "Trying again…" · "Last tried {time}" · "Try again" |
| Overlay error boundary | "Something went wrong. Try again." (02 §8.2 copy) · "Close" · "Reload" |
| Test receipt body | "TEST BILL" |
| Update pill | "Update available · reload" (13 §10 copy) |

Server-originated [Decision] strings (06 D.3, PB-OQ-12) are displayed verbatim and are not repeated here.

### C.17 Decisions on the product open questions (B1–B20, D1–D13)

From [pos/open-questions.md](../pos/open-questions.md). Backend-only items are handled by 06; this table records the frontend position for every item.

| # | Item | Frontend decision |
|---|---|---|
| B1 | "₹ amount" typed amount not persisted | **Fixed** [Decision] OD-34: client converts to `qtyMilli`; the line, weight modal and TOTAL show the computed amount; the server total is shown after sale (C.4.2) |
| B2 | Success overlay used cart total | **Fixed**: overlay and receipt use the server response (C.7) |
| B3 | Idempotency scope | **Fixed**: same `txn` for every retry of a panel opening; an unresolved `txn` is looked up with `GET /sales/{txn}` before a new panel opens (B.7.5, PF-OQ-10) |
| B4 | Next bill number is a preview | **Kept as designed** (labelled preview from `nextBillNoPreview`) |
| B5 | Forced sign-out keeps cart; next sign-in clears lines but not customer | **Fixed** [Decision]: cart kept in memory after forced sign-out; next sign-in clears lines **and** customer |
| B6 | Manual sign-out keeps the customer | **Fixed** [Decision]: sign-out clears lines and customer |
| B7 | Tare persists across items | **Partly kept** [Decision] PF-OQ-5: tare persists across items of one bill (same bag reused, shown on every reading), cleared at New bill and sign-out/sign-in |
| B8 | Edit quantities use 2-decimal rounding | **Fixed**: integer milli steps |
| B9 | Typed weight accepts several "." | **Fixed**: second "." ignored |
| B10 | Delete while typing in search removes a cart line | **Fixed** [Decision]: Delete only removes a line when the search box is not focused |
| B11 | Wrong forced-sign-out message on takeover | **Fixed**: "Signed in on another counter" |
| B12 | `online` never false | Backend (heartbeat every 20 s from this app) |
| B13 | Plain PINs, demo hints, no lockout | Fixed: no PIN logic or hints in the FE; lockout messages from the server |
| B14 | No sale failure path | **Fixed**: C.6.7 error table, C.12 |
| B15 | Void toast omits credit note | **Fixed**: credit-note number appended (C.8.9) |
| B16 | Hourly bucket | Backend / Admin — not applicable |
| B17 | Empty category shows "No product matches “”." | **Fixed**: "No products here yet." |
| B18 | Zero-rupee bills | **Fixed**: Pay blocked with the server's `BILL_TOTAL_ZERO` copy |
| B19 | Scale chip and modal share scale state; demo timer keeps running | **Kept** (one scale state is correct for a real scale); demo simulation stops when the modal closes (D.3) |
| B20 | Approver stored as name | Backend |
| D1 | Cash tendered on touch-only device | **Fixed** [Decision] PF-OQ-9: inputs open the OS numeric keypad |
| D2 | No confirmation on Clear / Esc / sign-out | **Kept as designed** (speed at the counter) |
| D3 | No qty edit on cart lines | **Kept as designed** |
| D4 | Weighed items never merge | **Kept as designed** |
| D5 | Unreachable states | Not implemented |
| D6 | Cart clickable behind payment/success | **Fixed** [Decision] PF-OQ-6: cart inert while a panel is open |
| D7 | Changing scope cancels an edit silently | **Fixed** [Decision] PF-OQ-7: scope/search inert during edit |
| D8 | Stock warning only for weighed items | **Kept as designed** |
| D9 | Grams hint only in kg mode ≥ 50 | **Kept as designed** |
| D10 | OUT only for untracked products | **Kept as designed** (server rule identical) |
| D11 | Demo hints | Removed |
| D12 | Both chips open Counter devices | **Kept as designed** |
| D13 | WhatsApp in Bill history | Not rendered (ADR-010) |

---

## D. Hardware integration

Features never touch hardware APIs; they use the adapters below ([ADR-009](decisions/README.md#adr-009--pos-hardware-behind-adapters), [02 §10](02_SYSTEM_ARCHITECTURE.md#10-hardware-boundary-pos)). The backend never talks to hardware.

### D.1 ScaleAdapter

```ts
// src/hardware/scale/scale-adapter.ts
export interface ScaleReading { grossMilli: number; stable: boolean; at: number }   // integer milli-kg; at = performance.now()
export type ScaleEvent =
  | { type: 'reading'; reading: ScaleReading }
  | { type: 'connection'; connection: 'disconnected' | 'connecting' | 'connected' | 'error' }
  | { type: 'rawLine'; line: string };                                              // non-production builds only

export interface ScaleAdapter {
  readonly kind: 'webserial' | 'manual' | 'demo';
  readonly supported: boolean;                    // false → UI uses "Off · weights are typed by hand"
  connect(opts: { interactive: boolean }): Promise<void>;   // interactive = from a user gesture (port picker allowed)
  disconnect(opts: { forget: boolean }): Promise<void>;
  markUnstable(): void;                           // "Weigh again" (R)
  subscribe(listener: (e: ScaleEvent) => void): () => void;
}
```

`hardware/scale/use-scale.ts` chooses the adapter once at start-up:

```ts
const adapter: ScaleAdapter =
  HW_FAKES_ALLOWED && env.VITE_ENABLE_DEMO_SCALE ? await import('./demo-scale').then((m) => m.createDemoScale())
  : 'serial' in navigator ? createWebSerialScale()
  : createManualScale();
```

and forwards events into the `scale` store (B.5.4). The store — not the adapter — owns `enabled` and `tareMilli`, so tare and on/off work identically for every adapter.

### D.2 WebSerialScale

`src/hardware/scale/web-serial-scale.ts` — [Confirmed] integrations §1, L379–389.

| Topic | Rule |
|---|---|
| Support check | `'serial' in navigator` (Chrome/Edge desktop). Otherwise the manual adapter is used and "Connect USB scale" shows "This browser can’t open USB scales. Use Chrome or Edge on the counter PC." |
| First connection | From "Connect USB scale" (user gesture): `navigator.serial.requestPort()` → `port.open({ baudRate: 9600 })` (data bits 8, stop bits 1, parity none, flow control none — Web Serial defaults; [Unknown] variants are out of scope, integrations §1) |
| Permission persistence & auto-reconnect | Chrome remembers the granted port. On start-up (non-interactive) the adapter calls `navigator.serial.getPorts()`; if exactly one granted port exists it opens it silently (no picker); several → the most recently used (its `getInfo()` `usbVendorId/usbProductId` saved in memory after each interactive connect; if unknown, the first). `navigator.serial` `connect`/`disconnect` events: unplug → `connection: 'disconnected'` (chip "Scale not connected"); re-plug of a granted port → reopen automatically. |
| Reader | `port.readable.pipeThrough(new TextDecoderStream())` → line splitter on `/[\r\n]+/` with a carry-over buffer (partial lines kept until the next chunk); lines longer than 256 chars are discarded (garbage protection) |
| Parser (`scale-line-parser.ts`, pure) | Regex `/(-?\d+(?:\.\d+)?)\s*(kg|g)?/i` on each line; no match → ignored. Value string → `parseDecimalToMilli` (kg) or integer grams for `g` (`g` ÷ 1000 in kg terms = the gram value is already milli-kg). **No unit = kg.** Negative values (some scales report negative on lift-off) are kept as `grossMilli < 0` and clamp to net 0 through `max(0, gross − tare)`. Output `{ grossMilli, hasStToken }` where `hasStToken = /\bST\b/i.test(line)` (the design's word-boundary test, matching "ST,GS,+001.235kg" but not "STEADY") |
| Stability (`stability.ts`, pure) | Keep the last 3 `grossMilli` values; `stable = hasStToken || (window.length === 3 && window.every(v => Math.abs(v − newest) < 2))` — i.e. all within **0.002 kg** of the newest ([Confirmed] "< 2 g"). `markUnstable()` clears the window so the next 3 readings must re-qualify. |
| Display | Net = `max(0, grossMilli − tareMilli)`, shown with 3 decimals in kg ("1.235 kg") — `formatWeight3(netMilli)` |
| Errors | `requestPort` rejected (cancel) or `open` fails → toast "Scale not connected", `connection: 'error'`; read loop error (device lost) → `connection: 'disconnected'`, reader released, auto-reopen on the next `connect` event |
| Disconnect | `reader.cancel()` → `releaseLock()` → `port.close()`; with `forget: true` (the "Disconnect" button) also `port.forget()` (Chrome ≥ 103) so start-up does not auto-reopen it |
| Debug | Non-production builds emit `rawLine` events; Counter devices shows the last raw line under the scale row (12 §7) |
| Tests | Parser: table of 30+ real-world lines ("ST,GS,+001.235kg", "US,GS,  0.865 kg", "1235 g", "  -0.004kg", "0.500", "OL", "", "ST,NT,+000.000kg"); stability: sequences with/without ST, settle after 3 equal readings, unstable after `markUnstable`; adapter: a fake `SerialPort` with a `ReadableStream` of chunks split mid-line |

### D.3 ManualScale and DemoScale

| Adapter | Behaviour | Builds |
|---|---|---|
| `ManualScale` | `supported: false`; `connect()` resolves with `connection: 'disconnected'`; never emits readings. Weighed products open "Type weight". Used on the Android tablet ([Open] OD-13) and any browser without Web Serial. | All |
| `DemoScale` | Simulates placing an item when the weight modal starts a reading: target 0.300–2.500 kg in 5 g steps, 12 ticks at 90 ms approaching the target with decaying noise, stable on the last tick ([Confirmed] prototype L375–377); `markUnstable()` starts a new simulation; stops when the modal closes (fixes B19's runaway timer) | **Non-production only** |
| `ScreenPreviewPrinter` | See D.5 | **Non-production only** |

**Exclusion from production** — `src/app/fakes.ts` exports `HW_FAKES_ALLOWED = import.meta.env.MODE !== 'production'`. Vite replaces `import.meta.env.MODE` statically, so in a production build every `if (HW_FAKES_ALLOWED) await import('./demo-scale')` branch is dead code and the module is never emitted. `vite.config.ts` refuses a production build with `VITE_ENABLE_DEMO_SCALE=true` or `VITE_API_MOCKS=true` (B.2.1). CI check: after `pnpm --filter @vp/pos-web build`, `grep -r "createDemoScale\|ScreenPreviewPrinter\|msw" dist/` must be empty. The Playwright suite runs against `vite build --mode test`, where fakes are allowed ([11 §7.1](11_ENGINEERING_STANDARDS.md#71-pyramid) journey 3 "demo scale in test build").

### D.4 PrinterAdapter

```ts
// src/hardware/printer/printer-adapter.ts
export type Paper = '80' | '58';
export interface PrintJob { model: ReceiptModel; paper: Paper; purpose: 'sale' | 'reprint' | 'edit' | 'test' }
export type PrintResult = { ok: true } | { ok: false; reason: 'no-printer' | 'blocked' | 'error'; detail?: string };
export interface PrinterAdapter {
  readonly kind: 'browser-print' | 'screen-preview';
  print(job: PrintJob): Promise<PrintResult>;     // resolves when the browser has handed the job to the OS spooler
}
```

`hardware/printer/print-jobs.ts` serialises jobs (one at a time, FIFO) and drives the printer chip ("Printing" while a job runs, shown for at least 1.2 s so the designed paper animation is visible — never blocking input) and the sale-complete print row. `paper` = `String(device.terminal.printerWidthMm)` from `GET /device` (OD-12; fixes [Confirmed] C1 "POS always shows 80 mm").

### D.5 BrowserPrintPrinter

`src/hardware/printer/browser-print-printer.ts`:

1. Render `<ThermalReceipt model paper mode="print" />` to static markup with `react-dom/server`'s `renderToStaticMarkup` (bundled in the lazily-loaded print chunk), wrapped in a complete HTML document that links the `@vp/receipt` print stylesheet and the self-hosted JetBrains Mono / Inter fonts (same origin, already precached by the PWA).
2. Create (once, reused) a hidden iframe: `position: fixed; right: 0; bottom: 0; width: 0; height: 0; border: 0; visibility: hidden`, `srcdoc` = the document.
3. Wait for `iframe.contentDocument.fonts.ready` and the logo `<img>`/SVG load (max 1 s).
4. Measure the receipt height (`body.scrollHeight` CSS px) and inject `@page { size: {80|58}mm {heightMm}mm; margin: 0 }` with `heightMm = ceil(px × 25.4 / 96) + 4` — a custom page exactly as long as the receipt, so roll printers do not feed a blank A4-length page.
5. `iframe.contentWindow.focus(); iframe.contentWindow.print();` — with Chrome/Edge started with `--kiosk-printing` the job goes silently to the default printer; `print()` returns after spooling. Resolve on the iframe's `afterprint` event or the return of `print()` (whichever first; 30 s safety timeout → `{ ok: false, reason: 'error' }`).
6. Exceptions (no printer installed throws in some drivers; a blocked dialog) → `{ ok: false, reason }`.

| Topic | Rule |
|---|---|
| Print CSS (`@vp/receipt/receipt-print.css`) | `html, body { margin: 0; background: #fff; color: #000 }`; `* { -webkit-print-color-adjust: exact; print-color-adjust: exact }`; receipt width 302 px (80) / 219 px (58); no shadows; dashed rules 1 px black |
| Without kiosk printing (dev, Android) | `print()` opens the browser dialog; the job resolves when the dialog closes (`afterprint`) — the cashier presses Print there |
| Failure states | Sale complete row "NOT PRINTED" + overlay held (C.7); reprint/edit/test → toast "Printer not found. Check the printer and try again."; the printer row in Counter devices turns red until the next successful job |
| Success | Sale row "PRINTED"; printer chip back to "Ready" |
| `ScreenPreviewPrinter` (non-production) | Opens the receipt in a 340 px side sheet over the canvas for 2 s (or until clicked) instead of printing; used in dev and Playwright (asserts receipt text) |

### D.6 What is printed when

The receipt is **always built from a server response** ([02 §10](02_SYSTEM_ARCHITECTURE.md#10-hardware-boundary-pos)), never from the cart.

| Moment | Source of `BillDetail` | `mark` | `revision` | API |
|---|---|---|---|---|
| Sale completed (automatically, every sale — Print only in v1) | `POST /sales` response | none | none | — |
| Sale complete "Print again" after a failed first print | same cached bill | none | none | — |
| Sale complete "Print again" after a successful print | `POST /bills/{no}/reprints` response | `DUPLICATE` | as bill | reprint audit (OD-38) |
| Bill history "Reprint" (any status incl. voided) | `POST /bills/{no}/reprints` response | `DUPLICATE` | when `rev > 1`: REVISED/VOIDED line | reprint audit |
| Edit saved | `POST /bills/{no}/edits` response `bill` | none | `receiptMark` `REVISED` or `VOIDED`, `rev`, `originalTotalPaise`, latest `creditNoteNo` | — ([Open] OD-42 default: revised bill with mark + credit-note number) |
| "Print test bill" | Synthetic test model | none | none | — |

No separate credit-note document is printed ([Confirmed] A15: only a number; OD-42 default prints it on the revised bill).

### D.7 The `@vp/receipt` package

Owned by POS FE; consumed by `pos-web` (print) and `admin-web` (Invoices preview). May contain the model type, the renderer, print CSS and formatting via `@vp/domain`; **must not** contain data fetching, contract imports or print transport ([07 §4](07_PNPM_WORKSPACE_ARCHITECTURE.md#4-shared-packages)). Depends on `react` (peer), `@vp/domain`, `@vp/ui-tokens` (fonts, mono Logo).

```text
packages/receipt/
├── package.json          # @vp/receipt; exports "." → src/index.ts, "./receipt-print.css"
├── src/
│   ├── index.ts          # export { ThermalReceipt, receiptTitle, type ReceiptModel, type ReceiptPaper }
│   ├── receipt-model.ts
│   ├── ThermalReceipt.tsx
│   ├── ThermalReceipt.module.css
│   ├── receipt-print.css
│   └── lines.ts          # pure row builders (tested)
└── test/
    ├── ThermalReceipt.test.tsx    # text content per variant (BILL/TAX INVOICE, DUPLICATE, REVISED, VOIDED, 80/58)
    └── lines.test.ts
```

#### D.7.1 `ReceiptModel`

Raw values only; the component formats with `@vp/domain` so POS print and Admin preview are byte-identical.

```ts
export type ReceiptPaper = '80' | '58';
export interface ReceiptModel {
  shop: {
    name: string;                       // "Veggie Point" (mono Logo is rendered above; name used for alt text)
    addressLines: readonly string[];    // ["Shop 4, Green Market Road", "Andheri West, Mumbai 400053"]
    phone: string | null;               // "+91 98200 12345"
    upiId: string | null;               // footer line 2
    gstin: string | null;               // printed only when gstMode === 'regular'
  };
  gstMode: 'none' | 'regular';          // → title "BILL" | "TAX INVOICE" via receiptTitle()
  billNo: string;                       // "VP-C-2627-000213"
  cashier: { shortName: string; code: string } | null;   // "Cashier Ramesh CSH-001 · POS-01"
  terminalCode: string | null;
  issuedAt: string;                     // ISO instant (bill createdAt) → "28-11-2026 7:42 PM" Asia/Kolkata
  customerName: string;                 // "Asha Patil" | "Walk-in"
  lines: readonly {
    name: string;                       // full display name "Tomato (Tamatar)"
    unit: 'kg' | 'g' | 'piece' | 'bunch' | 'dozen' | 'packet';
    qtyMilli: number; unitPricePaise: number; amountPaise: number;
  }[];
  subtotalPaise: number;
  deliveryPaise: number | null;         // Admin online invoices only; POS always null
  roundOffPaise: number;
  totalPaise: number;
  paidModes: readonly ('cash' | 'upi' | 'credit')[];   // net-positive modes → "Paid: Cash + UPI"
  revision: null | { kind: 'REVISED' | 'VOIDED'; rev: number; originalTotalPaise: number; creditNoteNo: string | null };
  mark: 'DUPLICATE' | null;
  testBill?: boolean;                   // "TEST BILL" body for Counter devices
}
export function receiptTitle(gstMode: ReceiptModel['gstMode']): 'BILL' | 'TAX INVOICE';
```

#### D.7.2 `<ThermalReceipt>`

```ts
export interface ThermalReceiptProps {
  model: ReceiptModel;
  paper: ReceiptPaper;                  // '80' | '58'
  mode?: 'preview' | 'print';           // default 'preview' (Admin); 'print' (POS iframe)
}
```

Layout (from the Admin v3 thermal preview, the only designed receipt — [Confirmed] design B.2 §6):

| Metric / block | 80 mm | 58 mm |
|---|---|---|
| Paper width | **302 px** | **219 px** |
| Font | JetBrains Mono 500 **11 px** / 1.45 | JetBrains Mono 500 **9.5 px** / 1.45 |
| Padding | 18 px 14 px 22 px | same |
| Colour | `#000` on `#fff` (1-bit printer; the only place raw colours are allowed, declared as receipt constants) | same |

Blocks in order: mono Logo (size 20; ≥ 64 px wordmark rule on 58 mm per brand book) · centred address lines + phone · `GSTIN {gstin}` when regular · title **"BILL"** / **"TAX INVOICE"** (700, letter-spacing .1em) · dashed rule · bill number · "Cashier {shortName} {code} · {terminalCode}" · revision line (700) "REVISED BILL · REV {rev} · WAS ₹{original} · CN {creditNoteNo}" or "VOIDED · REV {rev} · WAS ₹{original} · CN {creditNoteNo}" (CN part omitted when null) · date/time left + customer right · dashed rule · per line: name, then "{qty} x {rate}" left and amount right (qty `formatQty`, rate `formatInr(unitPricePaise)` with no unit suffix, amount 2 decimals) · dashed rule · "Items {n}" + subtotal (2 decimals) · "Delivery" (when not null) · "Round off" + signed · **"TOTAL"** + total at 2em weight 800 · "Paid: {modes joined ' + '}" ("Cash", "UPI", "Udhaar") · dashed rule · centred "Thank you · Fresh Everyday" and the UPI id.

**DUPLICATE**: in `preview` mode the designed rotated watermark (−24°, Inter 800 30 px, letter-spacing .12em, `rgba(0,0,0,.12)`, centred at 44 % height). In `print` mode a 12 % grey watermark would vanish on a 1-bit thermal head, so it is printed **additionally** as a bold solid line "DUPLICATE" directly under the title ([Decision] PF-OQ-3).

**Title**: `receiptTitle(gstMode)` — "TAX INVOICE" when `gstMode === 'regular'`, else "BILL", the same switch the Admin preview uses ([Confirmed] Admin toast "Bills now print as “Tax Invoice”"); no tax lines are computed ([Open] OD-14; Appendix Z-1).

#### D.7.3 Mapping the 06 bill response → `ReceiptModel` (`hardware/printer/receipt-mapper.ts`)

| `ReceiptModel` | Source |
|---|---|
| `shop.*`, `gstMode` | `GET /device` `shop.name/phone/upiId/gstin/gstMode`; `addressLines = shop.address.split('\n')` (Appendix Z-2) |
| `billNo`, `issuedAt`, `customerName` | `bill.billNo`, `bill.createdAt`, `bill.customer.name` |
| `cashier`, `terminalCode` | `bill.cashier.shortName` + `bill.cashier.code`, `bill.terminal.code` (Appendix Z-3) |
| `lines[]` | `bill.lines` → `{ name: fullName(l.name, l.nameHi), unit, qtyMilli, unitPricePaise, amountPaise }` (Appendix Z-4: `nameHi` snapshot; interim: `nameHi` of the same `productId` in the cached catalogue, else name only) |
| `subtotalPaise`, `roundOffPaise`, `totalPaise` | `bill.*` (server values) |
| `paidModes` | `bill.payments.net.filter(p => p.amountPaise > 0).map(p => p.mode)` |
| `revision` | `null` for rev 1; else `{ kind: status === 'voided' ? 'VOIDED' : 'REVISED', rev, originalTotalPaise: bill.originalTotalPaise, creditNoteNo: bill.edits[0]?.creditNoteNo ?? null }`; after an edit save `kind` = `response.receiptMark` |
| `mark` | `'DUPLICATE'` for reprint responses (`duplicate: true`) |
| `deliveryPaise` | `null` |

Admin FE writes its own mapper from its invoice DTO (FK4).

### D.8 Counter PC setup

The one-time setup is owned by [12 §9](12_DEVELOPMENT_WORKFLOW.md#9-counter-pc-setup-pos): default printer = the thermal printer with the correct roll width in the driver; install the PWA; shortcut with `--app=https://pos.<domain> --kiosk-printing`; set the terminal's printer width in Admin; pair; connect the USB scale from "Counter devices"; print a test bill; disable OS sleep. POS-specific checks added by this spec (Appendix Z-8): Chrome print scaling 100 % (kiosk printing uses the last settings), and verifying that the test receipt's right edge is not clipped (printable width of 80 mm heads is ≈ 72 mm; adjust the driver margins, not the app).

---

## E. Frontend engineering

### E.1 API contracts consumed

| # (06 D.1) | Endpoint | Hook | Screens |
|---|---|---|---|
| 1 | `POST /device/pairing` | `usePairDevice` | Pairing (C.1) |
| 2 | `GET /device` | `useDeviceConfig` | Top bar, devices, printer, UPI (C.3, C.6, C.10, D) |
| 3 | `POST /device/heartbeat` | `useHeartbeat` (interval, not a query) | Shell (session backstop, version) |
| 4 | `GET /session/options` | `useSessionOptions` | Sign-in (C.2) |
| 5 | `POST /session` | `useSignIn` | Sign-in |
| 6 | `GET /session` | `useCurrentSession` | Boot, top bar, edit preview |
| 7 | `GET /session/summary` | `useSessionSummary` | Top bar next bill, cashier menu (C.9) |
| 8 | `DELETE /session` | `useSignOut` | Cashier menu |
| 9 | `GET /catalog` | `useCatalog` | Billing, weight entry (C.3, C.4) |
| 10 | `GET /customers/lookup` | `useCustomerLookup` | Customer modal (C.5) |
| 11 | `POST /sales` | `useCompleteSale` | Payment (C.6) |
| 12 | `GET /bills` | `useBills` | Bill history (C.8) |
| 13 | `GET /bills/{billNo}` | `useBill` | Bill history detail/edit |
| 14 | `POST /bills/{billNo}/customer` | — (not used in v1) | — |
| 15 | `POST /bills/{billNo}/reprints` | `useReprint` | Bill history, sale complete |
| 16 | `POST /bills/{billNo}/edits` | `useSaveEdit` | Bill history edit |
| 17 | `GET /events/stream` | `sseClient` | Shell |
| 18 | `GET /meta` | `useMeta` + connectivity probe | Boot, update pill, C.12 |

Heartbeat (`features/shell/heartbeat/use-heartbeat.ts`): every **20 s** while paired (also on the sign-in screen), `POST /device/heartbeat { appVersion: __APP_VERSION__ }`; response → `minClientVersion` (B.14); `session.state === 'ended'` while signed in → forced sign-out with `session.message`; `state === 'none'` while the store says signed in → treat as `UNAUTHENTICATED`. Two consecutive failures → C.12. The heartbeat is **not** paused while the document is hidden: Admin's "Online" status depends on it ([06 B.9](06_POS_BACKEND_SPEC.md#b9-heartbeat-and-offline-sweeper)), and the counter's PWA window is normally visible anyway (Chrome throttles hidden-tab timers to once a minute only after several minutes hidden, which would at worst show the counter as Offline in Admin while nobody is billing).

### E.2 State synchronisation

| Data | Freshness mechanism |
|---|---|
| Catalogue (prices, availability, stock) | SSE `product.updated` / `stock.changed` → refetch with `If-None-Match` (304 when unchanged); refetch on window focus and reconnect; after own sale/edit |
| Cart line prices | **Captured when the line is added** and never updated ([Confirmed] L335). At sale the server accepts the captured price if it is the current price or was in force within 30 minutes; otherwise `PRICE_CHANGED` → C.6.7 handling (refetch, select the line, toast; cashier re-adds) |
| Availability at sale | Server re-checks; `PRODUCT_UNAVAILABLE` → same handling. A tile turning OUT does not remove existing cart lines (the server decides at sale; the cashier sees the OUT tile) |
| Session validity | SSE `session.ended` (immediate) → `401 SESSION_ENDED` on any request → heartbeat within 20 s |
| Edit policy (limit, approvers) | `GET /session`, invalidated by `settings.updated` / `cashier.updated`; the server re-checks at save (`APPROVAL_REQUIRED` covers a stale preview) |
| Bill history | SSE `bill.*` → invalidate lists/detail; edit conflicts by `expectRev` |
| Next-bill preview | Sale response `nextBillNoPreview` (own sales) + SSE `bill.completed` (other counters) |
| Device config (printer width, UPI, shop, GST) | SSE `terminal.updated` / `settings.updated` |
| After an SSE gap | Replay via `Last-Event-ID`; `resync.required` → invalidate everything |
| After connectivity returns | Invalidate everything (C.12) |

### E.3 User interaction handling

| Concern | Rule |
|---|---|
| Search input | Local state; grid filters through `useDeferredValue`; no network |
| Customer lookup | 150 ms debounce; abort previous; keep previous matches while loading |
| Bill history search | 250 ms debounce; abort previous |
| Double submit | Sale: `submission.status === 'submitting'` guard + disabled button + `e.repeat` filter; edit: `draft.saving`; reprint: per-button in-flight flag; sign-in/pairing: in-flight flag |
| Held keys | `e.repeat` ignored for Enter, F-keys, Alt+1–3, Delete (B.11) |
| "Scan-proof" Enter | Enter in the search box adds only the first result and blurs the box, so a burst of keystrokes ending in Enter (fast typist or a future barcode wedge) cannot add twice; a second Enter with an empty, blurred search does nothing |
| Rapid tile taps | Each tap is one `addCounted` (+1); taps are never debounced (merging counted lines is the design) |
| Esc semantics | Closes the top-most layer only (one level per press), else clears search, else clears the cart (B.11) |
| Clicks during in-flight actions | Panels being submitted ignore Back/Esc; overlays below a modal are inert (`inert` attribute on lower layers while a modal is open) |

### E.4 Performance budgets and measurement

| Budget | Target | Measured by |
|---|---|---|
| Initial JS (gzip) | **≤ 250 KB** ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules)) | `scripts/check-bundle.mjs` in CI: sums gzip size of the entry chunk and its static imports from `dist/.vite/manifest.json`; fails above 250 KB; prints a per-chunk table in the job log |
| Lazy chunks | Bill history ≤ 60 KB gzip, devices ≤ 15 KB, print renderer ≤ 40 KB | same script, per chunk |
| Tile tap → line visible | ≤ 50 ms p95 on a counter PC (2019-era i3, Chrome) | Playwright trace on the test build + React Profiler check in PR (only cart + affected tile re-render) |
| Search keystroke → grid updated | ≤ 16 ms for 500 products | Vitest benchmark of `search.ts` + profiler |
| Overlay open (payment, weight, customer, history) | ≤ 100 ms to first paint after the key | Playwright `performance.mark` around the key press |
| Sale submit → overlay | Server p95 ≤ 300 ms ([11 §5](11_ENGINEERING_STANDARDS.md#5-backend-rules)) + ≤ 50 ms client | Playwright trace on staging |
| Catalogue revalidation | 304 path ≤ 150 ms server | API metrics (06) |
| Memory | No growth > 20 MB over 500 simulated sales | Playwright long-run script (nightly, not per PR) |

Bundle composition estimate (gzip): React + ReactDOM ≈ 60 KB, TanStack Query ≈ 13 KB, Zustand ≈ 1 KB, Zod + contracts ≈ 20 KB, `@sentry/react` ≈ 30 KB, workbox-window ≈ 3 KB, QR encoder ≈ 5 KB, app code ≈ 70 KB → ≈ 200 KB, leaving headroom.

### E.5 Component reuse inside POS (POS-owned primitives)

`src/shared/ui/` — POS-owned, **not shared with Admin** ([ADR-011](decisions/README.md#adr-011--shared-package-policy)); styles only through tokens.

| Primitive | Variants / sizes (design) | Used by |
|---|---|---|
| `Button` | primary / secondary / tonal / danger / ghost-on-dark; heights **44** (secondary, Back), **48** (menu button, chips-as-buttons), **52–56** (actions, sign-in, weight tare buttons), **64** (Pay, Clear, Complete, Add to bill, keypad-sized), **72** (UPI "Payment received"), **96** (payment mode cards); optional kbd hint suffix; loading (width-locked spinner); pressed `scale(.97)` (≤ 80 ms) | all |
| `Chip` | 40–48 px pill; selected forest/white; unselected white + hairline (`--line-strong` for receipt/edit chips); optional count (opacity .6) or dot | tabs, scopes, presets, notes, reasons, settlement |
| `SegmentedControl` | 2–3 options, 44 px, sliding thumb 100 ms linear, optional icons | weight source, weight mode |
| `Keypad` | `layout: 'decimal'` (1–9 . 0 ⌫, 3×4, 64 px), `'mobile'` (1–9 C 0 ⌫, 3×4, 56 px), `'pin6'` (6 columns, 44 px), `'pin11'` (11 keys, 40 px) | weight, customer, sign-in, approval |
| `PinDots` | 4 boxes 52 × 48 (sign-in) or 4 dots (approval); shake on error | sign-in, approval |
| `Modal` | scrim + 520 px card radius 24, `vpModal` 100 ms, focus trap, 48 px close | weight, customer |
| `Popover` | click-catcher + card radius 20, shadow-float | cashier menu, devices |
| `Toast` / `ToastHost` | top-centre 44 px | shell |
| `Notice` | amber / danger / info / offline, radius 14, 18 px icon | weight hints, errors, UPI not set up |
| `EmptyState` | icon + text | cart, Bill history, catalogue |
| `StatusChip` | bill status (Completed/Edited/Voided), scale status (EMPTY/SETTLING/STEADY), print badge | history, weight, sale complete |
| `Kbd` | radius 6, white, hairline, `600 13px` | search "F2" |
| `Spinner` | 20/24 px, `vpSpin` 700 ms | loading states |

Each primitive has component tests (keyboard operability, disabled/loading states, a11y roles) and no business logic.

### E.6 Data persistence

| Data | Persisted? | Where | Why |
|---|---|---|---|
| Device token, session token | Yes — **by the browser only** | HttpOnly cookies set by the backend; never readable by JS | [06 F.1](06_POS_BACKEND_SPEC.md#f1-device-token-and-cashier-session-cookies) |
| Scale on/off, sounds muted | Yes | `localStorage['vp.pos.prefs.v1']` (try/catch + Zod) | Per-counter UI preferences ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules) "UI preferences named in the spec"); PF-OQ-13 |
| Granted serial port | Yes — by Chrome | Web Serial permission store | D.2 |
| **Cart, customer, payment draft, txn** | **No** — memory only | Zustand | [Decision] see below |
| Catalogue, bills, session data | No (memory cache only) | TanStack Query | ADR-007: no offline data |
| PINs, mobiles, names | Never | — | Security |

**Cart not persisted across reload — [Decision], reconciled with ADR-007.** ADR-007's "keeping the cart" is about the blocking connectivity state, which never reloads the page — the cart stays in memory through any outage (C.12). A reload happens only by explicit cashier action (the update pill is disabled while a bill is open, B.14) or a browser crash. Persisting the cart in `sessionStorage` was rejected because (1) a restored cart may carry captured prices older than the backend's 30-minute tolerance and fail with `PRICE_CHANGED`; (2) after a forced sign-out or a cashier switch it would resurrect a previous cashier's bill and customer mobile (personal data) under a different cashier, contradicting the confirmed "cart emptied on sign-in"; (3) a restored payment `txn` could be replayed against a different cart. A crash therefore loses an unpaid draft, which the cashier re-taps — acceptable at the counter and safer than the alternatives.

### E.7 Offline behaviour (ADR-007)

- No offline billing, no queued sales, no IndexedDB, no provisional numbers ([ADR-007](decisions/README.md#adr-007--no-offline-billing-in-v1)).
- The PWA shell loads without network (cached), then boot shows C.12 until `GET /meta` succeeds.
- Transient failures retry per B.7.4 (sale with the **same `txn`**); persistent failure → C.12 blocking state keeping all client state.
- Bill edits are never retried with a new key automatically; `expectRev` guarantees correctness after reconnect.
- Operational mitigation (wired network + hotspot fallback) is in [12 §9](12_DEVELOPMENT_WORKFLOW.md#9-counter-pc-setup-pos).

### E.8 Testing strategy

Pyramid per [11 §7](11_ENGINEERING_STANDARDS.md#7-testing-strategy). Coverage floor for `apps/pos-web` features ≥ 70 % lines; `hardware/**`, `features/payment/**`, `features/bill-history/lib/**`, `shared/api/**`, all stores and `@vp/receipt` ≥ 90 %.

#### E.8.1 Unit (Vitest)

| Area | Cases (minimum) |
|---|---|
| Stores | Every action of `ui` (invariants I1–I7), `cart` (merge counted, never merge weighed, select/remove, clear keeps customer, resets), `payment` (txn per open, unresolved reuse only for identical fingerprint, digits ≤ 6 and leading zeros, chips replace, split cap), `scale` (tare toggle, derived status), `session` |
| Scale | Parser table (D.2), stability (ST token, 3 readings within 2 milli, `markUnstable`), `parseDecimalToMilli` (rounding at the 4th decimal, invalid input, multiple dots) |
| Money previews | `amountToQtyMilli` (integer half-up), cart totals vs `@vp/domain` for typed-amount lines, edit preview (reduce, remove, increase, void, same-total qty change, two lines of one product) |
| Keymap | One test per row of B.11.2 incl. B10 (Delete while typing), `e.repeat`, priority order |
| SSE | Parser against the SSE spec examples; invalidation map covers every allowlisted type; `session.ended` with matching / non-matching `sessionId`; watchdog fires after 45 s of silence (fake timers); backoff sequence |
| API client | Header set, envelope → `ApiError`, non-JSON 502, 304 handling, Zod response failure, retry classes, same `txn` / same `Idempotency-Key` across retries, in-progress 409 |
| Labels | Bill history row/detail/edit-history strings, approver text joining, toast builders, sign-in validation order, ended-reason map, UPI payload |
| Receipt | `ReceiptModel` mapper from fixtures (completed, edited, voided, reprint) |

#### E.8.2 Component (Vitest + Testing Library + MSW, jsdom)

Every screen state listed in C, rendered with MSW handlers built from `@vp/pos-contracts` fixtures; exact copy asserted with `getByText('…')` strings (no regex for [Confirmed] copy). Keyboard flows driven with `user-event` (F2 → type "aloo" → Enter; F12 → Alt+2 → Enter; F6 → E → digits → Enter). SSE invalidation verified with the MSW SSE stream (13 §9): emitting `product.updated` triggers a catalogue refetch; emitting `session.ended` shows the pill.

#### E.8.3 Accessibility

`@axe-core/playwright` on every E2E page state (sign-in, billing, weight, customer, payment ×3, sale complete, Bill history view/edit, menu, devices, connectivity): zero serious/critical violations ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules)). Keyboard-only walkthrough journey (no mouse) is part of journey 3.

#### E.8.4 E2E (Playwright, Chromium, 1366 × 768, test build + demo seed)

Journeys 2–8 of [11 §7.1](11_ENGINEERING_STANDARDS.md#71-pyramid), owned by POS FE; Admin steps run in a **second browser context** against `admin-web`:

| # | Journey | POS assertions |
|---|---|---|
| 2 | Admin enters today's cost → save → POS tile shows the new price | Tile price changes without reload and flashes; an existing cart line keeps the old price; the sale with that line succeeds (within tolerance) |
| 3 | Pair device → cashier sign-in → weigh (demo scale) + counted item → mobile → Cash → sale complete → Admin dashboard/invoice shows the bill | Pairing flow; "Ramesh signed in on Counter 1"; weight STEADY → Add; customer toast; "Return ₹…"; overlay values equal the server bill; `ScreenPreviewPrinter` receipt text contains bill number and "BILL"; next-bill preview advances |
| 4 | UPI and Cash + UPI payments | QR rendered with `upi://pay` payload containing the amount; split balance line; overlay split line |
| 5 | Bill edit within limit (no PIN), above limit (PIN), void, other cashier's bill (PIN), wrong PIN, revision conflict (two POS contexts) | Toast strings per C.8.9 incl. credit note on void; "Wrong PIN"; conflict toast and latest revision shown; REVISED/VOIDED receipt text |
| 6 | Admin lock counter → "Counter locked from the back office"; Admin sign out → "You were signed out from the back office" | Pill text; cart kept in memory until next sign-in; payment panel closed |
| 7 | Admin create cashier → appears on POS sign-in; disable → forced sign-out | New card appears without reload; forced sign-out pill |
| 8 | Sale below zero stock → mismatch in Admin → count & correct | Stock warning shown and Enter adds; sale succeeds; tile shows "Stock 0" |

Extra POS-only E2E: connectivity loss during payment (Playwright `context.setOffline(true)`) → blocking overlay → back online → Enter re-submits with the same `txn` and exactly one bill exists; takeover on another context → "Signed in on another counter".

### E.9 Code-quality rules specific to POS

1. No component imports `fetch`, `navigator.serial` or `window.print` — only hooks/adapters do.
2. No money/quantity arithmetic outside `@vp/domain` and the two POS helpers in B.13.3; `parseFloat`, `toFixed` and `Number(x) * 100` on money are forbidden in `src/**` (ESLint `no-restricted-syntax` + review grep).
3. Every `[Confirmed]` string lives in the component that renders it as a literal (not assembled from fragments beyond the documented placeholders), so reviewers can grep it against the product docs.
4. No `localStorage`/`sessionStorage` access outside `shared/lib/prefs.ts`.
5. Global key handling only in `features/shell/keyboard/`; components never add `keydown` listeners to `window`.
6. No `setTimeout` for business flow except the documented timers (toast 2.6 s, auto-advance 3.2 s, heartbeat 20 s, probes, retries) — each named in a constants file with its source.
7. Stores never hold server data copies (B.5); query data is never written into Zustand.
8. WhatsApp: no code, strings, icons (`msg` icon unused) or dependencies — a CI grep for `whatsapp|wa\.me` (case-insensitive) in `apps/pos-web/src` and `packages/receipt/src` must be empty.
9. Demo/fake code only behind `HW_FAKES_ALLOWED`; bundle grep (D.3).
10. Open decisions are referenced in code comments by id (`// PF-OQ-6 default`, `// OD-34`).

### E.10 Runtime dependencies

Approved stack (ADR-008, 07 catalog): `react`, `react-dom`, `@tanstack/react-query`, `zustand`, `zod`, `@sentry/react`, `vite-plugin-pwa` (+ `workbox-window`), workspace packages. Additions requested by this spec (each needs the [11 §3](11_ENGINEERING_STANDARDS.md#3-architecture-rules) dependency note and tech-lead approval; pick via `pick-ui-library`):

| Dependency | Purpose | Size (gzip) | Licence | Why not existing code |
|---|---|---|---|---|
| A small QR encoder producing SVG (candidate `uqr`; alternative `qrcode-generator`) | UPI QR (OD-15) | ≈ 3–6 KB | MIT | QR encoding (Reed–Solomon, masking) is not worth hand-writing |
| `@tanstack/react-virtual` | Bill history rows > 200 ([11 §4](11_ENGINEERING_STANDARDS.md#4-frontend-rules)) | ≈ 5 KB (lazy chunk) | MIT | Required virtualisation; same vendor as Query |

Dev dependencies: `msw`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`, `@playwright/test`, `@axe-core/playwright`, `@vitejs/plugin-react` — standard per [ADR-008](decisions/README.md#adr-008--frontend-stack).

---

## F. Developer workflow

| Task | Command / steps |
|---|---|
| Install | `corepack enable && pnpm install` (repo root); `cp apps/pos-web/.env.example apps/pos-web/.env` ([12 §2](12_DEVELOPMENT_WORKFLOW.md#2-first-time-setup)) |
| Env vars | `VITE_API_BASE=/api/pos/v1`, `VITE_GLITCHTIP_DSN=` (empty locally), `VITE_RELEASE=pos-web@dev`, `VITE_API_MOCKS=false`, `VITE_ENABLE_DEMO_SCALE=true` (dev only) |
| Dev against the real backend | `pnpm db:up && pnpm db:migrate && pnpm db:seed` then `pnpm dev:pos` (pos-web on `http://localhost:5174`, pos-api on 4002, proxied) |
| Mock mode (no backend) | `VITE_API_MOCKS=true pnpm --filter @vp/pos-web dev` (PowerShell: `$env:VITE_API_MOCKS='true'; pnpm --filter @vp/pos-web dev`). MSW handlers serve contract fixtures with a stateful in-memory store: pairing code `ABCD2345` succeeds, `WRONGCOD` fails; mock cashier PINs are constants in `src/mocks/db.ts` (never rendered in any UI); SSE scripts via `?sse=lock-after-10s` |
| Unit + component tests | `pnpm --filter @vp/pos-web test` (watch: `-- --watch`; coverage: `-- --coverage`) |
| `@vp/receipt` tests | `pnpm --filter @vp/receipt test` |
| E2E | `pnpm --filter @vp/pos-web build:test && pnpm --filter @vp/pos-web e2e` (headed: `-- --headed`; a11y only: `-- --grep @a11y`); needs `pnpm dev:admin`-equivalent services for journeys with Admin steps (the Playwright config starts the built Admin and POS apps + both APIs) |
| Build | `pnpm --filter @vp/pos-web build` → `apps/pos-web/dist/` (hashed assets, `sw.js`, `manifest.webmanifest`, hidden source maps) |
| Bundle budget | `pnpm --filter @vp/pos-web check:bundle` |
| Preview | `pnpm --filter @vp/pos-web preview` (port 4174, proxied API) |
| Lint / format / types | `pnpm --filter @vp/pos-web lint`, `pnpm --filter @vp/pos-web typecheck`, `pnpm format`, `pnpm lint:deps`; everything: `pnpm verify` |
| Local pairing | Run `admin-web` + `admin-api`, open Admin → Cashiers & POS → Counter 1 → "Pair device", type the code on `http://localhost:5174` ([12 §2](12_DEVELOPMENT_WORKFLOW.md#2-first-time-setup)). Each browser profile is one device; use separate Chrome profiles to simulate Counter 1 and Counter 2. |
| Real scale | Chrome or Edge desktop; plug the scale; Counter devices → "Connect USB scale" → choose the port; non-production builds show the raw last line under the scale row; capture problem lines into the parser test table |
| Kiosk printing locally | Close Chrome, then `"C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir=%TEMP%\vp-pos-kiosk --kiosk-printing --app=http://localhost:5174` with the thermal (or "Microsoft Print to PDF") printer as default; without the flag the print dialog appears |
| PWA verification | `build` + `preview`, DevTools → Application: manifest valid, service worker activated, precache lists only static assets, Network → `/api/**` never served from the SW; deploy a second build → update pill appears; offline reload → shell loads and the connectivity overlay shows |
| Git | Branch `feat/pos-web/<desc>` (or `fix/pos-web/<desc>`), Conventional Commits `feat(pos-web): …`, `@vp/receipt` changes in their own PR (`feat(receipt): …`, Admin FE review), PR ≤ ~400 lines, template incl. spec section link and side-by-side screenshots ([07 §12](07_PNPM_WORKSPACE_ARCHITECTURE.md#12-git-workflow-branching-and-pull-requests)) |

---

## Definition of Done for POS Frontend features

Applies on top of [11 §9](11_ENGINEERING_STANDARDS.md#9-definition-of-done). A POS Frontend feature (one section of C/D or one ticket) is done when **all** hold, checked in the PR:

- [ ] Implements the spec section exactly; every state listed for the screen in C (loading/empty/error/success and the specific states) is reachable and covered by a component test.
- [ ] Every [Confirmed] string is byte-identical to the product docs (reviewer greps the strings); [Decision] strings match [C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec); server messages are shown from `error.message`, not re-typed.
- [ ] **Side-by-side screenshot** of the implemented state next to `POS v3.dc.html` at **1366 × 768** in the PR for every changed screen state; spacing, sizes, radii and colours match via tokens (no hex in component CSS).
- [ ] **Keyboard-only walkthrough** of the feature's flow recorded in the PR (or an E2E step) using the B.11 keymap; focus visible at every step.
- [ ] **axe clean**: zero serious/critical violations in the relevant E2E state.
- [ ] **Bundle budget** green (`check:bundle` ≤ 250 KB gzip initial; lazy chunk targets in E.4).
- [ ] API usage matches 06 exactly (paths, fields, error codes); responses parsed with `@vp/pos-contracts`; MSW handlers updated from fixtures; mutations invalidate the keys in B.6.4 / B.8.4.
- [ ] Money/quantity only through `@vp/domain` and the B.13.3 helpers; no float maths (`grep -rE "parseFloat|toFixed" apps/pos-web/src` reviewed).
- [ ] Sale/edit/reprint idempotency verified by tests (same `txn` / `Idempotency-Key` across retries; double Enter yields one request).
- [ ] No WhatsApp code/strings, no demo hints, no fakes in the production bundle (CI greps green).
- [ ] Open decisions touched referenced by id in code comments; new questions added as `PF-OQ-n` here via a docs PR.
- [ ] `pnpm verify` green; coverage floors met (E.8); `/code-review` run; `/security-review` run when touching session, pairing, PIN entry, sale, edit or logging/scrubbing.
- [ ] Hardware features (scale, printer): manual test on a real counter PC (Chrome + USB scale + thermal printer with `--kiosk-printing`) recorded in the PR before release ([11 §10](11_ENGINEERING_STANDARDS.md#10-defect-prevention-process)).
- [ ] Demo-able on staging or locally with the demo seed.

---

## How to Work with AI Coding Agents

Role-specific application of [10 AI Implementation Guidelines](10_AI_IMPLEMENTATION_GUIDELINES.md) (authority order, task template, review rules) and [09 §7](09_CLAUDE_CODE_SKILLS_GUIDE.md#7-pos-frontend-developer) (skills and install commands — not repeated here).

### Context pack

| Always | Plus for the ticket |
|---|---|
| `CLAUDE.md` · **this spec** (`05_POS_FRONTEND_SPEC.md`, the primary implementation authority) · [11](11_ENGINEERING_STANDARDS.md) · `.interface-design/system.md` · the relevant `packages/pos-contracts/src/<module>.ts` | The product page (`documentation/pos/pages/<screen>.md`) · `documentation/pos/functionality.md` section (incl. the keyboard map) · the relevant part of `ui-refrence/POS v3.dc.html` (line refs from the page doc) · design extraction notes section C for that screen · for hardware: `documentation/pos/integrations.md` §1–§3 · for API questions: [06](06_POS_BACKEND_SPEC.md) section, labelled "reference only — do not implement" |

Do **not** give the agent: other teams' specs as instructions, `research/`, the root `BUILD-AND-DEPLOY-GUIDE.md`, or v1/v2/demo design files.

### Skills for this role

| Skill | Use on POS FE |
|---|---|
| **superpowers** (shared) | `brainstorming` only when the spec leaves something open (then stop and ask) → `writing-plans` (> 3 files) → `test-driven-development` (component/unit tests first) → `verification-before-completion`; `systematic-debugging` for scale parsing, printing and session-ended bugs |
| **typescript-lsp** (shared) | Always on — contract types, discriminated unions, exhaustive switches |
| **ponytail** at `lite` (shared) | Smallest complete change; no speculative abstractions |
| **`/code-review`**, **`/security-review`** (built-in, shared) | Every branch; security review for pairing, sign-in/PIN entry, session handling, sale, edit, GlitchTip scrubbing |
| **interface-design** | Only to read/extend `.interface-design/system.md` (extracted once jointly with Admin FE) and `/interface-design:design-review` before PR. **Never** let it propose a direction |
| **web-design-guidelines** | a11y/focus/keyboard review on every UI PR (`/web-design-guidelines apps/pos-web/src/features/<feature>/**/*.tsx`). **Ignore Title Case findings** (product copy wins, 09 S9) |
| **break-ui** | Before PR: long Hinglish/Devanagari names, ₹ lakhs totals, 100-line bills, 1,000-bill history, empty days, at 1366 × 768 — keep its harness files out of the PR |
| **mobile-native** | PWA shell, touch handling, Android tablet checks (C.15) — verify on a real device |
| *Recommended:* **impeccable** (`/impeccable audit` only, report-only; `/impeccable hooks off`; never `/impeccable document`) · **vercel-react-best-practices** (re-render control on billing; ignore Next.js-only rules) · **pick-ui-library** (before adding any dependency, E.10) | |
| *Situational:* **animate** + **review-animations** | **Only** for motion the design specifies (price flash, 100–120 ms linear overlays, check draw, shake, printer paper). **Cashier keystrokes never wait on animation.** `remove-animations` if a transition delays a keystroke |

Install commands: [09 §7 and §10](09_CLAUDE_CODE_SKILLS_GUIDE.md#10-setup-checklist-per-developer). Not used: frontend-design, design-taste-frontend and other direction-setting skills, GSD (`/gsd:*`), `/impeccable animate` ([09 §9](09_CLAUDE_CODE_SKILLS_GUIDE.md#9-skills-deliberately-not-used)).

### How to phrase tasks

One spec subsection per task (e.g. "C.4 weight entry modal", "D.2 WebSerialScale"), with: the section ids, the product page, the contract file, the allowed paths, the tests required (named from E.8), the commands to run, and what is out of scope. Ask for a plan first; approve it; then TDD. Quote exact strings and error codes from this spec instead of paraphrasing.

### Allowed and forbidden paths

| Allowed | Only via a separate PR | Forbidden |
|---|---|---|
| `apps/pos-web/**` | `packages/receipt/**` (own PR, Admin FE review) · `packages/ui-tokens/**` (joint PR with Admin FE) · `.interface-design/system.md` (joint) | `apps/admin-web/**`, `apps/admin-api/**`, `apps/pos-api/**`, `packages/*-contracts/**` (contract PRs are authored by the backend team; POS FE reviews), `packages/domain/**`, `packages/api-core/**`, `packages/server-core/**`, `packages/database/**` incl. migrations, `documentation/**` except agreed PF-OQ / Appendix Z entries |

Tell the agent: "If the change seems to require a forbidden path, stop and report instead." Review `git diff --stat` before every commit.

### Validation commands

```bash
pnpm --filter @vp/pos-web typecheck
pnpm --filter @vp/pos-web lint
pnpm lint:deps
pnpm --filter @vp/pos-web test -- --coverage
pnpm --filter @vp/receipt test                 # when packages/receipt changed
pnpm --filter @vp/pos-web build && pnpm --filter @vp/pos-web check:bundle
pnpm --filter @vp/pos-web build:test && pnpm --filter @vp/pos-web e2e   # UI flows
pnpm verify
```

### Review checklist for agent-written POS code

- [ ] Matches the spec section; no invented endpoints, fields, enum values, messages, states or "helpful" options; no redesign of layout, copy or architecture.
- [ ] [Confirmed] copy byte-identical (watch "·", "’", "…", "₹", "−"); WhatsApp and demo hints absent.
- [ ] No client amount treated as truth; sale/edit display and receipts from server responses; previews via `@vp/domain`.
- [ ] `txn` generated once per panel opening and reused on retries; `Idempotency-Key` once per press; double-submit guards present.
- [ ] Server data only in TanStack Query; stores hold client state only; keys invalidated per B.6.4/B.8.4.
- [ ] Keyboard map and focus behaviour per B.11; `e.repeat` filtered; B10 respected.
- [ ] Tokens only; no hex in component CSS (receipt print constants excepted); touch targets per design.
- [ ] No `any`, unchecked `as`, `!`, `@ts-ignore`; Zod at trust boundaries (HTTP, SSE, serial line, localStorage).
- [ ] Tests assert behaviour and exact strings; no snapshot-only or mock-call-only tests.
- [ ] No new dependency without the E.10 note; no fakes in production bundle.

### Prompt templates

**1 — Implement a screen or overlay**

```text
You are implementing one screen/overlay of apps/pos-web in the Veggie Point monorepo.
The PRIMARY implementation authority is documentation/SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md.
Do not redesign the UI or the architecture, do not invent business logic, endpoints, fields, states or copy,
and do not touch any other app or shared package.

Section to implement: <e.g. C.4 Weight entry modal> (+ related: B.4 layers, B.5 stores, B.11 keymap rows 8, E.5 primitives).
Product page: documentation/pos/pages/<weight-entry>.md. Visual source: ui-refrence/POS v3.dc.html (lines cited in the page doc)
and .interface-design/system.md. Contract (read-only): packages/pos-contracts/src/<catalog>.ts.

Allowed paths: apps/pos-web/src/features/<weight-entry>/**, apps/pos-web/src/shared/ui/** (only primitives listed in E.5),
plus one registration line in apps/pos-web/src/features/shell/components/OverlayHost.tsx.
If anything requires another path or the spec is silent/contradictory, STOP and list the question with a proposed default.

Rules: tokens only (no hex), exact copy from the spec tables, money/qty only via @vp/domain and the B.13.3 helpers,
fixed 1366×768 canvas, motion as C.0 (keystrokes never wait on animation), WhatsApp absent.

Process (superpowers): writing-plans → test-driven-development:
1. Component tests (Vitest + Testing Library + MSW fixtures) for EVERY state listed in the section, asserting exact strings,
   and keyboard tests for the B.11.2 rows of this context.
2. Implement until green.
3. Run: pnpm --filter @vp/pos-web typecheck && pnpm --filter @vp/pos-web lint && pnpm --filter @vp/pos-web test
4. Report: files changed, tests added, command output, a 1366×768 screenshot next to the v3 design, and any spec gaps.
```

**2 — Implement the WebSerialScale adapter TDD-first**

```text
Implement the WebSerialScale adapter in apps/pos-web exactly as specified in
documentation/SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md sections D.1, D.2 and B.5.4 (scale store), using
documentation/pos/integrations.md §1 for the confirmed rules. The spec is the primary implementation authority:
do not redesign the adapter interface, do not add dependencies, do not change the scale store shape, and do not
touch other apps or shared packages. Allowed paths: apps/pos-web/src/hardware/scale/** only.

Non-negotiables:
- navigator.serial.requestPort() only from a user gesture; silent reopen via getPorts(); connect/disconnect events.
- 9600 baud; TextDecoderStream; line split on /[\r\n]+/ with carry-over; lines > 256 chars dropped.
- Regex /(-?\d+(?:\.\d+)?)\s*(kg|g)?/i; no unit = kg; g values are already milli-kg; parse from the STRING
  (parseDecimalToMilli), never parseFloat for quantities.
- stable = /\bST\b/i token OR last 3 readings all within 2 milli of the newest; markUnstable() clears the window.
- Messages verbatim: "This browser can’t open USB scales. Use Chrome or Edge on the counter PC." / "Scale connected over USB" /
  "Scale not connected".

TDD order (superpowers test-driven-development):
1. scale-line-parser.test.ts with the D.2 table of real-world lines (add at least 30 cases).
2. stability.test.ts (ST token, settle after 3, unstable after markUnstable, negative values).
3. web-serial-scale.test.ts with a fake SerialPort whose readable stream splits chunks mid-line; unplug/replug events.
4. Implementation until green; then pnpm --filter @vp/pos-web test -- --coverage (hardware/scale ≥ 90 % lines).
Report files, tests, command output, and anything in the spec you could not satisfy.
```

**3 — Fix a bug**

```text
Bug in apps/pos-web: <symptom, screen, steps, GlitchTip link / requestId, expected behaviour with the spec section>.
documentation/SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md is the primary implementation authority; the fix must make the
code match the spec, not change the spec, the UI design or the architecture. Do not touch other apps or shared packages.

Use superpowers systematic-debugging:
1. Reproduce with a failing test (unit for stores/parsers/keymap, component test with MSW for screens).
2. State the root cause in two sentences with file:line.
3. Minimal fix inside apps/pos-web only. If the root cause is in a contract, @vp/domain, @vp/receipt or the spec itself, STOP and report.
4. Run pnpm --filter @vp/pos-web typecheck lint test and paste the output.
5. If the bug touched session handling, PIN entry, sale, edit or GlitchTip scrubbing, run /security-review.
```

---

## Open decisions affecting this app

Global decisions ([01 §6](01_PROJECT_OVERVIEW.md#6-open-decisions-register)) — the build implements the default:

| Id | Question | Default implemented | Screens / parts affected |
|---|---|---|---|
| OD-04 | Session timeouts | POS: none (session lasts until sign-out or forced end) | Session handling |
| OD-06 | Pair counter devices | Built: pairing screen (C.1) | Pairing, boot, B.9 |
| OD-07 | Udhaar sales at counter | None; Udhaar chip in lookup informational; Udhaar settlement chip only for `hasCredit` bills (never in v1) | Customer modal, payment, edit |
| OD-08 | Reset PIN ends session | No (no FE action) | — |
| OD-09 | Approval rule | Confirmed POS rule per edit via `@vp/domain needsApproval` preview; server decides | Edit mode |
| OD-10 | Business-day cutoff | Midnight IST (summary from server; "today" prefix in history via `businessDate`) | Cashier menu, Bill history |
| OD-12 | Printer width per counter | `printerWidthMm` from `GET /device` (default 80) | Printer, sale complete row, devices |
| OD-13 | Android tablet weighing | `ManualScale` — typed weights only | Weight entry, devices, C.15 |
| OD-14 | GST at the counter | No tax lines; title "BILL"/"TAX INVOICE" from `gstMode` | Receipt (D.7) |
| OD-15 | UPI QR payload | `upi://pay?pa=…&pn=…&am=…&cu=INR` with the preview total (= server total) | Payment UPI |
| OD-32 | Discounts | None ("Disc ₹0" placeholder only) | Cart footer |
| OD-34 | "₹ amount" lines | Client converts to `qtyMilli`; computed amount shown; server total wins | Weight entry, cart |
| OD-38 | Audit reprints | Every reprint goes through `POST /bills/{no}/reprints` before printing | Bill history, sale complete |
| OD-39 | "All counters" for cashiers | Yes | Bill history scopes |
| OD-40 | Time limit for edits | None | Edit mode |
| OD-41 | Exchanges in edits | Not allowed (no add-item UI) | Edit mode |
| OD-42 | What prints after an edit | Revised bill with REVISED/VOIDED line + credit-note number | D.6 |

Backend decisions with visible effect here: PB-OQ-1 (one device per terminal → re-pairing elsewhere unpairs this browser), PB-OQ-2 (other counters read-only on sign-in), PB-OQ-3 (assigned-to-other message), PB-OQ-4 (today-only menu stats), PB-OQ-5 (no history date window), PB-OQ-6 (₹0 bills), PB-OQ-8 (approval PIN lockout message), PB-OQ-12 (new server copy).

Local questions raised by this spec:

| Id | Question | Default implemented | Screens affected |
|---|---|---|---|
| PF-OQ-1 | Approve the new UI copy needed by production behaviour ([C.16](#c16-register-of-new-ui-copy-introduced-by-this-spec)) | The C.16 strings | Pairing, sign-in, billing, customer, payment, sale complete, devices, connectivity |
| PF-OQ-2 | Sale complete "Print again": duplicate or original? | Original if the first print failed; otherwise reprint endpoint + DUPLICATE mark | Sale complete |
| PF-OQ-3 | How is DUPLICATE shown on a 1-bit thermal print? | Bold solid "DUPLICATE" line under the title in print mode, plus the designed watermark in previews | Receipt |
| PF-OQ-4 | Keep sounds in production; how to mute? | Keep `tick`/`chime`/`bop`; "Sounds" row in Counter devices; per-counter pref | Devices, all feedback |
| PF-OQ-5 | Tare lifetime (B7) | Kept across items of one bill; cleared at New bill and sign-out/sign-in | Weight entry |
| PF-OQ-6 | Cart editable behind payment/sale complete (D6)? | No — cart inert while a panel is open | Cart, payment |
| PF-OQ-7 | Scope/search change during an edit (D7) | Inert while editing (no silent loss) | Bill history |
| PF-OQ-8 | "Approved · {name}" before saving | Not shown (server-side verification); approver shown in the edit history after save | Edit mode |
| PF-OQ-9 | Cash amounts on touch-only devices (D1) | Tender/split inputs open the OS numeric keypad | Payment |
| PF-OQ-10 | Sale outcome unknown (network lost after sending) and the panel is closed | Resolve with `GET /sales/{txn}` before the next panel opens (200 → show that bill; 404 → new `txn`) | Payment |
| PF-OQ-11 | F6 while the weight modal is open | Close the modal, then open Bill history | Weight entry, Bill history |
| PF-OQ-12 | Printed title when GST mode is "Regular GST" but no tax lines exist | "TAX INVOICE" (same as Admin preview) | Receipt |
| PF-OQ-13 | Persist scale on/off across reloads | Yes, per counter (prototype reset it) | Devices, weight entry |
| PF-OQ-14 | Show the bill history list virtualised vs paged only | Virtualised infinite list (adds `@tanstack/react-virtual`) | Bill history |
| PF-OQ-15 | Keep "Disc ₹0", F8, F9 "next build" placeholders in production | Kept as designed | Cart footer, keymap |

---

## Appendix Z — Proposed changes to foundation documents or to 06

**Status (2026-11-28): all items accepted by the tech lead and applied** — 02 §14 and 01 OD-14 (Z-1), 06 D.2 (Z-2 address line breaks, Z-3 required `CashierRef`/`TerminalRef`, Z-4 `nameHi` + 14 `product_name_hi_snapshot`, Z-9 `GET /sales/{txn}`), 07 §4/§9/§11 (Z-5 domain formatters, Z-6 motion scope + one-off tokens, Z-7 `build:test`/`check:bundle`), 12 §9 (Z-8), 13 §5.1/§7 (Z-10, Z-11). The "Interim" column is kept for history; use the targets.

| # | Document | Proposed change | Why | Interim |
|---|---|---|---|---|
| Z-1 | 02 §14 (GST row) | Reword "receipt title switches BILL/TAX INVOICE in Admin preview only" → "…in the Admin preview and on the POS printed bill (both render `@vp/receipt`)" | `@vp/receipt` exists so the printed bill and the Admin preview are the same document (02 §11); Admin's confirmed toast says bills **print** as "Tax Invoice" | Title from `gstMode` (D.7.2, PF-OQ-12, OD-14) |
| Z-2 | 06 C.13 / D.2 #2 (and 04 for the settings field) | State that `shop.address` may contain `\n` line breaks that the client preserves | The receipt prints the address on two lines (design) | Split on `\n`; a single-line address prints as one line |
| Z-3 | 06 D.2 `BillDetail` | Make `cashier.shortName`, `terminal.name` (detail header) and `edits[].editedBy.shortName`, `edits[].terminal.name` **required** (they are `optional` in `PartyRef`) | Receipt line "Cashier Ramesh CSH-001 · POS-01", detail meta and edit-history titles need them | Fallback to `code` when absent |
| Z-4 | 06 D.2 `BillLine` (+ 14 `bill_lines` snapshot) | Add `nameHi: string \| null` snapshot (or define `name` as the full display name "Tomato (Tamatar)") | Cart, Bill history detail and the receipt show the full name (design); the current snapshot has only the English name | Look up `nameHi` by `productId` in the cached catalogue; name only if not found |
| Z-5 | `@vp/domain` (tech lead), 07 §4 | Confirm/add the FE-needed functions and signatures in B.13.3: `formatInr(paise, {decimals:'auto'\|2})`, `formatSignedInr`, `formatQty` with the POS rule, `unitLabel`, `formatMobile`, `fullName`, and `needsApproval` taking codes + role | 06 B.11 defines `formatInr` as whole rupees only; the design needs 2-decimal line amounts | Thin wrappers in `shared/lib/format.ts` delegating to whatever `@vp/domain` exports; no local maths |
| Z-6 | 02 §11 / 07 §4 (`@vp/ui-tokens`), design extraction A.10 | Clarify "POS caps every animation at 120 ms" as applying to **transitions that gate interaction**; decorative feedback keeps the v3 durations (price flash 1 s, shake 300 ms, printer 400 ms, check 200 ms). Add the one-off tokens the POS uses: `#FFFDF5` (changed edit line), `#C2CCC6` (empty-state icon), `#CDE8D7` (muted text on forest) | POS v3 itself uses those durations and colours; tokens-only rule needs names for them | Implemented as C.0; one-offs requested in the joint `ui-tokens` PR |
| Z-7 | 07 §9 / §11, 12 §6 | Add `build:test` (`vite build --mode test`) for `@vp/pos-web` and run POS E2E against it; add the `check:bundle` step and the production-bundle grep (no fakes, no WhatsApp) to the `build` job | 11 §7.1 journey 3 needs the demo scale "in test build"; 11 §4 needs a measured budget | Scripts live in `apps/pos-web/package.json`; CI wiring by the tech lead |
| Z-8 | 12 §9 | Add steps: Chrome print scaling 100 % and a check that the test receipt's right edge is not clipped (≈ 72 mm printable on 80 mm heads); note that POS pages print with a computed page length | Avoids blank A4-length feeds and clipped totals | Documented in D.8 |
| Z-9 | 06 §D (optional, additive) | `GET /sales/{txn}` (session auth, own terminal's `txn` only) → `200 BillDetail` or `404` | Lets the POS resolve an **unknown sale outcome** after a lost response even when the cart changed, instead of relying on txn reuse for an identical cart | PF-OQ-10 behaviour |
| Z-10 | 13 §7 | Note that clients may implement SSE with `fetch` streaming (to observe `: ping` comments, send `Last-Event-ID` on client-initiated reconnects and see the HTTP status); no server change | 13 §7 says clients detect dead streams after 45 s, which `EventSource` cannot do | Fetch-based client (B.8) |
| Z-11 | 13 §5.1 (frontend handling column) | POS: `VALIDATION_FAILED` maps to keypad/field messages without React Hook Form (ADR-008 POS uses controlled inputs) | Consistency with ADR-008 | B.10 |
