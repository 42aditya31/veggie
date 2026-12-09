import {
  type CashierRow,
  CashierRole,
  type CashiersResponse,
  type CreateCashierRequest,
  type CreateCashierResponse,
  type CreateTerminalRequest,
  type EnableCashierResponse,
  type PairingCodeResponse,
  type ResetCashierPinResponse,
  type TerminalRow,
  type TerminalsResponse,
  type UpdateTerminalRequest,
} from '@vp/admin-contracts';
import type { AppEventPayload } from '@vp/api-core';
import type { Database } from '@vp/database';
import { businessDate } from '@vp/domain';

import { PAIRING_CODE_MINUTES } from '@/config/constants';
import { activityText } from '@/shared/activity-text';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import {
  assignTerminalLocked,
  duplicateCashierName,
  duplicateCashierPin,
  duplicateTerminalName,
  employeeAlreadyHasLogin,
  employeeInactive,
  fieldInvalid,
  notFound,
  pickActiveCashier,
  preconditionFailed,
} from '@/shared/errors';
import { generatePairingCode, pairingCodeHash } from '@/shared/pairing-code';
import type { PinService } from '@/shared/pin';
import type { PinRegistry } from '@/shared/pin-registry';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { NumberSeriesRepository } from '@/shared/repositories/number-series.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';
import { versionOf } from '@/shared/version';

import { toCashierRow, toTerminalRow } from './pos-admin.mapper';
import type { PosAdminRepository } from './pos-admin.repository';

type TerminalChange = AppEventPayload<'terminal.updated'>['changes'][number];

/** Defaults the design shows for a counter's empty fields (04 #69 [Confirmed]). */
const NOT_SET = 'Not set';
const NOT_PAIRED = 'Not paired yet';

/** Not sent: keep `current`. Sent empty: the design's default text. */
const orDefault = (sent: string | undefined, current: string, empty: string): string =>
  sent === undefined ? current : sent === '' ? empty : sent;

