import { z } from 'zod';

import { BillNo, CashierRole, definePosEndpoint, Instant, Paise, POS_API_PREFIX } from './common';

/** Session endpoints #4–#8 (06 §C.2–C.4, §C.12). */

export const SignInTerminal = z.object({
  code: z.string(),
  name: z.string(),
  location: z.string(),
  status: z.enum(['free', 'in_use', 'locked']),
  inUseBy: z.object({ cashierCode: z.string(), shortName: z.string() }).nullable(),
  assignedCashierCode: z.string().nullable(),
  /** Only the device's own counter, when not locked (PB-OQ-2). */
  selectable: z.boolean(),
});

export const SignInCashier = z.object({
  code: z.string(),
  name: z.string(),
  shortName: z.string(),
  role: CashierRole,
});

/** "Sign in to a counter": counters and active cashiers; never PINs or mobiles. */
export const SessionOptionsResponse = z.object({
  pairedTerminalCode: z.string(),
  terminals: z.array(SignInTerminal),
  cashiers: z.array(SignInCashier),
});
export type SessionOptionsResponse = z.infer<typeof SessionOptionsResponse>;

/**
 * Deliberately permissive (06 §B.5): the server applies the confirmed checks in order and
 * returns the first failing message ("Pick a counter", "Pick your name", "Enter your 4-digit PIN").
 */
export const SignInRequest = z
  .object({
    terminalCode: z.string().max(10).optional(),
    cashierCode: z.string().max(10).optional(),
    pin: z.string().max(8).optional(),
  })
  .strict();
export type SignInRequest = z.infer<typeof SignInRequest>;

const SessionBlock = {
  session: z.object({ id: z.number().int(), startedAt: Instant }),
  terminal: z.object({ code: z.string(), name: z.string(), location: z.string() }),
  cashier: SignInCashier,
};

export const SignInResponse = z.object(SessionBlock);
export type SignInResponse = z.infer<typeof SignInResponse>;

/** Session restore on reload, plus the edit policy for the approval preview (06 §C.12). */
export const SessionResponse = z.object({
  ...SessionBlock,
  edit: z.object({ limitPaise: Paise, approverNames: z.array(z.string()) }),
});
export type SessionResponse = z.infer<typeof SessionResponse>;

/** Cashier menu: "My bills today", "My sales" and the next-bill preview (06 §C.12). */
export const SessionSummaryResponse = z.object({
  ...SessionBlock,
  billsToday: z.number().int().nonnegative(),
  salesTodayPaise: Paise,
  nextBillNoPreview: BillNo,
});
export type SessionSummaryResponse = z.infer<typeof SessionSummaryResponse>;

const SESSION_ERRORS = ['UNAUTHENTICATED', 'SESSION_ENDED', 'DEVICE_NOT_PAIRED'] as const;

export const getSessionOptions = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/session/options`,
  response: { 200: SessionOptionsResponse },
  errors: ['DEVICE_NOT_PAIRED'],
  auth: 'device',
});

export const signIn = definePosEndpoint({
  method: 'POST',
  path: `${POS_API_PREFIX}/session`,
  request: { body: SignInRequest },
  response: { 201: SignInResponse },
  errors: [
    'VALIDATION_FAILED',
    'DEVICE_NOT_PAIRED',
    'TERMINAL_NOT_PAIRED',
    'TERMINAL_ASSIGNED_TO_OTHER',
    'WRONG_PIN',
    'TERMINAL_LOCKED',
    'LOCKED',
    'RATE_LIMITED',
    'BUSY_RETRY',
  ],
  auth: 'device',
});

export const getSession = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/session`,
  response: { 200: SessionResponse },
  errors: SESSION_ERRORS,
  auth: 'session',
});

export const getSessionSummary = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/session/summary`,
  response: { 200: SessionSummaryResponse },
  errors: SESSION_ERRORS,
  auth: 'session',
});

export const signOut = definePosEndpoint({
  method: 'DELETE',
  path: `${POS_API_PREFIX}/session`,
  response: { 204: z.undefined() },
  errors: ['DEVICE_NOT_PAIRED'],
  auth: 'session-optional',
});
