# pos-api: agent rules (extends /CLAUDE.md)

- Implementation authority: `docs/SPEC_TECHNICAL/06_POS_BACKEND_SPEC.md`. Also read 02 §4–9, 13 §3–8, 14, 11.
- Allowed paths: `code/apps/pos-api/**` only, unless the task explicitly names a contract, migration (`*_sales_*`) or package PR (08 §4).
- Layout: one folder per module in `src/modules/<module>/` (06 §B.1). Plugin order is fixed (06 §B.2). Wiring uses plain factories, no DI container (06 §B.3). Register modules in `src/routes.ts`.
- Every route sets `config.auth` (no default, 06 §B.2). Money is in paise and quantity in milli-units, both integers.
- Transactions: lock order 14 §6 (own session FOR SHARE → number_series → bills → stock_levels → customers), outbox in the same transaction.
- Commands (from `code/`): `pnpm --filter @vp/pos-api dev | test | typecheck | lint`, `pnpm db:migrate`.
- Done = `pnpm --filter @vp/pos-api test typecheck lint` green + `pnpm lint:deps`, with output shown.
