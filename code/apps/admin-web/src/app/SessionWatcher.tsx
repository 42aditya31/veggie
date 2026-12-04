import { useQueryClient } from '@tanstack/react-query';
import { type ReactElement, useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import { authKeys, loginUrl } from '@/features/auth';
import { sessionEvents } from '@/shared/api/session-events';
import { useToast } from '@/shared/ui';

/**
 * Turns the query client's session signals into navigation and toasts (03 B.11): a 401 on any call
 * while signed in → clear everything, /login with "Your session ended."; a 403 → lock toast.
 */
export function SessionWatcher(): ReactElement {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const toast = useToast();

  useEffect(
    () =>
      sessionEvents.subscribe((event) => {
        if (event === 'signedOut') return;
        if (event === 'forbidden') {
          toast({ tone: 'lock', text: "You don't have access to this." });
          return;
        }
        if (client.getQueryData(authKeys.me) === undefined) return;
        void navigate(loginUrl(pathname + search, 'session-ended'), { replace: true });
        client.clear();
      }),
    [client, navigate, pathname, search, toast],
  );

  return <Outlet />;
}
