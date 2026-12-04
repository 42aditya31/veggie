# @vp/database

There is one PostgreSQL 17 database, with one migration stream and one generated type file (ADR-004). Spec: [14](../../../docs/SPEC_TECHNICAL/14_DATABASE_ARCHITECTURE.md), [07 §4](../../../docs/SPEC_TECHNICAL/07_PNPM_WORKSPACE_ARCHITECTURE.md#4-shared-packages).

|                      |                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**            | Tech lead (DB owner). Migrations for a schema are written by that schema's owner (table below)                                                                                                                                                                                                                                                                                                             |
| **Consumers**        | `@vp/admin-api`, `@vp/pos-api` only. Frontends must never depend on it (`no-frontend-to-server` rule)                                                                                                                                                                                                                                                                                                      |
| **Public API**       | `createDb` (survives a database restart; `onConnectionLost`, `onQuery`), `checkConnection`, `checkMigrations` (is this build's newest migration applied? `LATEST_MIGRATION`, `MigrationsPendingError`), `connectListener` (a connection of its own for `LISTEN`), `Database`, `DB` (generated), `SCHEMA_NAMES`/`SCHEMA_OWNERS`. Test-only: `@vp/database/testing` (`createDummyDb`, `createUnreachableDb`) |
| **Must not contain** | Business queries (repositories live in each backend), service logic                                                                                                                                                                                                                                                                                                                                        |

Importing the package registers the `pg` type parsers, so `int8` arrives as a `number` and `date` as a `'YYYY-MM-DD'` string (never a JS `Date` at local midnight). `pnpm db:codegen` types them the same way (14 §7).

## Schema ownership (14 §2.1)

| Schema                                                              | Writes migrations |
| ------------------------------------------------------------------- | ----------------- |
| `platform`, `catalog`, `inventory`, `staff`, `finance`, `customers` | Admin Backend     |
| `sales`                                                             | POS Backend       |

A migration that touches two schemas needs approval from both owners. CODEOWNERS routes review by the `<schema>` segment of the file name.

## Migrations

- **File name:** `YYYYMMDDHHmm_<schema>_<short_description>.ts`, created with `pnpm --filter @vp/database migrate:make sales_add_bill_delivery`. Names are validated by a unit test and again at run time.
- **Order:** strictly by timestamp. If `main` gains newer migrations while you rebase, rename yours to a later timestamp before merging.
- **Content:** `up()` and `down()` using raw `sql`. Grants for new tables go in the same migration (14 §2.3).
- **Newest:** set `LATEST_MIGRATION` in `src/migration-state.ts` to the new file's name (a unit test checks it). The Admin Backend refuses to start on a database without it.
- **Safety:** expand, then migrate data, then contract, each in a separate release. Production rolls forward only: `down` refuses when `NODE_ENV=production`.
- **Transactions:** application code follows the lock order in 14 §6. Services open transactions with `db.transaction().execute(async (trx) => …)` and pass `trx` into repositories.

| Command (from `code/`)                    | What it does                                                            |
| ----------------------------------------- | ----------------------------------------------------------------------- |
| `pnpm db:migrate`                         | Applies pending migrations                                              |
| `pnpm db:status`                          | Lists applied and pending migrations                                    |
| `pnpm db:reset`                           | Runs every migration down, then up again (development and test only)    |
| `pnpm --filter @vp/database migrate:down` | Rolls back the last migration (local only)                              |
| `pnpm db:codegen`                         | Regenerates `src/generated/db.ts`. Commit it, and never edit it by hand |

## Seeds (14 §8)

`pnpm --filter @vp/database seed:required` writes the rows every environment needs, as `vp_migrator`, in one transaction. It is idempotent and safe on every deploy: existing rows are left alone, except a category's icon or colour. Today it holds the `store_settings` singleton (placeholder shop details and an approval PIN nobody knows until `create-owner`), the Admin code series (`EMP`, `SAL`, `ADV`, `EXP`, `CSH`, `POS`), the first pay period, and the 7 product categories and 10 expense categories with their default budgets. The categories' icons and colours are temporary (`seeds/required/categories.ts`) until they are taken from the design source; the next run then updates them. The demo seed comes with its data.

Run it after `pnpm db:migrate`, and again after the integration tests below (they migrate down and up, which empties the tables). The admin-api API tests stop with that instruction when the seed is missing.

## Roles: provisioned once, outside migrations

`provisioning/create-roles.sql` creates `vp_owner` (NOLOGIN, owns everything), `vp_migrator`, `vp_admin_app`, `vp_pos_app` and `vp_readonly`, and sets the per-role timeouts. Local Docker runs it automatically. In production a superuser runs it once with passwords from the secret store. Migration `000_roles_and_grants` then creates the schemas and the schema-level grants (ADR-015).

## Integration tests

```bash
pnpm db:up                                        # Docker PostgreSQL 17 with roles provisioned
cp packages/database/.env.example packages/database/.env
pnpm --filter @vp/database test:integration       # migrate up, check grants, down, up again
```

Unit tests (`pnpm --filter @vp/database test`) need no database.
