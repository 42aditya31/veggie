import type { SessionEndedReason } from '@vp/api-core';
import type { HeartbeatResponse } from '@vp/pos-contracts';

/** 06 §B.9: liveness every 20 s; the body is also a backstop for a session that ended. */
export const HEARTBEAT_MS = 20_000;

export interface HeartbeatDeps {
  send(): Promise<HeartbeatResponse>;
  onMinVersion(minClientVersion: string): void;
  onEnded(reason: SessionEndedReason | null, message: string | null): void;
  /** Two consecutive failures (≈ 40 s): the connectivity state (05 §C.12 trigger b). */
  onOffline(): void;
}

export function createHeartbeat(deps: HeartbeatDeps) {
  let timer: ReturnType<typeof setInterval> | undefined;
  let failures = 0;
  let inFlight = false;

  const beat = async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      const res = await deps.send();
      failures = 0;
      deps.onMinVersion(res.minClientVersion);
      if (res.session.state === 'ended')
        deps.onEnded(res.session.reason ?? null, res.session.message ?? null);
    } catch {
      // DEVICE_NOT_PAIRED is routed by the API client; anything else counts as a failure.
      failures += 1;
      if (failures === 2) deps.onOffline();
    } finally {
      inFlight = false;
    }
  };

  return {
    start(): void {
      if (timer !== undefined) return;
      void beat();
      timer = setInterval(() => void beat(), HEARTBEAT_MS);
    },
    stop(): void {
      clearInterval(timer);
      timer = undefined;
      failures = 0;
    },
    beatNow(): void {
      void beat();
    },
  };
}

export type Heartbeat = ReturnType<typeof createHeartbeat>;
