## What & why

<!-- One app per PR (07 §12.1). Title in Conventional Commit form, e.g. feat(pos-web): weight entry modal -->

## Spec section implemented

<!-- Link, e.g. docs/SPEC_TECHNICAL/05_POS_FRONTEND_SPEC.md#c4-weight-entry -->

## Contract changes

- [ ] None
- [ ] Additive (link + CHANGELOG line)
- [ ] Breaking (13 §10 process, both owners approve)

## Migration

- [ ] None
- [ ] Yes: link. Grants are included, doc 14 is updated, codegen is committed, and the DB owner and schema owner(s) are requested

## Screenshots (UI)

<!-- Every state from the spec at the target viewport (Admin 1440×900, POS 1366×768) -->

## Tests added

## Checklist (11 §8)

- [ ] `pnpm verify` passes locally (output pasted below or in a comment)
- [ ] `pnpm lint:deps`: no new boundary violations
- [ ] Only allowed paths touched, with no unrelated formatting churn
- [ ] Exact UI copy from the product docs; tokens only (no hex)
- [ ] No secrets, PINs, tokens or mobile numbers in logs or GlitchTip
- [ ] No WhatsApp code or dependencies; no new dependency without approval

## AI assistance

<!-- Which agent, what it generated, what you reviewed (10 §7) -->
