# 14 — Database Architecture

> **Status:** Approved baseline for v1 · **Owner:** Database owner (tech lead) with schema owners per [§2](#2-schemas-ownership-and-roles) · **Consumers:** Admin Backend, POS Backend
>
> This is the single authoritative description of the PostgreSQL database: schemas, tables, columns, constraints, indexes, roles and grants, transactions, migrations and seeding. Backend specifications ([04](04_ADMIN_BACKEND_SPEC.md), [06](06_POS_BACKEND_SPEC.md)) describe *how their services use* these tables; they must not redefine them. A schema change starts as a change to this document in the same pull request as the migration ([08 §4](08_TEAM_COLLABORATION_GUIDELINES.md#4-change-protocols)).
>
> Tags: **[Confirmed]** field/rule exists in the product data models · **[Decision]** production design choice (see ADRs) · **[Open]** pending product decision (default implemented). Every table below is a production design; the product docs describe a prototype JSON store, so table shapes themselves are **[Decision]** unless a row says otherwise.

---

## Contents

1. [Conventions](#1-conventions)
2. [Schemas, ownership and roles](#2-schemas-ownership-and-roles)
3. [Entity-relationship overview](#3-entity-relationship-overview)
4. [Table definitions](#4-table-definitions)
5. [Triggers, functions and row-level security](#5-triggers-functions-and-row-level-security)
6. [Transactions and locking](#6-transactions-and-locking)
7. [Migrations](#7-migrations)
8. [Seeding](#8-seeding)
9. [Performance, configuration and backups](#9-performance-configuration-and-backups)
10. [Mapping from prototype fields](#10-mapping-from-prototype-fields)

---

## 1. Conventions

| Topic | Rule |
|---|---|
| Engine | PostgreSQL **17**, database `veggiepoint`, encoding UTF8, `timezone = 'UTC'` |
| Naming | `snake_case` everywhere; tables plural (`bills`), columns singular; FK columns `<entity>_id`; booleans `is_`/`has_` only when ambiguous (`locked`, `active` are fine) |
| Primary keys | `id bigint GENERATED ALWAYS AS IDENTITY` (exception: `catalog.products.id` is `integer` because the product id is user-visible "ID 1" [Confirmed]) |
| Public codes | Human-readable document codes (`VP-C-2627-000213`, `CSH-001`, `EMP-007`) are separate `text` columns with `UNIQUE`. APIs identify these entities by their code; internal joins use `id`. |
| Money | `bigint` **paise**, column suffix `_paise`. CHECK constraints for sign. Never `numeric`/`float` for money (ADR-005). |
| Quantity | `bigint` **milli-units**, suffix `_milli` (1.250 kg = 1250; 2 pkt = 2000). |
| Percent | `integer` whole percent where the product uses whole percent (`margin_pct`) [Confirmed: margins are whole numbers]. |
| Time | `timestamptz` for instants (suffix `_at`); `date` for business dates (suffix `_on` or `business_date`). Business date computed in `Asia/Kolkata` (02 §9 F9). |
| Enums | `text` + `CHECK (col IN (...))` rather than PG `ENUM` types — adding a value is a simple, transactional constraint swap. Allowed values listed per column below. |
| Audit columns | `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()` (maintained by trigger `platform.touch_updated_at()`), `created_by_*` where an actor exists. |
| Soft delete | Only where the product allows deletion of a business record (expenses). Column `deleted_at`; queries filter `deleted_at IS NULL`. Financial records in `sales` are never deleted. |
| Constraint names | Explicit and stable because error mapping depends on them: `<table>_<column>_key` (unique), `<table>_<purpose>_uidx` (partial unique index), `<table>_<rule>_chk` (check), `<table>_pkey`. Names the Admin BE maps today: `employees_mobile_key`, `cashiers_active_name_uidx`, `terminals_name_lower_uidx`, `terminals_assigned_cashier_uidx`, `day_closes_business_date_key`, `admin_users_mobile_key`, `admin_users_one_owner_uidx`, `pay_periods_pkey`, `products_price_lte_mrp_chk`, `customers_udhaar_due_nonneg_chk`, `expenses_due_required_chk`, `store_settings_gstin_required_chk`. |
| Mobile numbers | Stored normalised as 10 digits (`'9844455667'`), CHECK `^[6-9][0-9]{9}$`; formatted `+91 98444 55667` by frontends. Fixes [Confirmed] admin B18 (search by raw digits failed). |

---

## 2. Schemas, ownership and roles

### 2.1 Schemas

| Schema | Owning team (writes migrations) | Purpose |
|---|---|---|
| `platform` | Admin Backend | Settings, number series, event outbox, back-office users/sessions, audit log, file metadata, Admin idempotency keys |
| `catalog` | Admin Backend | Categories, products, price history |
| `inventory` | Admin Backend | Stock levels, movements, wastage, counts |
| `staff` | Admin Backend | Employees, payroll, advances, cashiers, terminals, pairing codes |
| `finance` | Admin Backend | Expenses, categories, budgets, day closes, udhaar receipts |
| `customers` | Admin Backend (shared-write, see grants) | Customers, udhaar ledger |
| `sales` | **POS Backend** | Bills and everything about them, terminal devices and sessions, POS idempotency keys |

### 2.2 Database roles

| Role | Login | Used by | Privileges |
|---|---|---|---|
| `vp_owner` | no | owns all objects | — |
| `vp_migrator` | yes | migration runner (CI/deploy only) | member of `vp_owner`; DDL |
| `vp_admin_app` | yes | Admin Backend | grants in §2.3 |
| `vp_pos_app` | yes | POS Backend | grants in §2.3 |
| `vp_readonly` | yes | humans for support queries | `SELECT` on all schemas except `platform.admin_sessions`, `sales.terminal_sessions`, `sales.terminal_devices`, `sales.pin_failures` |

Each app role has `statement_timeout = '10s'`, `idle_in_transaction_session_timeout = '30s'`, `lock_timeout = '3s'` set with `ALTER ROLE … SET`.

### 2.3 Grant matrix

`S` select · `I` insert · `U` update (column list in brackets = column-level grant) · `D` delete · — none. Default is **no access**; grants are created in migration `000_roles_and_grants` and kept current in each schema migration.

| Table | `vp_admin_app` | `vp_pos_app` |
|---|---|---|
| `platform.store_settings` | S U | S |
| `platform.number_series` | S I U | S I U(`next_value`) — rows `VP-C`, `VP-R` only (RLS §5.3); INSERT so the first sale of a new FY can create its row |
| `platform.app_events` | S I D (D for 30-day retention job) | S I |
| `platform.admin_users` | S I U | — |
| `platform.admin_sessions` | S I U D (D for cleanup of expired/revoked rows) | — |
| `platform.audit_log` | S I | I |
| `platform.files` | S I U D (D for orphan-upload cleanup) | — |
| `platform.idempotency_keys` | S I U D | — |
| `platform.applied_migrations` (view) | S | — |
| `catalog.*` | S I U | S |
| `inventory.stock_levels` | S I U | S U(`on_hand_milli`, `mismatch`, `mismatch_since`, `updated_at`) |
| `inventory.stock_movements` | S I | S I — types `sale`, `bill_edit` only (RLS §5.3) |
| `inventory.wastage_entries`, `inventory.stock_counts` | S I | — |
| `staff.employees`, `staff.staff_payments`, `staff.advances`, `staff.pay_periods` | S I U | — |
| `staff.cashiers` | S I U | S |
| `staff.terminals` | S I U | S |
| `staff.terminal_pairing_codes` | S I U | S U(`consumed_at`, `consumed_by_device_id`) |
| `finance.*` | S I U | — |
| `customers.customers` | S I U | S I U(`name`, `name_is_placeholder`, `visits`, `last_seen_at`, `updated_at`) |
| `customers.udhaar_ledger` | S I | S (I only if [Open] OD-07 enables counter credit — then also `U(udhaar_due_paise)` on `customers.customers`) |
| `sales.*` | S (except `sales.pin_failures`: none) | S I U D (D only on `sales.idempotency_keys`) |

---

## 3. Entity-relationship overview

```mermaid
erDiagram
    CATEGORIES ||--o{ PRODUCTS : groups
    PRODUCTS ||--|| STOCK_LEVELS : "has"
    PRODUCTS ||--o{ STOCK_MOVEMENTS : "moves"
    PRODUCTS ||--o{ PRICE_HISTORY : "priced"
    PRODUCTS ||--o{ WASTAGE_ENTRIES : "wasted"
    EMPLOYEES ||--o{ STAFF_PAYMENTS : "paid"
    EMPLOYEES ||--o{ ADVANCES : "receives"
    ADVANCES |o--o| STAFF_PAYMENTS : "paid as"
    EMPLOYEES |o--o| CASHIERS : "POS login"
    EMPLOYEES |o--o| ADMIN_USERS : "back-office login"
    TERMINALS ||--o{ TERMINAL_DEVICES : "paired"
    TERMINALS ||--o{ TERMINAL_SESSIONS : "signed in on"
    CASHIERS ||--o{ TERMINAL_SESSIONS : "signs in"
    TERMINALS ||--o{ BILLS : "rings up"
    CASHIERS ||--o{ BILLS : "bills"
    CUSTOMERS |o--o{ BILLS : "mobile on bill"
    BILLS ||--|{ BILL_LINES : contains
    PRODUCTS ||--o{ BILL_LINES : "sold as"
    BILLS ||--|{ BILL_PAYMENTS : "paid by"
    BILLS ||--o{ BILL_EDITS : "revised by"
    BILL_EDITS ||--o{ BILL_EDIT_LINES : "changes"
    BILL_EDITS |o--o| CREDIT_NOTES : issues
    CUSTOMERS ||--o{ UDHAAR_LEDGER : "owes/pays"
    CUSTOMERS ||--o{ UDHAAR_RECEIPTS : "pays"
    EXPENSE_CATEGORIES ||--o{ EXPENSES : classifies
    EXPENSE_CATEGORIES ||--o| EXPENSE_BUDGETS : "budget"
```

---

## 4. Table definitions

Column notation: `name type NULL? DEFAULT — rule`. "NN" = `NOT NULL`. Every table also has `created_at`/`updated_at` per §1 unless stated "append-only" (then only `created_at`).

### 4.1 `platform`

#### `platform.store_settings` (singleton)
| Column | Type | Rule |
|---|---|---|
| `id` | smallint PK | CHECK `id = 1` |
| `shop_name` | text NN | default `'Veggie Point'` [Confirmed literal] |
| `shop_phone`, `shop_address` | text NN | [Confirmed] shown in Settings/receipt; editing UI [Open] OD-16 |
| `gst_mode` | text NN default `'none'` | `none` \| `regular` [Confirmed] |
| `gstin` | text NULL | required when `gst_mode = 'regular'` (CHECK) |
| `upi_id` | text NN | [Confirmed] `veggiepoint@okaxis` sample |
| `edit_limit_paise` | bigint NN default `50000` | ≥ 0 [Confirmed ₹500] |
| `owner_approval_pin_hash` | text NN | Argon2id of owner approval PIN (prototype `mgrPin`) |
| `owner_approver_name` | text NN default `'Owner'` | display name POS stores as approver snapshot, e.g. "Anil Shah (owner)" [Confirmed display]; maintained by Admin BE whenever the owner's name changes (POS cannot read `admin_users`) |
| `updated_by_user_id` | bigint NULL FK `admin_users` | |

#### `platform.number_series`
| Column | Type | Rule |
|---|---|---|
| `series_key` | text | `VP-C`, `VP-R`, `VP-P`, `EMP`, `SAL`, `ADV`, `EXP`, `CSH`, `POS` |
| `fy_code` | text NN default `''` | `'2627'` for FY series (`VP-*`); `''` for the others |
| `next_value` | bigint NN | ≥ 1 |
| `pad` | smallint NN | 6 for `VP-*`, 3 EMP/ADV/CSH, 5 SAL, 4 EXP, 2 POS [Confirmed formats] |
| `owner_app` | text NN | `admin` \| `pos` — `VP-C`, `VP-R` are `pos` |
| PK | (`series_key`, `fy_code`) | |

Allocation: `SELECT next_value … FOR UPDATE` then `UPDATE … SET next_value = next_value + 1` **inside the business transaction** → gapless, never duplicated (§6). A missing FY row is created on first use by the series' owning app with `INSERT … ON CONFLICT DO NOTHING` (both app roles hold INSERT, restricted by RLS to their own series). The required seed also creates rows for the current and next FY as a safety net. CHECK `number_series_owner_app_chk`: `owner_app = 'pos'` exactly for `VP-C` and `VP-R`, so neither app can create a row for the other's series.

#### `platform.app_events` (append-only outbox)
| Column | Type | Rule |
|---|---|---|
| `seq` | bigint PK identity | SSE `id` |
| `type` | text NN | event catalogue, 02 §5.2 |
| `source_app` | text NN | `admin` \| `pos` |
| `entity_type`, `entity_id` | text NN | e.g. `bill`, `VP-C-2627-000213` |
| `actor_type` | text NULL | `admin_user` \| `cashier` \| `system` |
| `actor_id` | bigint NULL | |
| `terminal_id` | bigint NULL | for POS-originated events |
| `activity_type` | text NULL | `price`, `stock`, `sale`, `edit`, `pos`, `staff`, `expense` — non-null rows appear in the bell/activity feed |
| `text` | text NULL | human sentence for the feed (e.g. "Ramesh signed in on Counter 1") |
| `payload` | jsonb NN default `'{}'` | schema per type in `@vp/api-core/events` |
| `created_at` | timestamptz NN | |
Indexes: `(created_at)`, `(activity_type, seq DESC) WHERE activity_type IS NOT NULL`. Retention: a daily job (Admin BE) deletes rows older than 30 days; nothing older is shown anywhere in v1 (SSE replay beyond 30 days returns `resync.required`).

#### `platform.admin_users`
| Column | Type | Rule |
|---|---|---|
| `id` | bigint PK | |
| `mobile` | text NN UNIQUE | 10 digits |
| `name` | text NN | |
| `role` | text NN | `owner` \| `manager`; partial unique index: at most one active `owner` |
| `employee_id` | bigint NULL UNIQUE FK `staff.employees` | links Manager to staff record ([Confirmed] Sunita is both) |
| `pin_hash` | text NN | Argon2id |
| `active` | boolean NN default true | |
| `failed_attempts` | smallint NN default 0 | |
| `last_failed_at` | timestamptz NULL | for the "5 failures in 15 min" lockout window |
| `locked_until` | timestamptz NULL | |

#### `platform.admin_sessions`
`id` PK · `user_id` FK NN · `token_hash` bytea NN UNIQUE (HMAC-SHA256 of the cookie token keyed with `SESSION_PEPPER`) · `last_seen_at` timestamptz NN · `expires_at` timestamptz NN · `revoked_at` timestamptz NULL · `ip` inet · `user_agent` text. Index `(user_id) WHERE revoked_at IS NULL`.

#### `platform.audit_log` (append-only)
`id` PK · `actor_type` NN (`admin_user` \| `cashier` \| `system`) · `actor_id` · `action` text NN (e.g. `cashier.reset_pin`, `terminal.lock`, `settings.update`, `bill.reprint`) · `entity_type`, `entity_id` text NN · `before`, `after` jsonb (never PIN hashes) · `request_id` uuid · `created_at`. Index `(entity_type, entity_id, created_at DESC)`. Fills the [Unknown] "who changed prices/stock/payroll" gap.

#### `platform.files`
`id` uuid PK default `gen_random_uuid()` · `storage_key` text NN UNIQUE (relative path under the files volume) · `mime_type` text NN CHECK in (`image/jpeg`, `image/png`, `image/webp`) · `size_bytes` int NN ≤ 5 MB · `sha256` bytea NN · `created_by_user_id` FK NN.

#### `platform.applied_migrations` (view)
`name` text: the migrations this database has, read from Kysely's bookkeeping table in `public`, which no app role may use. The Admin Backend checks it before it starts (04 §G).

#### `platform.idempotency_keys` (Admin) and `sales.idempotency_keys` (POS) — same shape
`key` text · `scope` text (route id, e.g. `POST /customers/:code/payments`) · `actor_id` bigint · `request_hash` bytea NN · `status_code` smallint · `response_body` jsonb · `created_at`. PK (`scope`, `actor_id`, `key`). Rows older than 48 h deleted daily.

### 4.2 `catalog`

#### `catalog.categories`
`id` smallint PK · `name` text NN UNIQUE · `icon` text NN · `sort_order` smallint NN. Seeded with the 7 confirmed categories: Vegetables, Leafy, Fruits, Dairy, Staples, Oil & Ghee, Snacks. No management UI in v1 ([Confirmed] none; [Open] OD-17).

#### `catalog.products`
| Column | Type | Rule / source |
|---|---|---|
| `id` | integer PK identity | "ID 1" [Confirmed] |
| `name` | text NN | "Add a name." [Confirmed] |
| `name_hi` | text NN default `''` | Hinglish/Latin local name, searched [Confirmed `hi`] |
| `name_dev` | text NN default `''` | Devanagari, shown on POS tile [Confirmed `dev`] |
| `category_id` | smallint NN FK | |
| `unit` | text NN | `kg`, `g`, `piece`, `bunch`, `dozen`, `packet` [Confirmed]; `g` = priced and stocked per kg |
| `price_paise` | bigint NN | ≥ 100 (₹1 minimum [Confirmed E2]); ≤ `mrp_paise` when MRP set |
| `cost_paise` | bigint NN | > 0 |
| `margin_pct` | integer NN | ≥ 0 |
| `mrp_paise` | bigint NULL | CHECK `price_paise <= mrp_paise` when not null |
| `track_stock` | boolean NN default true | |
| `available` | boolean NN default true | only meaningful when `track_stock = false` ("OUT") [Confirmed] |
| `favourite` | boolean NN default false | POS "Favourites" tab [Confirmed]; Admin control [Open] OD-18 |
| `icon` | text NULL | category icon fallback |
| `price_changed_at` | timestamptz NULL | prototype `priceAt` — POS tile flash (< 2.5 s) [Confirmed] |
| `archived_at` | timestamptz NULL | product create/archive flow [Open] OD-19 |
| `created_by_user_id`, `updated_by_user_id` | bigint FK | |
Indexes: `(category_id) WHERE archived_at IS NULL`; trigram index on `lower(name || ' ' || name_hi)` (`pg_trgm`) for search. The `pg_trgm` extension is installed in schema `public` (no app role can use `public`; the index references the operator class by OID, so app queries still use it).

Not created in v1: `onPrice`, `onMargin`, `online`, `buffer` (online store out of scope — ADR-001).

#### `catalog.price_history` (append-only)
`id` PK · `product_id` FK NN · `business_date` date NN · `cost_paise`, `price_paise` bigint NN · `margin_pct` int NN · `source` text NN (`daily_cost`, `margin_update`, `product_edit`, `seed`) · `changed_by_user_id` FK · `created_at`. Index `(product_id, created_at DESC)`, `(business_date, source)`.
Uses: yesterday's price/cost (prototype `yday`/`ycost`), "updated today" counts **per business date** (a product counts as updated today when `price_changed_at` falls on today's business date **or** it has a `daily_cost` row today; `price_changed_at` is set only when the price actually changes) (fixes [Confirmed] admin A4 never-resetting `priceAt` — [Open] OD-24 confirms per-day intent), and the POS price-capture tolerance (02 §9 F5).

### 4.3 `inventory`

#### `inventory.stock_levels`
`product_id` integer PK FK · `on_hand_milli` bigint NN default 0 (may be negative [Confirmed]) · `mismatch` boolean NN default false · `mismatch_since` timestamptz NULL · `updated_at`. One row per product (created with the product).

#### `inventory.stock_movements` (append-only)
| Column | Type | Rule |
|---|---|---|
| `id` | bigint PK | |
| `product_id` | integer NN FK | |
| `type` | text NN | `receive`, `wastage`, `count_correction`, `sale`, `bill_edit` |
| `delta_milli` | bigint NN | ≠ 0; `sale` < 0; `receive` > 0; `wastage` < 0 |
| `ref_type`, `ref_id` | text NULL | e.g. `bill` / `VP-C-2627-000213`, `wastage` / id |
| `actor_type` | text NN | `admin_user` \| `cashier` |
| `actor_id` | bigint NN | |
| `note` | text NULL | |
| `created_at` | timestamptz NN | |
Index `(product_id, created_at DESC)`, `(ref_type, ref_id)`. Provides the future "Stock movement" report data [Confirmed proposed in product docs].

#### `inventory.wastage_entries`
`id` PK · `product_id` FK NN · `qty_milli` bigint NN > 0 (fixes negative-quantity gap [Confirmed] B19) · `reason` text NN (`Spoiled`, `Damaged`, `Free sample`, `Count correction`, `Self use` [Confirmed]) · `cost_paise` bigint NN (= qty × product cost at the time) · `movement_id` FK NULL UNIQUE (v1 default: a movement is written for every product — AB-OQ-4; NULL is reserved for untracked products if that question is answered "no") · `business_date` date NN · `created_by_user_id` FK NN. Index `(business_date)`.

#### `inventory.stock_counts`
`id` PK · `product_id` FK NN · `counted_milli` bigint NN ≥ 0 · `previous_milli` bigint NN · `movement_id` FK NULL (null when no difference) · `cleared_mismatch` boolean NN · `created_by_user_id` FK NN.

### 4.4 `staff`

#### `staff.employees`
| Column | Type | Rule / source |
|---|---|---|
| `id` | bigint PK | |
| `code` | text NN UNIQUE | `EMP-NNN` |
| `name` | text NN | "Enter the full name." |
| `designation` | text NN | add-form chips "Cashier", "Store manager", "Delivery rider", "Packer & helper", "Cleaner"; free text on edit [Confirmed] |
| `joined_on` | date NN | |
| `monthly_salary_paise` | bigint NN | > 0 |
| `mobile` | text NN UNIQUE | 10 digits (validated on add **and** edit — fixes [Confirmed] B10) |
| `email`, `address`, `emergency_contact`, `shift_text`, `weekly_off` | text NN default `''` / confirmed defaults (`'9 AM – 6 PM'`, `'Sunday'`) | |
| `id_proof_masked`, `salary_account_masked` | text NN default `'Not added'` | stored masked only ("HDFC •••• 2207"); full numbers are never stored |
| `pays_cash_only` | boolean NN default false | derived from the salary-account text "Cash only" (prototype); makes Cash the default pay mode |
| `status` | text NN default `'active'` | `active` \| `inactive` |
| `advance_emi_paise` | bigint NN default 0 | monthly recovery; CHECK ≥ 0; service enforces ≤ advance balance [Confirmed] |
| `leaves_this_month` | smallint NN default 0 | displayed only [Confirmed] |

Advance balance is **derived**: Σ `staff_payments.amount` where kind `advance` − Σ where kind `recovery`. A view `staff.employee_balances` exposes it.

#### `staff.pay_periods`
`month` date PK (first day of month) · `due_on` date NN · `closed_at` timestamptz NULL. Replaces the `PAY_MONTH` constant; current pay month = latest open period ([Open] OD-25 rollover rule; default: owner opens the next period from Employees & salary).

#### `staff.staff_payments` (append-only)
`id` PK · `code` text NN UNIQUE (`SAL-NNNNN`) · `employee_id` FK NN · `kind` text NN (`salary`, `advance`, `recovery`, `bonus`) · `pay_month` date NN FK `pay_periods` (advance and bonus payments use the current open period — AB-OQ-1) · `amount_paise` bigint NN > 0 · `paid_on` date NN · `mode` text NN (`cash`, `upi`, `bank`, `deducted`; `deducted` iff kind `recovery`) · `reference`, `note` text NN default `''` · `advance_id` bigint NULL FK · `created_by_user_id` FK NN. Indexes `(employee_id, pay_month)`, `(pay_month)`.

#### `staff.advances`
`id` PK · `code` text NN UNIQUE (`ADV-NNN`) · `employee_id` FK NN · `amount_paise` bigint NN > 0 · `reason` text NN · `recovery_months` smallint NN CHECK in (1,2,3,4,6) · `status` text NN (`requested`, `paid`, `rejected`; v1 creates `paid` only [Confirmed]) · `requested_on` date NN · `decided_on` date NULL · `decided_by_user_id` FK NULL · `staff_payment_id` FK NULL UNIQUE.

#### `staff.cashiers`
| Column | Type | Rule / source |
|---|---|---|
| `id` | bigint PK | |
| `code` | text NN UNIQUE | `CSH-NNN` |
| `name` | text NN | unique among active (partial unique index on `lower(name) WHERE active`) [Confirmed message] |
| `short_name` | text NN | first word of name [Confirmed] |
| `employee_id` | bigint NULL UNIQUE FK | linked employee must be active (service rule) |
| `role` | text NN | `cashier` \| `manager` |
| `pin_hash` | text NN | Argon2id; uniqueness vs other active cashiers and owner PIN enforced by service (02 §6.4) |
| `credential_version` | integer NN default 1 | +1 on Reset PIN |
| `active` | boolean NN default true | |
| `mobile` | text NULL | |
| `created_by_user_id` | FK | |

#### `staff.terminals`
| Column | Type | Rule / source |
|---|---|---|
| `id` | bigint PK | |
| `code` | text NN UNIQUE | `POS-NN` |
| `name` | text NN | unique index on `lower(name)` ("A counter with this name already exists.") |
| `location` | text NN default `'Not set'` | |
| `device_label` | text NN default `'Not paired yet'` | Admin-maintained free text as in the design ("e.g. Android tablet · 58 mm printer") [Confirmed]. Paired/online state is **not** stored here — Admin reads it from `sales.terminal_live_status` (`device_last_seen_at`, `is_online`); POS cannot write `staff.terminals` |
| `printer_width_mm` | smallint NN default 80 | CHECK in (58, 80) — [Open] OD-12 |
| `locked` | boolean NN default false | |
| `assigned_cashier_id` | bigint NULL FK `cashiers` | partial unique: a cashier assigned to at most one terminal |
| `session_epoch` | integer NN default 0 | +1 on Admin "Sign out" |
| `device_epoch` | integer NN default 0 | +1 on Admin "Unpair device" |

#### `staff.terminal_pairing_codes`
`id` PK · `terminal_id` FK NN · `code_hash` bytea NN · `expires_at` timestamptz NN (created + 15 min) · `created_by_user_id` FK NN · `consumed_at` timestamptz NULL · `consumed_by_device_id` bigint NULL. Partial unique: one unconsumed, unexpired code per terminal (enforced by service; index `(terminal_id) WHERE consumed_at IS NULL`). The FK `consumed_by_device_id → sales.terminal_devices` is added by the POS migration that creates `sales.terminal_devices` (the Admin `staff` migration runs first).

### 4.5 `finance`

#### `finance.expense_categories`
`id` smallint PK · `name` text NN UNIQUE · `group_name` text NN · `color` text NN · `is_payroll` boolean NN (Salaries & wages, Staff advances — not selectable in the form) · `is_recoverable` boolean NN (Staff advances) · `sort_order`. Seeded with the 10 confirmed categories and groups (admin/data-model.md "Expense Category").

#### `finance.expense_budgets`
`category_id` smallint PK FK · `monthly_budget_paise` bigint NN ≥ 0 (0 = no budget) · `updated_by_user_id`. One figure for every month [Confirmed].

#### `finance.expenses`
| Column | Type | Rule / source |
|---|---|---|
| `id` | bigint PK | |
| `code` | text NN UNIQUE | `EXP-NNNN` |
| `expense_date` | date NN | "Pick the date." |
| `category_id` | smallint NN FK | must not be a payroll category (service) |
| `payee` | text NN | trimmed, non-empty |
| `amount_paise` | bigint NN | > 0 |
| `mode` | text NN | `cash`, `upi`, `bank`, `card` |
| `reference`, `note` | text NN default `''` | |
| `status` | text NN | `paid` \| `unpaid` ("Overdue" is computed [Confirmed]) |
| `due_on` | date NULL | required when `unpaid` (CHECK); ≥ `expense_date` ([Decision], fixes gap A22) |
| `paid_on` | date NULL | set by "Mark paid" |
| `photo_file_id` | uuid NULL FK `platform.files` | replaces data-URL photo |
| `entered_by_user_id` | bigint NN FK | replaces hard-coded "Anil Shah"/"Sunita Rao" |
| `deleted_at`, `deleted_by_user_id` | NULL | owner delete = soft delete + audit |
Indexes: `(expense_date) WHERE deleted_at IS NULL`; `(paid_on) WHERE status = 'paid' AND deleted_at IS NULL`; `(status, due_on) WHERE status = 'unpaid' AND deleted_at IS NULL`; duplicate-check index `(lower(payee), amount_paise, expense_date) WHERE deleted_at IS NULL` (non-unique). The product shows the duplicate message as a blocking validation [Confirmed]; the API blocks with `POSSIBLE_DUPLICATE_EXPENSE` unless the client resends with `confirmDuplicate: true` [Decision — AB-OQ-27].

Payroll rows in the expense book are a **view** `finance.expense_book` = expenses ∪ staff payments (kinds salary, bonus, advance) mapped per [Confirmed] rules — never stored twice.

#### `finance.day_closes`
| Column | Type | Rule |
|---|---|---|
| `id` | bigint PK | |
| `business_date` | date NN | UNIQUE per shop ([Open] OD-26 per-counter close; default per shop) |
| `opening_float_paise` | bigint NN | [Open] OD-26 where it is set; default entered at close |
| `expected_cash_paise` | bigint NN | computed by service: opening float + cash sales + cash collects + udhaar cash receipts − cash refunds |
| `counted_cash_paise` | bigint NN | |
| `denominations` | jsonb NN | `{"500": 12, "200": 4, …}` |
| `difference_paise` | bigint NN | counted − expected |
| `difference_reason` | text NULL | required when difference ≠ 0: "Wrong change given", "Petty expense", "Counting error", "Other" [Confirmed] |
| `upi_total_paise` | bigint NN | snapshot |
| `status` | text NN | `closed` \| `reopened` |
| `approved_by_user_id`, `approved_at` | NN | |
| `reopened_by_user_id`, `reopened_at`, `reopen_reason` | NULL | owner only |

#### `finance.udhaar_receipts`
`id` PK · `code` text NN UNIQUE (`VP-P-{FY}-NNNNNN`) · `customer_id` FK NN · `amount_paise` bigint NN > 0 and ≤ due at time of receipt ([Confirmed] cap E6; fixes negative-amount gap G12) · `mode` text NN default `'cash'` ([Confirmed] always cash) · `business_date` date NN · `received_by_user_id` FK NN · `ledger_entry_id` FK NN UNIQUE. Index `(business_date)`.

### 4.6 `customers`

#### `customers.customers`
| Column | Type | Rule / source |
|---|---|---|
| `id` | bigint PK | |
| `mobile` | text NN UNIQUE | 10 digits starting 6–9 [Confirmed POS rule] |
| `name` | text NN | `'Customer'` placeholder when not given [Confirmed] |
| `name_is_placeholder` | boolean NN default true | POS may replace a placeholder name, never a real one [Confirmed] |
| `pincode` | text NN default `''` | |
| `tags` | text[] NN default `'{Counter}'` | `Counter`, `Udhaar`, `Weekly`, `Online` [Confirmed] |
| `visits` | integer NN default 1 | +1 per counter sale for this mobile [Confirmed] |
| `last_seen_at` | timestamptz NN | |
| `udhaar_due_paise` | bigint NN default 0 | projection of Σ ledger; maintained in the same transaction as each ledger insert; CHECK ≥ 0 |
| `udhaar_limit_paise` | bigint NULL | displayed; enforcement [Open] OD-07 |
Lifetime spend is **computed** from bills (not stored) — [Open] OD-27 (G9) on whether counter bills count; default yes.

#### `customers.udhaar_ledger` (append-only)
`id` PK · `customer_id` FK NN · `entry_type` text NN (`opening_balance`, `credit_bill`, `bill_edit`, `payment`) · `amount_paise` bigint NN ≠ 0 (+ increases due, − reduces) · `bill_id` bigint NULL FK `sales.bills` · `receipt_id` bigint NULL · `description` text NN (confirmed sentences e.g. "Payment received VP-P-2627-000019") · `business_date` date NN · `actor_type`, `actor_id` · `created_at`. Index `(customer_id, created_at)`. The FK `bill_id → sales.bills` is added by the POS migration that creates `sales.bills` (the Admin `customers` migration runs first).

### 4.7 `sales` (owned by POS Backend)

#### `sales.terminal_devices`
`id` PK · `terminal_id` bigint NN FK `staff.terminals` · `token_hash` bytea NN UNIQUE · `device_epoch_at_pairing` int NN · `user_agent` text NN · `paired_at` timestamptz NN · `last_seen_at` timestamptz NN (heartbeat every 20 s) · `offline_since` timestamptz NULL (set once by the sweeper when heartbeats stop, cleared on the next heartbeat — so `terminal.heartbeat_lost`/`terminal.heartbeat_restored` fire exactly once per outage) · `app_version` text NULL · `revoked_at` timestamptz NULL. A device is valid iff `revoked_at IS NULL AND device_epoch_at_pairing = terminals.device_epoch`. Pairing revokes the terminal's earlier devices (one device per terminal — PB-OQ-1). "Offline" in Admin Live terminals = no valid device with `last_seen_at` within 60 s.

#### `sales.pin_failures` (append-only)
`id` bigint PK · `kind` text NN CHECK in (`sign_in`, `approval`) · `terminal_id` bigint NN FK · `cashier_id` bigint NULL FK · `device_id` bigint NN FK `terminal_devices` · `created_at` timestamptz NN. Index `(kind, terminal_id, cashier_id, created_at DESC)`. Durable counter for the PIN lockouts in [02 §6.2](02_SYSTEM_ARCHITECTURE.md#62-pos-terminals-and-cashiers-decision--adr-006) (POS cannot write `staff.cashiers`). Rows older than 24 h deleted daily.

#### `sales.terminal_sessions`
| Column | Type | Rule |
|---|---|---|
| `id` | bigint PK | |
| `terminal_id` | bigint NN FK | |
| `cashier_id` | bigint NN FK `staff.cashiers` | |
| `device_id` | bigint NN FK `terminal_devices` | |
| `token_hash` | bytea NN UNIQUE | cookie `vp_pos_sid` |
| `session_epoch_at_start` | int NN | copied from terminal |
| `credential_version_at_start` | int NN | copied from cashier |
| `started_at`, `last_seen_at` | timestamptz NN | |
| `ended_at` | timestamptz NULL | |
| `ended_reason` | text NULL | `signed_out`, `taken_over`, `signed_in_elsewhere`, `terminal_locked`, `admin_signed_out`, `cashier_disabled`, `reassigned`, `device_revoked`, `pin_reset` |
Partial unique indexes: `(terminal_id) WHERE ended_at IS NULL`; `(cashier_id) WHERE ended_at IS NULL` — the database itself enforces "one cashier, one counter" and "one cashier per counter" [Confirmed].

#### `sales.bills`
| Column | Type | Rule / source |
|---|---|---|
| `id` | bigint PK | |
| `bill_no` | text NN UNIQUE | `VP-C-{FY}-NNNNNN` |
| `txn` | text NN UNIQUE | client idempotency key `{terminal}-{base36 time}-{random}` [Confirmed] |
| `terminal_id` | bigint NN FK | |
| `cashier_id` | bigint NN FK | |
| `session_id` | bigint NN FK `terminal_sessions` | |
| `customer_id` | bigint NULL FK `customers.customers` | [Decision] link by id plus snapshot |
| `customer_name_snapshot` | text NN default `'Walk-in'` | prototype `cust` |
| `customer_mobile` | text NULL | 10 digits; mandatory at sale in v3 [Confirmed A9] — NULL allowed only for future flows |
| `rev` | integer NN default 1 | |
| `status` | text NN default `'completed'` | `completed`, `edited`, `voided` |
| `subtotal_paise` | bigint NN ≥ 0 | current revision |
| `round_off_paise` | bigint NN | |
| `total_paise` | bigint NN ≥ 0 | |
| `business_date` | date NN | of the sale (edits keep the bill's date; edit money movements carry their own date in `bill_payments`) |
| `delivery` | text NN default `'print'` | `print` in v1; `print_whatsapp`, `whatsapp` reserved (WhatsApp excluded) |
| `edited_at` | timestamptz NULL | |
Indexes: `(business_date, terminal_id)`, `(business_date, cashier_id)`, `(customer_mobile)`, `(created_at DESC)`, `(cashier_id, created_at DESC, id DESC)`, `(terminal_id, created_at DESC, id DESC)` (Bill history scopes, keyset pagination), `(customer_id)` (Admin customer drawer). Later, if search slows: `pg_trgm` GIN on `bill_no`, `customer_name_snapshot`.
In-place updates allowed after creation: `rev`, `status`, `subtotal_paise`, `round_off_paise`, `total_paise`, `edited_at`, `updated_at`; and `customer_id`, `customer_mobile`, `customer_name_snapshot` **once**, only while `customer_mobile IS NULL`.

#### `sales.bill_lines` (versioned, append-only)
| Column | Type | Rule |
|---|---|---|
| `id` | bigint PK | |
| `bill_id` | bigint NN FK | |
| `line_no` | smallint NN | display order |
| `product_id` | integer NN FK | |
| `product_name_snapshot` | text NN | name at sale time |
| `product_name_hi_snapshot` | text NULL | Hinglish name at sale time ("Tomato (Tamatar)" on cart, history and receipt) |
| `unit_snapshot` | text NN | |
| `unit_price_paise` | bigint NN > 0 | captured price [Confirmed] |
| `qty_milli` | bigint NN > 0 | |
| `amount_paise` | bigint NN | `roundHalfUp(price × qty / 1000)` — stored (fixes [Confirmed] B1 recompute drift) |
| `entry_mode` | text NN | `scale`, `typed_weight`, `typed_amount`, `count` |
| `valid_from_rev` | int NN | revision this line version appeared in |
| `valid_to_rev` | int NULL | NULL = current; set when an edit replaces/removes it |
Index `(bill_id) WHERE valid_to_rev IS NULL`; UNIQUE `(bill_id, line_no) WHERE valid_to_rev IS NULL` (edit line identity). Lines of revision *r* = rows with `valid_from_rev ≤ r AND (valid_to_rev IS NULL OR valid_to_rev > r)` — gives the prototype's `prevLines` without copying JSON.

#### `sales.bill_payments` (append-only)
`id` PK · `bill_id` FK NN · `rev` int NN · `direction` text NN (`sale`, `refund`, `collect`) · `mode` text NN (`cash`, `upi`, `credit`) · `amount_paise` bigint NN > 0 · `tendered_paise` bigint NULL (cash sale only) · `change_paise` bigint NULL · `business_date` date NN · `created_at`. Net per mode (prototype `pays`) = Σ sale + collect − refund. Indexes `(business_date, mode)`, `(bill_id)`. (`bill_edits` also gets indexes on `(bill_id)` and `(created_at)` — Admin "Bill edits today".)

#### `sales.bill_edits` (append-only)
| Column | Type | Rule |
|---|---|---|
| `id` | bigint PK | |
| `bill_id` | bigint NN FK | |
| `from_rev`, `to_rev` | int NN | `to_rev = from_rev + 1` |
| `edited_by_cashier_id` | bigint NN FK | |
| `terminal_id` | bigint NN FK | |
| `approval_reason` | text NULL | `billed_by_other`, `void`, `refund_above_limit` |
| `approved_by_cashier_id` | bigint NULL FK | |
| `approved_by_owner` | boolean NN default false | |
| `approver_name_snapshot` | text NULL | "Sunita Rao" / "Anil Shah (owner)" [Confirmed display] |
| `reason` | text NN | `Customer changed mind`, `Wrong quantity`, `Wrong item billed`, `Damaged / not fresh` [Confirmed] |
| `from_total_paise`, `to_total_paise`, `delta_paise` | bigint NN | |
| `settlement_mode` | text NULL | `cash`, `upi`, `credit` (credit only if bill has credit) |
| `idempotency_key` | text NN | UNIQUE (`bill_id`, `idempotency_key`) |
| `created_at` | timestamptz NN | |
CHECK: approval present (`approved_by_cashier_id IS NOT NULL OR approved_by_owner`) iff `approval_reason IS NOT NULL`.

#### `sales.bill_edit_lines` (append-only)
`edit_id` FK NN · `product_id` FK NN · `change_milli` bigint NN ≠ 0 (negative = removed, positive = added) · PK (`edit_id`, `product_id`). [Confirmed `removed`/`added`]

#### `sales.credit_notes` (append-only)
`id` PK · `cn_no` text NN UNIQUE (`VP-R-{FY}-NNNNNN`) · `bill_id` FK NN · `edit_id` FK NN UNIQUE · `amount_paise` bigint NN > 0 · `mode` text NN · `created_at`. Issued only when `delta < 0` [Confirmed], including voids (fixes [Confirmed] B15 toast omission at UI level).

---

## 5. Triggers, functions and row-level security

### 5.1 Triggers

| Trigger | On | Does |
|---|---|---|
| `platform.touch_updated_at()` | BEFORE UPDATE on every table with `updated_at` | sets `updated_at = now()` |
| `platform.notify_app_event()` | AFTER INSERT on `platform.app_events` | `PERFORM pg_notify('vp_events', NEW.seq::text)` |
| `sales.check_sale_payments()` | DEFERRABLE INITIALLY DEFERRED CONSTRAINT TRIGGER AFTER INSERT on `sales.bills` | at commit: Σ `bill_payments` (direction `sale`, rev 1) = `total_paise`, else raise `23514` |
| `catalog.create_stock_level()` | AFTER INSERT on `catalog.products` | inserts `inventory.stock_levels` row |

No business logic lives in triggers beyond these invariants — rules live in services where they are testable in TypeScript.

### 5.2 Views

| View | Owner | Purpose |
|---|---|---|
| `staff.employee_balances` | Admin | advance balance per employee — columns `employee_id, advance_given_paise, advance_recovered_paise, balance_paise`; only employees with at least one advance or recovery payment have a row (readers `coalesce` to 0) |
| `finance.expense_book` | Admin | expenses ∪ payroll rows (Expenses page, CSV export) — columns `code, source ('manual'\|'payroll'), entry_date, expense_date, paid_on, due_on, category_id, payee, amount_paise, mode, reference, note, status, entered_by_user_id, entered_by_name, photo_file_id, employee_id, employee_code, staff_payment_kind, created_at`; manual rows exclude `deleted_at IS NOT NULL`, `entry_date` = `paid_on` when paid else `expense_date`; payroll rows = staff payments of kind salary/bonus/advance, payee "{name} · {Mon YYYY} salary\|bonus\|advance", status `paid`, `entry_date` = `expense_date` = `paid_on`, `entered_by_*` NULL (the UI shows "Payroll"), `category_id` = the payroll category (`is_recoverable` for advances — Staff advances; otherwise Salaries & wages) |
| `sales.bill_current_lines` | POS | current lines (`valid_to_rev IS NULL`) |
| `sales.daily_mode_totals` | POS | per `business_date`, `terminal_id`, `mode`: sale, refund, collect, net — read by Admin dashboard/day close/reports |
| `sales.terminal_live_status` | POS | per terminal: open session (cashier, since), device last seen, bills today, sales today, last bill at — read by Admin Live terminals |

Admin BE reads POS-owned views rather than raw POS tables where a view exists — POS team may change table internals as long as views keep their columns (view columns are a contract — [13 §8](13_API_CONTRACT_STRATEGY.md#8-database-views-as-contracts)).

### 5.3 Row-level security

Enabled only where a grant must be narrower than the table:

```sql
ALTER TABLE inventory.stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY pos_insert_sale_types ON inventory.stock_movements
  FOR INSERT TO vp_pos_app WITH CHECK (type IN ('sale', 'bill_edit'));
CREATE POLICY pos_select ON inventory.stock_movements FOR SELECT TO vp_pos_app USING (true);
CREATE POLICY admin_all ON inventory.stock_movements TO vp_admin_app USING (true) WITH CHECK (true);

ALTER TABLE platform.number_series ENABLE ROW LEVEL SECURITY;
CREATE POLICY pos_own_series ON platform.number_series
  TO vp_pos_app USING (owner_app = 'pos') WITH CHECK (owner_app = 'pos');
CREATE POLICY admin_own_series ON platform.number_series
  TO vp_admin_app USING (true) WITH CHECK (owner_app = 'admin');

-- vp_readonly keeps its SELECT (§2.2) on both tables; without a policy RLS would hide every row.
CREATE POLICY readonly_select ON inventory.stock_movements FOR SELECT TO vp_readonly USING (true);
CREATE POLICY readonly_select ON platform.number_series FOR SELECT TO vp_readonly USING (true);
```

---

## 6. Transactions and locking

Isolation level **READ COMMITTED** (PostgreSQL default) with explicit row locks. Lock order is fixed to prevent deadlocks: **own `sales.terminal_sessions` row (`FOR SHARE`, POS only) → number_series → bills → stock_levels (ascending product_id) → customers**. Inserting brand-new rows (bill, lines, payments) takes no conflicting locks and may happen at any point in the transaction. Admin extension: **number_series (ascending key) → catalog.products (ascending id) → stock_levels (ascending product id) → customers → staff.employees → staff.cashiers → staff.terminals (ascending id) → finance rows** ([04 D.5](04_ADMIN_BACKEND_SPEC.md#d5-locking-and-lock-order)); PIN changes (create cashier, reset PIN, owner approval PIN) additionally take transaction-scoped advisory lock `pg_advisory_xact_lock(7101)` so two concurrent PIN changes cannot both pass the uniqueness check.

| Operation | Owner | Transaction contents (in order) |
|---|---|---|
| Complete sale | POS BE | 1. `SELECT` the bill by `txn`: if it exists → return it (no writes); repeat the check right after taking the number-series lock (a concurrent request with the same `txn` may have committed); the `UNIQUE (txn)` constraint is the final guard (`23505` → return the existing bill). 2. Lock `number_series` row (`VP-C`, FY) → allocate number. 3. Insert bill, lines, payments. 4. For each tracked product in ascending id: insert `stock_movements` (sale), `UPDATE stock_levels SET on_hand_milli = on_hand_milli - qty … RETURNING on_hand_milli`; set `mismatch` if < 0. 5. Upsert customer (`ON CONFLICT (mobile)`), `visits + 1`. 6. Insert `app_events` (`bill.completed`, `stock.changed`, `customer.updated`). COMMIT. |
| Edit / void bill | POS BE | Before the transaction: verify any approval PIN (Argon2 is slow and must stay outside the transaction; the result is re-checked against `rev` inside). 0. Lock own session row `FOR SHARE`; if the edit will lower the total, lock and allocate the `VP-R` number first (global lock order). 1. `SELECT … FROM sales.bills WHERE bill_no = $1 FOR UPDATE`. 2. If voided → `BILL_ALREADY_VOIDED`; if `rev ≠ expectRev` → `BILL_REVISION_CONFLICT`. 3. Run the approval rule; if approval is required, use the PIN verification result from before the transaction (missing/invalid → `APPROVAL_REQUIRED` / `APPROVAL_PIN_INVALID`). 4. Close changed line versions, insert new versions. 5. Insert `bill_edits`, `bill_edit_lines`, refund/collect `bill_payments`; insert `credit_notes` with the allocated `VP-R` when delta < 0 (if the recomputed delta turns out ≥ 0, roll back and retry without allocation). 6. Stock movements (`bill_edit`) in ascending product id. 7. Update bill `rev`, `status`, totals. 8. Ledger + customer due if settlement mode `credit`. 9. Events. COMMIT. |
| Receive udhaar payment | Admin BE | allocate `VP-P` (lock `number_series` row) → lock customer row `FOR UPDATE` → cap amount at due (if nothing is due, roll back with `UDHAAR_AMOUNT_INVALID`) → insert ledger + receipt → update `udhaar_due_paise` → event. |
| Sign in cashier | POS BE | read terminal row (lock flag, epochs, assignment) — **no `FOR SHARE`**: `vp_pos_app` has only SELECT on `staff.terminals`, and PostgreSQL requires UPDATE privilege to lock → end cashier's other open session and terminal's open session (`UPDATE … SET ended_at`) → insert session → re-read terminal before COMMIT and abort if it became locked/reassigned → event. Partial unique indexes guarantee correctness under a race; any remaining race with an Admin lock is closed by the per-request session validator and the event-driven session ender. |
| Pay salary | Admin BE | allocate `SAL` (lock `number_series`) → lock employee row `FOR UPDATE` → compute pay status via `@vp/domain` → validate amount ≤ left (failure rolls back, releasing the number) → insert payment (+ recovery row when due) → event. |
| Admin stock adjust | Admin BE | lock `stock_levels` row → movement → update level (count correction clears mismatch) → event. |

All services obtain transactions via `db.transaction().execute(async (trx) => …)` and pass `trx` into repositories. A transaction never awaits network calls other than the database (no GlitchTip, no file IO inside a transaction).

---

## 7. Migrations

[Decision — ADR-004] One migration stream for the one database, in `packages/database/migrations/`, run by **Kysely's `Migrator`** with TypeScript migration files.

| Rule | Detail |
|---|---|
| File name | `YYYYMMDDHHmm_<schema>_<short_description>.ts`, e.g. `202612011030_sales_add_bill_delivery.ts`. The `<schema>` segment drives `CODEOWNERS`. |
| Content | `up()` and `down()`; raw SQL through `sql\`\`` is preferred for DDL clarity. Grants for new tables are added in the same migration. |
| Ownership | Only the schema's owning team authors migrations for it. A migration touching two schemas needs approval from both owners. |
| Order | Strictly by timestamp prefix. Rebasing a branch onto newer migrations requires renaming yours to a later timestamp **before** merge (CI checks monotonic order vs `main`). |
| Safety | Expand → migrate data → contract across separate releases. No `DROP COLUMN`/`RENAME` in the same release as the code that stops using it. Index creation on large tables uses `CREATE INDEX CONCURRENTLY` (in a migration with `transaction: false`). |
| Type generation | After migrating the dev DB, run `pnpm db:codegen` (`kysely-codegen`) → commits `packages/database/src/generated/db.ts`. CI regenerates and fails on diff. `int8` is typed `number` and `date` is typed `string` (`YYYY-MM-DD`); the `pg` client parses them the same way, so a business date never shifts with the process timezone. |
| Running | Local: `pnpm db:migrate`. Production: one-off container before app rollout ([12 §8](12_DEVELOPMENT_WORKFLOW.md#8-release-and-deployment)). `down()` is used locally only; production rollback is a forward fix. |
| Tests | `packages/database/test/grants.int.test.ts` asserts the §2.3 matrix and the §5.3 policies; `constraints.int.test.ts` covers the named constraints of §1, key CHECKs, partial unique indexes and the §5.1 triggers (integration project: `pnpm --filter @vp/database test:integration`). |

---

## 8. Seeding

| Seed set | Location | When it runs | Contents |
|---|---|---|---|
| **required** | `packages/database/seeds/required/` | every environment, idempotent (`ON CONFLICT DO NOTHING`) | 7 categories; 10 expense categories + default budgets; number series rows with confirmed starting values (`VP-C` next 1 for a fresh install); `store_settings` row with placeholders; current pay period |
| **bootstrap-owner** | CLI `pnpm --filter @vp/admin-api cli create-owner --mobile … ` | once per production install | the Owner `admin_users` row and owner approval PIN; never in a seed file |
| **demo** | `packages/database/seeds/demo/` | local dev, CI E2E, staging only — **blocked in production** by env check | the prototype sample data from `ui-refrence/vp-store-v2.js`: 24 products, 4 cashiers (Ramesh, Pooja, Imran, Sunita-Manager), 3 terminals, 6 employees, sample expenses, sample customers incl. "Mr. Khan" udhaar ₹1,200 — with **demo PINs hashed** |
| **import** | [Open] OD-28 | before go-live | existing shop data (products, customers, udhaar balances as `opening_balance` ledger rows) — format unknown |

---

## 9. Performance, configuration and backups

**Volume estimate [Inferred]:** sample day = 112 bills; assume ≤ 500 bills/day × 4 lines → ~730k lines/year. Every v1 query is index-supported at this size; no partitioning, materialized views or read replicas are needed.

| Area | Setting / rule |
|---|---|
| Connection pools | `pg` Pool per backend: max 10 (Admin), max 10 (POS) + 1 dedicated LISTEN connection each. |
| Memory (4 GB VPS) | `shared_buffers = 1GB`, `effective_cache_size = 2GB`, `work_mem = 16MB`, `maintenance_work_mem = 128MB` — adjust if SM-L2 differs ([Open] OD-23). |
| Hot queries | Dashboard/reports: `sales.daily_mode_totals` filtered by `business_date` (index). POS catalogue load: all non-archived products + stock levels (≈ 100s of rows, served with `ETag`). Bill history: `(business_date, terminal_id)`/`(created_at DESC)` keyset pagination. |
| Slow query watch | `log_min_duration_statement = 500ms`; `pg_stat_statements` enabled. |
| Backups | Nightly `pg_dump -Fc` 02:30 IST → `/var/backups/veggiepoint`, keep 14 daily + 8 weekly; weekly copy off-VPS ([Open] OD-21). The same job archives `FILES_DIR` (expense bill photos) alongside the dump, and both go to the off-VPS copy. **Monthly restore drill** into a scratch database, checked by row counts of `sales.bills` — documented in the runbook. |

---

## 10. Mapping from prototype fields

How the prototype store (`ui-refrence/vp-store-v2.js`, documented in the product data models) maps to production storage. Use this when reading product docs that cite prototype field names.

| Prototype (store key / field) | Production | Notes |
|---|---|---|
| `products[].price`, `cost`, `margin`, `mrp` | `catalog.products.price_paise`, `cost_paise`, `margin_pct`, `mrp_paise` | rupees → paise |
| `products[].hi`, `dev` | `name_hi`, `name_dev` | |
| `products[].track`, `avail`, `fav` | `track_stock`, `available`, `favourite` | |
| `products[].stock`, `mismatch` | `inventory.stock_levels.on_hand_milli`, `mismatch` | quantity → milli-units; changes only via `stock_movements` |
| `products[].yday`, `ycost`, `priceAt{}`, `costDay` | `catalog.price_history`, `products.price_changed_at` | per business date |
| `products[].onPrice`, `onMargin`, `online`, `buffer` | — | online store out of scope (ADR-001) |
| `wastage[]` | `inventory.wastage_entries` + `stock_movements` | adds id, actor, business date |
| `bills[]` (`no`, `txn`, `rev`, `status`, `sub`, `total`, `off`, `cust`, `mobile`, `at`, `cashier`, `terminal`) | `sales.bills` | `cust` → `customer_name_snapshot`; adds `customer_id`, `business_date`, `session_id` |
| `bills[].lines[]` | `sales.bill_lines` (versioned) | line amount now stored |
| `bills[].pays{cash, upi, credit}` | `sales.bill_payments` (direction × mode rows) | net per mode is derived |
| `bills[].log[]` (`rev`, `by`, `approvedBy`, `reason`, `from`, `to`, `delta`, `removed`, `added`, `cn`, `refunds`, `prevLines`) | `sales.bill_edits`, `sales.bill_edit_lines`, `sales.credit_notes`, refund/collect `bill_payments`; `prevLines` = line versions | approver stored by id + name snapshot |
| `customers[]` (`mobile`, `name`, `tags`, `visits`, `last`, `due`, `limit`, `pin`) | `customers.customers` | mobile normalised to 10 digits; `spend` computed (OD-27) |
| `customers[].ledger[]` (`d`, `t`, `amt`) | `customers.udhaar_ledger` | links bills/receipts by id, not text |
| Udhaar receipt number `VP-P-…` | `finance.udhaar_receipts` | now a stored record |
| `employees[]` (+ `advance`, `emi`, `payments[]`) | `staff.employees`, `staff.staff_payments`, view `staff.employee_balances` | advance balance derived |
| `advReqs[]` | `staff.advances` | |
| `PAY_MONTH` constant | `staff.pay_periods` | |
| `expenses[]`, `EXP_CATS`, `expBudget{}` | `finance.expenses`, `finance.expense_categories`, `finance.expense_budgets`; view `finance.expense_book` | photo data URL → `platform.files` |
| `cashiers[]` (`pin` plain text) | `staff.cashiers` (`pin_hash`, `credential_version`) | |
| `terminals[]` (`locked`, `cashier`, `since`, `online`, `lastBill`, `device`) | `staff.terminals` (`locked`, `assigned_cashier_id`, `session_epoch`, `device_epoch`, `device_label`) + `sales.terminal_sessions` + `sales.terminal_devices` | split by owner (02 §4.3) |
| `settings` (`gst`, `mgrPin`, `editLimit`, `paused`) | `platform.store_settings` (`gst_mode`, `owner_approval_pin_hash`, `edit_limit_paise`) | `paused` out of scope |
| `sales{}`, `hourly[]` | derived: `sales.daily_mode_totals` and queries on `sales.bills` | no running counters (F8) |
| `events[]` (last 40) | `platform.app_events` (30-day retention) | |
| `counters{}` | `platform.number_series` | server-allocated, per FY |
| Day-close screen state (`dayClosed`, `den`, …) | `finance.day_closes` | now persisted (OD-26) |
| `sessionStorage['vp-admin-auth']`, `['vp-pos-v3-session']` | `platform.admin_sessions`, `sales.terminal_sessions` + HttpOnly cookies | |

