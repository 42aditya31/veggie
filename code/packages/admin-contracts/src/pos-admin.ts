import { Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint, freeText, tooLongMessage } from './common';
import { CashierRole } from './employees';

/**
 * Counters and cashiers (04 §C.13): the counter list and its controls (#68–#76), the cashier list
 * and its controls (#77–#81). Admin writes only the control fields; the POS ends sessions.
 * Enabling a cashier (#79) gives a new PIN: a stored PIN is a salted hash, so whether it is still
 * unique cannot be checked (AB-OQ-19, decided 2026-12-06).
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

/** A count of things. "Today" in this file is the shop's business date in India (04 §C.0.1). */
const Count = z.number().int().nonnegative();

/** Derived (04 §C.13): locked, else offline (no heartbeat in 60 s), else billing (open session), else idle. */
export const TerminalStatus = z.enum(['billing', 'idle', 'offline', 'locked']);
export type TerminalStatus = z.infer<typeof TerminalStatus>;

/** Receipt printer paper width (OD-12). */
export const PrinterWidthMm = z.union([z.literal(58), z.literal(80)], {
  error: 'Pick 58 mm or 80 mm.',
});

/** A counter card (#68). PINs and device tokens are never part of it. */
export const TerminalRow = z.object({
  code: z.string(),
  name: z.string(),
  location: z.string(),
  deviceLabel: z.string(),
  printerWidthMm: PrinterWidthMm,
  locked: z.boolean(),
  status: TerminalStatus,
  isOnline: z.boolean(),
  /** A device of the current pairing has been seen. */
  paired: z.boolean(),
  deviceLastSeenAt: z.iso.datetime().nullable(),
  assignedCashier: z
    .object({ code: z.string(), shortName: z.string(), name: z.string() })
    .nullable(),
  /** The cashier with an open session on this counter, and since when. */
  signedIn: z
    .object({
      cashierCode: z.string(),
      shortName: z.string(),
      name: z.string(),
      since: z.iso.datetime(),
    })
    .nullable(),
  billsToday: Count,
  salesTodayPaise: Paise,
  lastBillAt: z.iso.datetime().nullable(),
  hasActivePairingCode: z.boolean(),
  /** `If-Match` for #70. */
  version: z.number().int(),
});
export type TerminalRow = z.infer<typeof TerminalRow>;

/** #68: every counter, ordered by code, and the KPI cards for today. */
export const TerminalsResponse = z.object({
  items: z.array(TerminalRow),
  summary: z.object({
    terminalsTotal: Count,
    /** Online and not locked. */
    onlineUnlocked: Count,
    /** Counters with status `billing`. */
    billingNow: Count,
    counterSalesTodayPaise: Paise,
    billsToday: Count,
    billEditsToday: Count,
    refundedTodayPaise: Paise,
    /** The code the next new counter would get (e.g. "POS-04"); a preview, not reserved. */
    nextTerminalCode: z.string(),
  }),
});
export type TerminalsResponse = z.infer<typeof TerminalsResponse>;

/** 412 `details.current` of #70. */
export const TerminalConflictDetails = z.object({ current: TerminalRow });

const TERMINAL_NAME_MESSAGE = 'Name the counter.';
const terminalName = freeText(1, 40, TERMINAL_NAME_MESSAGE, tooLongMessage(40));
/** Empty means "not set": the server stores its default text. */
const optionalLabel = freeText(0, 80, tooLongMessage(80), tooLongMessage(80)).optional();

/** "Add POS terminal" (#69). */
export const CreateTerminalRequest = z.object({
  name: terminalName,
  location: optionalLabel,
  deviceLabel: optionalLabel,
});
export type CreateTerminalRequest = z.infer<typeof CreateTerminalRequest>;

/** #70: only the fields sent change. */
export const UpdateTerminalRequest = z.object({
  name: terminalName.optional(),
  location: optionalLabel,
  deviceLabel: optionalLabel,
  printerWidthMm: PrinterWidthMm.optional(),
});
export type UpdateTerminalRequest = z.infer<typeof UpdateTerminalRequest>;

const PICK_CASHIER_MESSAGE = 'Pick an active cashier.';

/** "Assigned cashier" (#71): `null` is "— No cashier —". */
export const AssignCashierRequest = z.object({
  cashierCode: z.string({ error: PICK_CASHIER_MESSAGE }).min(1, PICK_CASHIER_MESSAGE).nullable(),
});
export type AssignCashierRequest = z.infer<typeof AssignCashierRequest>;

/** A cashier row (#77). "PIN ••••" is fixed text on the page: PINs are never sent. */
export const CashierRow = z.object({
  code: z.string(),
  name: z.string(),
  shortName: z.string(),
  role: CashierRole,
  active: z.boolean(),
  employee: z.object({ code: z.string() }).nullable(),
  /** The counter where this cashier has an open session. */
  counterNow: z.object({ terminalCode: z.string(), terminalName: z.string() }).nullable(),
  assignedTerminal: z.object({ code: z.string(), name: z.string() }).nullable(),
  /** Today, bills this cashier made (AB-OQ-18: edits and refunds on those bills, by anyone). */
  today: z.object({
    bills: Count,
    salesPaise: Paise,
    /** `null` when there is no bill. */
    averageBillPaise: Paise.nullable(),
    edits: Count,
    refundedPaise: Paise,
  }),
});
export type CashierRow = z.infer<typeof CashierRow>;

