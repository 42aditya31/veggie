# admin-api: agent rules (extends /CLAUDE.md)

- Implementation authority: `docs/SPEC_TECHNICAL/04_ADMIN_BACKEND_SPEC.md`. Also read 02 §6–9, 13 §3–6, 14, 11.
- Allowed paths: `code/apps/admin-api/**` only, unless the task explicitly names a contract, migration or package PR (08 §4).
- Layout: route → service → repository per module in `src/modules/<module>/` (04 §B.1, §B.3). Plugin order is fixed (04 §B.2). Register modules in `src/routes.ts`.
- Errors: throw `AppError` from `@vp/server-core`. Business codes go in `@vp/api-core`. Never leak SQL or stacks.
- Transactions: `db.transaction().execute(trx => …)`, lock order 14 §6, outbox event in the same transaction.
- Commands (from `code/`): `pnpm --filter @vp/admin-api dev | test | typecheck | lint`, `pnpm db:migrate`.
- Done = `pnpm --filter @vp/admin-api test typecheck lint` green + `pnpm lint:deps`, with output shown.
