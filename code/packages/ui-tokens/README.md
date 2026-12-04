# @vp/ui-tokens

One brand for both frontends. Spec: [07 §4](../../../docs/SPEC_TECHNICAL/07_PNPM_WORKSPACE_ARCHITECTURE.md#4-shared-packages).

|                      |                                                                                                                                                                                                                                                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**            | Admin FE lead and POS FE lead, jointly                                                                                                                                                                                                                                                                          |
| **Consumers**        | `@vp/admin-web`, `@vp/pos-web` (and `@vp/receipt`)                                                                                                                                                                                                                                                              |
| **Public API**       | `@vp/ui-tokens/tokens.css` (custom properties, keyframes, reduced motion) · `@vp/ui-tokens/fonts.css` · `@vp/ui-tokens/icons` (`Icon`, `IconName`, `iconNames`) · `@vp/ui-tokens/logo` (`Logo`) · TS mirrors `colors`, `chart`, `zIndex`, `durations`, `easings`, `radii`, `space`, `shadows`, `controlHeights` |
| **May contain**      | Tokens, self-hosted `fonts.css`, icon components, `Logo`                                                                                                                                                                                                                                                        |
| **Must not contain** | Interactive components (Button, Modal, …), layout, app-specific copy                                                                                                                                                                                                                                            |
| **Visual truth**     | `ui-refrence/Veggie Point Design System.dc.html`, `Admin v3`, `POS v3`. That folder is outside the repo, at `d:\veggiepoint\ui-refrence`                                                                                                                                                                        |

**State.** Colours, scales (z-index, durations, easings, radii, spacing, shadows, control heights), the design keyframes and the reduced-motion rule follow 03 C.1; a unit test keeps `tokens.ts` and `tokens.css` in sync. Still open: the `[data-density="pos"]` overrides (POS FE lead). CSS must use tokens only: no hex values in app CSS (11 §4).

**Fonts.** Self-hosted WOFF2 from the Fontsource 5.3.0 packages, under the SIL Open Font License 1.1 (`src/fonts/OFL-*.txt`). Import `@vp/ui-tokens/fonts.css` once, before `tokens.css`.

**Icons.** `src/icons/paths.ts` is generated from the design's icon map. Do not edit it by hand; from `code/` run `node packages/ui-tokens/scripts/extract-icons.mjs ../../ui-refrence/vp-store-v2.js`.
