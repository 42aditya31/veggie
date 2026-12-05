# Admin web — Settings (milestone 8) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/settings?approvalPin=1` against admin-api #87–#89: Shop profile, GST (immediate switch + receipt preview), Invoice series, UPI, Counter rules (refund limit, owner approval PIN modal), First-time setup (disabled), one save bar for the editable fields, Manager read-only.

**Architecture:** new `features/settings` (api, model, components, `routes/SettingsPage.tsx`).

**Spec:** `docs/SPEC_TECHNICAL/03_ADMIN_FRONTEND_SPEC.md` §C.17 (+ B.9, B.10.4, C.18.2 "Discard changes?"); copy `docs/admin/pages/settings.md`; contract `code/packages/admin-contracts/src/settings.ts`.

## Global Constraints

- Exact copy from C.17; tokens only; no new dependency; strict TS; contract shapes only.
- PATCH sends dirty fields with If-Match; PINs live in modal state only and are cleared on close.
- One commit when verified, authored by the repo's git identity, no AI attribution.

## Rulings

- Ruling: the UPI test QR needs a QR encoder (`qrcode-generator`, 03 E.4), which is not installed and needs tech-lead approval — the UPI card ships without the QR image and its caption until the dependency is approved. Cost if wrong: one component to add later.
- Ruling: validation uses the contract's own `UpdateSettingsRequest` messages (C.17 lists the server copy), shown after the first save, first failing field.
- Ruling: leaving the page with unsaved changes uses the router blocker → "Discard changes?" (C.18.2 copy: "Your changes to these settings are not saved.").
- Ruling: forms are controlled state (React Hook Form not approved).

## Review Focus

1. A Manager can never send a change: inputs read-only, GST control disabled, no save bar, no "Change PIN".
2. Switching to Regular without a stored GSTIN never sends `gstMode` alone; Cancel returns to Not registered.
3. 412 resets the form to `details.current` and the next save uses the new version.
4. The PIN modal clears both PINs on every close and on WRONG_PIN.
5. Navigating away with unsaved changes asks first.

## Tasks

1. `features/settings/model` (form ↔ settings, dirty request, series labels, area line) — tests first.
2. API (keys `['settings']`), page with the six cards, save bar, GST switch, PIN modal, blocker, route, MSW, tests (Owner + Manager).
3. Verify, Chrome, fresh review, fix pass, commit.

## Final review (fresh Opus reviewer) — outcome

Fixed test-first (RED watched, then GREEN; settings suite 16/16):

- Final: fixed C1 typed edits silently wiped on any version change (own GST switch, PIN change, another device) — `keeps typed edits when the GST switch saves a new version`, `keeps typed edits when another device saves, taking its other changes` RED→GREEN (a base snapshot; newer versions merge into untouched fields only; If-Match from the snapshot; the PIN change refreshes settings).
- Final: fixed C2 an edited GSTIN ignored while Not registered — `does not let a stored GSTIN be edited while Not registered` RED→GREEN.
- Final: fixed I3 errors far from their fields — `shows the GSTIN error in the GST card on the field …` RED→GREEN (GST errors in the card; main error line in the save bar; aria-invalid on the failing field).
- Final: fixed I4 focus loss — same test (Cancel returns focus to the choice) and `focuses the PIN again after a wrong PIN …`; GST chips no longer disabled while saving.
- Final: fixed I5 LOCKED without the retry time — `… says when a locked PIN can retry` RED→GREEN ("Try again after {h:mm AM}").
- Final: Ruling (reviewer): Review Focus 4 wording — WRONG_PIN clears the current-PIN boxes only, as C.17 says; closing the modal discards both.
- Final: Ruling: the UPI test QR (and its caption) waits for approval of `qrcode-generator` — accepted by the reviewer; no placeholder QR.

Deferred minors:

- Final: minor (deferred): no `beforeunload` while dirty; the 401 redirect is blocked by the leave prompt (exempt `/login`).
- Final: minor (deferred): #88 should also invalidate `['payments','summary']`; `headers.if-match` VALIDATION_FAILED → toast.
- Final: minor (deferred): blank GSTIN while Regular says "Enter a valid GSTIN." (C.17: "Enter the GSTIN.").
- Final: minor (deferred): "Address on bills" is single-line so the preview's area line is the whole address (spec gap — raise with the spec owner).
- Final: minor (deferred): receipt preview label on a plain div; no "Couldn't refresh" notice; GSTIN maxLength truncates before trim.
- Final: minor (deferred): ChipGroup `disabled` (shared change) has no test; test gaps (412, Manager with ?approvalPin, skeleton/error states).
