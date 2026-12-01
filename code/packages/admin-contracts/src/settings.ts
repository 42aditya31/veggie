import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint, freeText } from './common';

/** Settings endpoints #87–#89 (04 §C.15; OD-14 GST, OD-16 shop profile, OD-36 counter rules). */

export const GstMode = z.enum(['none', 'regular']);
export type GstMode = z.infer<typeof GstMode>;

/** The series listed under "Invoice series": counter bills, credit notes, udhaar receipts. */
export const InvoiceSeriesKey = z.enum(['VP-C', 'VP-R', 'VP-P']);
export type InvoiceSeriesKey = z.infer<typeof InvoiceSeriesKey>;

/**
 * Everything a receipt preview needs, readable by both roles (#87). PIN hashes are never sent:
 * `ownerApprovalPinSet` is always true because the row always holds one.
 */
export const SettingsResponse = z.object({
  shopName: z.string(),
  shopPhone: z.string(),
  shopAddress: z.string(),
  gstMode: GstMode,
  gstin: z.string().nullable(),
  upiId: z.string(),
  editLimitPaise: z.number().int().nonnegative(),
  ownerApprovalPinSet: z.literal(true),
  /** The next number of each series in the current financial year, e.g. "VP-C-2627-000213". */
  numberSeries: z.array(
    z.object({ key: InvoiceSeriesKey, fyCode: z.string(), nextCode: z.string() }),
  ),
  /** `updated_at` in epoch ms; send it back as `If-Match: "<version>"` (04 §C.0.1). */
  version: z.number().int().nonnegative(),
});
export type SettingsResponse = z.infer<typeof SettingsResponse>;

/** `412 PRECONDITION_FAILED` details: the settings as they are now. */
export const SettingsConflictDetails = z.object({ current: SettingsResponse });

export const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PHONE_MESSAGE = 'Enter a valid phone number.';
const GSTIN_MESSAGE = 'Enter a valid GSTIN.';
const UPI_MESSAGE = 'Enter a valid UPI ID, e.g. veggiepoint@okaxis.';
const EDIT_LIMIT_MESSAGE = 'Enter an amount between ₹0 and ₹1,00,000.';

/**
 * "Save settings" and the GST switch send only the fields that changed (03 §C.17). Fields are
 * declared in the form's validation order (04 §B.5). Turning on Regular GST also needs a GSTIN,
 * stored or sent with it; the server checks that ("Enter the GSTIN.").
 */
export const UpdateSettingsRequest = z.object({
  shopName: freeText(1, 60, 'Enter the shop name.').optional(),
  shopPhone: z
    .string({ error: PHONE_MESSAGE })
    .trim()
    .regex(/^[0-9 +-]{6,20}$/, PHONE_MESSAGE)
    .optional(),
  shopAddress: freeText(1, 300, 'Enter the address printed on bills.').optional(),
  gstMode: GstMode.optional(),
  gstin: z
    .string({ error: GSTIN_MESSAGE })
    .trim()
    .regex(GSTIN_PATTERN, GSTIN_MESSAGE)
    .nullable()
    .optional(),
  upiId: z
    .string({ error: UPI_MESSAGE })
    .trim()
    .regex(/^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$/, UPI_MESSAGE)
    .optional(),
  editLimitPaise: z
    .number({ error: EDIT_LIMIT_MESSAGE })
    .int(EDIT_LIMIT_MESSAGE)
    .min(0, EDIT_LIMIT_MESSAGE)
    .max(10_000_000, EDIT_LIMIT_MESSAGE)
    .optional(),
});
export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequest>;

const CURRENT_PIN_MESSAGE = 'Enter your 6-digit PIN.';
const NEW_PIN_MESSAGE = 'PIN must be 4 digits.';

/**
 * "Change owner approval PIN" (#89): the owner re-enters their 6-digit back-office PIN, then
 * picks the 4-digit PIN used at the counter to approve bill edits (03 §C.17).
 */
export const ChangeOwnerApprovalPinRequest = z.object({
  currentPin: z.string({ error: CURRENT_PIN_MESSAGE }).regex(/^\d{6}$/, CURRENT_PIN_MESSAGE),
  newPin: z.string({ error: NEW_PIN_MESSAGE }).regex(/^\d{4}$/, NEW_PIN_MESSAGE),
});
export type ChangeOwnerApprovalPinRequest = z.infer<typeof ChangeOwnerApprovalPinRequest>;

export const getSettings = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/settings`,
  response: { 200: SettingsResponse },
  errors: ['UNAUTHENTICATED'],
  auth: 'authenticated',
});

export const updateSettings = defineAdminEndpoint({
  method: 'PATCH',
  path: `${ADMIN_API_PREFIX}/settings`,
  request: { body: UpdateSettingsRequest },
  response: { 200: SettingsResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'PRECONDITION_FAILED'],
  auth: 'settings:edit',
  ifMatch: true,
});

export const changeOwnerApprovalPin = defineAdminEndpoint({
  method: 'PUT',
  path: `${ADMIN_API_PREFIX}/settings/owner-approval-pin`,
  request: { body: ChangeOwnerApprovalPinRequest },
  response: { 204: z.undefined() },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'WRONG_PIN',
    'DUPLICATE_CASHIER_PIN',
    'LOCKED',
    'RATE_LIMITED',
  ],
  auth: 'settings:edit',
});
