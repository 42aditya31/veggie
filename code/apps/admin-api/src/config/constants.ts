/** Feature constants (04 §B.7: limits and timeouts live in code, not in the environment). */

/** Session cookie (02 §6.1, 04 §E.2). */
export const SESSION_COOKIE = 'vp_admin_sid';
export const SESSION_COOKIE_PATH = '/api/admin';

/** Idle timeout 12 h and absolute lifetime 7 days (OD-04). */
export const SESSION_IDLE_MS = 12 * 60 * 60 * 1000;
export const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
/** `last_seen_at` is written at most once a minute (04 §E.2). */
export const SESSION_TOUCH_MS = 60 * 1000;

/** 5 wrong PINs within 15 minutes lock sign-in for 15 minutes (04 §E.3). */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCK_MS = 15 * 60 * 1000;

/** Requests per minute (04 §E.8): per signed-in user, else per IP; sign-in per IP. */
export const RATE_LIMIT_PER_MINUTE = 300;
export const LOGIN_RATE_LIMIT_PER_MINUTE = 20;

/** Requests slower than this are logged at warn (04 §F.6). */
export const SLOW_REQUEST_MS = 1000;

/** `PUT /settings/owner-approval-pin`: 5 a minute per user (04 §E.8). */
export const OWNER_APPROVAL_PIN_RATE_LIMIT_PER_MINUTE = 5;

/** Advisory lock taken by every PIN change, so two can never pick the same PIN (04 §D.5). */
export const PIN_CHANGE_LOCK_KEY = 7101;
