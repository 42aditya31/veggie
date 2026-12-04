import type { AppError } from '@vp/server-core';
import pg from 'pg';

import {
  busyRetry,
  dayAlreadyClosed,
  duplicateAdminMobile,
  duplicateCashierName,
  duplicateEmployeeMobile,
  duplicateTerminalName,
  employeeAlreadyHasLogin,
  EXPENSE_MESSAGES,
  fieldInvalid,
  payPeriodExists,
  priceAboveMrp,
} from './errors';

/**
 * Unique constraints whose violation means "someone took this value just now" (04 §B.6): the
 * services check first, so these only answer races. The employee copy follows the form.
 */
const UNIQUE: Readonly<Record<string, (req: { method: string }) => AppError>> = {
  employees_mobile_key: (req) => duplicateEmployeeMobile(req.method === 'POST' ? 'add' : 'edit'),
  cashiers_active_name_uidx: () => duplicateCashierName(),
  terminals_name_lower_uidx: () => duplicateTerminalName(),
  day_closes_business_date_key: () => dayAlreadyClosed(),
  admin_users_mobile_key: () => duplicateAdminMobile(),
  admin_users_employee_id_key: () => employeeAlreadyHasLogin('back-office'),
  pay_periods_pkey: () => payPeriodExists(),
};

/** CHECK constraints a race can break. */
const CHECK: Readonly<Record<string, () => AppError>> = {
  customers_udhaar_due_nonneg_chk: () => busyRetry(),
  products_price_lte_mrp_chk: () => priceAboveMrp(null),
};

const camelCase = (column: string): string =>
  column.replace(/_([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase());

/** The form field behind a foreign key named `<table>_<column>_fkey` (Postgres' default). */
function foreignKeyField(error: pg.DatabaseError): string | undefined {
  const { table, constraint } = error;
  if (table === undefined || constraint === undefined) return undefined;
  const prefix = `${table}_`;
  if (!constraint.startsWith(prefix) || !constraint.endsWith('_fkey')) return undefined;
  return camelCase(constraint.slice(prefix.length, -'_fkey'.length));
}

/**
 * PostgreSQL errors as the API's own (04 §B.6), for the error handler. Anything not listed falls
 * through to `500 INTERNAL`; statement timeouts included (logged and sent to GlitchTip).
 */
export function mapPgError(error: unknown, req: { method: string }): AppError | undefined {
  if (!(error instanceof pg.DatabaseError)) return undefined;
  const constraint = error.constraint ?? '';
  switch (error.code) {
    case '23505':
      return UNIQUE[constraint]?.(req);
    case '23514':
      return CHECK[constraint]?.();
    case '23503': {
      // The row it points to has gone (or never existed): the form shows stale choices.
      // A photo the clean-up job removed meanwhile: pick it again (review F-22).
      if (constraint === 'expenses_photo_file_id_fkey') {
        return fieldInvalid('photoFileId', EXPENSE_MESSAGES.photo);
      }
      const field = foreignKeyField(error);
      return field === undefined ? undefined : fieldInvalid(field, 'Refresh and try again.');
    }
    case '55P03': // lock_not_available
    case '40P01': // deadlock, already retried once by inTransaction
      return busyRetry();
    default:
      return undefined;
  }
}
