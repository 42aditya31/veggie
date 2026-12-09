import { useQuery } from '@tanstack/react-query';
import { getDayClose, getPaymentsSummary, listUpiReceipts } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { dayCloseKeys, paymentKeys } from './keys';

/** #34: the day's KPIs. */
export function usePaymentsSummaryQuery(date: string) {
  return useQuery({
    queryKey: paymentKeys.summary(date),
    queryFn: ({ signal }) => apiRequest(getPaymentsSummary, { query: { date }, signal }),
    staleTime: 15_000,
  });
}

/** #35: "UPI received today". */
export function useUpiReceiptsQuery(date: string) {
  return useQuery({
    queryKey: paymentKeys.upi(date),
    queryFn: ({ signal }) => apiRequest(listUpiReceipts, { query: { date }, signal }),
    staleTime: 15_000,
  });
}

/** #36: expected cash, the suggested float and the stored close, if any. */
export function useDayCloseQuery(date: string) {
  return useQuery({
    queryKey: dayCloseKeys.detail(date),
    queryFn: ({ signal }) => apiRequest(getDayClose, { params: { date }, signal }),
    staleTime: 15_000,
  });
}
