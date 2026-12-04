// Integration test: the constraint names the backends map errors on (14 §1, 04 Z-6), key CHECKs and
// partial unique indexes, and the 14 §5.1 triggers. Every case runs inside a transaction that is
// rolled back, so the database is left unchanged. Needs PostgreSQL with roles provisioned (README).
import { Kysely, PostgresDialect, type RawBuilder, sql, type Transaction } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMigrator } from '../src/migrator';

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('MIGRATION_DATABASE_URL is required for integration tests');

const db = new Kysely<unknown>({
  dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 1 }) }),
});

beforeAll(async () => {
  const { error } = await createMigrator(db).migrateToLatest();
  if (error) throw error instanceof Error ? error : new Error(JSON.stringify(error));
});

afterAll(async () => {
  await db.destroy();
});

class Rollback extends Error {}

/** Runs `fn` in a transaction that is always rolled back. */
async function rolledBack(fn: (trx: Transaction<unknown>) => Promise<void>): Promise<void> {
  try {
    await db.transaction().execute(async (trx) => {
      await fn(trx);
      throw new Rollback();
    });
  } catch (err) {
    if (!(err instanceof Rollback)) throw err;
  }
}

type Statement = RawBuilder<unknown>;

/** Runs the setup statements, then expects `statement` to fail with this SQLSTATE and constraint. */
async function expectViolation(
  setup: Statement[],
  statement: Statement,
  expected: { code: '23505' | '23514'; constraint: string },
): Promise<void> {
  await rolledBack(async (trx) => {
    for (const s of setup) await s.execute(trx);
    await expect(statement.execute(trx)).rejects.toMatchObject(expected);
  });
}

// Minimal valid rows, reused by the cases below.
const owner = (mobile = '9820012345', active = true) =>
  sql`insert into platform.admin_users (mobile, name, role, pin_hash, active)
      values (${mobile}, 'Owner', 'owner', 'hash', ${active})`;
const ownerId = sql`(select id from platform.admin_users where mobile = '9820012345')`;
const employee = (code: string, mobile: string) =>
  sql`insert into staff.employees (code, name, designation, joined_on, monthly_salary_paise, mobile)
      values (${code}, 'Pooja', 'Cashier', '2026-01-01', 1300000, ${mobile})`;
const cashier = (code: string, name: string, active = true) =>
  sql`insert into staff.cashiers (code, name, short_name, role, pin_hash, active)
      values (${code}, ${name}, ${name}, 'cashier', 'hash', ${active})`;
const terminal = (code: string, name: string) =>
  sql`insert into staff.terminals (code, name) values (${code}, ${name})`;
const category = sql`insert into catalog.categories (id, name, icon, sort_order)
                     values (99, 'Test category', 'leaf', 99)`;
const product = (pricePaise: number, mrpPaise: number | null) =>
  sql`insert into catalog.products (name, category_id, unit, price_paise, cost_paise, margin_pct, mrp_paise)
      values ('Tomato', 99, 'kg', ${pricePaise}, 3000, 33, ${mrpPaise})`;
const dayClose = sql`insert into finance.day_closes
  (business_date, opening_float_paise, expected_cash_paise, counted_cash_paise, denominations,
   difference_paise, upi_total_paise, status, approved_by_user_id, approved_at)
  values ('2026-11-30', 200000, 2053000, 2053000, '{}'::jsonb, 0, 0, 'closed', ${ownerId}, now())`;

