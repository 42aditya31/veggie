import { keepPreviousData, MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { isApiError, isRetryable, retryDelay } from '@/shared/api';
import { sessionEvents } from '@/shared/api/session-events';
import { toastBus } from '@/shared/ui/Toast/toast-bus';

declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: { handledCodes?: readonly string[] };
    mutationMeta: { handledCodes?: readonly string[] };
  }
}

/** Owned by RequireAuth: a 401 there is "not signed in", not "session ended". */
const ME_KEY = ['auth', 'me'] as const;
const isMeKey = (key: readonly unknown[]): boolean =>
  key.length === 2 && key[0] === ME_KEY[0] && key[1] === ME_KEY[1];

const SERVER_FAULT = new Set(['NETWORK', 'INTERNAL', 'CONTRACT_MISMATCH']);

/** Query defaults and the global error policy (03 B.8.1, B.11). */
export function createQueryClient(): QueryClient {
  const handleAuth = (code: string): void => {
    if (code === 'UNAUTHENTICATED' || code === 'SESSION_ENDED')
      sessionEvents.emit('unauthenticated');
    if (code === 'FORBIDDEN') {
      sessionEvents.emit('forbidden');
      void client.invalidateQueries({ queryKey: ME_KEY });
    }
  };

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (!isApiError(error) || query.meta?.handledCodes?.includes(error.code)) return;
        if (isMeKey(query.queryKey)) {
          // First visit (no data) belongs to RequireAuth; a signed-in me that turns 401 is a session end.
          if (query.state.data !== undefined && error.status === 401)
            sessionEvents.emit('unauthenticated');
          return;
        }
        handleAuth(error.code);
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        if (!isApiError(error) || mutation.meta?.handledCodes?.includes(error.code)) return;
        handleAuth(error.code);
        if (error.code === 'NETWORK') {
          toastBus.show({ tone: 'error', text: error.message });
        } else if (SERVER_FAULT.has(error.code) || error.status >= 500) {
          toastBus.show({
            tone: 'error',
            text: 'Something went wrong. Try again.',
            ...(error.requestId === null ? {} : { detail: `Ref ${error.requestId.slice(0, 8)}` }),
          });
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        retry: isRetryable,
        retryDelay,
        placeholderData: keepPreviousData,
        throwOnError: false,
      },
      mutations: { retry: false },
    },
  });
  return client;
}
