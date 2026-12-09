import { useMutation, useQueryClient } from '@tanstack/react-query';
import { approveDayClose, type ApproveDayCloseRequest, reopenDayClose } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { dayCloseKeys, paymentKeys } from './keys';

function useInvalidateDay() {
  const client = useQueryClient();
  return () => {
    for (const queryKey of [dayCloseKeys.all, paymentKeys.all, ['dashboard']]) {
      void client.invalidateQueries({ queryKey });
    }
  };
}

/** #37 "Approve day close": one Idempotency-Key per press, reused on a retry of that press. */
export function useApproveDayClose() {
  const invalidate = useInvalidateDay();
  return useMutation({
    mutationFn: (v: { body: ApproveDayCloseRequest; key: string }) =>
      apiRequest(approveDayClose, { body: v.body, idempotencyKey: v.key }),
    meta: {
      handledCodes: [
        'VALIDATION_FAILED',
        'DAY_ALREADY_CLOSED',
        'DAY_CLOSE_REASON_REQUIRED',
        'IDEMPOTENCY_KEY_REUSED',
      ],
    },
    onSettled: invalidate,
  });
}

/** #38 "Reopen · owner only". */
export function useReopenDay() {
  const invalidate = useInvalidateDay();
  return useMutation({
    mutationFn: (v: { date: string; reason: string }) =>
      apiRequest(reopenDayClose, {
        params: { date: v.date },
        body: v.reason === '' ? {} : { reason: v.reason },
      }),
    meta: { handledCodes: ['VALIDATION_FAILED', 'NOT_FOUND', 'DAY_NOT_CLOSED'] },
    onSettled: invalidate,
  });
}
