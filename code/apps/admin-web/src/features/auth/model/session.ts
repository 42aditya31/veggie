/** URL and copy rules for sign-in (03 B.5, B.12, C.4.1). */

export type LoginNoticeCode = 'session-ended' | 'signed-out' | 'pin-reset';

const START = '/dashboard';

/**
 * The page to open after sign-in. Only an in-app path is accepted: it must start with "/" and not
 * "//" or "/\" (another origin), and must not be the login page itself. Anything else → /dashboard.
 */
export function safeReturnTo(raw: string | null | undefined): string {
  if (!raw?.startsWith('/')) return START;
  if (raw.startsWith('//') || raw.startsWith('/\\')) return START;
  if (raw === '/login' || raw.startsWith('/login?') || raw.startsWith('/login/')) return START;
  return raw;
}

/** `/login` with where to come back to (omitted for the start page) and an optional notice. */
export function loginUrl(returnTo: string, notice?: LoginNoticeCode): string {
  const params = new URLSearchParams();
  const target = safeReturnTo(returnTo);
  if (target !== START) params.set('returnTo', target);
  if (notice !== undefined) params.set('notice', notice);
  const query = params.toString();
  return query === '' ? '/login' : `/login?${query}`;
}

const NOTICES: Record<LoginNoticeCode, string> = {
  'session-ended': 'Your session ended. Sign in again.',
  'signed-out': 'You signed out.',
  'pin-reset': 'Your PIN was reset. Sign in with the new PIN.',
};

export function loginNotice(raw: string | null): string | null {
  return raw === 'session-ended' || raw === 'signed-out' || raw === 'pin-reset'
    ? NOTICES[raw]
    : null;
}

const IST_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** "Try again after 1:45 PM" from the 423 `details.until` (03 B.12). */
export function lockedUntilLabel(until: string): string {
  const time = IST_TIME.format(new Date(until)).replace(
    /\s*(am|pm)$/i,
    (_, p: string) => ` ${p.toUpperCase()}`,
  );
  return `Try again after ${time}`;
}
