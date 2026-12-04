import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  getExpenseBudgets,
  getExpensesOverview,
  listAdvances,
  listExpenseCategories,
  listRunningAdvances,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { advanceListKeys, budgetKeys, expenseCategoryKeys, expenseKeys } from './keys';

/** #54: the 10 expense categories, in `sortOrder`. */
export function useExpenseCategoriesQuery() {
  return useQuery({
    queryKey: expenseCategoryKeys.all,
    queryFn: ({ signal }) => apiRequest(listExpenseCategories, { signal }),
    staleTime: Infinity,
    select: (data) => [...data.items].sort((a, b) => a.sortOrder - b.sortOrder),
  });
}

/** #55: the Overview tab for one month (`YYYY-MM`). */
export function useExpensesOverviewQuery(month: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: expenseKeys.overview(month),
    queryFn: ({ signal }) => apiRequest(getExpensesOverview, { query: { month }, signal }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

/** #66: one budget per category. */
export function useBudgetsQuery() {
  return useQuery({
    queryKey: budgetKeys.all,
    queryFn: ({ signal }) => apiRequest(getExpenseBudgets, { signal }),
    staleTime: 5 * 60_000,
  });
}

/** #52: running advances with their KPIs. */
export function useRunningAdvancesQuery(enabled: boolean) {
  return useQuery({
    queryKey: advanceListKeys.running(),
    queryFn: ({ signal }) => apiRequest(listRunningAdvances, { signal }),
    staleTime: 30_000,
    enabled,
  });
}

/** #51: every advance paid, newest first, page by page. */
export function useAdvanceHistoryQuery(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: advanceListKeys.history(),
    queryFn: ({ signal, pageParam }) =>
      apiRequest(listAdvances, {
        query: pageParam === null ? {} : { cursor: pageParam },
        signal,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
    enabled,
  });
}
