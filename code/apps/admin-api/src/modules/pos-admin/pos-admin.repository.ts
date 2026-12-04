import type { Database } from '@vp/database';
import { type NotNull, sql } from 'kysely';

/** `staff.cashiers` and `staff.terminals`: the control fields Admin writes (04 §C.13, §D.1). */
export function createPosAdminRepository() {
  return {
    /** The POS login linked to each employee (`cashiers_employee_id_key`: at most one). */
    findCashiersOfEmployees: (db: Database, employeeIds: readonly number[]) =>
      employeeIds.length === 0
        ? Promise.resolve([])
        : db
            .selectFrom('staff.cashiers')
            .select(['employee_id', 'code', 'role', 'active'])
            .where('employee_id', 'in', employeeIds)
            .$narrowType<{ employee_id: NotNull }>()
            .execute(),

    /** True when an active cashier already has this name, in any case (E15). */
    async activeCashierNamed(db: Database, name: string): Promise<boolean> {
      const row = await db
        .selectFrom('staff.cashiers')
        .select('id')
        .where('active', '=', true)
        .where(sql<string>`lower(name)`, '=', name.toLowerCase())
        .executeTakeFirst();
      return row !== undefined;
    },

    insertCashier: (
      db: Database,
      cashier: {
        code: string;
        name: string;
        shortName: string;
        role: 'cashier' | 'manager';
        pinHash: string;
        employeeId: number;
        mobile: string;
        createdByUserId: number;
      },
    ) =>
      db
        .insertInto('staff.cashiers')
        .values({
          code: cashier.code,
          name: cashier.name,
          short_name: cashier.shortName,
          role: cashier.role,
          pin_hash: cashier.pinHash,
          active: true,
          employee_id: cashier.employeeId,
          mobile: cashier.mobile,
          created_by_user_id: cashier.createdByUserId,
        })
        .returning(['id', 'code'])
        .executeTakeFirstOrThrow(),

    lockCashierOfEmployee: (db: Database, employeeId: number) =>
      db
        .selectFrom('staff.cashiers')
        .select(['id', 'code', 'active'])
        .where('employee_id', '=', employeeId)
        .forUpdate()
        .executeTakeFirst(),

    async disableCashier(db: Database, cashierId: number): Promise<void> {
      await db
        .updateTable('staff.cashiers')
        .set({ active: false })
        .where('id', '=', cashierId)
        .execute();
    },

    lockCashierByCode: (db: Database, code: string) =>
      db
        .selectFrom('staff.cashiers')
        .select(['id', 'code'])
        .where('code', '=', code)
        .forUpdate()
        .executeTakeFirst(),

    /** A new PIN hash; the version rises so the POS can tell the login changed (02 §6.2). */
    async setCashierPin(db: Database, cashierId: number, pinHash: string): Promise<void> {
      await db
        .updateTable('staff.cashiers')
        .set({ pin_hash: pinHash, credential_version: sql`credential_version + 1` })
        .where('id', '=', cashierId)
        .execute();
    },

    /** A counter and the code of the cashier assigned to it, locked for a change. */
    async lockTerminal(db: Database, code: string) {
      const terminal = await db
        .selectFrom('staff.terminals')
        .select(['id', 'code', 'locked', 'assigned_cashier_id'])
        .where('code', '=', code)
        .forUpdate()
        .executeTakeFirst();
      if (!terminal) return undefined;
      const cashier =
        terminal.assigned_cashier_id === null
          ? undefined
          : await db
              .selectFrom('staff.cashiers')
              .select('code')
              .where('id', '=', terminal.assigned_cashier_id)
              .executeTakeFirst();
      return { ...terminal, assignedCashierCode: cashier?.code ?? null };
    },

    /** One live code per counter: the earlier ones end now. */
    async expirePairingCodes(db: Database, terminalId: number, now: Date): Promise<void> {
      await db
        .updateTable('staff.terminal_pairing_codes')
        .set({ expires_at: now })
        .where('terminal_id', '=', terminalId)
        .where('consumed_at', 'is', null)
        .where('expires_at', '>', now)
        .execute();
    },

    async insertPairingCode(
      db: Database,
      code: { terminalId: number; codeHash: Buffer; expiresAt: Date; createdByUserId: number },
    ): Promise<void> {
      await db
        .insertInto('staff.terminal_pairing_codes')
        .values({
          terminal_id: code.terminalId,
          code_hash: code.codeHash,
          expires_at: code.expiresAt,
          created_by_user_id: code.createdByUserId,
        })
        .execute();
    },

    /** Takes the cashier off every counter; returns the counters changed, by code. */
    clearAssignments: (db: Database, cashierId: number) =>
      db
        .updateTable('staff.terminals')
        .set({ assigned_cashier_id: null })
        .where('assigned_cashier_id', '=', cashierId)
        .returning(['code', 'locked'])
        .execute(),
  };
}

export type PosAdminRepository = ReturnType<typeof createPosAdminRepository>;
