import type { Database } from '@vp/database';
import { sql } from 'kysely';

/** Pay months, staff payments and advance balances (14 §4.4) as payroll reads them. */
export function createPayrollRepository() {
  return {
    /** The current pay month: the latest one still open (OD-25). */
    currentPeriod: (db: Database) =>
      db
        .selectFrom('staff.pay_periods')
        .select(['month', 'due_on'])
        .where('closed_at', 'is', null)
        .orderBy('month', 'desc')
        .limit(1)
        .executeTakeFirst(),

    /** Per employee in one pay month: Σ salary, Σ recovery and the latest salary payment day. */
    periodTotals: (db: Database, month: string, employeeIds: readonly number[]) =>
      employeeIds.length === 0
        ? Promise.resolve([])
        : db
            .selectFrom('staff.staff_payments')
            .select([
              'employee_id',
              sql<number>`coalesce(sum(amount_paise) filter (where kind = 'salary'), 0)::bigint`.as(
                'salary_paid',
              ),
              sql<number>`coalesce(sum(amount_paise) filter (where kind = 'recovery'), 0)::bigint`.as(
                'recovery_booked',
              ),
              sql<string | null>`max(paid_on) filter (where kind = 'salary')`.as(
                'last_salary_paid_on',
              ),
            ])
            .where('pay_month', '=', month)
            .where('employee_id', 'in', employeeIds)
            .groupBy('employee_id')
            .execute(),

    /** Advance balance per employee: Σ advances − Σ recoveries (`staff.employee_balances`). */
    balances: (db: Database, employeeIds: readonly number[]) =>
      employeeIds.length === 0
        ? Promise.resolve([])
        : db
            .selectFrom('staff.employee_balances')
            .select(['employee_id', 'balance_paise'])
            .where('employee_id', 'in', employeeIds)
            .execute(),

    /** Every payment of one employee, newest first. */
    payments: (db: Database, employeeId: number) =>
      db
        .selectFrom('staff.staff_payments')
        .select([
          'code',
          'kind',
          'pay_month',
          'amount_paise',
          'paid_on',
          'mode',
          'reference',
          'note',
        ])
        .where('employee_id', '=', employeeId)
        .orderBy('paid_on', 'desc')
        .orderBy('id', 'desc')
        .execute(),

    /** Σ salary payments of pay months in `year`, and every salary payment on file. */
    salaryStats: (db: Database, employeeId: number, year: number) =>
      db
        .selectFrom('staff.staff_payments')
        .select([
          sql<number>`coalesce(sum(amount_paise) filter (where extract(year from pay_month) = ${year}), 0)::bigint`.as(
            'paid_this_year',
          ),
          sql<number>`count(*)::bigint`.as('payments_count'),
        ])
        .where('employee_id', '=', employeeId)
        .where('kind', '=', 'salary')
        .executeTakeFirstOrThrow(),

    // ---- writes (04 #46–#50) ----

    /** The employee a payment is for, locked (04 §D.4 "Payment / advance"). */
    lockEmployee: (db: Database, code: string) =>
      db
        .selectFrom('staff.employees')
        .select(['id', 'code', 'name', 'status', 'monthly_salary_paise', 'advance_emi_paise'])
        .where('code', '=', code)
        .forUpdate()
        .executeTakeFirst(),

    /** Every active employee, locked in id order, when a month closes (review F-01, 14 §6). */
    lockActiveEmployees: (db: Database) =>
      db
        .selectFrom('staff.employees')
        .select(['id', 'code', 'name', 'status', 'monthly_salary_paise', 'advance_emi_paise'])
        .where('status', '=', 'active')
        .orderBy('id')
        .forUpdate()
        .execute(),

    async setEmi(db: Database, employeeId: number, emiPaise: number): Promise<void> {
      await db
        .updateTable('staff.employees')
        .set({ advance_emi_paise: emiPaise })
        .where('id', '=', employeeId)
        .execute();
    },

    insertPayment: (
      db: Database,
      payment: {
        code: string;
        employeeId: number;
        kind: 'salary' | 'advance' | 'recovery' | 'bonus';
        payMonth: string;
        amountPaise: number;
        paidOn: string;
        mode: 'cash' | 'upi' | 'bank' | 'deducted';
        reference: string;
        note: string;
        advanceId: number | null;
        createdByUserId: number;
      },
    ) =>
      db
        .insertInto('staff.staff_payments')
        .values({
          code: payment.code,
          employee_id: payment.employeeId,
          kind: payment.kind,
          pay_month: payment.payMonth,
          amount_paise: payment.amountPaise,
          paid_on: payment.paidOn,
          mode: payment.mode,
          reference: payment.reference,
          note: payment.note,
          advance_id: payment.advanceId,
          created_by_user_id: payment.createdByUserId,
        })
        .returning([
          'id',
          'code',
          'kind',
          'pay_month',
          'amount_paise',
          'paid_on',
          'mode',
          'reference',
          'note',
        ])
        .executeTakeFirstOrThrow(),

    insertAdvance: (
      db: Database,
      advance: {
        code: string;
        employeeId: number;
        amountPaise: number;
        reason: string;
        recoveryMonths: number;
        today: string;
        decidedByUserId: number;
      },
    ) =>
      db
        .insertInto('staff.advances')
        .values({
          code: advance.code,
          employee_id: advance.employeeId,
          amount_paise: advance.amountPaise,
          reason: advance.reason,
          recovery_months: advance.recoveryMonths,
          status: 'paid',
          requested_on: advance.today,
          decided_on: advance.today,
          decided_by_user_id: advance.decidedByUserId,
        })
        .returning(['id', 'code'])
        .executeTakeFirstOrThrow(),

    async linkAdvancePayment(db: Database, advanceId: number, paymentId: number): Promise<void> {
      await db
        .updateTable('staff.advances')
        .set({ staff_payment_id: paymentId })
        .where('id', '=', advanceId)
        .execute();
    },

    // ---- pay months (04 #48, #49) ----

    listPeriods: (db: Database) =>
      db
        .selectFrom('staff.pay_periods')
        .select(['month', 'due_on', 'closed_at'])
        .orderBy('month', 'desc')
        .execute(),

    /** The latest pay month, locked first when the next one is opened (#49, 14 §6). */
    lockLatestPeriod: (db: Database) =>
      db
        .selectFrom('staff.pay_periods')
        .select('month')
        .orderBy('month', 'desc')
        .limit(1)
        .forUpdate()
        .executeTakeFirst(),

    async closeOpenPeriods(db: Database, now: Date): Promise<void> {
      await db
        .updateTable('staff.pay_periods')
        .set({ closed_at: now })
        .where('closed_at', 'is', null)
        .execute();
    },

    insertPeriod: (db: Database, month: string, dueOn: string) =>
      db
        .insertInto('staff.pay_periods')
        .values({ month, due_on: dueOn })
        .returning(['month', 'due_on'])
        .executeTakeFirstOrThrow(),

    // ---- advances (04 #51–#53) ----

    /** Paid advances, newest first, after the cursor (`decided_on`, `id`) when given. */
    advancesPage: (
      db: Database,
      limit: number,
      after: { decidedOn: string; id: number } | null,
    ) => {
      let query = db
        .selectFrom('staff.advances as a')
        .innerJoin('staff.employees as e', 'e.id', 'a.employee_id')
        .innerJoin('staff.staff_payments as p', 'p.id', 'a.staff_payment_id')
        .select([
          'a.id',
          'a.code',
          'a.amount_paise',
          'a.reason',
          'a.recovery_months',
          'a.decided_on',
          'e.code as employee_code',
          'e.name as employee_name',
          'p.paid_on',
          'p.mode',
          'p.reference',
        ])
        .where('a.status', '=', 'paid');
      if (after) {
        query = query.where(
          sql<boolean>`(a.decided_on, a.id) < (${after.decidedOn}::date, ${after.id})`,
        );
      }
      return query
        .orderBy('a.decided_on', 'desc')
        .orderBy('a.id', 'desc')
        .limit(limit + 1)
        .execute();
    },

    /** Every employee with their advance totals; the staff list is small and bounded. */
    employeesWithBalances: (db: Database) =>
      db
        .selectFrom('staff.employees as e')
        .leftJoin('staff.employee_balances as b', 'b.employee_id', 'e.id')
        .select([
          'e.id',
          'e.code',
          'e.name',
          'e.designation',
          'e.status',
          'e.monthly_salary_paise',
          'e.advance_emi_paise',
          'e.pays_cash_only',
          sql<number>`coalesce(b.advance_given_paise, 0)::bigint`.as('given'),
          sql<number>`coalesce(b.advance_recovered_paise, 0)::bigint`.as('recovered'),
          sql<number>`coalesce(b.balance_paise, 0)::bigint`.as('balance'),
        ])
        .orderBy('e.code')
        .execute(),

    /** Σ advances paid in a calendar year. */
    async advancesGivenIn(db: Database, year: number): Promise<number> {
      const row = await db
        .selectFrom('staff.staff_payments')
        .select(sql<number>`coalesce(sum(amount_paise), 0)::bigint`.as('given'))
        .where('kind', '=', 'advance')
        .where(sql<boolean>`extract(year from paid_on) = ${year}`)
        .executeTakeFirstOrThrow();
      return row.given;
    },
  };
}

export type PayrollRepository = ReturnType<typeof createPayrollRepository>;
