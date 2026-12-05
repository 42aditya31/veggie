import { useSyncExternalStore } from 'react';

import { sessionEvents } from '@/shared/api';

/** Today's cost as typed, by product id (strings, as typed — 03 B.9). */
export type Drafts = Readonly<Record<number, string>>;

const EMPTY: Drafts = Object.freeze({});

/**
 * Draft costs (03 C.6): module state, so they survive search, category changes and navigation
 * (D3), and belong to one user so a later sign-in on the same tab never sees them. Ruling: the
 * spec names Zustand, which is not an approved dependency; this is the same store without it.
 */
let state: { userId: number | null; drafts: Drafts } = { userId: null, drafts: EMPTY };
const listeners = new Set<() => void>();

const commit = (next: typeof state) => {
  state = next;
  for (const listener of listeners) listener();
};

const without = (drafts: Drafts, ids: readonly number[]): Drafts =>
  Object.fromEntries(Object.entries(drafts).filter(([id]) => !ids.includes(Number(id))));

function draftsFor(userId: number): Drafts {
  return state.userId === userId ? state.drafts : EMPTY;
}

export const draftsStore = {
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  draftsFor,
  set: (userId: number, productId: number, text: string): void => {
    const rest = without(draftsFor(userId), [productId]);
    commit({ userId, drafts: text === '' ? rest : { ...rest, [productId]: text } });
  },
  remove: (productIds: readonly number[]): void => {
    commit({ ...state, drafts: without(state.drafts, productIds) });
  },
  clear: (): void => {
    commit({ userId: null, drafts: EMPTY });
  },
};

// Signing out forgets every draft (03 B.7); a session expiry keeps them for the same user.
sessionEvents.subscribe((event) => {
  if (event === 'signedOut') draftsStore.clear();
});

export function useDrafts(userId: number): Drafts {
  return useSyncExternalStore(draftsStore.subscribe, () => draftsStore.draftsFor(userId));
}
