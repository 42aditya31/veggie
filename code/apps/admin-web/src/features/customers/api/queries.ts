import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  getCustomer,
  getCustomerLedger,
  listCustomerBills,
  listCustomers,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { customerKeys, type CustomersFilter } from './keys';

/** #26: newest seen first, 50 a page; the summary covers every customer. */
export function useCustomersQuery(f: CustomersFilter) {
  return useInfiniteQuery({
    queryKey: customerKeys.list(f),
    queryFn: ({ signal, pageParam }) =>
      apiRequest(listCustomers, {
        query: {
          filter: f.filter,
          ...(f.q === undefined ? {} : { q: f.q }),
          ...(pageParam === null ? {} : { cursor: pageParam }),
        },
        signal,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
  });
}

/** #27: the drawer header and stats. */
export function useCustomerQuery(id: number) {
  return useQuery({
    queryKey: customerKeys.detail(id),
    queryFn: ({ signal }) => apiRequest(getCustomer, { params: { id }, signal }),
    meta: { handledCodes: ['NOT_FOUND'] },
  });
}

/** #28: oldest first, with running balances. */
export function useCustomerLedgerQuery(id: number, enabled: boolean) {
  return useQuery({
    queryKey: customerKeys.ledger(id),
    queryFn: ({ signal }) => apiRequest(getCustomerLedger, { params: { id }, signal }),
    enabled,
  });
}

/** #29: the customer's bills, newest first; "Show more" loads the next page. */
export function useCustomerBillsQuery(id: number) {
  return useInfiniteQuery({
    queryKey: customerKeys.bills(id),
    queryFn: ({ signal, pageParam }) =>
      apiRequest(listCustomerBills, {
        params: { id },
        query: pageParam === null ? {} : { cursor: pageParam },
        signal,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
}
