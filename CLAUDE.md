# Veggie Point — agent rules

## Layout
- `docs/`: product docs (`admin/`, `pos/`, `admin-pos-integration.md`) and `SPEC_TECHNICAL/` (how it is built).
- `code/`: the pnpm workspace. Code paths in the specs (`apps/…`, `packages/…`) are relative to `code/`. Run every command from `code/`.
- Apps: `code/apps/admin-web` (spec 03), `admin-api` (04), `pos-web` (05), `pos-api` (06). Each app has its own `CLAUDE.md`.
- Admin Frontend work: first read `code/apps/admin-api/README.md`. It says which Admin endpoints and screens are ready, how to call the backend, and what the Manager must not see.

## Authority
- Technical specs: docs/SPEC_TECHNICAL/. Your assigned app spec is the primary implementation authority:
  admin-web → 03, admin-api → 04, pos-web → 05, pos-api → 06. Bootstrap decisions: decisions/README.md ADR-015.
- Product truth (labels, rules, messages): docs/admin, docs/pos, docs/admin-pos-integration.md.
- Visual truth: ../ui-refrence/Admin v3.dc.html, ../ui-refrence/POS v3.dc.html (outside the repo, at d:\veggiepoint\ui-refrence),
  .interface-design/system.md. Ignore v1/v2 and demo files.
- If sources conflict or the spec is silent: STOP and report. Do not guess, and do not invent endpoints, fields or business rules.

## Boundaries
- Work only inside the paths the task allows. Never edit another app. Contracts (code/packages/*-contracts), migrations
  (code/packages/database/migrations) and shared packages change only in their own PRs per SPEC_TECHNICAL/08 §4.
- Never copy prototype mechanics: localStorage/BroadcastChannel store, plain-text PINs, hard-coded dates/names,
  demo PIN hints, client-side IDs or totals, UI-only permission checks.
- WhatsApp is out of scope: no WhatsApp code or dependencies. No new dependency without tech-lead approval (11 §3).
- Never hand-edit code/packages/database/src/generated/db.ts (run `pnpm db:codegen`) or code/pnpm-lock.yaml.

## Engineering
- TypeScript strict; no any, no unchecked `as`, no `!`, no @ts-ignore. Zod at every trust boundary.
- Money = integer paise, quantity = integer milli-units; use @vp/domain for maths and formatting.
- Backend: route → service → repository; transactions per SPEC_TECHNICAL/14 §6; emit outbox events in the same transaction.
  Errors are `AppError` from @vp/server-core and render as the 02 §8.2 envelope.
- Frontend: TanStack Query for server state; tokens only (no hex in CSS); exact UI copy from product docs.
- Process: superpowers (brainstorming → writing-plans → test-driven-development → verification-before-completion;
  systematic-debugging for bugs). Do not use /gsd:* commands. ponytail at lite.
- Before claiming done: run `pnpm verify` (or the filtered equivalent) from code/ and show the output.

## Commands (from code/)
pnpm db:up · pnpm db:migrate · pnpm dev:admin · pnpm dev:pos · pnpm --filter <pkg> test · pnpm lint:deps · pnpm verify
