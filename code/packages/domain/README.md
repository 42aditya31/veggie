# @vp/domain

Pure business calculations. A frontend preview must equal the backend's value to the paise, so both use this one implementation. Spec: [07 §4](../../../docs/SPEC_TECHNICAL/07_PNPM_WORKSPACE_ARCHITECTURE.md#4-shared-packages).

|                      |                                                                                                                                                                                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**            | Tech lead; changes also need both backend leads                                                                                                                                                       |
| **Consumers**        | all four apps, `@vp/api-core`, `@vp/receipt`                                                                                                                                                          |
| **Public API**       | mobile: `normaliseMobile`; dates: `businessDate`; codes: `fyCode`, `formatSeriesCode`. Still planned: money, quantity, bill, pricing, approval, payroll, labels, display, input, code parsing (07 §4) |
| **Must not contain** | IO, HTTP, database, React, Zod request schemas, environment access, or `Date.now()` without injection                                                                                                 |
| **Depends on**       | Nothing. Zero runtime dependencies is enforced by the `domain-is-pure` dependency-cruiser rule                                                                                                        |
| **Tests**            | 100 % line coverage (11 §7.3)                                                                                                                                                                         |
