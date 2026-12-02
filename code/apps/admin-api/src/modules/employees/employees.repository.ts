import type { Database } from '@vp/database';

/** The columns `PATCH /employees/{code}` may change (04 #45); name and joining date never. */
export interface EmployeeChanges {
  designation?: string;
  monthly_salary_paise?: number;
  mobile?: string;
  email?: string;
  shift_text?: string;
  weekly_off?: string;
  address?: string;
  emergency_contact?: string;
  id_proof_masked?: string;
  salary_account_masked?: string;
  pays_cash_only?: boolean;
  status?: string;
}

/** `staff.employees` (14 §4.4). The staff list is small and bounded, so it is read whole. */
export function createEmployeesRepository() {
  return {
    listAll: (db: Database) =>
      db.selectFrom('staff.employees').selectAll().orderBy('code').execute(),

    findByCode: (db: Database, code: string) =>
      db.selectFrom('staff.employees').selectAll().where('code', '=', code).executeTakeFirst(),

    lockByCode: (db: Database, code: string) =>
      db
        .selectFrom('staff.employees')
        .selectAll()
        .where('code', '=', code)
        .forUpdate()
        .executeTakeFirst(),

    findIdByMobile: (db: Database, mobile: string) =>
      db.selectFrom('staff.employees').select('id').where('mobile', '=', mobile).executeTakeFirst(),

    insert: (
      db: Database,
      employee: {
        code: string;
        name: string;
        designation: string;
        joinedOn: string;
        monthlySalaryPaise: number;
        mobile: string;
        shiftText: string | undefined;
      },
    ) =>
      db
        .insertInto('staff.employees')
        .values({
          code: employee.code,
          name: employee.name,
          designation: employee.designation,
          joined_on: employee.joinedOn,
          monthly_salary_paise: employee.monthlySalaryPaise,
          mobile: employee.mobile,
          // Omitted → the column default "9 AM – 6 PM" (04 #44).
          ...(employee.shiftText === undefined ? {} : { shift_text: employee.shiftText }),
        })
        .returningAll()
        .executeTakeFirstOrThrow(),

    update: (db: Database, employeeId: number, changes: EmployeeChanges) =>
      db
        .updateTable('staff.employees')
        .set(changes)
        .where('id', '=', employeeId)
        .returningAll()
        .executeTakeFirstOrThrow(),
  };
}

export type EmployeesRepository = ReturnType<typeof createEmployeesRepository>;
export type EmployeeRecord = Awaited<ReturnType<EmployeesRepository['listAll']>>[number];
