import type {
  ChangeOwnerApprovalPinRequest,
  SettingsResponse,
  UpdateSettingsRequest,
} from '@vp/admin-contracts';
import type { AppEventPayload } from '@vp/api-core';
import type { Database } from '@vp/database';
import { businessDate, fyCode } from '@vp/domain';

import type { AuthService } from '@/modules/auth/auth.service';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { duplicateCashierPin, fieldInvalid, preconditionFailed } from '@/shared/errors';
import type { PinService } from '@/shared/pin';
import type { PinRegistry } from '@/shared/pin-registry';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';
import { versionOf } from '@/shared/version';

import { toSettingsResponse } from './settings.mapper';
import type { SettingsChanges, SettingsRepository, SettingsRow } from './settings.repository';

type SettingsField = AppEventPayload<'settings.updated'>['fields'][number];

/** Events and audit rows name the singleton `settings` / `1` (04 §C.16.3). */
const SETTINGS_ENTITY = { entityType: 'settings', entityId: '1' } as const;

function requireRow<T>(row: T | undefined): T {
  if (row === undefined) {
    throw new Error('platform.store_settings has no row: run the required seed (14 §8)');
  }
  return row;
}

/**
 * The changed fields of a `PATCH /settings` body: the column values to write, the names for the
 * `settings.updated` event, and before/after for the audit row. Unchanged values are ignored.
 */
function diffSettings(row: SettingsRow, input: UpdateSettingsRequest) {
  const changes: SettingsChanges = {};
  const fields: SettingsField[] = [];
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const compare = <K extends keyof SettingsChanges>(
    field: keyof UpdateSettingsRequest,
    column: K,
    event: SettingsField,
    value: SettingsChanges[K] | undefined,
  ): void => {
    if (value === undefined || value === row[column]) return;
    changes[column] = value;
    fields.push(event);
    before[field] = row[column];
    after[field] = value;
  };
  compare('shopName', 'shop_name', 'shopName', input.shopName);
  compare('shopPhone', 'shop_phone', 'shopPhone', input.shopPhone);
  compare('shopAddress', 'shop_address', 'shopAddress', input.shopAddress);
  compare('gstMode', 'gst_mode', 'gstMode', input.gstMode);
  compare('gstin', 'gstin', 'gstin', input.gstin);
  compare('upiId', 'upi_id', 'upiId', input.upiId);
  compare('editLimitPaise', 'edit_limit_paise', 'editLimit', input.editLimitPaise);
  return { changes, fields, before, after };
}

/** Shop settings, invoice series and the owner approval PIN (04 §C.15). */
export function createSettingsService(d: {
  db: Database;
  repo: SettingsRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  pins: PinService;
  pinRegistry: PinRegistry;
  clock: Clock;
  auth: Pick<AuthService, 'confirmPin'>;
}) {
  async function present(db: Database, row: SettingsRow): Promise<SettingsResponse> {
    const fy = fyCode(businessDate(d.clock.now()));
    return toSettingsResponse(row, await d.repo.findInvoiceSeries(db, fy), fy);
  }

  return {
    async get(): Promise<SettingsResponse> {
      return present(d.db, requireRow(await d.repo.find(d.db)));
    },

    /** #88: lock → version check → GST rule → update → outbox → audit, in one transaction. */
    update(
      actor: AdminActor,
      version: number,
      input: UpdateSettingsRequest,
    ): Promise<SettingsResponse> {
      return inTransaction(d.db, async (trx) => {
        const row = requireRow(await d.repo.lock(trx));
        if (versionOf(row.updated_at) !== version) {
          throw preconditionFailed(await present(trx, row));
        }
        // Regular GST prints the GSTIN on every bill, so it needs one (14 CHECK, AB-OQ-15).
        const gstMode = input.gstMode ?? row.gst_mode;
        const gstin = input.gstin === undefined ? row.gstin : input.gstin;
        if (gstMode === 'regular' && gstin === null) {
          throw fieldInvalid('gstin', 'Enter the GSTIN.');
        }

        const diff = diffSettings(row, input);
        if (diff.fields.length === 0) return present(trx, row);

        const updated = await d.repo.update(trx, diff.changes, actor.userId);
        await d.outbox.insert(trx, {
          type: 'settings.updated',
          ...SETTINGS_ENTITY,
          actorId: actor.userId,
          payload: { fields: diff.fields },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'settings.update',
          ...SETTINGS_ENTITY,
          before: diff.before,
          after: diff.after,
          requestId: actor.requestId,
        });
        return present(trx, updated);
      });
    },

    /**
     * #89. Argon2 work stays outside the transaction where it can (14 §6): the owner's PIN is
     * confirmed and the new PIN hashed first. The check against every active cashier's PIN must
     * hold the PIN-change lock, so it runs inside (04 §E.6).
     */
    async changeOwnerApprovalPin(
      actor: AdminActor,
      input: ChangeOwnerApprovalPinRequest,
    ): Promise<void> {
      await d.auth.confirmPin(actor, input.currentPin);
      const pinHash = await d.pins.hash(input.newPin);

      await inTransaction(d.db, async (trx) => {
        await d.pinRegistry.lock(trx);
        if (await d.pinRegistry.usedByActiveCashier(trx, input.newPin)) throw duplicateCashierPin();

        requireRow(await d.repo.lock(trx));
        await d.repo.setOwnerApprovalPinHash(trx, pinHash, actor.userId);
        await d.outbox.insert(trx, {
          type: 'settings.updated',
          ...SETTINGS_ENTITY,
          actorId: actor.userId,
          payload: { fields: ['ownerApprovalPin'] },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'settings.owner_pin_change',
          ...SETTINGS_ENTITY,
          requestId: actor.requestId,
        });
      });
    },
  };
}

export type SettingsService = ReturnType<typeof createSettingsService>;
