import type { PairingCodeResponse, ResetCashierPinResponse } from '@vp/admin-contracts';
import type { Database } from '@vp/database';

import { PAIRING_CODE_MINUTES } from '@/config/constants';
import { activityText } from '@/shared/activity-text';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { duplicateCashierName, notFound } from '@/shared/errors';
import { generatePairingCode, pairingCodeHash } from '@/shared/pairing-code';
import { uniqueViolation } from '@/shared/pg-errors';
import type { PinService } from '@/shared/pin';
import type { PinRegistry } from '@/shared/pin-registry';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { NumberSeriesRepository } from '@/shared/repositories/number-series.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';

import type { PosAdminRepository } from './pos-admin.repository';

export interface PosLogin {
  cashierCode: string;
  role: 'cashier' | 'manager';
  active: boolean;
}

export interface NewCashierLogin {
  cashierCode: string;
  role: 'cashier' | 'manager';
  /** Shown once, in the response that created it (04 §E.6). */
  pin: string;
}

/** "Packer & helper" → "Packer"; the POS shows the short name (04 #78 `short_name` = first word). */
const firstWord = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/**
 * Cashiers & POS control fields (04 §C.13). So far the parts other modules call inside their own
 * transaction: a new employee's POS login (#44) and switching it off when the employee leaves
 * (#45). The cashier and counter endpoints (#68–#81) join it with the POS views they read.
 */
