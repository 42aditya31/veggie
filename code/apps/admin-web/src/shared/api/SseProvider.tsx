import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { env } from '@/config/env';

import { sessionEvents } from './session-events';
import { createSseClient, type SseStatus } from './sse-client';
import { createInvalidator, parseEnvelope } from './sse-invalidation';

const SseStatusContext = createContext<SseStatus>('reconnecting');

/** Cheap safety net after a replayed gap in the stream (03 B.10.6 Decision). */
const AFTER_RECONNECT = [['terminals'], ['dashboard']];

/**
 * The tab's one live event stream (03 B.10.6). Mounted inside `RequireAuth`, so it starts once
 * `me` is loaded and stops when the signed-in tree unmounts (sign-out, session end).
 */
export function SseProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [status, setStatus] = useState<SseStatus>('reconnecting');

  useEffect(() => {
    const invalidator = createInvalidator(client);
    const sse = createSseClient({
      url: new URL(`${env.VITE_API_BASE}/events/stream`, window.location.origin).toString(),
      onMessage: (message) => {
        const envelope = parseEnvelope(message.data);
        if (envelope) invalidator.handle(envelope);
      },
      onStatus: setStatus,
      onUnauthorized: () => {
        sessionEvents.emit('unauthenticated');
      },
      onReconnected: ({ resumed }) => {
        // Not resumed = the server could not replay the gap: anything may have changed.
        if (resumed) invalidator.invalidate(AFTER_RECONNECT);
        else invalidator.invalidateAll();
      },
    });
    sse.start();
    return () => {
      sse.stop();
      invalidator.dispose();
    };
  }, [client]);

  return <SseStatusContext value={status}>{children}</SseStatusContext>;
}

/** `live` while the stream is open, `reconnecting` otherwise (drives the polling fallback). */
export function useSseStatus(): SseStatus {
  return useContext(SseStatusContext);
}
