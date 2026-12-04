import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  addEmployee,
  openPayPeriod,
  payAdvance,
  payEmployee,
  updateEmployee,
  type AddEmployeeRequest,
  type OpenPayPeriodRequest,
  type PayAdvanceRequest,
  type PayEmployeeRequest,
  type UpdateEmployeeRequest,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { advanceKeys, employeeKeys, payPeriodKeys } from './keys';

/** Money and staff changes move employees, pay months, advances, expenses, the dashboard, staff. */
function useInvalidatePayroll() {
  const client = useQueryClient();
  return () => {
    for (const queryKey of [
      employeeKeys.all,
      payPeriodKeys.all,
      advanceKeys.all,
      ['expenses'],
      ['dashboard'],
      ['staff'],
      ['cashiers'],
    ]) {
      void client.invalidateQueries({ queryKey });
    }
  };
}

const PAY_CODES = [
  'VALIDATION_FAILED',
  'NOT_FOUND',
  'EMPLOYEE_INACTIVE',
  'NO_OPEN_PAY_PERIOD',
  'SALARY_ALREADY_PAID',
  'SALARY_EXCEEDS_REMAINING',
  'ADVANCE_EXCEEDS_SALARY',
];

/** #46 pay form (Idem). */
export function usePayEmployee() {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: ({ code, body, key }: { code: string; body: PayEmployeeRequest; key: string }) =>
      apiRequest(payEmployee, { params: { code }, body, idempotencyKey: key }),
    meta: { handledCodes: PAY_CODES },
    onSettled: invalidate,
  });
}

/** #50 "Pay advance" (Idem). */
export function usePayAdvance() {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: ({ body, key }: { body: PayAdvanceRequest; key: string }) =>
      apiRequest(payAdvance, { body, idempotencyKey: key }),
    meta: { handledCodes: PAY_CODES },
    onSettled: invalidate,
  });
}

/** #49 "Open {Mon YYYY}". */
export function useOpenPayPeriod() {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: (body: OpenPayPeriodRequest) => apiRequest(openPayPeriod, { body }),
    meta: { handledCodes: ['VALIDATION_FAILED', 'PAY_PERIOD_EXISTS'] },
    onSettled: invalidate,
  });
}

/** #44 "Add employee": the answer may carry a PIN, so it is never cached (03 C.18.3). */
export function useAddEmployee() {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: (body: AddEmployeeRequest) => apiRequest(addEmployee, { body }),
    meta: {
      handledCodes: ['VALIDATION_FAILED', 'DUPLICATE_EMPLOYEE_MOBILE', 'DUPLICATE_CASHIER_NAME'],
    },
    gcTime: 0,
    onSettled: invalidate,
  });
}

/** #45 "Save changes": dirty fields + If-Match. */
export function useUpdateEmployee() {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: ({
      code,
      version,
      body,
    }: {
      code: string;
      version: number;
      body: UpdateEmployeeRequest;
    }) => apiRequest(updateEmployee, { params: { code }, body, ifMatch: version }),
    meta: {
      handledCodes: [
        'VALIDATION_FAILED',
        'NOT_FOUND',
        'PRECONDITION_FAILED',
        'DUPLICATE_EMPLOYEE_MOBILE',
      ],
    },
    onSettled: invalidate,
  });
}
