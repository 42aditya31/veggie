import { useMutation, useQueryClient } from '@tanstack/react-query';
import { signIn, type SignInRequest } from '@vp/pos-contracts';

import { playSound, useUiStore } from '@/features/shell';
import { request } from '@/shared/api/client';
import { sessionKeys } from '@/shared/api/query-keys';

import { useSessionStore } from '../stores/session-store';

/**
 * `POST /session` (05 §C.2.4). Credential class: never retried, a retry could spend a PIN attempt.
 * The response has no edit policy, so `GET /session` is refetched rather than written by hand.
 */
export function useSignIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SignInRequest) => request(signIn, { body, timeoutMs: 10_000 }),
    onSuccess: ({ session, terminal, cashier }) => {
      useSessionStore.getState().signedIn(session.id, terminal.code);
      void qc.invalidateQueries({ queryKey: sessionKeys.all });
      playSound('chime');
      useUiStore.getState().toast(`${cashier.shortName} signed in on ${terminal.name}`);
      useUiStore.getState().toBilling();
    },
  });
}
