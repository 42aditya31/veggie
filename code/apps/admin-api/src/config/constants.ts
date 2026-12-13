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

/** A stopping server gives open requests this long (04 §G). */
export const SHUTDOWN_LIMIT_MS = 10_000;

/** Requests slower than this are logged at warn (04 §F.6). */
export const SLOW_REQUEST_MS = 1000;

/** `PUT /settings/owner-approval-pin`: 5 a minute per user (04 §E.8). */
export const OWNER_APPROVAL_PIN_RATE_LIMIT_PER_MINUTE = 5;

/** Requests that return or change a PIN (#44 with a login, #78, #81, #84, #85): 10 a minute per user. */
export const PIN_ISSUING_RATE_LIMIT_PER_MINUTE = 10;

/** Back-office PINs have 6 digits (OD-03). */
export const ADMIN_PIN_DIGITS = 6;

/** Advisory lock taken by every PIN change, so two can never pick the same PIN (04 §D.5). */
export const PIN_CHANGE_LOCK_KEY = 7101;

/**
 * Owner PIN reset with the setup key (spec 17 §2): 3 tries an hour per address; 10 wrong keys
 * switch the key off; resets take advisory lock 7102 so a key can never be used twice.
 */
export const OWNER_RECOVERY_RATE_LIMIT_PER_HOUR = 3;
export const OWNER_RECOVERY_MAX_FAILURES = 10;
export const OWNER_RECOVERY_LOCK_KEY = 7102;

/** `GET /expenses/export.csv`: 10 a minute per user (04 §E.8), read 1 000 rows at a time (§F.5). */
export const EXPENSES_EXPORT_RATE_LIMIT_PER_MINUTE = 10;
export const EXPENSES_EXPORT_PAGE_SIZE = 1_000;

/** Bill photos (04 §B.11): up to 5 MB, 30 uploads a minute per user (04 §E.8). */
export const EXPENSE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const EXPENSE_PHOTO_UPLOAD_RATE_LIMIT_PER_MINUTE = 30;
/** Product photos (spec 16 §3.2): each of the two files at most 5 MB, the `platform.files` cap. */
export const PRODUCT_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PRODUCT_PHOTO_UPLOAD_RATE_LIMIT_PER_MINUTE = 30;

/** Event stream (04 §B.9, 13 §7): ping every 15 s, session check every 60 s, 5 streams per user. */
export const SSE_HEARTBEAT_MS = 15_000;
export const SSE_REVALIDATE_MS = 60_000;
export const SSE_MAX_STREAMS_PER_USER = 5;
/** Stored events read per query when a stream replays or catches up. */
export const SSE_REPLAY_PAGE_SIZE = 500;
/** A reconnect that missed more events than this is logged at warn (04 §F.6). */
export const SSE_LONG_REPLAY_EVENTS = 2_000;
/** `GET /events/stream` connects: 10 a minute per user (04 §E.8). */
export const SSE_CONNECT_RATE_LIMIT_PER_MINUTE = 10;
/** Wait before reopening a dropped LISTEN connection. */
export const LISTEN_RETRY_MS = 5_000;

/** Background jobs (04 §B.8): how often they run and their advisory lock keys. */
export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;
export const JOB_LOCK_KEYS = {
  eventRetention: 7_001,
  idempotencyCleanup: 7_002,
  sessionCleanup: 7_003,
  orphanFiles: 7_004,
} as const;
/** Events are kept 30 days (14 §4.1), deleted 5 000 at a time after 03:00 IST. */
export const EVENT_RETENTION_DAYS = 30;
export const EVENT_RETENTION_BATCH = 5_000;
/** Idempotency keys are kept 48 h (13 §6). */
export const IDEMPOTENCY_KEY_HOURS = 48;
/** Revoked or expired sessions are kept 7 days after that. */
export const ENDED_SESSION_DAYS = 7;
/** An upload no expense uses after 24 h is removed. */
export const ORPHAN_FILE_HOURS = 24;

/** Pairing codes (04 #75): 15 minutes, 10 a minute per user (04 §E.8). */
export const PAIRING_CODE_MINUTES = 15;
export const PAIRING_CODE_RATE_LIMIT_PER_MINUTE = 10;
/** `VP-P-2627-000001`: six digits (14 §4.1). */
export const UDHAAR_RECEIPT_PAD = 6;

/** "Running low": 3 or less on hand (04 §C.5, §C.2). */
export const LOW_STOCK_MILLI = 3_000;

/** `POST /bills/{billNo}/reprints` per user (04 §E.8). */
export const REPRINT_RATE_LIMIT_PER_MINUTE = 30;

/** "UPI received today" lists at most this many receipts (04 #35). */
export const UPI_RECEIPTS_LIMIT = 1_000;

/** The opening float offered when no earlier day was closed: ₹2,000 (04 #36). */
export const DEFAULT_OPENING_FLOAT_PAISE = 200_000;

/** A customer's udhaar ledger shows at most its newest rows (04 #28). */
export const LEDGER_ROWS_LIMIT = 1_000;
