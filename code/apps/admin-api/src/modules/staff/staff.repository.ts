import type { Database } from '@vp/database';
import { sql } from 'kysely';

const USER_COLUMNS = ['id', 'name', 'mobile', 'role', 'active'] as const;

/** Back-office users (`platform.admin_users`) as Staff & roles manages them (04 §C.14, §D.7). */
export function createStaffRepository() {
  return {
    /** Every back-office user, owner first, with their last use of a session not signed out. */
    backOffice: (db: Database) =>
      db
        .selectFrom('platform.admin_users as u')
        .leftJoin('staff.employees as e', 'e.id', 'u.employee_id')
        .select([
          'u.id',
          'u.name',
          'u.role',
          'u.mobile',
          'u.active',
          'e.code as employee_code',
          sql<Date | null>`(select max(s.last_seen_at) from platform.admin_sessions s
            where s.user_id = u.id and s.revoked_at is null)`.as('last_seen_at'),
        ])
        .orderBy(sql`u.role = 'owner'`, 'desc')
        .orderBy('u.id')
        .execute(),

    /** Active cashiers, and the counter each is signed in on now (`terminal_live_status`). */
    counter: (db: Database) =>
      db
        .selectFrom('staff.cashiers as c')
        .leftJoin('sales.terminal_live_status as l', 'l.cashier_id', 'c.id')
        .leftJoin('staff.terminals as t', 't.id', 'l.terminal_id')
        .select([
          'c.code',
          'c.name',
          'c.role',
          'c.active',
          't.code as terminal_code',
          't.name as terminal_name',
          'l.session_started_at',
        ])
        .where('c.active', '=', true)
        .orderBy('c.code')
        .execute(),

    /** The one active owner, if any (partial unique index `admin_users_one_owner_uidx`). */
    findActiveOwner: (db: Database) =>
      db
        .selectFrom('platform.admin_users')
        .select(USER_COLUMNS)
        .where('role', '=', 'owner')
        .where('active', '=', true)
        .executeTakeFirst(),

    findUserByMobile: (db: Database, mobile: string) =>
      db
        .selectFrom('platform.admin_users')
        .select(USER_COLUMNS)
        .where('mobile', '=', mobile)
        .executeTakeFirst(),

    findUser: (db: Database, userId: number) =>
      db
        .selectFrom('platform.admin_users')
        .select(USER_COLUMNS)
        .where('id', '=', userId)
        .executeTakeFirst(),

    /** The back-office login linked to an employee, locked; there is at most one. */
    lockUserOfEmployee: (db: Database, employeeId: number) =>
      db
        .selectFrom('platform.admin_users')
        .select(USER_COLUMNS)
        .where('employee_id', '=', employeeId)
        .forUpdate()
        .executeTakeFirst(),

    lockUser: (db: Database, userId: number) =>
      db
        .selectFrom('platform.admin_users')
        .select(USER_COLUMNS)
        .where('id', '=', userId)
        .forUpdate()
        .executeTakeFirst(),

    findEmployeeByCode: (db: Database, code: string) =>
      db
        .selectFrom('staff.employees')
        .select(['id', 'code', 'status'])
        .where('code', '=', code)
        .executeTakeFirst(),

    /** True when a back-office login is linked to the employee (`admin_users_employee_id_key`). */
    async employeeHasLogin(db: Database, employeeId: number): Promise<boolean> {
      const row = await db
        .selectFrom('platform.admin_users')
        .select('id')
        .where('employee_id', '=', employeeId)
        .executeTakeFirst();
      return row !== undefined;
    },

    insertManager: (
      db: Database,
      manager: { name: string; mobile: string; pinHash: string; employeeId: number | null },
    ) =>
      db
        .insertInto('platform.admin_users')
        .values({
          name: manager.name,
          mobile: manager.mobile,
          role: 'manager',
          pin_hash: manager.pinHash,
          active: true,
          employee_id: manager.employeeId,
        })
        .returning(USER_COLUMNS)
        .executeTakeFirstOrThrow(),

    async deactivate(db: Database, userId: number): Promise<void> {
      await db
        .updateTable('platform.admin_users')
        .set({ active: false })
        .where('id', '=', userId)
        .execute();
    },

    insertOwner: (db: Database, owner: { name: string; mobile: string; pinHash: string }) =>
      db
        .insertInto('platform.admin_users')
        .values({
          name: owner.name,
          mobile: owner.mobile,
          role: 'owner',
          pin_hash: owner.pinHash,
          active: true,
        })
        .returning(['id', 'name', 'mobile'])
        .executeTakeFirstOrThrow(),

    /** A new PIN also clears the failed tries and the sign-in lock (as 04 #85). */
    async resetPin(db: Database, userId: number, pinHash: string): Promise<void> {
      await db
        .updateTable('platform.admin_users')
        .set({ pin_hash: pinHash, failed_attempts: 0, last_failed_at: null, locked_until: null })
        .where('id', '=', userId)
        .execute();
    },

    /** Ends every live session of the user; returns how many were live. */
    async revokeAllSessions(db: Database, userId: number, now: Date): Promise<number> {
      const result = await db
        .updateTable('platform.admin_sessions')
        .set({ revoked_at: now })
        .where('user_id', '=', userId)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      return Number(result.numUpdatedRows);
    },

    /** Locks the settings singleton; undefined when the required seed has not run. */
    lockStoreSettings: (db: Database) =>
      db
        .selectFrom('platform.store_settings')
        .select('id')
        .where('id', '=', 1)
        .forUpdate()
        .executeTakeFirst(),

    /** The approval PIN and the approver name POS prints as "{name} (owner)" (04 §E.6). */
    async setOwnerApproval(
      db: Database,
      approval: { pinHash: string; approverName: string },
    ): Promise<void> {
      await db
        .updateTable('platform.store_settings')
        .set({
          owner_approval_pin_hash: approval.pinHash,
          owner_approver_name: approval.approverName,
        })
        .where('id', '=', 1)
        .execute();
    },
  };
}

export type StaffRepository = ReturnType<typeof createStaffRepository>;
