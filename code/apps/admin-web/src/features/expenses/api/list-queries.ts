import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getExpense, listExpenses } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { expenseKeys, type ExpensesFilter } from './keys';

/** #56: the expense book, newest first, page by page; the summary covers every matching row. */
export function useExpensesListQuery(f: ExpensesFilter, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: expenseKeys.list(f),
    queryFn: ({ signal, pageParam }) =>
      apiRequest(listExpenses, {
        query: {
          month: f.month,
          ...(f.categoryId === undefined ? {} : { categoryId: f.categoryId }),
          ...(f.status === undefined ? {} : { status: f.status }),
          ...(f.q === undefined ? {} : { q: f.q }),
          ...(pageParam === null ? {} : { cursor: pageParam }),
        },
        signal,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
    enabled,
  });
}

/** #59: the form's data, always fresh when the modal opens (it carries the version). */
export function useExpenseQuery(code: string | null) {
  return useQuery({
    queryKey: expenseKeys.detail(code ?? ''),
    queryFn: ({ signal }) => apiRequest(getExpense, { params: { code: code ?? '' }, signal }),
    staleTime: 30_000,
    refetchOnMount: 'always',
    enabled: code !== null,
  });
}
