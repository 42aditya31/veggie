# 01 — Project Overview

> **Status:** Approved baseline for v1 · **Owner:** Tech lead · **Audience:** every developer, reviewer and AI agent — read this first
>
> What we are building, for whom, what is in and out of v1, which requirements are confirmed versus inferred, and the register of open decisions with the default the build uses until product answers.

---

## 1. The product in one page

**Veggie Point** is a single neighbourhood vegetable and grocery shop in Andheri, Mumbai, selling loose produce by weight and packaged goods by count, priced in ₹. The software replaces a clickable prototype (`ui-refrence/Admin v3.dc.html`, `ui-refrence/POS v3.dc.html`, `ui-refrence/vp-store-v2.js`) that stored everything in browser `localStorage`, with a real, server-backed system.

| Surface | Users | Core job |
|---|---|---|
| **Admin Panel** | Owner (sample "Anil Shah"), Manager (sample "Sunita") | Back office: today's costs → prices, products, stock & wastage, customers & udhaar (customer credit), invoices, payments & day close, reports, employees & salary, expenses & advances, cashiers & POS terminals, staff & roles, settings |
| **POS** | Cashiers and Manager-role cashiers on "Counter 1/2/3" | Counter billing: weigh/count items, Cash / UPI / Cash + UPI, mandatory customer mobile, print the bill, bill history, edits/refunds/voids with manager PIN |

Both share one data store: a price saved in Admin appears on counters immediately; a sale on a counter appears on the Admin dashboard immediately; Admin can lock a counter or sign a cashier out remotely [Confirmed — [integration](../admin-pos-integration.md)].

**Source of truth for requirements:** `documentation/` (product docs). `ui-refrence/` v3 files are the visual reference. Everything in this `SPEC_TECHNICAL/` folder is technical design built on those docs.

---

## 2. Engineering structure

