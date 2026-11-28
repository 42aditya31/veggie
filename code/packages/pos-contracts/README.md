# @vp/pos-contracts

The POS API contract: Zod schemas, endpoint descriptors and fixtures. Spec: [13 §2](../../../docs/SPEC_TECHNICAL/13_API_CONTRACT_STRATEGY.md#2-contract-packages); endpoints are listed in [06 §D](../../../docs/SPEC_TECHNICAL/06_POS_BACKEND_SPEC.md).

|                      |                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**            | POS Backend team; every PR is also reviewed by POS Frontend                                                                        |
| **Consumers**        | `@vp/pos-web`, `@vp/pos-api`. Never the Admin apps, enforced by the `no-cross-contracts` rule                                      |
| **Public API**       | `POS_API_PREFIX`, `posContracts` (registry), and one export per endpoint in `src/<module>.ts`                                      |
| **May contain**      | Zod schemas, descriptors (`defineEndpoint` from `@vp/api-core`), `src/fixtures/*` typed with `satisfies`                           |
| **Must not contain** | Implementation, HTTP client code, defaults that encode business rules                                                              |
| **Change process**   | [13 §10](../../../docs/SPEC_TECHNICAL/13_API_CONTRACT_STRATEGY.md#10-contract-change-process-and-compatibility) and `CHANGELOG.md` |
