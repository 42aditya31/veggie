import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/shared/api';
import { sessionEvents } from '@/shared/api/session-events';
import { toastBus } from '@/shared/ui/Toast/toast-bus';

import { createQueryClient } from './query-client';

const apiError = (status: number, code: string, requestId: string | null = '0b9f6c1e-6a52-4b2a') =>
  new ApiError({ status, code, message: 'server text', requestId });

const failQuery = async (
  client: ReturnType<typeof createQueryClient>,
  key: readonly unknown[],
  error: Error,
) => {
  await client
    .query({ queryKey: key, queryFn: () => Promise.reject(error), retry: false })
    .catch(() => undefined);
};

const failMutation = async (
  client: ReturnType<typeof createQueryClient>,
  error: Error,
  meta?: { handledCodes: string[] },
) => {
  await client
    .getMutationCache()
    .build(client, { mutationFn: () => Promise.reject(error), ...(meta ? { meta } : {}) })
    .execute(undefined)
    .catch(() => undefined);
};

const listen = () => {
  const events: string[] = [];
  const stop = sessionEvents.subscribe((e) => events.push(e));
  const toasts: unknown[] = [];
  const stopToasts = toastBus.subscribe((t) => toasts.push(t));
  return {
    events,
    toasts,
    stop: () => {
      stop();
      stopToasts();
    },
  };
};

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  vi.restoreAllMocks();
});

describe('global error policy (03 B.11)', () => {
  it('signals a session end when a query gets 401', async () => {
    const l = listen();
    cleanup = l.stop;
    await failQuery(createQueryClient(), ['products'], apiError(401, 'UNAUTHENTICATED'));
    expect(l.events).toEqual(['unauthenticated']);
  });

  it('leaves the auth/me query to RequireAuth', async () => {
    const l = listen();
    cleanup = l.stop;
    await failQuery(createQueryClient(), ['auth', 'me'], apiError(401, 'UNAUTHENTICATED'));
    expect(l.events).toEqual([]);
  });

  it('signals forbidden and refetches permissions on 403', async () => {
    const l = listen();
    cleanup = l.stop;
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await failQuery(client, ['products'], apiError(403, 'FORBIDDEN'));
    expect(l.events).toEqual(['forbidden']);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['auth', 'me'] });
  });

  it('toasts a failed mutation with a Ref', async () => {
    const l = listen();
    cleanup = l.stop;
    await failMutation(createQueryClient(), apiError(500, 'INTERNAL'));
    expect(l.toasts).toEqual([
      { tone: 'error', text: 'Something went wrong. Try again.', detail: 'Ref 0b9f6c1e' },
    ]);
  });

  it('toasts "No connection" for an offline mutation', async () => {
    const l = listen();
    cleanup = l.stop;
    await failMutation(
      createQueryClient(),
      new ApiError({
        status: 0,
        code: 'NETWORK',
        message: 'No connection. Check the internet and try again.',
        requestId: 'abc',
      }),
    );
    expect(l.toasts).toEqual([
      { tone: 'error', text: 'No connection. Check the internet and try again.' },
    ]);
  });

  it('stays quiet for codes the mutation handles itself', async () => {
    const l = listen();
    cleanup = l.stop;
    await failMutation(createQueryClient(), apiError(401, 'INVALID_CREDENTIALS'), {
      handledCodes: ['INVALID_CREDENTIALS'],
    });
    await failMutation(createQueryClient(), apiError(500, 'INTERNAL'), {
      handledCodes: ['INTERNAL'],
    });
    expect(l.events).toEqual([]);
    expect(l.toasts).toEqual([]);
  });

  it('does not toast query errors (views show their own error state)', async () => {
    const l = listen();
    cleanup = l.stop;
    await failQuery(createQueryClient(), ['products'], apiError(500, 'INTERNAL'));
    expect(l.toasts).toEqual([]);
  });
});
