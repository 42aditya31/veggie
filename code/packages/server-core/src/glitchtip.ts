import * as Sentry from '@sentry/node';

/** "+91 98444 55667", "9844455667", "+919844455667" etc. are masked (02 §13). */
const MOBILE = /(\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}/g;
const SECRET_KEYS = new Set([
  'pin',
  'approvalPin',
  'currentPin',
  'newPin',
  'pairingCode',
  'password',
  'token',
]);

const scrubText = (text: string): string => text.replace(MOBILE, '+91 XXXXX XXXXX');

function scrubValue(value: unknown): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) return value.map(scrubValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, SECRET_KEYS.has(k) ? '[REDACTED]' : scrubValue(v)]),
    );
  }
  return value;
}

/** beforeSend scrubbing: cookies, auth headers, PINs, pairing codes and mobile numbers (02 §13). */
export function scrubEvent<E extends Sentry.ErrorEvent>(event: E): E {
  if (event.request) {
    delete event.request.cookies;
    if (event.request.headers) {
      delete event.request.headers.cookie;
      delete event.request.headers.authorization;
    }
    if (event.request.data !== undefined) event.request.data = scrubValue(event.request.data);
    if (event.request.query_string !== undefined) delete event.request.query_string;
  }
  if (event.message) event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
  }
  return event;
}

export interface GlitchTipOptions {
  dsn: string;
  release: string;
  environment: string;
  /** GlitchTip project / service name, e.g. "vp-admin-api". */
  serverName: string;
}

/**
 * Initialises GlitchTip through the Sentry SDK (ADR-012). Only errors are sent, with tracing off
 * (02 §13). An empty DSN disables it and returns false.
 */
export function initGlitchTip({
  dsn,
  release,
  environment,
  serverName,
}: GlitchTipOptions): boolean {
  if (!dsn) return false;
  Sentry.init({
    dsn,
    release,
    environment,
    serverName,
    // No user info, cookies, bodies or query strings leave the process (02 §13).
    dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
    tracesSampleRate: 0,
    initialScope: { tags: { app: serverName.replace(/^vp-/, '') } }, // e.g. "admin-api" (04 §F.6)
    beforeSend: scrubEvent,
  });
  return true;
}

/** Who made a request: id and role only, never a name or a mobile number (02 §8.2). */
export interface ErrorActor {
  id: number;
  role: string;
}

/**
 * Reports an unexpected error: a 5xx with its request and who was signed in, or a background job
 * by name. It is a no-op when GlitchTip is not initialised.
 */
export function captureError(
  err: unknown,
  context: { requestId: string; route?: string; actor?: ErrorActor | null } | { job: string },
): void {
  const tags =
    'job' in context
      ? { job: context.job }
      : {
          request_id: context.requestId,
          ...(context.route ? { route: context.route } : {}),
          ...(context.actor ? { actor_id: context.actor.id, actor_role: context.actor.role } : {}),
        };
  Sentry.captureException(err, { tags });
}
