import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';

import { sessionEvents } from '@/shared/api';

import { useLogoutMutation } from '../api/mutations';
import { loginUrl } from '../model/session';

/**
 * User menu "Sign out" (03 B.12): end the session on the server, drop every cached query, then
 * show /login with "You signed out.". If the request fails the user stays signed in and the
 * global error toast explains why.
 */
export function useSignOut(): { signOut: () => void; isPending: boolean } {
  const client = useQueryClient();
  const navigate = useNavigate();
  const mutation = useLogoutMutation();
  return {
    isPending: mutation.isPending,
    signOut: () => {
      if (mutation.isPending) return;
      mutation.mutate(undefined, {
        onSuccess: () => {
          sessionEvents.emit('signedOut');
          void navigate(loginUrl('/dashboard', 'signed-out'), { replace: true });
          client.clear();
        },
      });
    },
  };
}
