# Veggie Point — Product Documentation (Admin Panel v3 + POS v3)

This is the product knowledge base for **Veggie Point**, a neighbourhood vegetable and grocery shop in Andheri, Mumbai. The system has two applications built on one shared data store:

- **Admin Panel v3** — the owner's and manager's back office: prices and stock, products, customers and udhaar, invoices, payments and day close, reports, employees and salary, expenses and advances, cashiers and POS terminals, staff and roles, settings.
- **POS v3** — the counter billing screen used by cashiers on each counter ("Counter 1", "Counter 2", …): weighing and selecting items, Cash / UPI / Cash + UPI payments, customer mobile capture, print or WhatsApp receipts, bill history, and bill edits with refunds and manager approval.

A third surface, the **online store (customer app)**, appears in the shared data model (online orders, delivery, "Store open / Store paused") but is **out of scope**. Admin v3 has no Orders or Online Store page.

The documentation is written so that a developer, product manager, QA engineer or AI coding agent can understand the whole product without opening the designs.

---

## Where to start

| You are… | Read in this order |
|---|---|
| New to the product | 1. This page → 2. [Admin overview](admin/overview.md) → 3. [POS overview](pos/overview.md) → 4. [Admin ↔ POS integration](admin-pos-integration.md) |
| Building the backend | [Integration](admin-pos-integration.md) → [Admin data model](admin/data-model.md) → [POS data model](pos/data-model.md) → workflows ([Admin](admin/workflows.md), [POS](pos/workflows.md)) → roles ([Admin](admin/roles-permissions.md), [POS](pos/roles-permissions.md)) |
| Building the Admin UI | [Admin README](admin/README.md) → [Admin pages](admin/pages/README.md) → [Admin functionality](admin/functionality.md) |
| Building the POS UI | [POS README](pos/README.md) → [POS screens](pos/pages/README.md) → [POS functionality](pos/functionality.md) |
| QA / test design | Page docs (validation messages, states) → workflows → [Screen coverage](screen-coverage.md) → open questions ([Admin](admin/open-questions.md), [POS](pos/open-questions.md)) |
| Product / business | Overviews → features ([Admin](admin/features.md), [POS](pos/features.md)) → open questions → [Integration gaps](admin-pos-integration.md#9-integration-gaps-and-contradictions) |

---

## Documentation map

### Cross-application
| Document | What it covers |
|---|---|
| [admin-pos-integration.md](admin-pos-integration.md) | Architecture, shared entities and ownership, Admin → POS and POS → Admin flows, sync strategy (confirmed vs proposed), authentication, event/API contracts, end-to-end flows, integration gaps |
| [screen-coverage.md](screen-coverage.md) | Audit of every screen and state in both designs, and where each is documented |

### Admin Panel — [admin/README.md](admin/README.md)
| Document | What it covers |
|---|---|
| [overview.md](admin/overview.md) | Purpose, users, responsibilities, product structure |
| [features.md](admin/features.md) | Every feature, grouped by sidebar area |
| [functionality.md](admin/functionality.md) | Components and interactions reference |
| [data-model.md](admin/data-model.md) | Entities, fields, enums, lifecycles, relationships |
| [workflows.md](admin/workflows.md) | Business workflows with diagrams |
| [user-flows.md](admin/user-flows.md) | Navigation per role |
| [roles-permissions.md](admin/roles-permissions.md) | Permission matrix (Owner / Manager / Cashier) |
| [integrations.md](admin/integrations.md) | External services and hardware |
| [open-questions.md](admin/open-questions.md) | Edge cases and open questions |
| [pages/README.md](admin/pages/README.md) | Index of the 13 sidebar pages plus the app shell and login |
| [diagrams/admin-diagrams.md](admin/diagrams/admin-diagrams.md) | Diagram collection |

### POS — [pos/README.md](pos/README.md)
| Document | What it covers |
|---|---|
| [overview.md](pos/overview.md) | Purpose, operators, daily operation |
| [features.md](pos/features.md) | Every feature, grouped by functional area |
| [functionality.md](pos/functionality.md) | Components, interactions and the POS functionality checklist |
| [data-model.md](pos/data-model.md) | Entities, fields, bill lifecycle |
| [workflows.md](pos/workflows.md) | Sale, payment, bill edit/refund/void, sign-in and other workflows |
| [user-flows.md](pos/user-flows.md) | Cashier and Manager flows |
| [roles-permissions.md](pos/roles-permissions.md) | Bill-edit approval rules and permissions |
| [integrations.md](pos/integrations.md) | Weighing scale, printers, UPI QR, WhatsApp |
| [open-questions.md](pos/open-questions.md) | Edge cases and open questions |
| [pages/README.md](pos/pages/README.md) | Index of POS screens and overlays |
| [diagrams/pos-diagrams.md](pos/diagrams/pos-diagrams.md) | Diagram collection |

---

## Sources of truth

| Design | File in this repository |
|---|---|
| Admin Panel v3 | [`ui-refrence/Admin v3.dc.html`](../../ui-refrence/Admin%20v3.dc.html) |
| POS v3 | [`ui-refrence/POS v3.dc.html`](../../ui-refrence/POS%20v3.dc.html) |
| Shared prototype data and logic loaded by both | [`ui-refrence/vp-store-v2.js`](../../ui-refrence/vp-store-v2.js) |

- These three files (exported from the claude.ai/design project "Project brief and deliverables") are the **only** sources used. Line references in the docs (e.g. *Admin L1276*, *POS L321*, *Store L349*) point into them.
- **Not used as evidence:** older design versions in `ui-refrence/` (Admin v1/v2, `Admin.dc.html`, POS v2, `POS.dc.html`, `vp-store.js`, App files), the demo-video files and screenshots in `ui-refrence/demo/` and `ui-refrence/shots/` (these show earlier versions, e.g. an Orders page, an Online Store page and a POS Credit mode that v3 does not have), and the earlier PRDs in [`research/`](../../research/).

---

## Conventions

- **Exact UI labels.** Labels, buttons, column headers, toasts and error messages are quoted exactly as they appear in the designs (e.g. "Udhaar", "Stock & wastage", "Cash + UPI", "Wrong PIN. Try again."). Where a technical term helps, it is added alongside, e.g. "Udhaar (customer credit)".
- **Evidence tags** on every important statement:

  | Tag | Meaning |
  |---|---|
  | **[Confirmed]** | Directly visible in, or established by, the design markup or logic |
  | **[Inferred]** | Strongly implied by the design but not explicit |
  | **[Proposed]** | A recommended technical approach that is not in the design |
  | **[Unknown]** | Cannot be established from the designs (also listed in open questions) |

- **Prototype mechanics vs product behaviour.** The designs are high-fidelity clickable prototypes that persist to browser `localStorage` and sync tabs via `BroadcastChannel`. They also hard-code demo values such as the date "17-11-2026", the actor "Anil Shah", the udhaar customer "Mr. Khan" and the rider "Suresh". The docs describe the intended behaviour and flag these mechanics as *prototype*, never as production architecture.
- **Placeholders.** Controls that exist in the design but only show a toast such as "Demo only" or "… : next build", or that save nothing, are labelled **Placeholder in v3**.
- **No invented implementation.** No API endpoints, database schemas, auth providers, payment gateways or third-party services are presented as existing. Recommendations are always tagged **[Proposed]**.
- **Canonical entity names** are shared by both apps: Product, Category, Counter Bill (`VP-C-2627-NNNNNN`), Bill Line, Bill Edit Log entry, Credit Note (`VP-R-2627-…`), Online Invoice (`VP-O-2627-…`), Udhaar Payment Receipt (`VP-P-2627-…`), Customer, Udhaar Ledger Entry, Wastage Entry, Employee (`EMP-NNN`), Staff Payment (`SAL-NNNNN`), Advance Request (`ADV-NNN`), Expense (`EXP-NNNN`), Expense Category / Budget, Cashier (`CSH-NNN`), Terminal (`POS-NN`), Store Settings, Activity Event, Daily Sales Summary.
- **Diagrams** are Mermaid (flowchart, sequenceDiagram, stateDiagram-v2, erDiagram) and render on GitHub, GitLab and most Markdown viewers.
- All links are relative.

---

## Documentation status

| Area | Status |
|---|---|
| Admin Panel v3: 13 sidebar pages, app shell, login, all drawers and modals | Complete. See [screen coverage](screen-coverage.md) |
| POS v3: all screens and overlays | Complete. See [screen coverage](screen-coverage.md) |
| Admin ↔ POS integration | Complete. Production sync, auth and API are **[Proposed]**, because the designs do not specify them |
| Open questions | Collected per app and for the integration. These need product decisions before build |

Design-level gaps that cannot be resolved from the designs (e.g. GST at the counter, the printer per counter, day boundaries, session expiry) are tracked as **[Unknown]** in the open-questions files, not filled with assumptions.
