/** Timing and limits of the POS Backend (06). Code constants, not env (06 §G). */

export const SECOND_MS = 1_000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;

/** Cookies (06 §F.1). The device cookie lasts 400 days; the session one ends with the browser. */
export const DEVICE_COOKIE = 'vp_pos_device';
export const SESSION_COOKIE = 'vp_pos_sid';
export const COOKIE_PATH = '/api/pos';
export const DEVICE_COOKIE_MAX_AGE_S = 34_560_000;

/** A device is online while its last heartbeat is newer than this (06 §B.9). */
export const ONLINE_WINDOW_MS = 60 * SECOND_MS;

/** A captured price is accepted if it was the product's price within this window (F5, 06 §C.7). */
export const PRICE_CAPTURE_WINDOW_MS = 30 * MINUTE_MS;

/** PIN lockout (02 §6.2, PB-OQ-8): 5 wrong within 10 minutes lock for 5 minutes. */
export const PIN_FAILURE_LIMIT = 5;
export const PIN_FAILURE_WINDOW_MS = 10 * MINUTE_MS;
export const PIN_LOCK_MS = 5 * MINUTE_MS;

/** Sign-in races retried before 503 BUSY_RETRY (06 §B.6), with a 20–60 ms pause. */
export const SESSION_RACE_RETRIES = 2;

/** Rate limits (06 §F.1), in memory (one instance). */
export const RATE_LIMITS = {
  global: { max: 600, timeWindow: MINUTE_MS },
  pairing: { max: 10, timeWindow: 15 * MINUTE_MS },
  signIn: { max: 30, timeWindow: MINUTE_MS },
  lookup: { max: 120, timeWindow: MINUTE_MS },
} as const;

/** Live events (06 §B.10). */
export const SSE_HEARTBEAT_MS = 15 * SECOND_MS;
export const SSE_REVALIDATE_MS = 30 * SECOND_MS;
export const SSE_MAX_STREAMS_PER_DEVICE = 3;
export const SSE_MAX_STREAMS = 50;
export const SSE_REPLAY_PAGE_SIZE = 200;
export const LISTEN_RETRY_MS = 1_000;

/** Background jobs (06 §B.12): how often each runs and its advisory lock key. */
export const OFFLINE_SWEEP_MS = 15 * SECOND_MS;
export const SESSION_SWEEP_MS = 60 * SECOND_MS;
export const OUTBOX_POLL_MS = 5 * SECOND_MS;
export const CLEANUP_EVERY_MS = HOUR_MS;
export const IDEMPOTENCY_KEY_HOURS = 48;
export const PIN_FAILURE_HOURS = 24;
export const JOB_LOCK_KEYS = {
  offlineSweeper: 7_201,
  sessionSweep: 7_202,
  idempotencyCleanup: 7_203,
  pinFailureCleanup: 7_204,
} as const;

/** A request slower than this logs at warn. */
export const SLOW_REQUEST_MS = 1_000;

/** Bill history page size (06 §C.9). */
export const BILLS_PAGE_DEFAULT = 50;
