# @vp/api-core

Shared wire primitives. Spec: [07 §4](../../../docs/SPEC_TECHNICAL/07_PNPM_WORKSPACE_ARCHITECTURE.md#4-shared-packages), [13 §2, §5](../../../docs/SPEC_TECHNICAL/13_API_CONTRACT_STRATEGY.md).

|                      |                                                                                                                                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**            | Tech lead                                                                                                                                                                                                                                                  |
| **Consumers**        | all four apps, both contract packages                                                                                                                                                                                                                      |
| **Public API**       | `ErrorEnvelope`, `ERROR_CODES` / `ErrorCode`, `INTERNAL_ERROR_MESSAGE`, `EndpointContract`, `defineEndpoint`, `toFastifyPath`, `MobileNumber` / `MOBILE_NUMBER_PATTERN`, `EVENT_PAYLOADS` / `AppEventType` / `AppEventPayload` (so far `settings.updated`) |
| **May contain**      | Error envelope + code registry, pagination shape, primitive Zod schemas (`Paise`, `QtyMilli`, …), SSE envelope and event payload schemas                                                                                                                   |
| **Must not contain** | Endpoint schemas (those live in a contract package), business rules, Fastify or React code                                                                                                                                                                 |
| **Depends on**       | `zod` only (plus `@vp/domain` for enums, once it has any)                                                                                                                                                                                                  |
| **Build**            | None. It exports TypeScript source; Vite and tsup bundle it into each app                                                                                                                                                                                  |

Still to add, as the first contracts need them: `pagination.ts`, the SSE envelope and the other event types in `events.ts` (13 §7), and the rest of `primitives.ts` (`Paise`, `QtyMilli`, `BusinessDate`, codes; 13 §2.1).
