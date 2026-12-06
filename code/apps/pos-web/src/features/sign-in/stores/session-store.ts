import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';

import { useUiStore } from '@/features/shell';

/**
 * Which device and session this browser has (05 §B.5.1). Cashier, terminal and shop **data** come
 * from `GET /session` and `GET /device` in TanStack Query, never from here.
 */
export type SessionStatus = 'unknown' | 'unpaired' | 'signedOut' | 'signedIn';

export interface SessionState {
  status: SessionStatus;
  /** Compared with `session.ended` `payload.sessionId` (06 §B.7). */
  sessionId: number | null;
  /** The paired terminal, also the `txn` prefix. */
  terminalCode: string | null;
}

export interface SessionActions {
  pairedAs(terminalCode: string): void;
  signedIn(sessionId: number, terminalCode: string): void;
  /** Own sign-out: sign-in screen without a notice. */
  signedOut(): void;
  /** Forced: sign-in screen with the pill text (05 §C.13). */
  ended(message: string | null): void;
  /** DEVICE_NOT_PAIRED: pairing screen. */
  unpaired(notice: string | null): void;
}

const INITIAL: SessionState = { status: 'unknown', sessionId: null, terminalCode: null };

export const useSessionStore = create<SessionState & SessionActions>()(
  subscribeWithSelector((set) => ({
    ...INITIAL,
    pairedAs: (terminalCode) => {
      set({ status: 'signedOut', sessionId: null, terminalCode });
    },
    signedIn: (sessionId, terminalCode) => {
      set({ status: 'signedIn', sessionId, terminalCode });
    },
    signedOut: () => {
      set({ status: 'signedOut', sessionId: null });
      useUiStore.getState().toSignIn(null);
    },
    ended: (message) => {
      set({ status: 'signedOut', sessionId: null });
      useUiStore.getState().toSignIn(message);
    },
    unpaired: (notice) => {
      set({ status: 'unpaired', sessionId: null, terminalCode: null });
      useUiStore.getState().toPairing(notice);
    },
  })),
);

/** Tests only. */
export function resetSessionStore(): void {
  useSessionStore.setState(INITIAL);
}
