# admin-api: agent rules (extends /CLAUDE.md)

- Implementation authority: `docs/SPEC_TECHNICAL/04_ADMIN_BACKEND_SPEC.md`. Also read 02 §6–9, 13 §3–6, 14, 11.
- Allowed paths: `code/apps/admin-api/**` only, unless the task explicitly names a contract, migration or package PR (08 §4).
- Layout: route → service → repository per module in `src/modules/<module>/` (04 §B.1, §B.3). Plugin order is fixed (04 §B.2). Each module exports a plain `register<Module>Routes(api, service)` (not a Fastify plugin), called from `src/routes.ts`; method, path, schemas and `config.permission` come from the contract via `routePath()`.
- Errors: throw `AppError` from `@vp/server-core`. Business codes go in `@vp/api-core`. Never leak SQL or stacks.
- Transactions: `db.transaction().execute(trx => …)`, lock order 14 §6, outbox event in the same transaction.
- Tests (04 §F.2): two Vitest projects. `integration` = `*.int.test.ts` (module API tests) and `test/integration/`: the local PostgreSQL as `vp_admin_app`, one rolled-back transaction per test (`test/helpers/test-db.ts`), so run `pnpm db:up && pnpm db:migrate && pnpm --filter @vp/database seed:required` first (CI sets `ADMIN_API_TEST_DATABASE_URL`). Seeded rows the app role cannot insert (the `store_settings` singleton) are changed with UPDATE in the test transaction (`test/helpers/factories.ts`). Everything else is `unit` and needs no database. Time comes from `fixedClock`, never the wall clock; read logs with `captureLogs()`.
- Every new endpoint gets a line in `README.md` (what the website reads; `readme.contract.test.ts` checks it), a valid request in `test/helpers/endpoints.ts` and a row in `test/integration/rbac-matrix.test.ts`; hidden (‡) fields go in `field-omission.test.ts`. Tests of two requests at the same time go in `test/integration/races.test.ts`: they run in a scratch database that is created and dropped (`test/helpers/scratch-db.ts`), never in the developer's.
- Coverage limits (04 §F.4) are in `vitest.config.ts`: checked in CI, locally with `pnpm --filter @vp/admin-api test:coverage`.
- Commands (from `code/`): `pnpm --filter @vp/admin-api dev | test | typecheck | lint`, `pnpm db:migrate`; server commands `pnpm --filter @vp/admin-api cli create-owner | reset-owner-pin` (production: `node dist/cli.js …`).
- Done = `pnpm --filter @vp/admin-api test typecheck lint` green + `pnpm lint:deps`, with output shown.
