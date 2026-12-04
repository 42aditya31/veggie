import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint, freeText, tooLongMessage } from './common';

/**
 * Day close (04 §C.8). So far #38, reopening a closed day; counting and closing it (#34–#37) come
 * with the POS payments.
 */

export const DayCloseDateParams = z.object({ date: z.iso.date() });

export const ReopenDayCloseRequest = z.object({
  /** The design has no input for it, but the column keeps one. */
  reason: freeText(0, 120, tooLongMessage(120)).optional(),
});
export type ReopenDayCloseRequest = z.infer<typeof ReopenDayCloseRequest>;

export const ReopenDayCloseResponse = z.object({
  businessDate: z.iso.date(),
  status: z.literal('reopened'),
  reopenedBy: z.object({ id: z.number().int(), name: z.string() }),
  reopenedAt: z.iso.datetime(),
});
export type ReopenDayCloseResponse = z.infer<typeof ReopenDayCloseResponse>;

/** "Reopen · owner only" (#38). */
export const reopenDayClose = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/day-closes/{date}/reopen`,
  request: { params: DayCloseDateParams, body: ReopenDayCloseRequest },
  response: { 200: ReopenDayCloseResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'DAY_NOT_CLOSED'],
  auth: 'day_close:reopen',
});
