import { type EndpointContract, MOBILE_NUMBER_PATTERN } from '@vp/api-core';
import { z } from 'zod';

/** Prefix of every POS API path (06 §B.2, 13 §3). */
export const POS_API_PREFIX = '/api/pos/v1';

/**
 * Who may call an endpoint (06 §B.2): `none`; `device` = a paired counter browser
 * (`vp_pos_device`); `session` = a paired device with a signed-in cashier (`vp_pos_sid`);
 * `session-optional` = device required, the session read without validity checks (sign-out).
 */
export type PosAuth = 'none' | 'device' | 'session' | 'session-optional';

/** `defineEndpoint` for the POS API: `auth` must be a {@link PosAuth}. */
export const definePosEndpoint = <const T extends EndpointContract & { readonly auth: PosAuth }>(
  contract: T,
): T => contract;

/** Money on the POS wire: whole, non-negative paise (06 §B.5). */
export const Paise = z.number().int().nonnegative().max(9_999_999_999);
/** A signed money difference: refunds are negative. */
export const SignedPaise = z.number().int().min(-9_999_999_999).max(9_999_999_999);
/** A line quantity in milli-units: ≤ 999.999 kg or units (PB-OQ-11). */
export const QtyMilli = z.number().int().positive().max(999_999);

export const UNITS = ['kg', 'g', 'piece', 'bunch', 'dozen', 'packet'] as const;
export const Unit = z.enum(UNITS);
export type Unit = z.infer<typeof Unit>;
/** Units sold by weight; the rest are counted in whole units (06 §C.7 step 1). */
export const WEIGHED_UNITS: readonly Unit[] = ['kg', 'g'];

export const ENTRY_MODES = ['scale', 'typed_weight', 'typed_amount', 'count'] as const;
export const EntryMode = z.enum(ENTRY_MODES);
export type EntryMode = z.infer<typeof EntryMode>;

export const PaymentMode = z.enum(['cash', 'upi', 'credit']);
export type PaymentMode = z.infer<typeof PaymentMode>;

export const CashierRole = z.enum(['cashier', 'manager']);
export type CashierRole = z.infer<typeof CashierRole>;

/** `VP-C-2627-000213` (14 §4.1). */
export const BillNo = z.string().regex(/^VP-C-\d{4}-\d{6}$/);
/** `VP-R-2627-000045`. */
export const CreditNoteNo = z.string().regex(/^VP-R-\d{4}-\d{6}$/);
export const BusinessDate = z.iso.date();
export const Instant = z.iso.datetime();

/** [Confirmed] copy of the customer-mobile modal (06 §C.7). */
export const MOBILE_MESSAGE = 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.';
export const CustomerMobile = z
  .string({ error: MOBILE_MESSAGE })
  .regex(MOBILE_NUMBER_PATTERN, MOBILE_MESSAGE);

/** U+0000–U+001F are never part of typed text (06 §F.5). */
const hasControlCharacter = (value: string): boolean => {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) < 0x20) return true;
  }
  return false;
};

/** Typed free text: trimmed, `min`–`max` characters, no control characters. */
export const freeText = (min: number, max: number, message: string) =>
  z
    .string({ error: message })
    .trim()
    .min(min, message)
    .max(max, message)
    .refine((value) => !hasControlCharacter(value), message);

export const TerminalRef = z.object({ code: z.string(), name: z.string() });
export const CashierRef = z.object({ code: z.string(), name: z.string(), shortName: z.string() });
