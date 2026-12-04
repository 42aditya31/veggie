import { randomBytes } from 'node:crypto';

import argon2 from 'argon2';
import { sql } from 'kysely';

import type { Database } from '../../src/client';
import { seedCategories } from './categories';

/**
 * The required seed (04 §D.7, 14 §8): rows every environment needs before the apps can start.
 * Idempotent, so it is safe to run on every deploy: rows that exist are left as they are, but for
 * the icon or colour of a category (./categories).
 */
export async function seedRequired(db: Database): Promise<void> {
  await seedStoreSettings(db);
  await seedAdminNumberSeries(db);
  await seedFinancialYearSeries(db);
  await seedFirstPayPeriod(db);
  await seedCategories(db);
}

/** The Admin's Argon2id parameters (04 §E.6), which the POS also verifies against (06 K4). */
const ADMIN_ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

/**
 * The settings singleton with placeholders: empty phone, address and UPI ID for the owner to
 * fill in, and an approval PIN nobody knows (the hash of 32 random bytes) until `create-owner`
 * sets the real one.
 */
async function seedStoreSettings(db: Database): Promise<void> {
  const unusablePinHash = await argon2.hash(randomBytes(32), ADMIN_ARGON2_OPTIONS);
  await db
    .insertInto('platform.store_settings')
    .values({
      id: 1,
      shop_name: 'Veggie Point',
      shop_phone: '',
      shop_address: '',
      gst_mode: 'none',
      upi_id: '',
      edit_limit_paise: 50_000,
      owner_approval_pin_hash: unusablePinHash,
      owner_approver_name: 'Owner',
    })
    .onConflict((oc) => oc.column('id').doNothing())
    .execute();
}

/** Admin code series, numbered from 1: EMP-001, SAL-00001, ADV-001, EXP-0001, CSH-001, POS-01. */
const ADMIN_SERIES = [
  ['EMP', 3],
  ['SAL', 5],
  ['ADV', 3],
  ['EXP', 4],
  ['CSH', 3],
  ['POS', 2],
] as const;

async function seedAdminNumberSeries(db: Database): Promise<void> {
  await db
    .insertInto('platform.number_series')
    .values(
      ADMIN_SERIES.map(([seriesKey, pad]) => ({
        series_key: seriesKey,
        fy_code: '',
        next_value: 1,
        pad,
        owner_app: 'admin',
      })),
    )
    .onConflict((oc) => oc.columns(['series_key', 'fy_code']).doNothing())
    .execute();
}

/** The financial year code (`2627` = April 2026 to March 2027) of a moment, in India time. */
function fyCodeAt(moment: Date, yearsAhead = 0): string {
  const india = new Date(moment.getTime() + 5.5 * 60 * 60 * 1000);
  const month = india.getUTCMonth() + 1;
  const start = (month >= 4 ? india.getUTCFullYear() : india.getUTCFullYear() - 1) + yearsAhead;
  const twoDigits = (year: number) => String(year % 100).padStart(2, '0');
  return `${twoDigits(start)}${twoDigits(start + 1)}`;
}

/**
 * The yearly series, numbered from 1 in this and the next financial year (14 §4.1, a safety net:
 * each app also makes a missing year's row on first use): counter bills `VP-C` and credit notes
 * `VP-R` belong to the POS, udhaar receipts `VP-P` to the Admin (review PR #1, F-13).
 */
async function seedFinancialYearSeries(db: Database): Promise<void> {
  const now = new Date();
  const years = [fyCodeAt(now), fyCodeAt(now, 1)];
  const series = [
    ['VP-C', 'pos'],
    ['VP-R', 'pos'],
    ['VP-P', 'admin'],
  ] as const;
  await db
    .insertInto('platform.number_series')
    .values(
      series.flatMap(([seriesKey, ownerApp]) =>
        years.map((fyCode) => ({
          series_key: seriesKey,
          fy_code: fyCode,
          next_value: 1,
          pad: 6,
          owner_app: ownerApp,
        })),
      ),
    )
    .onConflict((oc) => oc.columns(['series_key', 'fy_code']).doNothing())
    .execute();
}

/**
 * The current month in India as the first pay period, due on the 5th of the next month. Only
 * while there is none: later months are opened by the owner (04 #49).
 */
async function seedFirstPayPeriod(db: Database): Promise<void> {
  await sql`
    insert into staff.pay_periods (month, due_on)
    select month, (month + interval '1 month 4 days')::date
    from (select date_trunc('month', now() at time zone 'Asia/Kolkata')::date as month) as current
    where not exists (select 1 from staff.pay_periods)
  `.execute(db);
}
