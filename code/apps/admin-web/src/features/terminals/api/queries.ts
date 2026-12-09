import { useQuery } from '@tanstack/react-query';
import { listCashiers, listTerminals } from '@vp/admin-contracts';

import { apiRequest, useSseStatus } from '@/shared/api';

import { cashierKeys, terminalKeys } from './keys';

/** While live updates are down, terminals and cashiers poll every 30 s (03 C.15 States). */
function usePollWhenOffline(): number | false {
  return useSseStatus() === 'live' ? false : 30_000;
}

/** #68: counter cards and the KPI summary. */
export function useTerminalsQuery() {
  const refetchInterval = usePollWhenOffline();
  return useQuery({
    queryKey: terminalKeys.all,
    queryFn: ({ signal }) => apiRequest(listTerminals, { signal }),
    refetchInterval,
  });
}

/** #77: every cashier, disabled ones too. */
export function useCashiersQuery() {
  const refetchInterval = usePollWhenOffline();
  return useQuery({
    queryKey: cashierKeys.all,
    queryFn: ({ signal }) => apiRequest(listCashiers, { signal }),
    refetchInterval,
  });
}