describe('named unique constraints and partial unique indexes (04 Z-6)', () => {
  it('admin_users_mobile_key', async () => {
    // The second row is inactive, so only the mobile can clash (not the one-owner index).
    await expectViolation([owner()], owner('9820012345', false), {
      code: '23505',
      constraint: 'admin_users_mobile_key',
    });
  });

  it('admin_users_one_owner_uidx allows only one active owner', async () => {
    await expectViolation([owner()], owner('9820099999'), {
      code: '23505',
      constraint: 'admin_users_one_owner_uidx',
    });
    await rolledBack(async (trx) => {
      await owner().execute(trx);
      await owner('9820099999', false).execute(trx); // an inactive former owner is allowed
    });
  });

  it('employees_mobile_key', async () => {
    await expectViolation([employee('EMP-901', '9811111111')], employee('EMP-902', '9811111111'), {
      code: '23505',
      constraint: 'employees_mobile_key',
    });
  });

  it('cashiers_active_name_uidx is case-insensitive and ignores disabled cashiers', async () => {
    await expectViolation([cashier('CSH-901', 'Ramesh')], cashier('CSH-902', 'RAMESH'), {
      code: '23505',
      constraint: 'cashiers_active_name_uidx',
    });
    await rolledBack(async (trx) => {
      await cashier('CSH-901', 'Ramesh').execute(trx);
      await cashier('CSH-902', 'Ramesh', false).execute(trx);
    });
  });

  it('terminals_name_lower_uidx is case-insensitive', async () => {
    await expectViolation([terminal('POS-91', 'Counter 2')], terminal('POS-92', 'counter 2'), {
      code: '23505',
      constraint: 'terminals_name_lower_uidx',
    });
  });

  it('terminals_assigned_cashier_uidx: a cashier is assigned to at most one terminal', async () => {
    const assign = (code: string) => sql`update staff.terminals
      set assigned_cashier_id = (select id from staff.cashiers where code = 'CSH-901')
      where code = ${code}`;
    await expectViolation(
      [
        cashier('CSH-901', 'Ramesh'),
        terminal('POS-91', 'Counter 91'),
        terminal('POS-92', 'Counter 92'),
        assign('POS-91'),
      ],
      assign('POS-92'),
      { code: '23505', constraint: 'terminals_assigned_cashier_uidx' },
    );
  });

  it('day_closes_business_date_key: one close per business date', async () => {
    await expectViolation([owner(), dayClose], dayClose, {
      code: '23505',
      constraint: 'day_closes_business_date_key',
    });
  });

  it('pay_periods_pkey: one row per pay month', async () => {
    const period = sql`insert into staff.pay_periods (month, due_on) values ('2026-11-01', '2026-12-05')`;
    await expectViolation([period], period, { code: '23505', constraint: 'pay_periods_pkey' });
  });
});

describe('named CHECK constraints (04 Z-6)', () => {
  it('products_price_lte_mrp_chk', async () => {
    await expectViolation([category], product(4000, 3000), {
      code: '23514',
      constraint: 'products_price_lte_mrp_chk',
    });
  });

  it('customers_udhaar_due_nonneg_chk', async () => {
    await expectViolation(
      [],
      sql`insert into customers.customers (mobile, last_seen_at, udhaar_due_paise)
          values ('9844455667', now(), -1)`,
      { code: '23514', constraint: 'customers_udhaar_due_nonneg_chk' },
    );
  });

  it('expenses_due_required_chk: an unpaid bill needs a due date', async () => {
    await expectViolation(
      [
        owner(),
        sql`insert into finance.expense_categories
              (id, name, group_name, color, is_payroll, is_recoverable, sort_order)
            values (99, 'Test', 'Running costs', 'grey', false, false, 99)`,
      ],
      sql`insert into finance.expenses
            (code, expense_date, category_id, payee, amount_paise, mode, status, entered_by_user_id)
          values ('EXP-9999', '2026-11-30', 99, 'Mandi', 980000, 'cash', 'unpaid', ${ownerId})`,
      { code: '23514', constraint: 'expenses_due_required_chk' },
    );
  });

  it('expenses_paid_on_required_chk: a paid expense has a paid-on date (review F-10)', async () => {
    await expectViolation(
      [
        owner(),
        sql`insert into finance.expense_categories
              (id, name, group_name, color, is_payroll, is_recoverable, sort_order)
            values (99, 'Test', 'Running costs', 'grey', false, false, 99)`,
      ],
      sql`insert into finance.expenses
            (code, expense_date, category_id, payee, amount_paise, mode, status, entered_by_user_id)
          values ('EXP-9999', '2026-11-30', 99, 'Mandi', 980000, 'cash', 'paid', ${ownerId})`,
      { code: '23514', constraint: 'expenses_paid_on_required_chk' },
    );
  });

  it('store_settings_gstin_required_chk: regular GST needs a GSTIN', async () => {
    await expectViolation(
      [],
      sql`insert into platform.store_settings
            (id, shop_phone, shop_address, upi_id, owner_approval_pin_hash, gst_mode)
          values (1, '', '', '', 'hash', 'regular')`,
      { code: '23514', constraint: 'store_settings_gstin_required_chk' },
    );
  });

  it('stock_movements_delta_sign_chk: a sale decreases stock', async () => {
    await expectViolation(
      [category, product(4000, null)],
      sql`insert into inventory.stock_movements (product_id, type, delta_milli, actor_type, actor_id)
          values ((select max(id) from catalog.products), 'sale', 1000, 'cashier', 1)`,
      { code: '23514', constraint: 'stock_movements_delta_sign_chk' },
    );
  });

  it('staff_payments_deducted_mode_chk: only recoveries are "deducted"', async () => {
    await expectViolation(
      [
        owner(),
        employee('EMP-901', '9811111111'),
        sql`insert into staff.pay_periods (month, due_on) values ('2026-11-01', '2026-12-05')`,
      ],
      sql`insert into staff.staff_payments
            (code, employee_id, kind, pay_month, amount_paise, paid_on, mode, created_by_user_id)
          values ('SAL-99999', (select id from staff.employees where code = 'EMP-901'), 'salary',
                  '2026-11-01', 800000, '2026-11-30', 'deducted', ${ownerId})`,
      { code: '23514', constraint: 'staff_payments_deducted_mode_chk' },
    );
  });
});

