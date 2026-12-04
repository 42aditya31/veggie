/**
 * Session signals (03 B.11). The query client has no router, so it only announces; SessionWatcher,
 * inside the router, navigates and toasts. `signedOut` (the user chose "Sign out") lets
 * module-level state such as Prices drafts forget the user (03 B.7).
 */
export type SessionEvent = 'unauthenticated' | 'forbidden' | 'signedOut';
type Listener = (event: SessionEvent) => void;

const listeners = new Set<Listener>();

export const sessionEvents = {
  emit: (event: SessionEvent): void => {
    for (const listener of listeners) listener(event);
  },
  subscribe: (listener: Listener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
