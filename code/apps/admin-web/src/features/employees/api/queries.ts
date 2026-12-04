import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  getEmployee,
  listAdvanceEmployeeOptions,
  listEmployees,
  listPayPeriods,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { advanceKeys, employeeKeys, type EmployeesFilter, payPeriodKeys } from './keys';

/** #42: the register with KPIs and chip counts (counts ignore filters). */
export function useEmployeesQuery(f: EmployeesFilter) {
  return useQuery({
    queryKey: employeeKeys.list(f),
    queryFn: ({ signal }) =>
      apiRequest(listEmployees, {
        query: {
          ...(f.payStatus === undefined ? {} : { payStatus: f.payStatus }),
          ...(f.q === undefined ? {} : { q: f.q }),
        },
        signal,
      }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

/** #43: always refetched when the drawer opens (its forms carry the version). */
export function useEmployeeQuery(code: string | null) {
  return useQuery({
    queryKey: employeeKeys.detail(code ?? ''),
    queryFn: ({ signal }) => apiRequest(getEmployee, { params: { code: code ?? '' }, signal }),
    staleTime: 30_000,
    refetchOnMount: 'always',
    enabled: code !== null,
  });
}

/** #48: pay months, newest first. */
export function usePayPeriodsQuery(enabled: boolean) {
  return useQuery({
    queryKey: payPeriodKeys.all,
    queryFn: ({ signal }) => apiRequest(listPayPeriods, { signal }),
    staleTime: 5 * 60_000,
    enabled,
  });
}

/** #53: active employees for the advance modal and the drawer's advance card. */
export function useAdvanceOptionsQuery(enabled: boolean) {
  return useQuery({
    queryKey: advanceKeys.options(),
    queryFn: ({ signal }) => apiRequest(listAdvanceEmployeeOptions, { signal }),
    staleTime: 30_000,
    enabled,
  });
}
