import { z } from 'zod';

/**
 * Real-time event payloads (13 §7): one schema per event type, shared by every emitter and by
 * both frontends. Payloads carry ids and change kinds only, never cost, margin, salary, PINs or
 * pairing codes (04 §C.16.3). Types are added with the feature that first emits them.
 */

/** Settings that changed (04 §C.16.3, #88 and #89). The POS rereads them at the next use. */
export const SETTINGS_FIELDS = [
  'shopName',
  'shopPhone',
  'shopAddress',
  'gstMode',
  'gstin',
  'upiId',
  'editLimit',
  'ownerApprovalPin',
] as const;
export const SettingsUpdatedPayload = z.object({ fields: z.array(z.enum(SETTINGS_FIELDS)) });

/** Payload schema by event type: the outbox validates against it before insert. */
export const EVENT_PAYLOADS = {
  'settings.updated': SettingsUpdatedPayload,
} as const;

export type AppEventType = keyof typeof EVENT_PAYLOADS;
export type AppEventPayload<T extends AppEventType> = z.infer<(typeof EVENT_PAYLOADS)[T]>;
