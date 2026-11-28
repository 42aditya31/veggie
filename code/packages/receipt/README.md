# @vp/receipt

The Admin "Invoices" thermal preview and the POS printed bill are the same document, so they share one component. Spec: [07 §4](../../../docs/SPEC_TECHNICAL/07_PNPM_WORKSPACE_ARCHITECTURE.md#4-shared-packages).

|                      |                                                                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**            | POS FE team; Admin FE reviews                                                                                                                 |
| **Consumers**        | `@vp/pos-web` (print), `@vp/admin-web` (preview)                                                                                              |
| **Public API**       | Empty at bootstrap. Planned: `ReceiptModel`, `<ThermalReceipt model paper="80" \| "58" />`, print CSS (`@page` sizes)                         |
| **Must not contain** | Data fetching or contract imports (each app maps its own DTO to `ReceiptModel`), and no printing transport (that is the POS `PrinterAdapter`) |
| **Depends on**       | Planned: `react` (peer), `@vp/domain`, `@vp/ui-tokens`. They are not declared yet because nothing imports them                                |
