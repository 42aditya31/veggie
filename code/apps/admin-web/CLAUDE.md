# admin-web: agent rules (extends /CLAUDE.md)

- Implementation authority: `docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md`. Also read 11 and the product page in `docs/admin/pages/`.
- Visual truth: `ui-refrence/Admin v3.dc.html` (outside the repo, at `d:\veggiepoint\ui-refrence`). Use tokens from `@vp/ui-tokens` only, never hex values. Copy text exactly from the product docs.
- Allowed paths: `code/apps/admin-web/src/features/<assigned feature>/**`, its MSW handler and tests, and one route line in `src/app/routes.tsx`. `src/app/*` and `src/shared/*` only when the app lead assigns it (03 §Z).
- Features import each other only through `index.ts`. Use only endpoints and fields from `@vp/admin-contracts`.
- Commands (from `code/`): `pnpm --filter @vp/admin-web dev | dev:mock | test | typecheck | lint | build`.
- Done = test, typecheck, lint and build green, plus a manual check at 1440×900 against v3 for every state.
