# @vp/ui-tokens

One brand for both frontends. Spec: [07 §4](../../../docs/SPEC_TECHNICAL/07_PNPM_WORKSPACE_ARCHITECTURE.md#4-shared-packages).

|                      |                                                                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**            | Admin FE lead and POS FE lead, jointly                                                                                                   |
| **Consumers**        | `@vp/admin-web`, `@vp/pos-web` (and `@vp/receipt`)                                                                                       |
| **Public API**       | `@vp/ui-tokens/tokens.css` (CSS custom properties) · `colors` (the same values as TS constants)                                          |
| **May contain**      | Tokens, self-hosted `fonts.css`, icon components, `Logo`                                                                                 |
| **Must not contain** | Interactive components (Button, Modal, …), layout, app-specific copy                                                                     |
| **Visual truth**     | `ui-refrence/Veggie Point Design System.dc.html`, `Admin v3`, `POS v3`. That folder is outside the repo, at `d:\veggiepoint\ui-refrence` |

**Bootstrap state.** The light colour palette and two shadows are copied verbatim from the Design System's `:root` block. The remaining scales are listed in the header comment of `tokens.css` and are the FE leads' first shared task. CSS must use tokens only: no hex values in app CSS (11 §4).
