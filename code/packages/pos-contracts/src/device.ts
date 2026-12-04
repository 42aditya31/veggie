import { SessionEndedReason } from '@vp/api-core';
import { z } from 'zod';

import { definePosEndpoint, Instant, POS_API_PREFIX } from './common';

/** Device endpoints #1–#3 (06 §C.1, §C.13, §B.9). */

export const PAIRING_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
/** [Decision] copy (06 §C.1). */
export const PAIRING_CODE_MESSAGE = 'Enter the 8-character code from the back office.';

/** As typed: upper-cased, spaces and hyphens removed, then 8 characters of the alphabet (K3). */
export const PairingCode = z
  .string({ error: PAIRING_CODE_MESSAGE })
  .max(20, PAIRING_CODE_MESSAGE)
  .transform((raw) => raw.toUpperCase().replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/, PAIRING_CODE_MESSAGE));

export const PairDeviceRequest = z.object({ pairingCode: PairingCode }).strict();
export type PairDeviceRequest = z.input<typeof PairDeviceRequest>;

export const PrinterWidthMm = z.union([z.literal(58), z.literal(80)]);

export const PairedTerminal = z.object({
  code: z.string(),
  name: z.string(),
  location: z.string(),
  printerWidthMm: PrinterWidthMm,
});

export const PairDeviceResponse = z.object({ terminal: PairedTerminal });
export type PairDeviceResponse = z.infer<typeof PairDeviceResponse>;

/** Counter configuration: printer width, shop header and UPI id (06 §C.13). */
export const DeviceConfigResponse = z.object({
  terminal: PairedTerminal,
  shop: z.object({
    name: z.string(),
    phone: z.string(),
    /** May contain line breaks, which the receipt keeps. */
    address: z.string(),
    upiId: z.string(),
    gstMode: z.enum(['none', 'regular']),
    gstin: z.string().nullable(),
  }),
  device: z.object({ id: z.number().int(), pairedAt: Instant }),
});
export type DeviceConfigResponse = z.infer<typeof DeviceConfigResponse>;

export const HeartbeatRequest = z.object({ appVersion: z.string().trim().min(1).max(32) }).strict();
export type HeartbeatRequest = z.infer<typeof HeartbeatRequest>;

/** The session state, reported in the body: a heartbeat never answers 401 SESSION_ENDED. */
export const HeartbeatResponse = z.object({
  serverTime: Instant,
  minClientVersion: z.string(),
  session: z.object({
    state: z.enum(['none', 'active', 'ended']),
    reason: SessionEndedReason.optional(),
    message: z.string().optional(),
  }),
});
export type HeartbeatResponse = z.infer<typeof HeartbeatResponse>;

export const pairDevice = definePosEndpoint({
  method: 'POST',
  path: `${POS_API_PREFIX}/device/pairing`,
  request: { body: PairDeviceRequest },
  response: { 201: PairDeviceResponse },
  errors: ['VALIDATION_FAILED', 'PAIRING_CODE_INVALID', 'RATE_LIMITED'],
  auth: 'none',
});

export const getDevice = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/device`,
  response: { 200: DeviceConfigResponse },
  errors: ['DEVICE_NOT_PAIRED'],
  auth: 'device',
});

export const heartbeat = definePosEndpoint({
  method: 'POST',
  path: `${POS_API_PREFIX}/device/heartbeat`,
  request: { body: HeartbeatRequest },
  response: { 200: HeartbeatResponse },
  errors: ['VALIDATION_FAILED', 'DEVICE_NOT_PAIRED'],
  auth: 'device',
});
