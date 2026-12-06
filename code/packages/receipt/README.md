# @vp/receipt

The Admin "Invoices" thermal preview and the POS printed bill are the same document, so they share one component. Spec: [05 §D.7](../../../docs/SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md#d7-the-vpreceipt-package), [07 §4](../../../docs/SPEC_TECHNICAL/07_PNPM_WORKSPACE_ARCHITECTURE.md#4-shared-packages).

|                      |                                                                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**            | POS FE team; Admin FE reviews                                                                                                                 |
| **Consumers**        | `@vp/pos-web` (print), `@vp/admin-web` (preview)                                                                                              |
| **Public API**       | `ReceiptModel`, `receiptTitle()`, `receiptRows()`, `<ThermalReceipt model paper="80" \| "58" mode="preview" \| "print" />`                    |
| **Must not contain** | Data fetching or contract imports (each app maps its own DTO to `ReceiptModel`), and no printing transport (that is the POS `PrinterAdapter`) |
| **Depends on**       | `react` (peer), `@vp/domain` (money, quantity, dates), `@vp/ui-tokens` (fonts, mono `Logo`)                                                   |

## Use

```tsx
import { ThermalReceipt, type ReceiptModel } from '@vp/receipt';

<ThermalReceipt model={model} paper="80" />; // Admin preview: DUPLICATE as the designed watermark
<ThermalReceipt model={model} paper="58" mode="print" />; // POS print: DUPLICATE as a solid line (PF-OQ-3)
```

The styles are a CSS Module, so they travel with the consumer's own CSS bundle. The POS print iframe copies the page's stylesheets.
