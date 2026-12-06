import { type QueryClient, useQuery } from '@tanstack/react-query';
import { getDevice, getSession, getSessionSummary } from '@vp/pos-contracts';

import { request } from './client';
import { deviceKeys, sessionKeys } from './query-keys';

/** `GET /device`: printer width, shop header, UPI id. SSE keeps it fresh (05 §B.6.3). */
export function useDeviceConfig() {
  return useQuery({
    queryKey: deviceKeys.config,
    queryFn: ({ signal }) => request(getDevice, { signal }),
    staleTime: Infinity,
  });
}

/**
 * The device config, fetched if it is not cached yet (right after pairing nothing has asked for
 * it): printing needs the paper width and the shop header (05 §D.7.3).
 */
export function ensureDeviceConfig(qc: QueryClient) {
  return qc.query({
    queryKey: deviceKeys.config,
    queryFn: ({ signal }) => request(getDevice, { signal }),
    staleTime: 'static',
  });
}

/** `GET /session`: the signed-in cashier, terminal and edit policy. */
export function useCurrentSession(enabled = true) {
  return useQuery({
    queryKey: sessionKeys.current,
    queryFn: ({ signal }) => request(getSession, { signal }),
    staleTime: Infinity,
    enabled,
  });
}

/** `GET /session/summary`: "My bills today", "My sales", next-bill preview. */
export function useSessionSummary(enabled = true) {
  return useQuery({
    queryKey: sessionKeys.summary,
    queryFn: ({ signal }) => request(getSessionSummary, { signal }),
    staleTime: 0,
    enabled,
  });
}
