import * as Sentry from '@sentry/react';

import type { Env } from '@/config/env';

const MOBILE = /(\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}/g;
const mask = (text: string) => text.replace(MOBILE, '+91 XXXXX XXXXX');

/** beforeSend scrubbing (02 §13): no cookies and no mobile numbers. */
export function scrubEvent<E extends Sentry.ErrorEvent>(event: E): E {
  if (event.request) {
    delete event.request.cookies;
    if (event.request.url) event.request.url = mask(event.request.url);
  }
  if (event.message) event.message = mask(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = mask(ex.value);
  }
  return event;
}

/** GlitchTip via the Sentry SDK (ADR-012), project vp-admin-web. Tracing is off and an empty DSN disables it. */
export function initSentry(env: Env): void {
  if (!env.VITE_GLITCHTIP_DSN) return;
  Sentry.init({
    dsn: env.VITE_GLITCHTIP_DSN,
    release: env.VITE_RELEASE,
    environment: import.meta.env.MODE,
    // No user info, cookies, bodies or query strings leave the process (02 §13).
    dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
  });
}
