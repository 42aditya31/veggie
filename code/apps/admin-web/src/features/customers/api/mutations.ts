import { useMutation, useQueryClient } from '@tanstack/react-query';
import { receiveUdhaarPayment } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { customerKeys } from './keys';

/** #30 "Confirm payment": one Idempotency-Key per press; refreshes the customer, payments, dashboard. */
export function useReceiveUdhaar() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: number; amountPaise: number; key: string }) =>
      apiRequest(receiveUdhaarPayment, {
        params: { id: v.id },
        body: { amountPaise: v.amountPaise },
        idempotencyKey: v.key,
      }),
    meta: {
      handledCodes: [
        'VALIDATION_FAILED',
        'NOT_FOUND',
        'UDHAAR_AMOUNT_INVALID',
        'IDEMPOTENCY_KEY_REUSED',
      ],
    },
    onSettled: () => {
      for (const queryKey of [customerKeys.all, ['payments'], ['day-close'], ['dashboard']]) {
        void client.invalidateQueries({ queryKey });
      }
    },
  });
}
