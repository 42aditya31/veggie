import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint } from './common';

/**
 * Counters and cashiers (04 §C.13). So far the actions that need no POS data: #75 a one-time
 * pairing code for a counter, and #81 a new PIN for a cashier. The lists (#68, #77) and the
 * commands that answer with a counter or cashier row come with the POS tables.
 */

export const TerminalCodeParams = z.object({ code: z.string().min(1).max(20) });
export const CashierCodeParams = z.object({ code: z.string().min(1).max(20) });

/** Letters and digits that cannot be mistaken for each other (no 0/O, 1/I/L). */
export const PAIRING_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PAIRING_CODE = new RegExp(`^[${PAIRING_CODE_ALPHABET}]{4}-[${PAIRING_CODE_ALPHABET}]{4}$`);

/** #75: shown once, good for 15 minutes; never logged. */
export const PairingCodeResponse = z.object({
  code: z.string().regex(PAIRING_CODE),
  expiresAt: z.iso.datetime(),
});
export type PairingCodeResponse = z.infer<typeof PairingCodeResponse>;

/** #81: the new 4-digit PIN, shown once. */
export const ResetCashierPinResponse = z.object({
  cashierCode: z.string(),
  pin: z.string().regex(/^\d{4}$/),
});
export type ResetCashierPinResponse = z.infer<typeof ResetCashierPinResponse>;

export const createPairingCode = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/terminals/{code}/pairing-codes`,
  request: { params: TerminalCodeParams },
  response: { 201: PairingCodeResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'RATE_LIMITED'],
  auth: 'pos_admin:manage',
});

export const resetCashierPin = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/cashiers/{code}/pin-reset`,
  request: { params: CashierCodeParams },
  response: { 200: ResetCashierPinResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'RATE_LIMITED'],
  auth: 'pos_admin:manage',
});
