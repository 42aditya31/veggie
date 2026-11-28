import { QueryClient } from '@tanstack/react-query';

/**
 * Query defaults from 05 §B.6.1. The retry predicate (`isRetryableRead`, 05 §B.7.5) depends on
 * the API client and is added with it. Until then queries do not retry.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: false,
      },
      mutations: { retry: false }, // mutation retries are explicit (05 §B.7.5)
    },
  });
}
