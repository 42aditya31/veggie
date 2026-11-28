import { QueryClient } from '@tanstack/react-query';

/**
 * Query defaults from 03 §B.8.1. The retry predicate (`isRetryable`), `placeholderData` and the
 * global onError handlers depend on the API client (03 §B.10–B.11). They are added with it.
 * Until then queries do not retry.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        retry: false,
        throwOnError: false,
      },
      mutations: { retry: false },
    },
  });
}
