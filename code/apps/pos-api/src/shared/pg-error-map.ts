import type { AppError } from '@vp/server-core';
import pg from 'pg';

import { busyRetry } from './errors';

/** Connection-level SQLSTATE classes: the database went away (06 §B.6). */
const CONNECTION_LOST = /^(08|57P0)/;

/**
 * PostgreSQL errors as the API's own (06 §B.6), for the error handler. The replay cases
 * (`bills_txn_key`, `bill_edits_bill_idempotency_key`) and sign-in races are handled inside the
 * services; anything not listed here (CHECK, FK, grants) is a bug and falls through to 500.
 */
export function mapPgError(error: unknown): AppError | undefined {
  if (!(error instanceof pg.DatabaseError)) return undefined;
  const code = error.code ?? '';
  if (code === '55P03' || code === '40P01' || code === '57014') return busyRetry();
  if (CONNECTION_LOST.test(code)) return busyRetry();
  return undefined;
}

/** The constraint behind a unique violation (23505), else undefined. */
export function uniqueViolation(error: unknown): string | undefined {
  return error instanceof pg.DatabaseError && error.code === '23505' ? error.constraint : undefined;
}
