# @vp/admin-contracts changelog

Each contract change adds one line here: the date, whether it is additive or breaking, the endpoint, and a PR link (13 §10).

## Unreleased

- Bootstrap: empty registry (`adminContracts`) and `ADMIN_API_PREFIX`.
- 2026-11-30 · additive · Auth (04 §C.1 #1–#3): `login` `POST /auth/login`, `logout` `POST /auth/logout`, `me` `GET /auth/me`; `Permission` (02 §7.1 keys), `AdminAuth`, `defineAdminEndpoint`; fixtures at `@vp/admin-contracts/fixtures` (owner, manager, 400/401/423). PR: _to be linked_.
- 2026-12-01 · additive · Settings (04 §C.15 #87–#89): `getSettings` `GET /settings`, `updateSettings` `PATCH /settings` (marked `ifMatch: true`), `changeOwnerApprovalPin` `PUT /settings/owner-approval-pin`; `SettingsResponse`, `SettingsConflictDetails` (412 `details.current`), `GstMode`, `InvoiceSeriesKey`, `GSTIN_PATTERN`; `defineAdminEndpoint` accepts `ifMatch?: true`; `freeText` helper (04 §B.5); `settingsFixtures` (200, 400, 412, 409, 422). PR: _to be linked_.
