import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  assignTerminalCashier,
  createCashier,
  createPairingCode,
  createTerminal,
  disableCashier,
  enableCashier,
  lockTerminal,
  resetCashierPin,
  signOutTerminal,
  unlockTerminal,
  unpairTerminal,
  updateTerminal,
  type CreateCashierRequest,
  type CreateTerminalRequest,
  type UpdateTerminalRequest,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { cashierKeys, terminalKeys } from './keys';

/** Counter and cashier changes move both lists, the staff cards and the dashboard. */
function useInvalidatePos() {
  const client = useQueryClient();
  return () => {
    for (const queryKey of [
      terminalKeys.all,
      cashierKeys.all,
      ['staff', 'overview'],
      ['dashboard'],
    ]) {
      void client.invalidateQueries({ queryKey });
    }
  };
}

/** #69 "Add POS terminal". */
export function useCreateTerminal() {
  const invalidate = useInvalidatePos();
  return useMutation({
    mutationFn: (body: CreateTerminalRequest) => apiRequest(createTerminal, { body }),
    meta: { handledCodes: ['VALIDATION_FAILED', 'DUPLICATE_TERMINAL_NAME'] },
    onSettled: invalidate,
  });
}

/** #70 "Edit {Counter}": only the changed fields, with If-Match. */
export function useUpdateTerminal() {
  const invalidate = useInvalidatePos();
  return useMutation({
    mutationFn: (v: { code: string; version: number; body: UpdateTerminalRequest }) =>
      apiRequest(updateTerminal, { params: { code: v.code }, body: v.body, ifMatch: v.version }),
    meta: {
      handledCodes: [
        'VALIDATION_FAILED',
        'NOT_FOUND',
        'PRECONDITION_FAILED',
        'DUPLICATE_TERMINAL_NAME',
      ],
    },
    onSettled: invalidate,
  });
}

/** #71 "Assigned cashier"; `null` is "— No cashier —". */
export function useAssignCashier() {
  const invalidate = useInvalidatePos();
  return useMutation({
    mutationFn: (v: { code: string; cashierCode: string | null }) =>
      apiRequest(assignTerminalCashier, {
        params: { code: v.code },
        body: { cashierCode: v.cashierCode },
      }),
    meta: { handledCodes: ['VALIDATION_FAILED', 'NOT_FOUND'] },
    onSettled: invalidate,
  });
}

const ACTIONS = {
  lock: lockTerminal,
  unlock: unlockTerminal,
  'sign-out': signOutTerminal,
  unpair: unpairTerminal,
} as const;
export type TerminalAction = keyof typeof ACTIONS;

/** #72–#74, #76: each answers the counter as it is now. */
export function useTerminalAction() {
  const invalidate = useInvalidatePos();
  return useMutation({
    mutationFn: (v: { code: string; action: TerminalAction }) =>
      apiRequest(ACTIONS[v.action], { params: { code: v.code } }),
    meta: { handledCodes: ['NOT_FOUND'] },
    onSettled: invalidate,
  });
}

/** #75 "Pair device": the code is shown once, so it is never cached. */
export function useCreatePairingCode() {
  const invalidate = useInvalidatePos();
  return useMutation({
    mutationFn: (code: string) => apiRequest(createPairingCode, { params: { code } }),
    meta: { handledCodes: ['NOT_FOUND', 'RATE_LIMITED'] },
    gcTime: 0,
    onSettled: invalidate,
  });
}

/** #78 "Create cashier": the answer carries the PIN once, so it is never cached. */
export function useCreateCashier() {
  const invalidate = useInvalidatePos();
  return useMutation({
    mutationFn: (body: CreateCashierRequest) => apiRequest(createCashier, { body }),
    meta: {
      handledCodes: [
        'VALIDATION_FAILED',
        'NOT_FOUND',
        'DUPLICATE_CASHIER_NAME',
        'DUPLICATE_CASHIER_PIN',
        'EMPLOYEE_INACTIVE',
        'EMPLOYEE_ALREADY_HAS_LOGIN',
        'ASSIGN_TERMINAL_LOCKED',
      ],
    },
    gcTime: 0,
    onSettled: invalidate,
  });
}

/** #79 Toggle on: answers a new PIN, shown once (AB-OQ-19); #80 Toggle off. */
export function useSetCashierActive() {
  const invalidate = useInvalidatePos();
  return useMutation({
    mutationFn: async (v: { code: string; active: boolean }) =>
      v.active
        ? apiRequest(enableCashier, { params: { code: v.code } })
        : { cashier: await apiRequest(disableCashier, { params: { code: v.code } }) },
    meta: { handledCodes: ['NOT_FOUND', 'EMPLOYEE_INACTIVE', 'DUPLICATE_CASHIER_NAME'] },
    gcTime: 0,
    onSettled: invalidate,
  });
}

/** #81 "Reset PIN": the new PIN is shown once. */
export function useResetCashierPin() {
  const invalidate = useInvalidatePos();
  return useMutation({
    mutationFn: (code: string) => apiRequest(resetCashierPin, { params: { code } }),
    meta: { handledCodes: ['NOT_FOUND'] },
    gcTime: 0,
    onSettled: invalidate,
  });
}
