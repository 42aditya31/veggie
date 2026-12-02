import type { Database } from '@vp/database';
import { sql } from 'kysely';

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
