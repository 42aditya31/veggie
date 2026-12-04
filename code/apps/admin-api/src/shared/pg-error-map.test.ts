import pg from 'pg';
import { describe, expect, it } from 'vitest';

import { buildTestApp } from '../../test/helpers/build-test-app';
import { mapPgError } from './pg-error-map';

/** A pg error as the driver raises it. */
function pgError(code: string, fields: { constraint?: string; table?: string } = {}) {
  return Object.assign(new pg.DatabaseError('database error', 0, 'error'), { code, ...fields });
}
const POST = { method: 'POST' };

describe('mapPgError (04 §B.6)', () => {
  it('turns a lost race on a unique value into the conflict the service would have raised', () => {
    const cases: [string, string, string][] = [
      [
        'admin_users_mobile_key',
        'DUPLICATE_ADMIN_MOBILE',
        'This mobile number already has a back-office login.',
      ],
      [
        'admin_users_employee_id_key',
        'EMPLOYEE_ALREADY_HAS_LOGIN',
        'This employee already has a back-office login.',
      ],
      ['pay_periods_pkey', 'PAY_PERIOD_EXISTS', 'This pay month is already open.'],
      ['day_closes_business_date_key', 'DAY_ALREADY_CLOSED', 'This day is already closed.'],
      [
        'terminals_name_lower_uidx',
        'DUPLICATE_TERMINAL_NAME',
        'A counter with this name already exists.',
      ],
      [
        'cashiers_active_name_uidx',
        'DUPLICATE_CASHIER_NAME',
        'An active cashier with this name already exists.',
      ],
    ];
    for (const [constraint, code, message] of cases) {
      expect(mapPgError(pgError('23505', { constraint }), POST)).toMatchObject({
        code,
        statusCode: 409,
        message,
      });
    }
    expect(
      mapPgError(pgError('23505', { constraint: 'something_else_key' }), POST),
    ).toBeUndefined();
  });

  it('words a duplicate employee mobile for the form it came from', () => {
    const error = pgError('23505', { constraint: 'employees_mobile_key' });
    expect(mapPgError(error, POST)?.message).toBe(
      'This mobile number is already on the staff list.',
    );
    expect(mapPgError(error, { method: 'PATCH' })?.message).toBe(
      'This mobile number belongs to another employee.',
    );
  });

  it('answers busy for lock timeouts, deadlocks and a race on the udhaar due', () => {
    for (const error of [
      pgError('55P03'),
      pgError('40P01'),
      pgError('23514', { constraint: 'customers_udhaar_due_nonneg_chk' }),
    ]) {
      expect(mapPgError(error, POST)).toMatchObject({
        code: 'BUSY_RETRY',
        statusCode: 503,
        message: 'Someone else is saving this. Try again.',
      });
    }
  });

  it('answers a race on a price and its MRP like the check before it', () => {
    expect(
      mapPgError(pgError('23514', { constraint: 'products_price_lte_mrp_chk' }), POST),
    ).toMatchObject({
      code: 'PRICE_ABOVE_MRP',
      statusCode: 422,
      message: 'Price goes above the MRP. Lower the margin.',
    });
  });

  it('names the field of a broken reference, when its name says which', () => {
    expect(
      mapPgError(
        pgError('23503', { table: 'expenses', constraint: 'expenses_photo_file_id_fkey' }),
        POST,
      ),
    ).toMatchObject({
      code: 'VALIDATION_FAILED',
      statusCode: 400,
      // The photo was cleaned up meanwhile (review F-22): the form's own copy.
      details: { fieldErrors: { photoFileId: 'Pick the photo again.' } },
    });
    expect(
      mapPgError(
        pgError('23503', { table: 'expenses', constraint: 'expenses_category_id_fkey' }),
        POST,
      ),
    ).toMatchObject({ details: { fieldErrors: { categoryId: 'Refresh and try again.' } } });
    expect(
      mapPgError(pgError('23503', { table: 'expenses', constraint: 'odd_name' }), POST),
    ).toBeUndefined();
  });

  it('leaves everything else to the 500 answer', () => {
    expect(mapPgError(pgError('57014'), POST)).toBeUndefined();
    expect(mapPgError(new Error('not from the database'), POST)).toBeUndefined();
  });

  it('is the app error handler’s map', async () => {
    const app = await buildTestApp();
    app.get('/race', () => {
      throw pgError('23505', { constraint: 'admin_users_mobile_key' });
    });

    const res = await app.inject('/race');
    await app.close();

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'DUPLICATE_ADMIN_MOBILE' } });
  });
});
