// Integration test: the required seed (04 §D.7, 14 §8), run twice on emptied tables inside a
// transaction that is rolled back, so the database is left unchanged.
import argon2 from 'argon2';
import { Kysely, PostgresDialect, sql, type Transaction } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { seedRequired } from '../seeds/required';
import { createDb } from '../src/client';
import type { DB } from '../src/generated/db';
import { createMigrator } from '../src/migrator';

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('MIGRATION_DATABASE_URL is required for integration tests');

const db = createDb({ connectionString: url, applicationName: 'vp-seed-test', max: 1 });

beforeAll(async () => {
  const migrationDb = new Kysely<unknown>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 1 }) }),
  });
  const { error } = await createMigrator(migrationDb).migrateToLatest();
  await migrationDb.destroy();
  if (error) throw error instanceof Error ? error : new Error(JSON.stringify(error));
});

afterAll(async () => {
  await db.destroy();
});

class Rollback extends Error {}

async function rolledBack(fn: (trx: Transaction<DB>) => Promise<void>): Promise<void> {
  try {
    await db.transaction().execute(async (trx) => {
      await fn(trx);
      throw new Rollback();
    });
  } catch (err) {
    if (!(err instanceof Rollback)) throw err;
  }
}

/** The current month in India, as the first day: `YYYY-MM-01`. */
const istMonth = (): string =>
  `${new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7)}-01`;

/** This financial year's code in India, e.g. `2627`. */
const thisYear = (): string => {
  const year = Number(istMonth().slice(0, 4));
  const start = Number(istMonth().slice(5, 7)) >= 4 ? year : year - 1;
  return `${String(start % 100).padStart(2, '0')}${String((start + 1) % 100).padStart(2, '0')}`;
};

