import type { Database } from '@vp/database';

/** The columns behind the settings response (14 §4.1). PIN hashes are never selected here. */
const SETTINGS_COLUMNS = [
  'shop_name',
  'shop_phone',
  'shop_address',
  'gst_mode',
  'gstin',
  'upi_id',
  'edit_limit_paise',
  'updated_at',
] as const;

/** The columns `PATCH /settings` may change (04 #88). */
export interface SettingsChanges {
  shop_name?: string;
  shop_phone?: string;
  shop_address?: string;
  gst_mode?: string;
  gstin?: string | null;
  upi_id?: string;
  edit_limit_paise?: number;
}

/** `platform.store_settings` (the singleton, id 1) and what the settings screen reads with it. */
export function createSettingsRepository() {
  return {
    find: (db: Database) =>
      db
        .selectFrom('platform.store_settings')
        .select(SETTINGS_COLUMNS)
        .where('id', '=', 1)
        .executeTakeFirst(),

    /** Locks the singleton: settings change one at a time (04 §D.4). */
    lock: (db: Database) =>
      db
        .selectFrom('platform.store_settings')
        .select(SETTINGS_COLUMNS)
        .where('id', '=', 1)
        .forUpdate()
        .executeTakeFirst(),

    update: (db: Database, changes: SettingsChanges, userId: number) =>
      db
        .updateTable('platform.store_settings')
        .set({ ...changes, updated_by_user_id: userId })
        .where('id', '=', 1)
        .returning(SETTINGS_COLUMNS)
        .executeTakeFirstOrThrow(),

    async setOwnerApprovalPinHash(db: Database, pinHash: string, userId: number): Promise<void> {
      await db
        .updateTable('platform.store_settings')
        .set({ owner_approval_pin_hash: pinHash, updated_by_user_id: userId })
        .where('id', '=', 1)
        .execute();
    },

    /** The invoice series of one financial year; a row appears with the year's first number. */
    findInvoiceSeries: (db: Database, fyCode: string) =>
      db
        .selectFrom('platform.number_series')
        .select(['series_key', 'next_value'])
        .where('series_key', 'in', ['VP-C', 'VP-R', 'VP-P'])
        .where('fy_code', '=', fyCode)
        .execute(),
  };
}

export type SettingsRepository = ReturnType<typeof createSettingsRepository>;
export type SettingsRow = NonNullable<Awaited<ReturnType<SettingsRepository['find']>>>;
export type InvoiceSeriesRow = Awaited<ReturnType<SettingsRepository['findInvoiceSeries']>>[number];
