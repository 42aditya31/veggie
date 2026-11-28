# pos-web: agent rules (extends /CLAUDE.md)

- Implementation authority: `docs/SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md`. Also read 11 and the screen doc in `docs/pos/pages/`.
- Visual truth: `ui-refrence/POS v3.dc.html` (outside the repo, at `d:\veggiepoint\ui-refrence`). Use tokens from `@vp/ui-tokens` only. Copy text exactly from the product docs.
- No URL router: the screen and overlay state machine is in Zustand (05 §B.4). No offline billing and no API caching in the service worker (ADR-007).
- Allowed paths: `code/apps/pos-web/src/features/<assigned feature>/**` (or `src/hardware/**` when assigned), its MSW handler and tests. `src/app/*` and `src/shared/*` only when the app lead assigns it.
- Hardware fakes (DemoScale, ScreenPreviewPrinter) exist only when `HW_FAKES_ALLOWED`. `check:bundle` fails if they reach production.
- Commands (from `code/`): `pnpm --filter @vp/pos-web dev | dev:mock | test | typecheck | lint | build | check:bundle`.
- Done = test, typecheck, lint, build and check:bundle green, plus a manual check at 1366×768 against v3.
