import { SessionEndedReason } from '@vp/api-core';

/**
 * The single place that reacts to authentication errors from any request, the heartbeat body or
 * SSE (05 §B.9). The API layer only knows this registry; the app installs the handlers at start
 * (`app/auth-wiring.ts`), so shared code never imports a feature.
 */
export interface AuthHandlers {
  /** 401 DEVICE_NOT_PAIRED: back to pairing. */
  unpaired(): void;
  /** 401 SESSION_ENDED, a matching `session.ended`, or a heartbeat with `state: 'ended'`. */
  ended(reason: SessionEndedReason | null, message?: string): void;
  /** 401 UNAUTHENTICATED: no session on this device. */
  unauthenticated(): void;
}

let handlers: AuthHandlers | null = null;

export function setAuthHandlers(next: AuthHandlers | null): void {
  handlers = next;
}

/** Routes an error code; returns true when it was an authentication code. */
export function routeAuthError(code: string, details: unknown): boolean {
  switch (code) {
    case 'DEVICE_NOT_PAIRED':
      handlers?.unpaired();
      return true;
    case 'SESSION_ENDED': {
      const reason = SessionEndedReason.safeParse(
        typeof details === 'object' && details !== null && 'reason' in details
          ? details.reason
          : undefined,
      );
      handlers?.ended(reason.success ? reason.data : null);
      return true;
    }
    case 'UNAUTHENTICATED':
      handlers?.unauthenticated();
      return true;
    default:
      return false;
  }
}
