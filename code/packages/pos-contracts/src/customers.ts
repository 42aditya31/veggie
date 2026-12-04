import { MobileNumber } from '@vp/api-core';
import { z } from 'zod';

import { definePosEndpoint, Paise, POS_API_PREFIX } from './common';

/** Customer lookup #10 (06 §C.6): matches appear from 4 typed digits. */

export const CustomerLookupQuery = z
  .object({ digits: z.string().regex(/^\d{4,10}$/, 'Type at least 4 digits.') })
  .strict();
export type CustomerLookupQuery = z.infer<typeof CustomerLookupQuery>;

export const CustomerMatch = z.object({
  id: z.number().int(),
  mobile: MobileNumber,
  name: z.string(),
  /** The name is the placeholder "Customer": the cashier may type a real one. */
  nameIsPlaceholder: z.boolean(),
  /** The "Udhaar ₹1,200" chip when above 0 (informational only in v1). */
  udhaarDuePaise: Paise,
  exact: z.boolean(),
});

export const CustomerLookupResponse = z.object({ items: z.array(CustomerMatch).max(3) });
export type CustomerLookupResponse = z.infer<typeof CustomerLookupResponse>;

export const lookupCustomers = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/customers/lookup`,
  request: { query: CustomerLookupQuery },
  response: { 200: CustomerLookupResponse },
  errors: [
    'VALIDATION_FAILED',
    'RATE_LIMITED',
    'UNAUTHENTICATED',
    'SESSION_ENDED',
    'DEVICE_NOT_PAIRED',
  ],
  auth: 'session',
});
