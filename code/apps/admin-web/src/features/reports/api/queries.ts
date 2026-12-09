import { useQuery } from '@tanstack/react-query';
import { getDailySalesReport, getPaymentModesReport, getWastageReport } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

/** Reports keys (03 B.8.2): SSE `bill.*` refresh `['reports']`, `stock.changed` the wastage one. */
export const reportKeys = {
  all: ['reports'] as const,
  daily: (from: string, to: string) => [...reportKeys.all, 'daily-sales', from, to] as const,
  modes: (from: string, to: string) => [...reportKeys.all, 'payment-modes', from, to] as const,
  wastage: (from: string, to: string) => [...reportKeys.all, 'wastage', from, to] as const,
};

/** #39 */
export function useDailySalesReport(from: string, to: string) {
  return useQuery({
    queryKey: reportKeys.daily(from, to),
    queryFn: ({ signal }) => apiRequest(getDailySalesReport, { query: { from, to }, signal }),
    staleTime: 30_000,
  });
}

/** #40 */
export function usePaymentModesReport(from: string, to: string) {
  return useQuery({
    queryKey: reportKeys.modes(from, to),
    queryFn: ({ signal }) => apiRequest(getPaymentModesReport, { query: { from, to }, signal }),
    staleTime: 30_000,
  });
}

/** #41: costs are left out by the server for the Manager (AB-OQ-12). */
export function useWastageReport(from: string, to: string) {
  return useQuery({
    queryKey: reportKeys.wastage(from, to),
    queryFn: ({ signal }) => apiRequest(getWastageReport, { query: { from, to }, signal }),
    staleTime: 30_000,
  });
}