/** The fields #70 may change, as stored. */
const TERMINAL_DETAILS = ['name', 'location', 'device_label', 'printer_width_mm'] as const;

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
const firstWord = (name: string): string => name.trim().replace(/\s.*$/s, '');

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
  const today = () => businessDate(d.clock.now());

  /** One counter card, as #68 shows it (inside the command's transaction, after its writes). */
  async function terminalRow(db: Database, code: string): Promise<TerminalRow> {
    const [row] = await d.repo.terminalRows(db, { today: today(), now: d.clock.now(), code });
    if (!row) throw notFound();
    return toTerminalRow(row);
  }

  async function cashierRow(db: Database, code: string): Promise<CashierRow> {
    const [row] = await d.repo.cashierRows(db, { today: today(), code });
    if (!row) throw notFound();
    return toCashierRow(row);
  }

  /**
   * `terminal.updated` (13 §7.1) with the counter's values after the change. A `text` writes the
   * feed line ("{Counter} updated"); counters changed as a side effect have none (04 #71).
   */
  async function terminalEvent(
    trx: Database,
    actor: AdminActor,
    terminal: { code: string; assignedCashierCode: string | null; locked: boolean },
    changes: TerminalChange[],
    text: string | null,
  ): Promise<void> {
    await d.outbox.insert(trx, {
      type: 'terminal.updated',
      entityType: 'terminal',
      entityId: terminal.code,
      actorId: actor.userId,
      payload: {
        terminalCode: terminal.code,
        changes,
        assignedCashierCode: terminal.assignedCashierCode,
        locked: terminal.locked,
      },
      ...(text !== null && { activity: { type: 'pos' as const, text } }),
    });
  }

  async function terminalAudit(
    trx: Database,
    actor: AdminActor,
    action: string,
    code: string,
    change: { before?: Record<string, unknown>; after?: Record<string, unknown> } = {},
  ): Promise<void> {
    await d.audit.insert(trx, {
      actorType: 'admin_user',
      actorId: actor.userId,
      action,
      entityType: 'terminal',
      entityId: code,
      ...change,
      requestId: actor.requestId,
    });
  }

  /**
   * #71 assign (also #78 with a counter). The cashier is already locked by the caller (§D.5:
   * cashiers before terminals). Every counter involved is locked in ascending id: this one, the
   * one the cashier leaves, and any other where they are signed in, whose session ends (E13).
   * Returns the counter, and whether anything changed.
   */
  async function assign(
    trx: Database,
    actor: AdminActor,
    terminalCode: string,
    cashier: { id: number; code: string },
    options: { refuseLocked: boolean },
  ) {
    const target = await d.repo.findTerminalId(trx, terminalCode);
    if (!target) throw notFound();
    const involved = async () => {
      const elsewhere = await d.repo.assignedTerminalOf(trx, cashier.id);
      const signedIn = await d.repo.signedInTerminalsOf(trx, cashier.id);
      return {
        moved: elsewhere !== undefined && elsewhere.id !== target.id ? elsewhere : undefined,
        signedIn: signedIn.filter((t) => t.id !== target.id),
      };
    };
    const before = await involved();
    await d.repo.lockTerminalIds(trx, [
      target.id,
      ...(before.moved ? [before.moved.id] : []),
      ...before.signedIn.map((t) => t.id),
    ]);
    const terminal = await d.repo.lockTerminalRow(trx, terminalCode);
    if (!terminal) throw notFound();
    if (options.refuseLocked && terminal.locked) throw assignTerminalLocked();
    // Read again under the locks: a counter that joined in between waits its turn here.
    const { moved, signedIn } = await involved();
    if (terminal.assigned_cashier_id === cashier.id && signedIn.length === 0 && !moved) {
      return { terminal, changed: false };
    }
    const others = new Map<
      number,
      { code: string; locked: boolean; assignedCode: string | null; changes: TerminalChange[] }
    >();
    if (moved) {
      others.set(moved.id, { ...moved, assignedCode: null, changes: ['assigned_cashier'] });
    }
    for (const t of signedIn) {
      const entry = others.get(t.id) ?? {
        code: t.code,
        locked: t.locked,
        assignedCode: t.assigned_code,
        changes: [],
      };
      entry.changes.push('session_epoch');
      others.set(t.id, entry);
    }
    const ids = [...others.keys()].sort((a, b) => a - b);
    await d.repo.lockTerminalIds(trx, ids);
    for (const id of ids) {
      const other = others.get(id);
      if (!other) continue;
      await d.repo.updateTerminal(trx, id, {
        ...(other.changes.includes('assigned_cashier') && { assigned_cashier_id: null }),
        bumpSessionEpoch: other.changes.includes('session_epoch'),
      });
      await terminalEvent(
        trx,
        actor,
        { code: other.code, assignedCashierCode: other.assignedCode, locked: other.locked },
        other.changes,
        null,
      );
    }
    if (terminal.assigned_cashier_id !== cashier.id) {
      await d.repo.updateTerminal(trx, terminal.id, { assigned_cashier_id: cashier.id });
      await terminalEvent(
        trx,
        actor,
        { code: terminal.code, assignedCashierCode: cashier.code, locked: terminal.locked },
        ['assigned_cashier'],
        activityText.terminalUpdated(terminal.name),
      );
    }
    return { terminal, changed: true };
  }

  /** Switches a locked, active cashier off and takes them off every counter (#45, #80). */
  async function disable(
    trx: Database,
    actor: AdminActor,
    cashier: { id: number; code: string },
  ): Promise<void> {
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
      await terminalEvent(
        trx,
        actor,
        { code: terminal.code, assignedCashierCode: null, locked: terminal.locked },
        ['assigned_cashier'],
        null,
      );
    }
    await d.audit.insert(trx, {
      actorType: 'admin_user',
      actorId: actor.userId,
      action: 'cashier.disable',
      entityType: 'cashier',
      entityId: cashier.code,
      requestId: actor.requestId,
    });
  }

  return {
    /** The POS login linked to each employee, by employee id. */
    async posLoginsOf(
      db: Database,
      employeeIds: readonly number[],
    ): Promise<Map<number, PosLogin>> {
      const rows = await d.repo.findCashiersOfEmployees(db, employeeIds);
      return new Map(
        rows.map((row) => [
          row.employee_id,
          { cashierCode: row.code, role: CashierRole.parse(row.role), active: row.active },
        ]),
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
     * (The PIN-change lock makes two new cashiers wait for each other, so the check is enough.)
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
      await disable(trx, actor, cashier);
      return cashier.code;
    },

    /** #68: every counter card and today's KPI cards. */
    async listTerminals(): Promise<TerminalsResponse> {
      const date = today();
      const items = (await d.repo.terminalRows(d.db, { today: date, now: d.clock.now() })).map(
        toTerminalRow,
      );
      return {
        items,
        summary: {
          terminalsTotal: items.length,
          onlineUnlocked: items.filter((t) => t.isOnline && !t.locked).length,
          billingNow: items.filter((t) => t.status === 'billing').length,
          counterSalesTodayPaise: items.reduce((sum, t) => sum + t.salesTodayPaise, 0),
          billsToday: items.reduce((sum, t) => sum + t.billsToday, 0),
          billEditsToday: await d.repo.billEditsOn(d.db, date),
          refundedTodayPaise: await d.repo.refundedOn(d.db, date),
          nextTerminalCode: await d.series.peek(d.db, 'POS'),
        },
      };
    },

    /** #69 "Add POS terminal": offline until a device pairs (OD-06). */
    createTerminal(actor: AdminActor, body: CreateTerminalRequest): Promise<TerminalRow> {
      return inTransaction(d.db, async (trx): Promise<TerminalRow> => {
        if (await d.repo.terminalNamed(trx, body.name)) throw duplicateTerminalName();
        const code = await d.series.allocate(trx, 'POS');
        const location = orDefault(body.location, NOT_SET, NOT_SET);
        const deviceLabel = orDefault(body.deviceLabel, NOT_PAIRED, NOT_PAIRED);
        await d.repo.insertTerminal(trx, { code, name: body.name, location, deviceLabel });
        await terminalEvent(
          trx,
          actor,
          { code, assignedCashierCode: null, locked: false },
          ['created'],
          activityText.terminalAdded(body.name),
        );
        await terminalAudit(trx, actor, 'terminal.create', code, {
          after: { name: body.name, location, deviceLabel },
        });
        return terminalRow(trx, code);
      });
    },

    /** #70 (If-Match): name, location, device label, printer width. No change: nothing written. */
    updateTerminal(
      actor: AdminActor,
      code: string,
      version: number,
      body: UpdateTerminalRequest,
    ): Promise<TerminalRow> {
      return inTransaction(d.db, async (trx): Promise<TerminalRow> => {
        const t = await d.repo.lockTerminalRow(trx, code);
        if (!t) throw notFound();
        if (versionOf(t.updated_at) !== version)
          throw preconditionFailed(await terminalRow(trx, code));
        const next = {
          name: body.name ?? t.name,
          location: orDefault(body.location, t.location, NOT_SET),
          device_label: orDefault(body.deviceLabel, t.device_label, NOT_PAIRED),
          printer_width_mm: body.printerWidthMm ?? t.printer_width_mm,
        };
        const before = {
          name: t.name,
          location: t.location,
          device_label: t.device_label,
          printer_width_mm: t.printer_width_mm,
        };
        const changed = TERMINAL_DETAILS.filter((key) => next[key] !== before[key]);
        if (changed.length === 0) return terminalRow(trx, code);
        if (next.name !== t.name && (await d.repo.terminalNamed(trx, next.name, t.id))) {
          throw duplicateTerminalName();
        }
        await d.repo.updateTerminal(trx, t.id, next);
        await terminalEvent(
          trx,
          actor,
          { code, assignedCashierCode: t.assigned_code, locked: t.locked },
          ['details'],
          activityText.terminalUpdated(next.name),
        );
        await terminalAudit(trx, actor, 'terminal.update', code, {
          before: Object.fromEntries(changed.map((key) => [key, before[key]])),
          after: Object.fromEntries(changed.map((key) => [key, next[key]])),
        });
        return terminalRow(trx, code);
      });
    },

    /** #71 "Assigned cashier": a cashier, or `null` for "— No cashier —" (ends the session). */
    assignCashier(
      actor: AdminActor,
      terminalCode: string,
      cashierCode: string | null,
    ): Promise<TerminalRow> {
      return inTransaction(d.db, async (trx): Promise<TerminalRow> => {
        if (cashierCode === null) {
          const t = await d.repo.lockTerminalRow(trx, terminalCode);
          if (!t) throw notFound();
          await d.repo.updateTerminal(trx, t.id, {
            assigned_cashier_id: null,
            bumpSessionEpoch: true,
          });
          await terminalEvent(
            trx,
            actor,
            { code: t.code, assignedCashierCode: null, locked: t.locked },
            ['assigned_cashier', 'session_epoch'],
            activityText.terminalUpdated(t.name),
          );
          await terminalAudit(trx, actor, 'terminal.assign', t.code, {
            before: { cashierCode: t.assigned_code },
            after: { cashierCode: null },
          });
          return terminalRow(trx, t.code);
        }
        const cashier = await d.repo.lockCashierRow(trx, cashierCode);
        if (!cashier?.active) throw pickActiveCashier();
        if (!(await d.repo.findTerminalId(trx, terminalCode))) throw notFound();
        const { terminal, changed } = await assign(trx, actor, terminalCode, cashier, {
          refuseLocked: false,
        });
        if (changed) {
          await terminalAudit(trx, actor, 'terminal.assign', terminal.code, {
            before: { cashierCode: terminal.assigned_code },
            after: { cashierCode: cashier.code },
          });
        }
        return terminalRow(trx, terminal.code);
      });
    },

    /** #72 / #73: the assignment stays. Already so: 200, nothing written. */
    setLocked(actor: AdminActor, code: string, locked: boolean): Promise<TerminalRow> {
      return inTransaction(d.db, async (trx): Promise<TerminalRow> => {
        const t = await d.repo.lockTerminalRow(trx, code);
        if (!t) throw notFound();
        if (t.locked !== locked) {
          await d.repo.updateTerminal(trx, t.id, { locked });
          await terminalEvent(
            trx,
            actor,
            { code, assignedCashierCode: t.assigned_code, locked },
            ['locked'],
            activityText.terminalUpdated(t.name),
          );
          await terminalAudit(trx, actor, locked ? 'terminal.lock' : 'terminal.unlock', code);
        }
        return terminalRow(trx, code);
      });
    },

    /**
     * #74 "Sign out": the session epoch rises, so the POS ends the open session, and the counter
     * has no cashier. The feed names the cashier only when a session was open.
     */
    signOut(actor: AdminActor, code: string): Promise<TerminalRow> {
      return inTransaction(d.db, async (trx): Promise<TerminalRow> => {
        const t = await d.repo.lockTerminalRow(trx, code);
        if (!t) throw notFound();
        const session = await d.repo.signedInCashierOn(trx, t.id);
        await d.repo.updateTerminal(trx, t.id, {
          assigned_cashier_id: null,
          bumpSessionEpoch: true,
        });
        await terminalEvent(
          trx,
          actor,
          { code, assignedCashierCode: null, locked: t.locked },
          ['session_epoch'],
          session ? activityText.cashierSignedOut(session.short_name, t.name) : null,
        );
        await terminalAudit(trx, actor, 'terminal.sign_out', code, {
          before: { cashierCode: t.assigned_code },
        });
        return terminalRow(trx, code);
      });
    },

    /** #76: the device epoch rises, so every paired device stops working; live codes end. */
    unpair(actor: AdminActor, code: string): Promise<TerminalRow> {
      return inTransaction(d.db, async (trx): Promise<TerminalRow> => {
        const t = await d.repo.lockTerminalRow(trx, code);
        if (!t) throw notFound();
        await d.repo.updateTerminal(trx, t.id, { bumpDeviceEpoch: true });
        await d.repo.expirePairingCodes(trx, t.id, d.clock.now());
        await terminalEvent(
          trx,
          actor,
          { code, assignedCashierCode: t.assigned_code, locked: t.locked },
          ['device_epoch'],
          activityText.terminalUpdated(t.name),
        );
        await terminalAudit(trx, actor, 'terminal.unpair', code);
        return terminalRow(trx, code);
      });
    },

    /** #77: every cashier, disabled ones too, and the "Cashier accounts" card. */
    async listCashiers(): Promise<CashiersResponse> {
      const items = (await d.repo.cashierRows(d.db, { today: today() })).map(toCashierRow);
      return {
        items,
        summary: {
          active: items.filter((c) => c.active).length,
          onDuty: items.filter((c) => c.active && c.counterNow !== null).length,
          disabled: items.filter((c) => !c.active).length,
          nextCashierCode: await d.series.peek(d.db, 'CSH'),
        },
      };
    },

    /**
     * #78 "Create cashier", in the spec's order: PIN-change lock, code, employee, name, PIN, then
     * the counter (as #71). A PIN chosen by the user that is taken at the counter is refused
     * without saying by whom; without one, the server draws a free PIN.
     */
    createCashier(actor: AdminActor, body: CreateCashierRequest): Promise<CreateCashierResponse> {
      return inTransaction(d.db, async (trx): Promise<CreateCashierResponse> => {
        await d.pinRegistry.lock(trx);
        const code = await d.series.allocate(trx, 'CSH');
        let employee: { id: number; code: string; name: string; mobile: string } | null = null;
        if (body.employeeCode !== undefined && body.employeeCode !== null) {
          const found = await d.repo.lockEmployee(trx, body.employeeCode);
          if (!found) throw notFound();
          if (found.status !== 'active') throw employeeInactive();
          if (found.has_login) throw employeeAlreadyHasLogin('POS');
          employee = found;
        }
        const name = body.name !== undefined && body.name !== '' ? body.name : employee?.name;
        // The schema already asks for one of them; this keeps the rule next to its use.
        if (name === undefined) throw fieldInvalid('name', 'Enter a name or link an employee.');
        if (await d.repo.activeCashierNamed(trx, name)) throw duplicateCashierName();
        let pin: string;
        if (body.pin === undefined) {
          pin = await d.pinRegistry.freeCashierPin(trx);
        } else {
          if (await d.pinRegistry.takenAtCounter(trx, body.pin)) throw duplicateCashierPin();
          pin = body.pin;
        }
        const inserted = await d.repo.insertCashier(trx, {
          code,
          name,
          shortName: firstWord(name),
          role: body.role,
          pinHash: await d.pins.hash(pin),
          employeeId: employee?.id ?? null,
          mobile: employee?.mobile ?? null,
          createdByUserId: actor.userId,
        });
        if (body.terminalCode !== undefined && body.terminalCode !== null) {
          await assign(trx, actor, body.terminalCode, inserted, { refuseLocked: true });
        }
        await d.outbox.insert(trx, {
          type: 'cashier.updated',
          entityType: 'cashier',
          entityId: code,
          actorId: actor.userId,
          payload: { cashierCode: code, change: 'created' },
          activity: { type: 'pos', text: activityText.cashierCreated(name) },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'cashier.create',
          entityType: 'cashier',
          entityId: code,
          after: {
            name,
            role: body.role,
            employeeCode: employee?.code ?? null,
            terminalCode: body.terminalCode ?? null,
          },
          requestId: actor.requestId,
        });
        return { cashier: await cashierRow(trx, code), pin };
      });
    },

    /**
     * #79: the cashier is on again with a new PIN, shown once (AB-OQ-19 as decided 2026-12-06: a
     * stored PIN is a salted hash, so the old one cannot be checked against the PINs in use).
     * Checks in the spec's order: the linked employee is active, the name is free among active
     * cashiers. Already active: 200 without a PIN, nothing written.
     */
    enableCashier(actor: AdminActor, code: string): Promise<EnableCashierResponse> {
      return inTransaction(d.db, async (trx): Promise<EnableCashierResponse> => {
        await d.pinRegistry.lock(trx);
        const cashier = await d.repo.lockCashierRow(trx, code);
        if (!cashier) throw notFound();
        if (cashier.active) return { cashier: await cashierRow(trx, code) };
        if (
          cashier.employee_id !== null &&
          !(await d.repo.employeeActive(trx, cashier.employee_id))
        ) {
          throw employeeInactive();
        }
        if (await d.repo.activeCashierNamed(trx, cashier.name)) throw duplicateCashierName();
        const pin = await d.pinRegistry.freeCashierPin(trx);
        await d.repo.enableCashier(trx, cashier.id, await d.pins.hash(pin));
        await d.outbox.insert(trx, {
          type: 'cashier.updated',
          entityType: 'cashier',
          entityId: cashier.code,
          actorId: actor.userId,
          payload: { cashierCode: cashier.code, change: 'enabled' },
          activity: { type: 'pos', text: activityText.cashierUpdated(cashier.code) },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'cashier.enable',
          entityType: 'cashier',
          entityId: cashier.code,
          requestId: actor.requestId,
        });
        return { cashier: await cashierRow(trx, code), pin };
      });
    },

    /**
     * #80: the cashier is switched off and taken off every counter; the POS ends their session
     * and hides them at sign-in (02 §6.3). Already disabled: 200, nothing written.
     */
    disableCashier(actor: AdminActor, code: string): Promise<CashierRow> {
      return inTransaction(d.db, async (trx): Promise<CashierRow> => {
        const cashier = await d.repo.lockCashierRow(trx, code);
        if (!cashier) throw notFound();
        if (cashier.active) await disable(trx, actor, cashier);
        return cashierRow(trx, code);
      });
    },
  };
}

export type PosAdminService = ReturnType<typeof createPosAdminService>;
