import { z } from 'zod';

/**
 * Primitive wire schemas shared by both APIs (13 §2.1, 13 §3). They carry no product copy:
 * each contract adds the message its screen shows (Admin and POS word the mobile error
 * differently).
 */

/** A mobile number on the wire: exactly 10 digits, first digit 6–9 (14 §1). */
export const MOBILE_NUMBER_PATTERN = /^[6-9]\d{9}$/;
export const MobileNumber = z.string().regex(MOBILE_NUMBER_PATTERN);

/** Money: whole paise (02 §9 F1). Each contract adds limits and its screen's copy. */
export const Paise = z.number().int();

/** A shop day, `YYYY-MM-DD` in India time (13 §3). */
export const BusinessDate = z.iso.date();
