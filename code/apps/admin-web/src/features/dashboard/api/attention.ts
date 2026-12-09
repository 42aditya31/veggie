import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  type DashboardRange,
  getDashboardAttention,
  getDashboardSummary,
  getMoneyFlow,
  getSalesByHour,
  getTopProducts,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

export const dashboardKeys = {
  all: ['dashboard'] as const,
  attention: () => [...dashboardKeys.all, 'attention'] as const,
  summary: (range: DashboardRange) => [...dashboardKeys.all, 'summary', range] as const,
  topProducts: (date: string) => [...dashboardKeys.all, 'top-products', date] as const,
  salesByHour: (date: string) => [...dashboardKeys.all, 'sales-by-hour', date] as const,
  moneyFlow: (range: DashboardRange) => [...dashboardKeys.all, 'money-flow', range] as const,
};

/** #5 "Needs attention" (30 s; SSE-driven). */
export function useAttentionQuery() {
  return useQuery({
    queryKey: dashboardKeys.attention(),
    queryFn: ({ signal }) => apiRequest(getDashboardAttention, { signal }),
    staleTime: 30_000,
  });
}

/** #4: a range change keeps the previous figures on screen (dimmed) until the new ones arrive. */
export function useSummaryQuery(range: DashboardRange) {
  return useQuery({
    queryKey: dashboardKeys.summary(range),
    queryFn: ({ signal }) => apiRequest(getDashboardSummary, { query: { range }, signal }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

/** #8: one bar per day of the range's window. */
export function useMoneyFlowQuery(range: DashboardRange) {
  return useQuery({
    queryKey: dashboardKeys.moneyFlow(range),
    queryFn: ({ signal }) => apiRequest(getMoneyFlow, { query: { range }, signal }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

/** #6 "Top products today". */
export function useTopProductsQuery(date: string) {
  return useQuery({
    queryKey: dashboardKeys.topProducts(date),
    queryFn: ({ signal }) => apiRequest(getTopProducts, { query: { date }, signal }),
    staleTime: 30_000,
  });
}

/** #7 "Sales by hour · today". */
export function useSalesByHourQuery(date: string) {
  return useQuery({
    queryKey: dashboardKeys.salesByHour(date),
    queryFn: ({ signal }) => apiRequest(getSalesByHour, { query: { date }, signal }),
    staleTime: 30_000,
  });
}