Four applications in one pnpm monorepo, each owned by one team ([02 §2](02_SYSTEM_ARCHITECTURE.md#2-the-four-applications)):

| # | Application | Spec | Primary concern |
|---|---|---|---|
| 1 | Admin Frontend (`apps/admin-web`) | [03_ADMIN_FRONTEND_SPEC.md](03_ADMIN_FRONTEND_SPEC.md) | 13-page back-office SPA faithful to Admin v3 |
| 2 | Admin Backend (`apps/admin-api`) | [04_ADMIN_BACKEND_SPEC.md](04_ADMIN_BACKEND_SPEC.md) | Catalogue, pricing, stock, people, money, POS administration; reports from bills |
| 3 | POS Frontend (`apps/pos-web`) | [05_POS_FRONTEND_SPEC.md](05_POS_FRONTEND_SPEC.md) | Fast keyboard/touch counter screen, scale and printer |
| 4 | POS Backend (`apps/pos-api`) | [06_POS_BACKEND_SPEC.md](06_POS_BACKEND_SPEC.md) | Sales, bill edits, sessions — transactional, idempotent |

```mermaid
flowchart LR
    AFE["Admin Frontend"] -->|"/api/admin/v1 + SSE"| ABE["Admin Backend"]
    PFE["POS Frontend"] -->|"/api/pos/v1 + SSE"| PBE["POS Backend"]
    ABE --> DB[("PostgreSQL<br/>schema-per-owner")]
    PBE --> DB
    DB -. "outbox events (LISTEN/NOTIFY)" .-> ABE
    DB -. "outbox events (LISTEN/NOTIFY)" .-> PBE
```

---

## 3. Scope of v1

### 3.1 In scope (confirmed by the product docs)

| Area | Admin | POS |
|---|---|---|
| Sign-in | Mobile + PIN back-office sign-in; sign-out [Decision — design has none] | Counter → cashier → 4-digit PIN; takeover; forced sign-out by back office |
| Catalogue & prices | Daily cost entry → prices from margin; price review; margins; product details; availability | Tiles by category + Favourites, English/Hinglish search, price flash on change |
| Stock | Add stock, wastage, count & correct, mismatches | Stock label, oversell warning, decrement on sale, mismatch on negative |
| Billing | Read-only invoices, thermal preview 80/58 mm, reprint | Weighed (scale/typed kg/g/₹ amount) and counted items, customer mobile (mandatory), Cash / UPI / Cash + UPI, print |
| After-sale | Invoices revision notes, billing history, edits KPI | Bill history scopes, reprint (DUPLICATE), edit/refund/collect/void, approval PIN, credit notes, revision conflict handling |
| Customers & udhaar | Directory, ledger, Receive payment | Lookup with "Udhaar ₹…" chip, upsert on sale |
| Money | Dashboard KPIs, payment modes, day close by denomination, reports (Daily sales, Payment modes, Wastage) | "My bills today", "My sales" |
| People | Employees, salary status, pay salary/advance/bonus, EMI recovery | — |
| Expenses | Expense book, bills to pay, budgets, CSV export, bill photo | — |
| POS admin | Terminals (add, assign, lock, sign out), cashiers (create, disable, reset PIN), billing history, live activity | Obeys all of these immediately |
| Settings | GST mode (title only), number series display, UPI ID | Reads edit limit, owner approval PIN, printer width, UPI ID |

### 3.2 Out of scope for v1

WhatsApp messaging (project constraint) · online store / online orders · offline billing · discounts · hold bill · card payments · GST tax computation · UPI gateway/auto-confirmation · PDF and Excel export/import · advance request/approval workflow · the five "next build" reports · cash drawer, barcode scanner, customer display. Details and future attachment points: [02 §14–15](02_SYSTEM_ARCHITECTURE.md#14-explicitly-out-of-scope).

---

## 4. Requirement classification

Every spec uses these tags so readers can see what is product truth and what is engineering choice.

| Tag | Meaning | Who can change it |
|---|---|---|
| **[Confirmed]** | Stated by the product docs (which trace to the v3 design) | Product owner only |
| **[Inferred]** | Strongly implied by the product docs | Product owner; engineers flag doubts |
| **[Decision]** | Architectural/technical choice made in SPEC_TECHNICAL, recorded in an ADR | Tech lead via ADR |
| **[Open]** | Needs a product decision; the build uses the stated default and keeps it easy to change | Product owner (answer recorded in §6) |

**Rules for everyone (humans and AI):**
1. Never implement behaviour that is not [Confirmed], [Inferred] or [Decision] in a spec. If you need it, raise an open question.
2. Exact UI copy (labels, toasts, error messages) must match the product docs character for character.
3. Prototype mechanics are not requirements: `localStorage`/`BroadcastChannel`, hard-coded dates ("17-11-2026"), hard-coded names ("Anil Shah", "Mr. Khan", "Ask Sunita or Anil."), demo PIN hints, demo scale, the "1 PM" hourly bucket, running counters, client-side IDs, data-URL photos, UI-only permission checks.

---

## 5. Key architectural decisions (summary)

Full rationale in [decisions/README.md](decisions/README.md).

| ADR | Decision |
|---|---|
| ADR-001 | Two backends share **one PostgreSQL database**; every table has one owning backend; DB role grants enforce write boundaries; no backend-to-backend HTTP |
| ADR-002 | Cross-app change propagation via a **transactional outbox** (`platform.app_events`) + `LISTEN/NOTIFY`; browsers receive **SSE** |
| ADR-003 | **Fastify + Zod**, contract-first; schemas in `@vp/admin-contracts` / `@vp/pos-contracts` |
| ADR-004 | **Kysely** query builder, single migration stream in `@vp/database`, generated types |
| ADR-005 | Money in **integer paise**, quantities in **integer milli-units**; servers compute every amount |
| ADR-006 | Admin: mobile + PIN → server session cookie. POS: **device pairing** + cashier PIN session. Authorization enforced server-side |
| ADR-007 | **No offline billing** in v1; idempotent retries only |
| ADR-008 | Frontends: React 19 + Vite, TanStack Query, React Hook Form + Zod, CSS Modules on shared tokens; Admin uses React Router; POS is a single-screen state machine (Zustand) installed as a PWA |
| ADR-009 | POS hardware behind adapters: Web Serial scale, browser print with `--kiosk-printing` |
| ADR-010 | WhatsApp excluded; v1 POS delivers bills by **print** only |
| ADR-011 | Shared packages only for identical results/protocols: domain, api-core, contracts, database, server-core, ui-tokens, receipt |
| ADR-012 | Docker Compose on the VPS (nginx, two APIs, PostgreSQL); GlitchTip via Sentry SDKs; nightly `pg_dump` |
| ADR-013 | Business date = `Asia/Kolkata` calendar date; document numbers per financial year (`2627`) allocated server-side |
| ADR-014 | AI workflow: **superpowers** is the single process framework; `.interface-design/system.md` is the single design-truth file |

---

## 6. Open decisions register

Each item needs a product owner answer. **Default** = what the build implements now; it is chosen to be the least surprising, closest to the confirmed design, and cheap to change. When answered, update the row (Answer + date) and the affected spec sections in the same PR.

| ID | Question | Default implemented | Affects | Source |
|---|---|---|---|---|
| OD-01 | Admin role gating where the in-app permission matrix contradicts enforced design logic; keep "Viewing as" preview? | Permission table in [02 §7.1](02_SYSTEM_ARCHITECTURE.md#71-admin-permissions); preview kept, owner-only, client-side | 03, 04 | admin roles C1–C17, G13 |
| OD-02 | May cashiers sign in to Admin? | No ("Owner and manager accounts only.") | 03, 04 | admin A1 |
| OD-03 | Back-office PIN length | 6 digits | 03, 04 | design shows 4 dots |
| OD-04 | Session timeouts | Admin 12 h idle / 7 d absolute; POS none | 03–06 | integration §6 |
| OD-05 | Managing manager accounts ("Add staff" is a placeholder) | Owner-only: create manager, reset PIN, deactivate | 03, 04 | staff-and-roles |
| OD-06 | Register/pair counter devices | Build pairing (one-time code from Admin) | all | integration §6.2 |
| OD-07 | Udhaar (credit) sales at the counter; limit enforcement | No counter credit in v1; limit displayed only | 04–06 | G7, POS A1–A2 |
| OD-08 | Should Reset PIN end the cashier's current session? | No (as designed) | 04, 06 | G11 |
| OD-09 | Bill-edit approval: Admin matrix vs POS logic; ₹500 limit per edit or per bill | POS confirmed logic, per edit | 05, 06 | G2, POS A5–A6 |
| OD-10 | Business-day boundary | Midnight IST | 04, 06 | G8 |
| OD-11 | Do document series reset each financial year? | Yes (FY code in number) | 04, 06 | data model |
| OD-12 | Printer paper width per counter | Per-terminal setting, default 80 mm | 03–06 | G5 |
| OD-13 | How the Android tablet counter weighs | Manual weight entry | 05 | POS C2 |
| OD-14 | GST at the counter (tax lines, HSN, GSTIN) | Not computed; the receipt title ("BILL"/"TAX INVOICE") and GSTIN line follow the GST setting on both the Admin preview and the POS printed bill | 03–06 | G1 |
| OD-15 | UPI QR content | `upi://pay` intent with exact amount (needs approval; design QR is decorative) | 05 | POS integrations §3 |
| OD-16 | Editing shop profile and UPI ID | Owner-only Settings fields | 03, 04 | admin A23 |
| OD-17 | Category management | None; fixed 7 categories | 03, 04 | data model |
| OD-18 | Who sets product "Favourite" (POS tab) | Toggle on the Admin product form | 03, 04 | data model |
| OD-19 | Product create/archive ("Add product" is a placeholder) | Build create + archive; pricing fields owner-only | 03, 04 | admin A10 |
| OD-20 | Production domain name | — (blocks TLS setup only) | infra | — |
| OD-21 | Off-VPS backup destination | — (local backups until decided) | infra | — |
| OD-22 | Shop hours (release window) | Deploy after closing, before 06:00 IST | infra | — |
| OD-23 | MilesPay SM-L2 CPU/RAM/disk | Assume ≥ 2 vCPU / 4 GB / 40 GB; verify | infra | — |
| OD-24 | "Updated today" price progress | Per business date | 03, 04 | admin A4 |
| OD-25 | Payroll month rollover | Owner opens the next pay period | 03, 04 | admin A17 |
| OD-26 | Day close per shop or per counter; where the opening float is set | Per shop; float entered at close in a field labelled "Opening float" | 03, 04 | admin A7 |
| OD-27 | Do counter bills count in customer lifetime spend? | Yes (computed from bills) | 03, 04 | G9 |
| OD-28 | Import of existing products/customers/udhaar balances — and is it required for go-live? | Format unknown; udhaar as opening-balance ledger rows. **If required for go-live it becomes an M4 workstream owned by Admin BE (parser, validation, dry-run report, opening-balance rows) — plan for it as soon as the answer is known** | 04 | — |
| OD-29 | Code hosting / CI provider | GitHub + Actions assumed | all | — |
| OD-30 | Price rounding: nearest rupee or rounded up? | Nearest (matches code) | 03, 04 | admin A3 |
| OD-31 | Dashboard "Sales": billed value or money collected? | Billed value of counter bills; udhaar receipts shown separately | 03, 04 | admin A5 |
| OD-32 | Discounts | Out of scope | 05, 06 | G3 |
| OD-33 | Admin Invoices "Return"/"Cancel" | Not built; edits happen on POS only | 03, 04 | admin A15 |
| OD-34 | "₹ amount" lines: honour typed amount exactly? | Server stores computed qty and amount; shown total is the server's | 05, 06 | POS B1 |
| OD-35 | "Next build" reports, Excel/PDF | Not built | 03, 04 | admin A16 |
| OD-36 | UI to change POS edit limit and owner approval PIN | Owner-only Settings fields | 03, 04 | G4 |
| OD-37 | Make report/dashboard range chips functional | Yes, real date ranges | 03, 04 | admin A16, D5 |
| OD-38 | Audit reprints | Yes, `platform.audit_log` | 03–06 | POS C8 |
| OD-39 | Cashiers can see "All counters" history | Yes (as designed) | 05, 06 | POS roles |
| OD-40 | Time limit for editing old bills | None (as designed) | 05, 06 | POS A8 |
| OD-41 | Exchanges (add new products during an edit) | Not allowed (as designed) | 05, 06 | POS A14 |
| OD-42 | What prints after a bill edit | Revised bill marked "REVISED"/"VOIDED" with credit note number | 05, 06 | POS C7 |

App-local open questions use the prefixes `AF-OQ-n` (Admin FE), `AB-OQ-n` (Admin BE), `PF-OQ-n` (POS FE), `PB-OQ-n` (POS BE) inside each spec. If a local question affects another app, promote it to this register.

**Promoted local questions (affect more than one app):**

| ID | Question | Default implemented | Affects |
|---|---|---|---|
| PB-OQ-1 | May a counter have more than one paired device? | No — pairing a new device revokes the earlier one | 03–06 |
| PB-OQ-2 | May a paired device sign in on a counter other than its own? | No — other counters are shown read-only | 05, 06 |
| PB-OQ-3 | Sign-in on a counter Admin assigned to a different cashier | Refused: "This counter is assigned to {short}. Ask the manager." | 03–06 |
| PB-OQ-4 | "My bills today" / "My sales": today only? | Today's business date | 05, 06 |
| PB-OQ-12 / PF-OQ-1 | New UI copy introduced by production behaviour (pairing, lockouts, assignment refusal, zero-total bill, connectivity state, PIN-shown-once dialog) | Strings as written in 05/06 (and 03 for Admin) — needs product approval | 03, 05, 06 |
| AB-OQ-26 | Who may create/archive products | Owner (`products:edit_pricing`) | 03, 04 |
| AB-OQ-27 | Possible-duplicate expense: block or warn? | Blocked, as designed: the v1 UI shows the confirmed message and never sends the API's `confirmDuplicate` override | 03, 04 |

**Questions for the project owner that are not product decisions** (they don't block the specs, but they shape the plan): team headcount per role and target go-live date; the exact weighing-scale and thermal-printer models at the counters (and a unit for testing); whether data import is needed for go-live (OD-28).

---

## 7. Glossary

| Term | Meaning |
|---|---|
| Udhaar | Customer credit ("tab"); `udhaar_due_paise` on a customer |
| Counter / Terminal | A billing station, code `POS-NN`, name "Counter 1" |
| Cashier | POS identity `CSH-NNN` with a 4-digit PIN; role Cashier or Manager |
| Owner approval PIN | Store-wide PIN (prototype `mgrPin`) that approves restricted edits as "Anil Shah (owner)" |
| Counter Bill | `VP-C-{FY}-NNNNNN`; statuses Completed / Edited / Voided |
| Credit Note | `VP-R-{FY}-NNNNNN`, issued when an edit lowers a bill's total |
| Udhaar receipt | `VP-P-{FY}-NNNNNN`, issued when Admin receives an udhaar payment |
| Mismatch | Stock flag raised when a sale drives tracked stock below zero; cleared by "Count & correct" |
| `txn` | Client-generated idempotency key of a sale (one per payment-panel opening) |
| `rev` | Bill revision number; edits require the expected `rev` |
| FY code | Financial-year code in document numbers, e.g. `2627` = 1 Apr 2026 – 31 Mar 2027 |
| Paise / milli | Integer units for money (₹1 = 100 paise) and quantity (1 kg = 1000 milli) |
| Business date | Date in `Asia/Kolkata` a transaction belongs to |
| Outbox | `platform.app_events` — events written in the same transaction as the change they describe |
