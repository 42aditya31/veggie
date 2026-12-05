import { type ReactElement, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';

import { loginUrl, useMeQuery } from '@/features/auth';
import { isApiError } from '@/shared/api';

import { Splash } from './Splash';

const isUnauthenticated = (error: unknown): boolean =>
  isApiError(error) && (error.code === 'UNAUTHENTICATED' || error.code === 'SESSION_ENDED');

/**
 * Session gate (03 B.12). Splash while `me` loads; no session → /login with returnTo; a session that
 * ended while open → /login with "Your session ended."; any other failure → the route error boundary.
 */
export function RequireAuth({ children }: { children: ReactNode }): ReactElement {
  const me = useMeQuery();
  const { pathname, search } = useLocation();

  if (me.isError && isUnauthenticated(me.error)) {
    return (
      <Navigate to={loginUrl(pathname + search, me.data ? 'session-ended' : undefined)} replace />
    );
  }
  if (me.isError && !me.data) throw me.error;
  if (!me.data) return <Splash />;
  return <>{children}</>;
}
