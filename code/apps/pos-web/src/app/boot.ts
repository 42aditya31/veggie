import type { QueryClient } from '@tanstack/react-query';
import { getDevice, getMeta, getSession } from '@vp/pos-contracts';

import { useUiStore } from '@/features/shell';
import { useSessionStore } from '@/features/sign-in';
import { isApiError, isNoAnswer } from '@/shared/api/api-error';
import { request } from '@/shared/api/client';
import { deviceKeys, metaKeys, sessionKeys } from '@/shared/api/query-keys';
import { queryRetry, queryRetryDelay } from '@/shared/api/retry';

import type { AppRuntime } from './runtime';

const AUTH_CODES = new Set(['DEVICE_NOT_PAIRED', 'UNAUTHENTICATED', 'SESSION_ENDED']);
const retry = { retry: queryRetry, retryDelay: queryRetryDelay, staleTime: 0 } as const;

/**
 * Boot owns the screen only while it shows "booting". Once the auth router, pairing or sign-in
 * has moved it, a late answer (or a retry) must not touch the counter again.
 */
const stillBooting = (): boolean => useUiStore.getState().screen.kind === 'booting';

/**
 * The bootstrap sequence (05 §B.4.4): `GET /meta`, then `GET /device`, then `GET /session`. The
 * auth router moves the screen on an auth code; no answer shows the blocking state, whose
 * recovery boots again.
 */
export async function boot(qc: QueryClient, rt: AppRuntime): Promise<void> {
  try {
    const meta = await qc.query({
      queryKey: metaKeys.meta,
      queryFn: ({ signal }) => request(getMeta, { signal }),
      ...retry,
    });
    rt.checkVersion(meta.minClientVersion);

    const device = await qc.query({
      queryKey: deviceKeys.config,
      queryFn: ({ signal }) => request(getDevice, { signal }),
      ...retry,
    });
    if (!stillBooting()) return;
    useSessionStore.getState().pairedAs(device.terminal.code);
    rt.startLive();

    const current = await qc.query({
      queryKey: sessionKeys.current,
      queryFn: ({ signal }) => request(getSession, { signal }),
      ...retry,
    });
    if (!stillBooting()) return;
    useSessionStore.getState().signedIn(current.session.id, current.terminal.code);
    useUiStore.getState().toBilling();
  } catch (error) {
    // The auth router already moved the screen (its cache clear may also cancel this query).
    if (!stillBooting()) return;
    if (isApiError(error) && AUTH_CODES.has(error.code)) return;
    if (isNoAnswer(error)) {
      rt.connectivity.reportFailure();
      return;
    }
    // A server error after the retries: stay on the boot screen and try again shortly.
    setTimeout(() => {
      if (stillBooting()) void boot(qc, rt);
    }, 3_000);
  }
}
