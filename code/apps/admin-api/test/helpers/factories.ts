import type { AdminRole, GstMode } from '@vp/admin-contracts';
import type { Database } from '@vp/database';

import { createPinService } from '@/shared/pin';

const pins = createPinService();
let sequence = 0;

/** Test mobiles 6000000001, 6000000002, … stay clear of the demo seed's numbers. */
export const nextMobile = (): string => `6${String(++sequence).padStart(9, '0')}`;

export interface AdminUserInput {
  role?: AdminRole;
  pin?: string;
  active?: boolean;
  name?: string;
  /** A stored hash to use instead of hashing `pin` (e.g. one made with older Argon2 settings). */
  pinHash?: string;
}

/**
 * Inserts a back-office user inside the test transaction. Only one owner may be active, so an
 * active owner first deactivates any other owner (rolled back with the test, like every row).
 */
export async function createAdminUser(db: Database, input: AdminUserInput = {}) {
  const role = input.role ?? 'manager';
  const active = input.active ?? true;
  if (role === 'owner' && active) {
    await db
      .updateTable('platform.admin_users')
      .set({ active: false })
      .where('role', '=', 'owner')
      .where('active', '=', true)
      .execute();
  }
  return db
    .insertInto('platform.admin_users')
    .values({
      mobile: nextMobile(),
      name: input.name ?? (role === 'owner' ? 'Anil Shah' : 'Sunita Rao'),
      role,
      pin_hash: input.pinHash ?? (await pins.hash(input.pin ?? '123456')),
      active,
    })
    .returning(['id', 'mobile', 'name', 'role'])
    .executeTakeFirstOrThrow();
}

export interface StoreSettingsInput {
  approvalPin?: string;
  gstMode?: GstMode;
  gstin?: string | null;
}

/**
 * Gives the settings singleton (made by the required seed) the design's shop details and an
 * approval PIN the test knows. Returns the row's version (`updated_at` in epoch ms).
 */
export async function setStoreSettings(db: Database, input: StoreSettingsInput = {}) {
  const row = await db
    .updateTable('platform.store_settings')
    .set({
      shop_name: 'Veggie Point',
      shop_phone: '+91 98200 12345',
      shop_address: 'Shop 4, Green Market Road, Andheri West, Mumbai 400053',
      gst_mode: input.gstMode ?? 'none',
      gstin: input.gstin ?? null,
      upi_id: 'veggiepoint@okaxis',
      edit_limit_paise: 50_000,
      owner_approval_pin_hash: await pins.hash(input.approvalPin ?? '1234'),
    })
    .where('id', '=', 1)
    .returning('updated_at')
    .executeTakeFirstOrThrow();
  return row.updated_at.getTime();
}

let cashierSequence = 0;

/** A POS cashier with a known 4-digit PIN (unique test code and name). */
export async function createCashier(db: Database, input: { pin: string; active?: boolean }) {
  const n = ++cashierSequence;
  return db
    .insertInto('staff.cashiers')
    .values({
      code: `CSH-T${String(n).padStart(3, '0')}`,
      name: `Test Cashier ${String(n)}`,
      short_name: `T${String(n)}`,
      role: 'cashier',
      pin_hash: await pins.hash(input.pin),
      active: input.active ?? true,
    })
    .returning(['id', 'code'])
    .executeTakeFirstOrThrow();
}

/** Sets the next number of an Admin-owned series for one financial year. */
export async function setNumberSeries(
  db: Database,
  seriesKey: 'VP-P',
  fyCode: string,
  nextValue: number,
) {
  await db
    .insertInto('platform.number_series')
    .values({
      series_key: seriesKey,
      fy_code: fyCode,
      next_value: nextValue,
      pad: 6,
      owner_app: 'admin',
    })
    .onConflict((oc) =>
      oc.columns(['series_key', 'fy_code']).doUpdateSet({ next_value: nextValue }),
    )
    .execute();
}
