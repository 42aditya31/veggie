# @vp/admin-contracts

The Admin API contract: Zod schemas, endpoint descriptors and fixtures. Spec: [13 §2](../../../docs/SPEC_TECHNICAL/13_API_CONTRACT_STRATEGY.md#2-contract-packages); endpoints are listed in [04 §C](../../../docs/SPEC_TECHNICAL/04_ADMIN_BACKEND_SPEC.md).

|                      |                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**            | Admin Backend team; every PR is also reviewed by Admin Frontend                                                                    |
| **Consumers**        | `@vp/admin-web`, `@vp/admin-api`. Never the POS apps, enforced by the `no-cross-contracts` rule                                    |
| **Public API**       | `ADMIN_API_PREFIX`, `adminContracts` (registry), and one export per endpoint in `src/<module>.ts`                                  |
| **May contain**      | Zod schemas, descriptors (`defineEndpoint` from `@vp/api-core`), `src/fixtures/*` typed with `satisfies`                           |
| **Must not contain** | Implementation, HTTP client code, defaults that encode business rules                                                              |
| **Change process**   | [13 §10](../../../docs/SPEC_TECHNICAL/13_API_CONTRACT_STRATEGY.md#10-contract-change-process-and-compatibility) and `CHANGELOG.md` |
