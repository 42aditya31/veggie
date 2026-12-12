import { hashKey, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  createExpense,
  deleteExpense,
  markExpensePaid,
  updateExpense,
  type CreateExpenseRequest,
  type MarkExpensePaidRequest,
  type UpdateExpenseRequest,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { expenseKeys } from './keys';

const FORM_CODES = [
  'VALIDATION_FAILED',
  'NOT_FOUND',
  'PRECONDITION_FAILED',
  'POSSIBLE_DUPLICATE_EXPENSE',
  'PAYROLL_ENTRY_READ_ONLY',
  'EXPENSE_ALREADY_PAID',
];

/** An expense change moves the book, the overview and the dashboard. Not awaited. */
function useInvalidateExpenses() {
  const client = useQueryClient();
  return () => {
    for (const queryKey of [expenseKeys.all, ['dashboard']]) {
      void client.invalidateQueries({ queryKey });
    }
  };
}

/** #60 "Save expense" / "Save bill" (Idem). */
export function useCreateExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ body, key }: { body: CreateExpenseRequest; key: string }) =>
      apiRequest(createExpense, { body, idempotencyKey: key }),
    meta: { handledCodes: FORM_CODES },
    onSettled: invalidate,
  });
}

/** #61 "Save changes": dirty fields + If-Match. */
export function useUpdateExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({
      code,
      version,
      body,
    }: {
      code: string;
      version: number;
      body: UpdateExpenseRequest;
    }) => apiRequest(updateExpense, { params: { code }, body, ifMatch: version }),
    meta: { handledCodes: FORM_CODES },
    onSettled: invalidate,
  });
}

/** #62 "Mark paid": If-Match and Idempotency-Key. */
export function useMarkExpensePaid() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({
      code,
      version,
      body,
      key,
    }: {
      code: string;
      version: number;
      body: MarkExpensePaidRequest;
      key: string;
    }) =>
      apiRequest(markExpensePaid, {
        params: { code },
        body,
        ifMatch: version,
        idempotencyKey: key,
      }),
    meta: { handledCodes: FORM_CODES },
    onSettled: invalidate,
  });
}

/** #63 two-tap "Delete" (Owner): If-Match. */
export function useDeleteExpense() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ code, version }: { code: string; version: number }) =>
      apiRequest(deleteExpense, { params: { code }, ifMatch: version }),
    meta: { handledCodes: ['NOT_FOUND', 'PRECONDITION_FAILED', 'PAYROLL_ENTRY_READ_ONLY'] },
    // Like useInvalidateExpenses, but a deleted expense's own query is left alone: its form is
    // still open while this runs, and asking for it again only answers 404 (BUG-003).
    onSettled: (_data, error, { code }) => {
      const gone = error === null ? hashKey(expenseKeys.detail(code)) : null;
      for (const queryKey of [expenseKeys.all, ['dashboard']]) {
        void client.invalidateQueries({ queryKey, predicate: (q) => q.queryHash !== gone });
      }
    },
  });
}