export function createPosAdminService(d: {
  db: Database;
  repo: PosAdminRepository;
  series: NumberSeriesRepository;
  pinRegistry: PinRegistry;
  pins: PinService;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
}) {
  return {
    /** The POS login linked to each employee, by employee id. */
    async posLoginsOf(
      db: Database,
      employeeIds: readonly number[],
    ): Promise<Map<number, PosLogin>> {
      const rows = await d.repo.findCashiersOfEmployees(db, employeeIds);
      return new Map(
        rows.flatMap((row) =>
          row.employee_id === null
            ? []
            : [
                [
                  row.employee_id,
                  {
                    cashierCode: row.code,
                    role: row.role === 'manager' ? 'manager' : 'cashier',
                    active: row.active,
                  },
                ],
              ],
        ),
      );
    },

    /**
     * Takes the PIN-change lock and the next CSH code, in the global lock order (advisory 7101,
     * then number_series by key: CSH before EMP, 04 §D.4). Call before allocating the EMP code.
     */
    async reserveCashierCode(trx: Database): Promise<string> {
      await d.pinRegistry.lock(trx);
      return d.series.allocate(trx, 'CSH');
    },

    /**
     * #44: the new employee's POS login with a server-generated 4-digit PIN that no active
     * cashier and not the owner approval PIN uses (02 §6.4). Runs in the caller's transaction,
     * after {@link reserveCashierCode}; an active cashier with the same name rolls it all back.
     */
    async createCashierForEmployee(
      trx: Database,
      actor: AdminActor,
      login: {
        cashierCode: string;
        role: 'cashier' | 'manager';
        employee: { id: number; code: string; name: string; mobile: string };
      },
    ): Promise<NewCashierLogin> {
      const { cashierCode, role, employee } = login;
      if (await d.repo.activeCashierNamed(trx, employee.name)) throw duplicateCashierName();
      const pin = await d.pinRegistry.freeCashierPin(trx);
      const pinHash = await d.pins.hash(pin);
      try {
        await d.repo.insertCashier(trx, {
          code: cashierCode,
          name: employee.name,
          shortName: firstWord(employee.name),
          role,
          pinHash,
          employeeId: employee.id,
          mobile: employee.mobile,
          createdByUserId: actor.userId,
        });
      } catch (error) {
        if (uniqueViolation(error) === 'cashiers_active_name_uidx') throw duplicateCashierName();
        throw error;
      }
      await d.outbox.insert(trx, {
        type: 'cashier.updated',
        entityType: 'cashier',
        entityId: cashierCode,
        actorId: actor.userId,
        payload: { cashierCode, change: 'created' },
        activity: { type: 'pos', text: activityText.cashierCreated(employee.name) },
      });
      await d.audit.insert(trx, {
        actorType: 'admin_user',
        actorId: actor.userId,
        action: 'cashier.create',
        entityType: 'cashier',
        entityId: cashierCode,
        after: { name: employee.name, role, employeeCode: employee.code },
        requestId: actor.requestId,
      });
      return { cashierCode, role, pin };
    },

    /**
     * #75: a one-time code that a counter device types to pair. It is shown only here; the table
     * keeps its hash. Making a new code ends the counter's earlier ones.
     */
    createPairingCode(actor: AdminActor, terminalCode: string): Promise<PairingCodeResponse> {
      return inTransaction(d.db, async (trx): Promise<PairingCodeResponse> => {
        const terminal = await d.repo.lockTerminal(trx, terminalCode);
        if (!terminal) throw notFound();
        const now = d.clock.now();
        const expiresAt = new Date(now.getTime() + PAIRING_CODE_MINUTES * 60_000);
        await d.repo.expirePairingCodes(trx, terminal.id, now);
        const code = generatePairingCode();
        await d.repo.insertPairingCode(trx, {
          terminalId: terminal.id,
          codeHash: pairingCodeHash(code),
          expiresAt,
          createdByUserId: actor.userId,
        });
        await d.outbox.insert(trx, {
          type: 'terminal.updated',
          entityType: 'terminal',
          entityId: terminal.code,
          actorId: actor.userId,
          payload: {
            terminalCode: terminal.code,
            changes: ['pairing_code'],
            assignedCashierCode: terminal.assignedCashierCode,
            locked: terminal.locked,
          },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'terminal.pairing_code',
          entityType: 'terminal',
          entityId: terminal.code,
          after: { expiresAt: expiresAt.toISOString() },
          requestId: actor.requestId,
        });
        return { code, expiresAt: expiresAt.toISOString() };
      });
    },

    /**
     * #81: a new 4-digit PIN for a cashier (active or not), shown once. No other active cashier
     * and not the owner's approval PIN uses it (E.6). The cashier's open POS session goes on.
     */
    resetCashierPin(actor: AdminActor, cashierCode: string): Promise<ResetCashierPinResponse> {
      return inTransaction(d.db, async (trx): Promise<ResetCashierPinResponse> => {
        await d.pinRegistry.lock(trx);
        const cashier = await d.repo.lockCashierByCode(trx, cashierCode);
        if (!cashier) throw notFound();
        const pin = await d.pinRegistry.freeCashierPin(trx);
        await d.repo.setCashierPin(trx, cashier.id, await d.pins.hash(pin));
        await d.outbox.insert(trx, {
          type: 'cashier.updated',
          entityType: 'cashier',
          entityId: cashier.code,
          actorId: actor.userId,
          payload: { cashierCode: cashier.code, change: 'pin_reset' },
          activity: { type: 'pos', text: activityText.cashierUpdated(cashier.code) },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'cashier.reset_pin',
          entityType: 'cashier',
          entityId: cashier.code,
          requestId: actor.requestId,
        });
        return { cashierCode: cashier.code, pin };
      });
    },

    /**
     * #45 cascade: the employee left, so their active POS login is switched off and taken off
     * every counter; the POS ends its session (02 §6.3). Returns the cashier code, or null when
     * there was no active login. Re-activating the employee does not turn it back on (E14).
     */
    async disableCashierOfEmployee(
      trx: Database,
      actor: AdminActor,
      employeeId: number,
    ): Promise<string | null> {
      const cashier = await d.repo.lockCashierOfEmployee(trx, employeeId);
      if (!cashier?.active) return null;
      await d.repo.disableCashier(trx, cashier.id);
      const cleared = await d.repo.clearAssignments(trx, cashier.id);
      await d.outbox.insert(trx, {
        type: 'cashier.updated',
        entityType: 'cashier',
        entityId: cashier.code,
        actorId: actor.userId,
        payload: { cashierCode: cashier.code, change: 'disabled' },
        activity: { type: 'pos', text: activityText.cashierUpdated(cashier.code) },
      });
      for (const terminal of cleared) {
        await d.outbox.insert(trx, {
          type: 'terminal.updated',
          entityType: 'terminal',
          entityId: terminal.code,
          actorId: actor.userId,
          payload: {
            terminalCode: terminal.code,
            changes: ['assigned_cashier'],
            assignedCashierCode: null,
            locked: terminal.locked,
          },
        });
      }
      await d.audit.insert(trx, {
        actorType: 'admin_user',
        actorId: actor.userId,
        action: 'cashier.disable',
        entityType: 'cashier',
        entityId: cashier.code,
        requestId: actor.requestId,
      });
      return cashier.code;
    },
  };
}

export type PosAdminService = ReturnType<typeof createPosAdminService>;
