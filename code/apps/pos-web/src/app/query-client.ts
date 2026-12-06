import { QueryClient } from '@tanstack/react-query';

import { queryRetry, queryRetryDelay } from '@/shared/api/retry';

/** Query defaults from 05 §B.6.1. Mutation retries are explicit per endpoint class (B.7.4). */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: queryRetry,
        retryDelay: queryRetryDelay,
      },
      mutations: { retry: false },
    },
  });
}
