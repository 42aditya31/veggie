// @vp/receipt — intentionally empty at bootstrap (07 §4). The POS FE team adds `ReceiptModel` and
// `<ThermalReceipt model paper="80" | "58" />` with its print CSS. When it does, it adds `react`
// as a peer dependency, `@vp/domain` and `@vp/ui-tokens`, and switches tsconfig to
// @vp/tsconfig/react.json.
export {};
