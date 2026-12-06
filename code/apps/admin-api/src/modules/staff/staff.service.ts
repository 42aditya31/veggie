import {
  type CreateManagerRequest,
  type CreateManagerResponse,
  type DeactivateManagerResponse,
  PERMISSIONS,
  type PermissionMatrixResponse,
  type ResetManagerPinResponse,
  type StaffOverviewResponse,
} from '@vp/admin-contracts';
import type { Database } from '@vp/database';

import { ADMIN_PIN_DIGITS } from '@/config/constants';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import {
  cannotDeactivateOwner,
  duplicateAdminMobile,
  employeeAlreadyHasLogin,
  employeeInactive,
  notFound,
  ownerPinResetRefused,
} from '@/shared/errors';
import { ROLE_PERMISSIONS } from '@/shared/permissions';
import { uniqueViolation } from '@/shared/pg-errors';
import { generatePin, type PinService } from '@/shared/pin';
import type { PinRegistry } from '@/shared/pin-registry';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import { inTransaction } from '@/shared/transaction';

import { toAdminUserRow, toCounterCard } from './staff.mapper';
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

/**
 * Back-office users: the Owner-only Staff & roles endpoints (04 §C.14 #82–#86), and the owner
 * bootstrap and PIN reset run from the server command line (04 §D.7, 02 §6.1). The command-line
 * methods return expected refusals as results for the command to explain, not as HTTP errors.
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
    /** #82: the staff cards, from the logins and the cashiers. */
    async overview(): Promise<StaffOverviewResponse> {
      const users = await d.repo.backOffice(d.db);
      const cashiers = await d.repo.counter(d.db);
      return {
        backOffice: users.map((u) => ({
          ...toAdminUserRow(u, u.employee_code),
          lastSeenAt: u.last_seen_at === null ? null : u.last_seen_at.toISOString(),
        })),
        counter: cashiers.map(toCounterCard),
      };
    },

    /** #83: generated from ROLE_PERMISSIONS, so the owner sees the map the server enforces. */
    permissionMatrix(): PermissionMatrixResponse {
      return {
        roles: ['owner', 'manager'],
        permissions: PERMISSIONS.map((key) => ({
          key,
          owner: ROLE_PERMISSIONS.owner.has(key),
          manager: ROLE_PERMISSIONS.manager.has(key),
        })),
      };
    },

    /**
     * #84: a Manager login with a server-generated 6-digit PIN, returned once. Checks in the
     * order of 04 #84: mobile not taken, then the linked employee active and without a login.
     */
    async createManager(
      actor: AdminActor,
      input: CreateManagerRequest,
    ): Promise<CreateManagerResponse> {
      const pin = generatePin(ADMIN_PIN_DIGITS);
      const pinHash = await d.pins.hash(pin);
      const user = await inTransaction(d.db, async (trx) => {
        if (await d.repo.findUserByMobile(trx, input.mobile)) throw duplicateAdminMobile();
        let employee: { id: number; code: string } | null = null;
        if (input.employeeCode !== undefined) {
          const found = await d.repo.findEmployeeByCode(trx, input.employeeCode);
          if (!found) throw notFound();
          if (found.status !== 'active') throw employeeInactive();
          if (await d.repo.employeeHasLogin(trx, found.id)) {
            throw employeeAlreadyHasLogin('back-office');
          }
          employee = found;
        }
        const created = await d.repo.insertManager(trx, {
          name: input.name,
          mobile: input.mobile,
          pinHash,
          employeeId: employee?.id ?? null,
        });
        const row = toAdminUserRow(created, employee?.code ?? null);
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'admin_user.create',
          entityType: 'admin_user',
          entityId: String(row.id),
          after: { name: row.name, role: row.role, employeeCode: row.employeeCode },
          requestId: actor.requestId,
        });
        return row;
      });
      return { user, pin };
    },

    /**
     * #85: a new 6-digit PIN for a Manager; failed tries and the lock are cleared and every
     * session of that login ends. The owner's PIN is reset with the server command instead.
     */
    async resetManagerPin(actor: AdminActor, userId: number): Promise<ResetManagerPinResponse> {
      const user = await d.repo.findUser(d.db, userId);
      if (!user) throw notFound();
      if (user.role === 'owner') throw ownerPinResetRefused();
      const pin = generatePin(ADMIN_PIN_DIGITS);
      const pinHash = await d.pins.hash(pin);
      await inTransaction(d.db, async (trx) => {
        const locked = await d.repo.lockUser(trx, userId);
        if (!locked) throw notFound();
        if (locked.role === 'owner') throw ownerPinResetRefused();
        await d.repo.resetPin(trx, userId, pinHash);
        await d.repo.revokeAllSessions(trx, userId, d.clock.now());
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'admin_user.reset_pin',
          entityType: 'admin_user',
          entityId: String(userId),
          requestId: actor.requestId,
        });
      });
      return { id: userId, pin };
    },

    /**
     * Review PR #1, F-20 (decided 2026-12-04): an employee who leaves loses their Manager login too,
     * in the caller's transaction (#45). The owner's login is never switched off. True when it was.
     */
    async deactivateLoginOfEmployee(
      trx: Database,
      actor: AdminActor,
      employeeId: number,
    ): Promise<boolean> {
      const user = await d.repo.lockUserOfEmployee(trx, employeeId);
      if (!user?.active || user.role === 'owner') return false;
      await d.repo.deactivate(trx, user.id);
      await d.repo.revokeAllSessions(trx, user.id, d.clock.now());
      await d.audit.insert(trx, {
        actorType: 'admin_user',
        actorId: actor.userId,
        action: 'admin_user.deactivate',
        entityType: 'admin_user',
        entityId: String(user.id),
        after: { reason: 'employee_left' },
        requestId: actor.requestId,
      });
      return true;
    },

    /** #86: the login stops working at once (its sessions end); the owner's cannot be. */
    deactivateManager(actor: AdminActor, userId: number): Promise<DeactivateManagerResponse> {
      return inTransaction(d.db, async (trx): Promise<DeactivateManagerResponse> => {
        const user = await d.repo.lockUser(trx, userId);
        if (!user) throw notFound();
        if (user.role === 'owner') throw cannotDeactivateOwner();
        if (user.active) {
          await d.repo.deactivate(trx, userId);
          await d.repo.revokeAllSessions(trx, userId, d.clock.now());
          await d.audit.insert(trx, {
            actorType: 'admin_user',
            actorId: actor.userId,
            action: 'admin_user.deactivate',
            entityType: 'admin_user',
            entityId: String(userId),
            requestId: actor.requestId,
          });
        }
        return { id: userId, active: false };
      });
    },

    /** A quick check so the command can stop before asking for PINs. */
    createOwnerBlocker: (mobile: string) =>
      inTransaction(d.db, (trx) => createOwnerBlocker(trx, mobile)),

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
        return await inTransaction(d.db, async (trx): Promise<CreateOwnerResult> => {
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
      return inTransaction(d.db, async (trx): Promise<ResetOwnerPinResult> => {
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
