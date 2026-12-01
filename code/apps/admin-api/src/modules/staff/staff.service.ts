import type { Database } from '@vp/database';
import pg from 'pg';

import type { Clock } from '@/shared/clock';
import type { PinService } from '@/shared/pin';
import type { PinRegistry } from '@/shared/pin-registry';
import type { AuditRepository } from '@/shared/repositories/audit.repository';

import type { StaffRepository } from './staff.repository';

export interface NewOwner {
  name: string;
  mobile: string;
  /** The 6-digit back-office PIN (OD-03). */
  pin: string;
  /** The 4-digit PIN used at the counter to approve bill edits (OD-36). */
  approvalPin: string;
}

export interface OwnerSummary {
  id: number;
  name: string;
  mobile: string;
}

/** Why the owner cannot be created; checked before the PINs are asked, and again under lock. */
export type CreateOwnerBlocker = 'settings_missing' | 'owner_exists' | 'mobile_taken';

export type CreateOwnerResult =
  | { ok: true; owner: OwnerSummary }
  | { ok: false; reason: CreateOwnerBlocker | 'approval_pin_taken' };

export type ResetOwnerPinResult =
  { ok: true; revokedSessions: number } | { ok: false; reason: 'not_active_owner' };

/** The constraint name of a unique violation, else undefined. */
function uniqueViolation(error: unknown): string | undefined {
  return error instanceof pg.DatabaseError && error.code === '23505' ? error.constraint : undefined;
}

/**
 * Back-office users. For now the owner bootstrap and the owner PIN reset, run from the server
 * command line only (04 §D.7, 02 §6.1); the Staff & roles endpoints (#82–#86) join it later.
 * Expected refusals come back as results for the command to explain, not as HTTP errors.
 */
export function createStaffService(d: {
  db: Database;
  repo: StaffRepository;
  audit: AuditRepository;
  pins: PinService;
  pinRegistry: PinRegistry;
  clock: Clock;
}) {
  async function createOwnerBlocker(
    db: Database,
    mobile: string,
  ): Promise<CreateOwnerBlocker | undefined> {
    if (!(await d.repo.lockStoreSettings(db))) return 'settings_missing';
    if (await d.repo.findActiveOwner(db)) return 'owner_exists';
    if (await d.repo.findUserByMobile(db, mobile)) return 'mobile_taken';
    return undefined;
  }

  return {
    /** A quick check so the command can stop before asking for PINs. */
    createOwnerBlocker: (mobile: string) =>
      d.db.transaction().execute((trx) => createOwnerBlocker(trx, mobile)),

    /**
     * Creates the one owner with both PIN hashes, and names them as the approver (04 §D.7, §E.6).
     * Argon2 hashing happens before the transaction (14 §6); the approval PIN must differ from
     * every active cashier PIN, checked under the PIN-change lock (02 §6.4).
     */
    async createOwner(input: NewOwner, requestId: string): Promise<CreateOwnerResult> {
      const [pinHash, approvalPinHash] = await Promise.all([
        d.pins.hash(input.pin),
        d.pins.hash(input.approvalPin),
      ]);
      try {
        return await d.db.transaction().execute(async (trx): Promise<CreateOwnerResult> => {
          await d.pinRegistry.lock(trx);
          const blocker = await createOwnerBlocker(trx, input.mobile);
          if (blocker) return { ok: false, reason: blocker };
          if (await d.pinRegistry.usedByActiveCashier(trx, input.approvalPin)) {
            return { ok: false, reason: 'approval_pin_taken' };
          }

          const owner = await d.repo.insertOwner(trx, {
            name: input.name,
            mobile: input.mobile,
            pinHash,
          });
          await d.repo.setOwnerApproval(trx, {
            pinHash: approvalPinHash,
            approverName: owner.name,
          });
          await d.audit.insert(trx, {
            actorType: 'system',
            actorId: null,
            action: 'admin_user.create',
            entityType: 'admin_user',
            entityId: String(owner.id),
            after: { name: owner.name, role: 'owner' },
            requestId,
          });
          return { ok: true, owner };
        });
      } catch (error) {
        // Paths that do not take the PIN-change lock (e.g. a new manager login) can still race.
        const constraint = uniqueViolation(error);
        if (constraint === 'admin_users_one_owner_uidx')
          return { ok: false, reason: 'owner_exists' };
        if (constraint === 'admin_users_mobile_key') return { ok: false, reason: 'mobile_taken' };
        throw error;
      }
    },

    /** The active owner, or the active owner with this mobile number (reset-owner-pin). */
    async findActiveOwner(mobile?: string): Promise<OwnerSummary | undefined> {
      const user =
        mobile === undefined
          ? await d.repo.findActiveOwner(d.db)
          : await d.repo.findUserByMobile(d.db, mobile);
      if (user?.role !== 'owner' || !user.active) return undefined;
      return { id: user.id, name: user.name, mobile: user.mobile };
    },

    /**
     * Sets a new owner PIN, clears the failed tries and the lock, and ends every session of the
     * owner (04 §D.7, 12 "Owner locked out of Admin").
     */
    async resetOwnerPin(
      userId: number,
      pin: string,
      requestId: string,
    ): Promise<ResetOwnerPinResult> {
      const pinHash = await d.pins.hash(pin);
      return d.db.transaction().execute(async (trx): Promise<ResetOwnerPinResult> => {
        const user = await d.repo.lockUser(trx, userId);
        if (user?.role !== 'owner' || !user.active) {
          return { ok: false, reason: 'not_active_owner' };
        }
        await d.repo.resetPin(trx, userId, pinHash);
        const revokedSessions = await d.repo.revokeAllSessions(trx, userId, d.clock.now());
        await d.audit.insert(trx, {
          actorType: 'system',
          actorId: null,
          action: 'admin_user.reset_pin',
          entityType: 'admin_user',
          entityId: String(userId),
          requestId,
        });
        return { ok: true, revokedSessions };
      });
    },
  };
}

export type StaffService = ReturnType<typeof createStaffService>;
