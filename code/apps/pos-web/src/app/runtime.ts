import * as Sentry from '@sentry/react';
import type { QueryClient } from '@tanstack/react-query';
import { SseEnvelope, type SessionEndedReason } from '@vp/api-core';
import { getMeta, heartbeat as heartbeatEndpoint } from '@vp/pos-contracts';

import { env } from '@/config/env';
import { usePaymentStore } from '@/features/payment';
import type { Runtime } from '@/features/shell';
import {
  createConnectivity,
  createHeartbeat,
  createSseClient,
  handleEnvelope,
  useUiStore,
} from '@/features/shell';
import { endedMessage, useSessionStore } from '@/features/sign-in';
import { routeAuthError, setAuthHandlers } from '@/shared/api/auth-router';
import { request } from '@/shared/api/client';
import { sessionKeys } from '@/shared/api/query-keys';

import { APP_VERSION, compareVersions } from './version';

const BACK_OFFICE = 'You were signed out from the back office';

/** What screens get (`Runtime`) plus what boot and tests use. */
export interface AppRuntime extends Runtime {
  checkVersion: (minClientVersion: string) => void;
  stopLive: () => void;
  isLive: () => boolean;
  dispose: () => void;
}

/**
 * The app's long-lived services, built once outside React (main.tsx): the auth router's handlers
 * (05 §B.9), the connectivity loop (C.12), the SSE client (B.8) and the heartbeat (E.2).
 */
export function createAppRuntime(
  qc: QueryClient,
  onBootAgain: () => void = () => undefined,
): AppRuntime {
  let live = false;

  const checkVersion = (min: string) => {
    if (compareVersions(APP_VERSION, min) < 0) useUiStore.getState().setUpdateRequired();
  };

  /** Forced sign-out: the session's cached data goes; the cart stays (05 §B.9). */
  const endSession = (message: string | null) => {
    // Forced sign-out drops the payment txn: nothing was committed (05 §B.9).
    usePaymentStore.getState().reset();
    qc.removeQueries({ queryKey: sessionKeys.current });
    qc.removeQueries({ queryKey: sessionKeys.summary });
    void qc.invalidateQueries({ queryKey: sessionKeys.options });
    useSessionStore.getState().ended(message);
  };

  const sse = createSseClient({
    url: `${env.VITE_API_BASE}/events/stream`,
    headers: { 'X-VP-Client': `pos-web@${APP_VERSION}` },
    onMessage(message) {
      let json: unknown;
      try {
        json = JSON.parse(message.data);
      } catch {
        json = undefined;
      }
      const envelope = SseEnvelope.safeParse(json);
      if (!envelope.success) {
        Sentry.addBreadcrumb({ category: 'sse', message: 'envelope rejected', level: 'warning' });
        return;
      }
      handleEnvelope(envelope.data, {
        invalidate: (keys) => {
          for (const queryKey of keys) void qc.invalidateQueries({ queryKey });
        },
        invalidateAll: () => {
          // GET /session first: it may answer 401 SESSION_ENDED (05 §B.8.4).
          void qc
            .invalidateQueries({ queryKey: sessionKeys.current })
            .then(() => qc.invalidateQueries());
        },
        currentSessionId: () => useSessionStore.getState().sessionId,
        ended: (text) => {
          endSession(text);
        },
        invalid: (type) => {
          Sentry.addBreadcrumb({
            category: 'sse',
            message: `payload rejected: ${type}`,
            level: 'warning',
          });
        },
      });
    },
    onStatus: () => undefined,
    // The stream is device-authenticated: its only 401 is DEVICE_NOT_PAIRED.
    onUnauthorized: () => {
      routeAuthError('DEVICE_NOT_PAIRED', undefined);
    },
    onReconnected: ({ resumed }) => {
      if (!resumed) void qc.invalidateQueries();
    },
  });

  const connectivity = createConnectivity({
    probe: async () => {
      await request(getMeta, { timeoutMs: 5_000 });
    },
    onRecover: () => {
      if (useUiStore.getState().screen.kind === 'booting') {
        onBootAgain();
        return;
      }
      void qc.invalidateQueries();
      if (live) {
        sse.reconnectNow();
        heartbeat.beatNow();
      }
    },
  });

  const heartbeat = createHeartbeat({
    send: () => request(heartbeatEndpoint, { body: { appVersion: APP_VERSION }, timeoutMs: 5_000 }),
    onMinVersion: checkVersion,
    onEnded: (reason, message) => {
      if (useSessionStore.getState().status !== 'signedIn') return;
      endSession(message ?? endedMessage(reason));
    },
    onOffline: () => {
      connectivity.reportFailure();
    },
  });

  const onOnline = () => {
    sse.reconnectNow();
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') sse.reconnectNow();
  };

  const stopLive = () => {
    if (!live) return;
    live = false;
    sse.stop();
    heartbeat.stop();
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
  };

  setAuthHandlers({
    unpaired: () => {
      const notice = useSessionStore.getState().status === 'signedIn' ? BACK_OFFICE : null;
      stopLive();
      usePaymentStore.getState().reset();
      qc.clear();
      useSessionStore.getState().unpaired(notice);
    },
    ended: (reason: SessionEndedReason | null, message?: string) => {
      endSession(message ?? endedMessage(reason));
    },
    unauthenticated: () => {
      qc.removeQueries({ queryKey: sessionKeys.current });
      useSessionStore.getState().signedOut();
    },
  });

  return {
    connectivity,
    checkVersion,
    startLive(): void {
      if (live) return;
      live = true;
      sse.start();
      heartbeat.start();
      window.addEventListener('online', onOnline);
      document.addEventListener('visibilitychange', onVisible);
    },
    stopLive,
    isLive: () => live,
    dispose(): void {
      stopLive();
      connectivity.stop();
      setAuthHandlers(null);
    },
  };
}