describe('14 §5.1 triggers', () => {
  it('catalog.create_stock_level gives every new product a stock level of 0', async () => {
    await rolledBack(async (trx) => {
      await category.execute(trx);
      await product(4000, null).execute(trx);
      const { rows } = await sql<{ on_hand_milli: number | string; mismatch: boolean }>`
        select on_hand_milli, mismatch from inventory.stock_levels
        where product_id = (select max(id) from catalog.products)`.execute(trx);
      expect(rows).toHaveLength(1);
      expect(Number(rows[0]?.on_hand_milli)).toBe(0);
      expect(rows[0]?.mismatch).toBe(false);
    });
  });

  it('platform.touch_updated_at sets updated_at on every update', async () => {
    await rolledBack(async (trx) => {
      await category.execute(trx);
      await sql`update catalog.categories set updated_at = '2000-01-01' where id = 99`.execute(trx);
      const { rows } = await sql<{ touched: boolean }>`
        select updated_at > '2000-01-01' as touched from catalog.categories where id = 99`.execute(
        trx,
      );
      expect(rows[0]?.touched).toBe(true);
    });
  });

  it('every table with updated_at has the touch trigger', async () => {
    const { rows } = await sql<{ name: string }>`
      select c.table_schema || '.' || c.table_name as name
      from information_schema.columns c
      join information_schema.tables t
        on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.column_name = 'updated_at' and t.table_type = 'BASE TABLE'
        and c.table_schema = any(${['platform', 'catalog', 'inventory', 'staff', 'finance', 'customers']})
        and not exists (
          select 1 from pg_trigger tg
          where tg.tgrelid = (c.table_schema || '.' || c.table_name)::regclass
            and tg.tgfoid = 'platform.touch_updated_at'::regproc)`.execute(db);
    expect(rows.map((r) => r.name)).toEqual([]);
  });

  it('platform.notify_app_event fires after each app_events insert', async () => {
    const { rows } = await sql<{ fn: string }>`
      select tgfoid::regproc::text as fn from pg_trigger
      where tgrelid = 'platform.app_events'::regclass and not tgisinternal`.execute(db);
    expect(rows.map((r) => r.fn)).toEqual(['platform.notify_app_event']);
  });
});

describe('indexes on foreign keys the app searches by (review F-17)', () => {
  it('exist', async () => {
    const { rows } = await sql<{ name: string }>`
      select indexname as name from pg_indexes
      where schemaname in ('finance', 'staff', 'inventory')`.execute(db);
    expect(rows.map((r) => r.name)).toEqual(
      expect.arrayContaining([
        'expenses_photo_file_id_idx',
        'expenses_category_id_idx',
        'udhaar_receipts_customer_id_idx',
        'advances_employee_id_idx',
        'staff_payments_advance_id_idx',
        'stock_counts_product_id_idx',
      ]),
    );
  });
});
