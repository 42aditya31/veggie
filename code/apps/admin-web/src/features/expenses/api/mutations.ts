import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  setAdvanceEmi,
  updateExpenseBudgets,
  type UpdateExpenseBudgetsRequest,
} from '@vp/admin-contracts';

import { apiRequest, isApiError } from '@/shared/api';
import { toastBus } from '@/shared/ui';

import { budgetKeys, expenseKeys } from './keys';

/** #67 "Save budgets": the overview recomputes its budget block. */
export function useSaveBudgets() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateExpenseBudgetsRequest) => apiRequest(updateExpenseBudgets, { body }),
    meta: { handledCodes: ['VALIDATION_FAILED'] },
    onSuccess: (saved) => {
      client.setQueryData(budgetKeys.all, saved);
    },
    // Only the overview's budget block changes (03 B.8.3); an open expense form is left alone.
    onSettled: () => {
      void client.invalidateQueries({ queryKey: [...expenseKeys.all, 'overview'] });
    },
  });
}

/** #47 EMI −/+ (Owner, `advances:change_emi`): no toast; figures refresh. */
export function useSetEmi() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ code, advanceEmiPaise }: { code: string; advanceEmiPaise: number }) =>
      apiRequest(setAdvanceEmi, { params: { code }, body: { advanceEmiPaise } }),
    meta: { handledCodes: ['VALIDATION_FAILED', 'EMI_OUT_OF_RANGE', 'NOT_FOUND'] },
    onError: (error) => {
      if (isApiError(error) && error.status < 500 && error.code !== 'NETWORK') {
        toastBus.show({ tone: 'error', text: error.message });
      }
    },
    // Awaited: the steppers stay busy until the list shows the new deduction, so a quick second
    // press never sends a value worked out from the old one.
    onSettled: () =>
      Promise.all(
        [['advances'], ['employees'], expenseKeys.all, ['dashboard']].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