describe('required seed', () => {
  it('creates the settings singleton, the admin series and the first pay period, once', async () => {
    await rolledBack(async (trx) => {
      await sql`truncate platform.store_settings, staff.pay_periods cascade`.execute(trx);
      await trx.deleteFrom('platform.number_series').where('owner_app', '=', 'admin').execute();

      await seedRequired(trx);
      await seedRequired(trx);

      const settings = await trx.selectFrom('platform.store_settings').selectAll().execute();
      expect(settings).toMatchObject([
        {
          id: 1,
          shop_name: 'Veggie Point',
          shop_phone: '',
          shop_address: '',
          gst_mode: 'none',
          gstin: null,
          upi_id: '',
          edit_limit_paise: 50_000,
          owner_approver_name: 'Owner',
        },
      ]);
      // A real Argon2id hash with the Admin's parameters, of a secret no 4-digit PIN matches.
      const hash = settings[0]?.owner_approval_pin_hash ?? '';
      expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      expect(await argon2.verify(hash, '1234')).toBe(false);

      const series = await trx
        .selectFrom('platform.number_series')
        .select(['series_key', 'fy_code', 'next_value', 'pad'])
        .where('owner_app', '=', 'admin')
        .where('fy_code', '=', '')
        .orderBy('series_key')
        .execute();
      expect(series).toEqual([
        { series_key: 'ADV', fy_code: '', next_value: 1, pad: 3 },
        { series_key: 'CSH', fy_code: '', next_value: 1, pad: 3 },
        { series_key: 'EMP', fy_code: '', next_value: 1, pad: 3 },
        { series_key: 'EXP', fy_code: '', next_value: 1, pad: 4 },
        { series_key: 'POS', fy_code: '', next_value: 1, pad: 2 },
        { series_key: 'SAL', fy_code: '', next_value: 1, pad: 5 },
      ]);

      const periods = await trx
        .selectFrom('staff.pay_periods')
        .select(['month', 'due_on'])
        .execute();
      const month = istMonth();
      const [year, monthNo] = month.split('-').map(Number);
      const nextMonth =
        monthNo === 12
          ? `${String((year ?? 0) + 1)}-01`
          : `${String(year)}-${String((monthNo ?? 0) + 1).padStart(2, '0')}`;
      expect(periods).toEqual([{ month, due_on: `${nextMonth}-05` }]);
    });
  });

  it('adds the categories and budgets once, and renews only an icon or a colour', async () => {
    await rolledBack(async (trx) => {
      await sql`truncate catalog.categories, finance.expense_categories cascade`.execute(trx);

      await seedRequired(trx);
      const categories = await trx
        .selectFrom('catalog.categories')
        .select(['id', 'name', 'icon', 'sort_order'])
        .orderBy('id')
        .execute();
      const expenseCategories = await trx
        .selectFrom('finance.expense_categories')
        .select(['id', 'name', 'color'])
        .orderBy('id')
        .execute();
      expect(categories).toHaveLength(7);
      expect(categories[0]).toEqual({ id: 1, name: 'Vegetables', icon: 'tomato', sort_order: 1 });
      expect(expenseCategories).toHaveLength(10);

      // What people may have changed, or an older seed left behind.
      await trx
        .updateTable('catalog.categories')
        .set({ icon: 'old', sort_order: 9 })
        .where('id', '=', 1)
        .execute();
      await trx.updateTable('finance.expense_categories').set({ color: 'old' }).execute();
      await trx
        .updateTable('finance.expense_budgets')
        .set({ monthly_budget_paise: 1 })
        .where('category_id', '=', 4)
        .execute();
      await seedRequired(trx);

      expect(
        await trx
          .selectFrom('catalog.categories')
          .select(['icon', 'sort_order'])
          .where('id', '=', 1)
          .executeTakeFirst(),
      ).toEqual({ icon: 'tomato', sort_order: 9 });
      expect(
        await trx
          .selectFrom('finance.expense_categories')
          .select(['id', 'name', 'color'])
          .orderBy('id')
          .execute(),
      ).toEqual(expenseCategories);
      const budgets = await trx
        .selectFrom('finance.expense_budgets')
        .select(['category_id', 'monthly_budget_paise'])
        .execute();
      expect(budgets).toHaveLength(9); // none for staff advances
      expect(budgets).toContainEqual({ category_id: 4, monthly_budget_paise: 1 });
    });
  });

  it('numbers bills, credit notes and receipts from 1 in this and next financial year (14 §4.1, review F-13)', async () => {
    await rolledBack(async (trx) => {
      await trx.deleteFrom('platform.number_series').where('series_key', 'like', 'VP-%').execute();

      await seedRequired(trx);
      await trx
        .updateTable('platform.number_series')
        .set({ next_value: 42 })
        .where('series_key', '=', 'VP-C')
        .where('fy_code', '=', thisYear())
        .execute();
      await seedRequired(trx);

      const year = Number(istMonth().slice(0, 4));
      const month = Number(istMonth().slice(5, 7));
      const start = month >= 4 ? year : year - 1;
      const fy = (from: number) =>
        `${String(from % 100).padStart(2, '0')}${String((from + 1) % 100).padStart(2, '0')}`;
      const rows = await trx
        .selectFrom('platform.number_series')
        .select(['series_key', 'fy_code', 'next_value', 'pad', 'owner_app'])
        .where('series_key', 'like', 'VP-%')
        .orderBy('series_key')
        .orderBy('fy_code')
        .execute();
      const row = (key: string, fyCode: string, nextValue: number, owner: string) => ({
        series_key: key,
        fy_code: fyCode,
        next_value: nextValue,
        pad: 6,
        owner_app: owner,
      });
      expect(rows).toEqual([
        row('VP-C', fy(start), 42, 'pos'), // a used series is left alone
        row('VP-C', fy(start + 1), 1, 'pos'),
        row('VP-P', fy(start), 1, 'admin'),
        row('VP-P', fy(start + 1), 1, 'admin'),
        row('VP-R', fy(start), 1, 'pos'),
        row('VP-R', fy(start + 1), 1, 'pos'),
      ]);
    });
  });

  it('leaves existing settings untouched', async () => {
    await rolledBack(async (trx) => {
      await seedRequired(trx);
      await trx.updateTable('platform.store_settings').set({ shop_name: 'Green Basket' }).execute();
      await seedRequired(trx);
      const row = await trx
        .selectFrom('platform.store_settings')
        .select('shop_name')
        .executeTakeFirstOrThrow();
      expect(row.shop_name).toBe('Green Basket');
    });
  });
});