/** #77: every cashier, disabled ones too, and the "Cashier accounts" card. */
export const CashiersResponse = z.object({
  items: z.array(CashierRow),
  summary: z.object({
    active: Count,
    /** Active cashiers with an open session at a counter. */
    onDuty: Count,
    disabled: Count,
    /** The code the next new cashier would get (e.g. "CSH-005"); a preview, not reserved. */
    nextCashierCode: z.string(),
  }),
});
export type CashiersResponse = z.infer<typeof CashiersResponse>;

const NAME_OR_EMPLOYEE_MESSAGE = 'Enter a name or link an employee.';
const CASHIER_PIN_MESSAGE = 'PIN must be 4 digits.';

/**
 * "Create cashier" (#78). Without `pin` the server draws one. The name defaults to the linked
 * employee's; the first word becomes the short name.
 */
export const CreateCashierRequest = z
  .object({
    employeeCode: z.string().min(1).nullable().optional(),
    name: freeText(0, 80, NAME_OR_EMPLOYEE_MESSAGE, tooLongMessage(80)).optional(),
    pin: z
      .string({ error: CASHIER_PIN_MESSAGE })
      .regex(/^\d{4}$/, CASHIER_PIN_MESSAGE)
      .optional(),
    role: CashierRole,
    terminalCode: z.string().min(1).nullable().optional(),
  })
  .superRefine((body, ctx) => {
    if ((body.employeeCode ?? null) === null && (body.name ?? '') === '') {
      ctx.addIssue({ code: 'custom', path: ['name'], message: NAME_OR_EMPLOYEE_MESSAGE });
    }
  });
export type CreateCashierRequest = z.infer<typeof CreateCashierRequest>;

/** #78: the PIN is shown once, here. */
export const CreateCashierResponse = z.object({
  cashier: CashierRow,
  pin: z.string().regex(/^\d{4}$/),
});
export type CreateCashierResponse = z.infer<typeof CreateCashierResponse>;

export const listTerminals = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/terminals`,
  response: { 200: TerminalsResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'pos_admin:manage',
});

export const createTerminal = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/terminals`,
  request: { body: CreateTerminalRequest },
  response: { 201: TerminalRow },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'DUPLICATE_TERMINAL_NAME'],
  auth: 'pos_admin:manage',
});

export const updateTerminal = defineAdminEndpoint({
  method: 'PATCH',
  path: `${ADMIN_API_PREFIX}/terminals/{code}`,
  request: { params: TerminalCodeParams, body: UpdateTerminalRequest },
  response: { 200: TerminalRow },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'PRECONDITION_FAILED',
    'DUPLICATE_TERMINAL_NAME',
  ],
  auth: 'pos_admin:manage',
  ifMatch: true,
});

export const assignTerminalCashier = defineAdminEndpoint({
  method: 'PUT',
  path: `${ADMIN_API_PREFIX}/terminals/{code}/assigned-cashier`,
  request: { params: TerminalCodeParams, body: AssignCashierRequest },
  response: { 200: TerminalRow },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'pos_admin:manage',
});

/** #72–#76: no body; each answers the counter as it is now. Already in that state: 200, nothing written. */
const terminalAction = (action: 'lock' | 'unlock' | 'sign-out' | 'unpair') =>
  defineAdminEndpoint({
    method: 'POST',
    path: `${ADMIN_API_PREFIX}/terminals/{code}/${action}`,
    request: { params: TerminalCodeParams },
    response: { 200: TerminalRow },
    errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
    auth: 'pos_admin:manage',
  });

export const lockTerminal = terminalAction('lock');
export const unlockTerminal = terminalAction('unlock');
/** #74: ends the open session (if any) and clears the assigned cashier. */
export const signOutTerminal = terminalAction('sign-out');
/** #76: every paired device stops working; live pairing codes end. */
export const unpairTerminal = terminalAction('unpair');

export const listCashiers = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/cashiers`,
  response: { 200: CashiersResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'pos_admin:manage',
});

export const createCashier = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/cashiers`,
  request: { body: CreateCashierRequest },
  response: { 201: CreateCashierResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'DUPLICATE_CASHIER_NAME',
    'DUPLICATE_CASHIER_PIN',
    'EMPLOYEE_INACTIVE',
    'EMPLOYEE_ALREADY_HAS_LOGIN',
    'ASSIGN_TERMINAL_LOCKED',
    'RATE_LIMITED',
  ],
  auth: 'pos_admin:manage',
});

/**
 * #79: enabling gives the cashier a new 4-digit PIN, shown once, that no active cashier and not
 * the owner approval PIN uses. Already active: 200 without a PIN, nothing written.
 */
export const EnableCashierResponse = z.object({
  cashier: CashierRow,
  pin: z
    .string()
    .regex(/^\d{4}$/)
    .optional(),
});
export type EnableCashierResponse = z.infer<typeof EnableCashierResponse>;

export const enableCashier = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/cashiers/{code}/enable`,
  request: { params: CashierCodeParams },
  response: { 200: EnableCashierResponse },
  errors: [
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'EMPLOYEE_INACTIVE',
    'DUPLICATE_CASHIER_NAME',
    'RATE_LIMITED',
  ],
  auth: 'pos_admin:manage',
});

export const disableCashier = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/cashiers/{code}/disable`,
  request: { params: CashierCodeParams },
  response: { 200: CashierRow },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'pos_admin:manage',
});
