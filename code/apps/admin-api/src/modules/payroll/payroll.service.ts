import {
  type AdvanceEmployeeOptionsResponse,
  type AdvancesQuery,
  type AdvancesResponse,
  type OpenPayPeriodRequest,
  type PayAdvanceRequest,
  type PayAdvanceResponse,
  type PayEmployeeRequest,
  type PayEmployeeResponse,
  type PayPeriodRow,
  type PayPeriodsResponse,
  PaymentMode,
  RecoveryMonths,
  type RunningAdvancesResponse,
  type SalaryCard,
  type StaffPayment,
} from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { advanceInstalmentPaise, businessDate, formatInr, monthsLeft, payStatus } from '@vp/domain';
import { z } from 'zod';

import { activityText } from '@/shared/activity-text';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import {
  advanceExceedsSalary,
  emiOutOfRange,
  employeeInactive,
  fieldInvalid,
  forbidden,
  noOpenPayPeriod,
  notFound,
  payPeriodExists,
  salaryAlreadyPaid,
  salaryExceedsRemaining,
} from '@/shared/errors';
import { can } from '@/shared/permissions';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { NumberSeriesRepository } from '@/shared/repositories/number-series.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';

import {
  type EmployeePay,
  type PaymentRecord,
  type PayPeriod,
  toSalaryCard,
  toStaffPayment,
} from './payroll.mapper';
import type { PayrollRepository } from './payroll.repository';

export type { EmployeePay, PayPeriod } from './payroll.mapper';

/** What pay status needs from an employee row. */
export interface PayrollEmployee {
  id: number;
  monthlySalaryPaise: number;
  active: boolean;
  advanceEmiPaise: number;
}

type LockedEmployee = NonNullable<Awaited<ReturnType<PayrollRepository['lockEmployee']>>>;

/** "Cash voucher" / "UPI transfer" / "Bank transfer" when no reference is typed [Confirmed]. */
const DEFAULT_REFERENCE = { cash: 'Cash voucher', upi: 'UPI transfer', bank: 'Bank transfer' };

/** `YYYY-MM-01` plus `months` months. */
function addMonths(month: string, months: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + months;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}-01`;
}

/** The advance history cursor: the last row's `decided_on` and id (04 §C.0.1 cursor lists). */
const Cursor = z.object({ d: z.iso.date(), i: z.number().int().positive() });
const encodeCursor = (decidedOn: string, id: number): string =>
  Buffer.from(JSON.stringify({ d: decidedOn, i: id })).toString('base64url');
function decodeCursor(cursor: string): { decidedOn: string; id: number } {
  try {
    const { d, i } = Cursor.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));
    return { decidedOn: d, id: i };
  } catch {
    throw fieldInvalid('cursor', 'Refresh and try again.');
  }
}

function required<V>(map: ReadonlyMap<number, V>, id: number): V {
  const value = map.get(id);
  if (value === undefined) throw new Error(`no entry for employee ${String(id)}`);
  return value;
}

const toPayrollEmployee = (employee: {
  id: number;
  monthly_salary_paise: number;
  status: string;
  advance_emi_paise: number;
}): PayrollEmployee => ({
  id: employee.id,
  monthlySalaryPaise: employee.monthly_salary_paise,
  active: employee.status === 'active',
  advanceEmiPaise: employee.advance_emi_paise,
});

/** Payroll & advances (04 §C.10–§C.11): pay status, payments, advances and pay months. */
export function createPayrollService(d: {
  db: Database;
  repo: PayrollRepository;
  series: NumberSeriesRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
}) {
  async function currentPeriod(db: Database): Promise<PayPeriod | null> {
    const period = await d.repo.currentPeriod(db);
    return period ? { month: period.month, dueOn: period.due_on } : null;
  }

  /**
   * Each employee's position in the pay month: salary and recovery paid in it, advance balance
   * and the planned recovery (@vp/domain `payStatus`). Without an open pay month nothing is paid.
   */
  async function payOf(
    db: Database,
    employees: readonly PayrollEmployee[],
    period: PayPeriod | null,
  ): Promise<Map<number, EmployeePay>> {
    const ids = employees.map((e) => e.id);
    const totals = period ? await d.repo.periodTotals(db, period.month, ids) : [];
    const balances = await d.repo.balances(db, ids);
    const totalsById = new Map(totals.map((t) => [t.employee_id, t]));
    const balanceById = new Map(balances.map((b) => [b.employee_id, b.balance_paise]));
    return new Map(
      employees.map((employee) => {
        const total = totalsById.get(employee.id);
        const salaryPaidPaise = total?.salary_paid ?? 0;
        const recoveryBookedPaise = total?.recovery_booked ?? 0;
        const advanceBalancePaise = balanceById.get(employee.id) ?? 0;
        const status = payStatus({
          grossPaise: employee.monthlySalaryPaise,
          active: employee.active,
          salaryPaidPaise,
          recoveryBookedPaise,
          emiPaise: employee.advanceEmiPaise,
          advanceBalancePaise,
        });
        return [
          employee.id,
          {
            ...status,
            salaryPaidPaise,
            recoveryBookedPaise,
            advanceBalancePaise,
            lastSalaryPaidOn: total?.last_salary_paid_on ?? null,
          },
        ];
      }),
    );
  }

  /** Locks the employee for a payment: known, active, with an open pay month (04 #46 order). */
  async function lockPayable(
    trx: Database,
    code: string,
  ): Promise<{ employee: LockedEmployee; period: PayPeriod }> {
    const employee = await d.repo.lockEmployee(trx, code);
    if (!employee) throw notFound();
    if (employee.status !== 'active') throw employeeInactive();
    const period = await currentPeriod(trx);
    if (!period) throw noOpenPayPeriod();
    return { employee, period };
  }

  /**
   * An advance: ADV row, the advance payment (SAL code) and a higher monthly deduction
   * (04 #46 advance branch, #50). The caller has locked the ADV and SAL series and the employee.
   */
  async function bookAdvance(
    trx: Database,
    actor: AdminActor,
    employee: LockedEmployee,
    period: PayPeriod,
    advance: {
      amountPaise: number;
      reason: string;
      months: number;
      mode: 'cash' | 'upi' | 'bank';
      reference: string | undefined;
    },
  ) {
    const today = businessDate(d.clock.now());
    const perMonthPaise = advanceInstalmentPaise(advance.amountPaise, advance.months);
    const advanceCode = await d.series.allocate(trx, 'ADV');
    const row = await d.repo.insertAdvance(trx, {
      code: advanceCode,
      employeeId: employee.id,
      amountPaise: advance.amountPaise,
      reason: advance.reason,
      recoveryMonths: advance.months,
      today,
      decidedByUserId: actor.userId,
    });
    const months = `${String(advance.months)} ${advance.months === 1 ? 'month' : 'months'}`;
    const payment = await d.repo.insertPayment(trx, {
      code: await d.series.allocate(trx, 'SAL'),
      employeeId: employee.id,
      kind: 'advance',
      payMonth: period.month,
      amountPaise: advance.amountPaise,
      paidOn: today,
      mode: advance.mode,
      reference: advance.reference ?? DEFAULT_REFERENCE[advance.mode],
      note: `${advanceCode} · recover ${formatInr(perMonthPaise)} × ${months}`,
      advanceId: row.id,
      createdByUserId: actor.userId,
    });
    await d.repo.linkAdvancePayment(trx, row.id, payment.id);
    await d.repo.setEmi(trx, employee.id, employee.advance_emi_paise + perMonthPaise);
    // The advance record has its own audit row (04 §E.9); the payment gets payroll.payment.
    await d.audit.insert(trx, {
      actorType: 'admin_user',
      actorId: actor.userId,
      action: 'advance.create',
      entityType: 'advance',
      entityId: advanceCode,
      after: {
        employeeCode: employee.code,
        amountPaise: advance.amountPaise,
        reason: advance.reason,
        recoveryMonths: advance.months,
        perMonthPaise,
        paymentCode: payment.code,
      },
      requestId: actor.requestId,
    });
    return { advanceCode, payment, perMonthPaise };
  }

  /**
   * Review PR #1, F-01 (decided 2026-12-04): when a month closes, every recovery it planned that no
   * salary payment booked (because the deduction took all the salary left to pay) is booked now,
   * as the first salary payment would have (04 #46). The month then adds up to the whole salary.
   */
  async function bookPlannedRecoveries(
    trx: Database,
    actor: AdminActor,
    period: PayPeriod,
  ): Promise<void> {
    const employees = await d.repo.lockActiveEmployees(trx);
    const pays = await payOf(trx, employees.map(toPayrollEmployee), period);
    const today = businessDate(d.clock.now());
    for (const employee of employees) {
      const pay = required(pays, employee.id);
      if (pay.recoveryBookedPaise > 0 || pay.plannedRecoveryPaise === 0) continue;
      const balanceAfter = pay.advanceBalancePaise - pay.plannedRecoveryPaise;
      const payment = await d.repo.insertPayment(trx, {
        code: await d.series.allocate(trx, 'SAL'),
        employeeId: employee.id,
        kind: 'recovery',
        payMonth: period.month,
        amountPaise: pay.plannedRecoveryPaise,
        paidOn: today,
        mode: 'deducted',
        reference: 'Advance recovery',
        note: `Advance balance ${formatInr(balanceAfter)}`,
        advanceId: null,
        createdByUserId: actor.userId,
      });
      if (balanceAfter === 0) await d.repo.setEmi(trx, employee.id, 0);
      await d.outbox.insert(trx, {
        type: 'staff.changed',
        entityType: 'employee',
        entityId: employee.code,
        actorId: actor.userId,
        payload: { employeeCode: employee.code, change: 'payment' },
      });
      await d.audit.insert(trx, {
        actorType: 'admin_user',
        actorId: actor.userId,
        action: 'payroll.payment',
        entityType: 'employee',
        entityId: employee.code,
        after: {
          kind: 'recovery',
          amountPaise: pay.plannedRecoveryPaise,
          payments: [payment.code],
          reason: 'month_closed',
        },
        requestId: actor.requestId,
      });
    }
  }

  /** The staff event and the audit row of a payment (04 #46, #50). */
  async function recordPayment(
    trx: Database,
    actor: AdminActor,
    employee: LockedEmployee,
    kind: 'salary' | 'advance' | 'bonus',
    amountPaise: number,
    paymentCodes: string[],
  ): Promise<void> {
    await d.outbox.insert(trx, {
      type: 'staff.changed',
      entityType: 'employee',
      entityId: employee.code,
      actorId: actor.userId,
      payload: { employeeCode: employee.code, change: kind === 'advance' ? 'advance' : 'payment' },
      activity: { type: 'staff', text: activityText.paid(kind, amountPaise, employee.name) },
    });
    await d.audit.insert(trx, {
      actorType: 'admin_user',
      actorId: actor.userId,
      action: 'payroll.payment',
      entityType: 'employee',
      entityId: employee.code,
      after: { kind, amountPaise, payments: paymentCodes },
      requestId: actor.requestId,
    });
  }

  return {
    currentPeriod,
    payOf,

    /** Every payment of one employee, newest first. */
    async paymentHistory(
      db: Database,
      employeeId: number,
      showAmounts: boolean,
    ): Promise<StaffPayment[]> {
      const payments = await d.repo.payments(db, employeeId);
      return payments.map((p) => toStaffPayment(p, showAmounts));
    },

    salaryCardOf: (
      period: PayPeriod,
      grossPaise: number,
      pay: EmployeePay,
      showAmounts: boolean,
    ): SalaryCard => toSalaryCard(period, grossPaise, pay, showAmounts),

    salaryStats: (db: Database, employeeId: number, year: number) =>
      d.repo.salaryStats(db, employeeId, year),

    /**
     * #46, the drawer's pay form, in the order of 04 #46's sequence: series → employee → pay
     * month → caps → [recovery] → payment → event → audit, one transaction.
     */
    pay(actor: AdminActor, code: string, input: PayEmployeeRequest): Promise<PayEmployeeResponse> {
      if (!can(actor, input.kind === 'advance' ? 'advances:pay' : 'payroll:pay')) throw forbidden();
      const showAmounts = can(actor, 'finance:view_cost_profit');
      return inTransaction(d.db, async (trx): Promise<PayEmployeeResponse> => {
        await d.series.lock(trx, input.kind === 'advance' ? ['ADV', 'SAL'] : ['SAL']);
        const { employee, period } = await lockPayable(trx, code);
        const pay = required(await payOf(trx, [toPayrollEmployee(employee)], period), employee.id);
        const today = businessDate(d.clock.now());
        const reference = input.reference ?? DEFAULT_REFERENCE[input.mode];
        const payments: PaymentRecord[] = [];
        let advance: PayEmployeeResponse['advance'] = null;
        const newPayment = async (
          kind: 'salary' | 'recovery' | 'bonus',
          fields: { amountPaise: number; reference: string; note: string },
        ) =>
          d.repo.insertPayment(trx, {
            code: await d.series.allocate(trx, 'SAL'),
            employeeId: employee.id,
            kind,
            payMonth: period.month,
            paidOn: today,
            mode: kind === 'recovery' ? 'deducted' : input.mode,
            advanceId: null,
            createdByUserId: actor.userId,
            ...fields,
          });

        if (input.kind === 'salary') {
          if (pay.leftPaise === 0) throw salaryAlreadyPaid(period.month);
          if (input.amountPaise > pay.leftPaise) {
            throw salaryExceedsRemaining(pay.leftPaise, period.month);
          }
          // The first salary payment of the month books the planned advance recovery.
          if (pay.recoveryBookedPaise === 0 && pay.plannedRecoveryPaise > 0) {
            const balanceAfter = pay.advanceBalancePaise - pay.plannedRecoveryPaise;
            payments.push(
              await newPayment('recovery', {
                amountPaise: pay.plannedRecoveryPaise,
                reference: 'Advance recovery',
                note: `Advance balance ${formatInr(balanceAfter)}`,
              }),
            );
            if (balanceAfter === 0) await d.repo.setEmi(trx, employee.id, 0);
          }
          const leftAfter = pay.leftPaise - input.amountPaise;
          payments.push(
            await newPayment('salary', {
              amountPaise: input.amountPaise,
              reference,
              note: leftAfter > 0 ? `Part payment · ${formatInr(leftAfter)} balance` : '',
            }),
          );
        } else if (input.kind === 'bonus') {
          payments.push(
            await newPayment('bonus', { amountPaise: input.amountPaise, reference, note: '' }),
          );
        } else {
          if (input.amountPaise > employee.monthly_salary_paise) {
            throw advanceExceedsSalary(showAmounts ? employee.monthly_salary_paise : null);
          }
          const booked = await bookAdvance(trx, actor, employee, period, {
            amountPaise: input.amountPaise,
            // The drawer has no reason field; the store's default [Confirmed].
            reason: 'Advance',
            months: input.recoveryMonths ?? 1,
            mode: input.mode,
            reference: input.reference,
          });
          payments.push(booked.payment);
          advance = { code: booked.advanceCode, perMonthPaise: booked.perMonthPaise };
        }

        await recordPayment(
          trx,
          actor,
          employee,
          input.kind,
          input.amountPaise,
          payments.map((p) => p.code),
        );
        const updated = await d.repo.lockEmployee(trx, code);
        const after = required(
          await payOf(trx, [toPayrollEmployee(updated ?? employee)], period),
          employee.id,
        );
        return {
          payments: payments.map((p) => toStaffPayment(p, showAmounts)),
          advance,
          salaryCard: toSalaryCard(period, employee.monthly_salary_paise, after, showAmounts),
        };
      });
    },

    /** #50, the "Pay advance" modal: the same advance as #46, with the typed reason. */
    payAdvance(actor: AdminActor, input: PayAdvanceRequest): Promise<PayAdvanceResponse> {
      const showAmounts = can(actor, 'finance:view_cost_profit');
      return inTransaction(d.db, async (trx): Promise<PayAdvanceResponse> => {
        await d.series.lock(trx, ['ADV', 'SAL']);
        const { employee, period } = await lockPayable(trx, input.employeeCode);
        if (input.amountPaise > employee.monthly_salary_paise) {
          throw advanceExceedsSalary(showAmounts ? employee.monthly_salary_paise : null);
        }
        const booked = await bookAdvance(trx, actor, employee, period, {
          amountPaise: input.amountPaise,
          reason: input.reason,
          months: input.recoveryMonths,
          mode: input.mode,
          reference: input.reference,
        });
        await recordPayment(trx, actor, employee, 'advance', input.amountPaise, [
          booked.payment.code,
        ]);
        const [balance] = await d.repo.balances(trx, [employee.id]);
        return {
          advance: {
            code: booked.advanceCode,
            amountPaise: input.amountPaise,
            reason: input.reason,
            recoveryMonths: input.recoveryMonths,
            perMonthPaise: booked.perMonthPaise,
          },
          payment: { code: booked.payment.code },
          employee: {
            code: employee.code,
            advanceBalancePaise: balance?.balance_paise ?? 0,
            advanceEmiPaise: employee.advance_emi_paise + booked.perMonthPaise,
          },
        };
      });
    },

    /** #47: the monthly deduction, between 0 and the advance balance. */
    setEmi(
      actor: AdminActor,
      code: string,
      emiPaise: number,
    ): Promise<{ advanceEmiPaise: number; monthsLeft: number | null }> {
      return inTransaction(d.db, async (trx) => {
        const employee = await d.repo.lockEmployee(trx, code);
        if (!employee) throw notFound();
        const [balance] = await d.repo.balances(trx, [employee.id]);
        const balancePaise = balance?.balance_paise ?? 0;
        if (emiPaise > balancePaise) throw emiOutOfRange();
        if (emiPaise !== employee.advance_emi_paise) {
          await d.repo.setEmi(trx, employee.id, emiPaise);
          await d.outbox.insert(trx, {
            type: 'staff.changed',
            entityType: 'employee',
            entityId: code,
            actorId: actor.userId,
            payload: { employeeCode: code, change: 'emi' },
            activity: { type: 'staff', text: activityText.emiChanged(employee.name) },
          });
          await d.audit.insert(trx, {
            actorType: 'admin_user',
            actorId: actor.userId,
            action: 'advance.emi_change',
            entityType: 'employee',
            entityId: code,
            before: { advanceEmiPaise: employee.advance_emi_paise },
            after: { advanceEmiPaise: emiPaise },
            requestId: actor.requestId,
          });
        }
        return { advanceEmiPaise: emiPaise, monthsLeft: monthsLeft(balancePaise, emiPaise) };
      });
    },

    /** #48: newest first; the current one is the latest still open. */
    async listPeriods(): Promise<PayPeriodsResponse> {
      const periods = await d.repo.listPeriods(d.db);
      const current = periods.find((p) => p.closed_at === null);
      return {
        items: periods.map((p) => ({
          month: p.month,
          dueOn: p.due_on,
          closedAt: p.closed_at?.toISOString() ?? null,
          isCurrent: p.month === current?.month,
        })),
      };
    },

    /**
     * #49: the month after the latest one (the current calendar month when there is none), due
     * on the 5th of the month after by default; earlier open months close (OD-25, AB-OQ-2).
     */
    openPeriod(actor: AdminActor, input: OpenPayPeriodRequest): Promise<PayPeriodRow> {
      return inTransaction(d.db, async (trx): Promise<PayPeriodRow> => {
        await d.series.lock(trx, ['SAL']); // 14 §6: series first, as a salary payment
        const latest = await d.repo.lockLatestPeriod(trx);
        const month = latest
          ? addMonths(latest.month, 1)
          : `${businessDate(d.clock.now()).slice(0, 8)}01`;
        // Review PR #1, F-19: only the month the screen expects, and not before it starts.
        if (input.month < month) throw payPeriodExists();
        const startedMonth = `${businessDate(d.clock.now()).slice(0, 8)}01`;
        if (input.month !== month || month > startedMonth) {
          throw fieldInvalid(
            'month',
            input.month > startedMonth
              ? 'This pay month has not started yet.'
              : 'Refresh and try again.',
          );
        }
        const dueOn = input.dueOn ?? `${addMonths(month, 1).slice(0, 8)}05`;
        if (dueOn < month) {
          throw fieldInvalid('dueOn', 'The due date can’t be before the pay month starts.');
        }
        const closing = await currentPeriod(trx);
        if (closing) await bookPlannedRecoveries(trx, actor, closing);
        await d.repo.closeOpenPeriods(trx, d.clock.now());
        await d.repo.insertPeriod(trx, month, dueOn);
        await d.outbox.insert(trx, {
          type: 'staff.changed',
          entityType: 'pay_period',
          entityId: month,
          actorId: actor.userId,
          payload: { change: 'pay_period_opened', month },
          activity: { type: 'staff', text: activityText.payMonthOpened(month) },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'pay_period.open',
          entityType: 'pay_period',
          entityId: month,
          after: { month, dueOn },
          requestId: actor.requestId,
        });
        return { month, dueOn, closedAt: null, isCurrent: true };
      });
    },

    /** #51: paid advances, newest first, a page at a time. */
    async listAdvances(query: z.infer<typeof AdvancesQuery>): Promise<AdvancesResponse> {
      const after = query.cursor === undefined ? null : decodeCursor(query.cursor);
      const rows = await d.repo.advancesPage(d.db, query.limit, after);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        items: page.map((row) => {
          const recoveryMonths = RecoveryMonths.parse(row.recovery_months);
          return {
            code: row.code,
            employee: { code: row.employee_code, name: row.employee_name },
            amountPaise: row.amount_paise,
            reason: row.reason,
            paidOn: row.paid_on,
            recoveryMonths,
            perMonthPaise: advanceInstalmentPaise(row.amount_paise, recoveryMonths),
            mode: PaymentMode.parse(row.mode),
            reference: row.reference,
          };
        }),
        nextCursor:
          rows.length > query.limit && last?.decided_on
            ? encodeCursor(last.decided_on, last.id)
            : null,
      };
    },

    /** #52: running advances and the KPIs of the Staff advances tab. */
    async running(): Promise<RunningAdvancesResponse> {
      const period = await currentPeriod(d.db);
      const everyone = await d.repo.employeesWithBalances(d.db);
      const pays = await payOf(d.db, everyone.map(toPayrollEmployee), period);
      const year = Number(businessDate(d.clock.now()).slice(0, 4));
      const withBalance = everyone.filter((e) => e.balance > 0);
      return {
        kpis: {
          outstandingPaise: withBalance.reduce((sum, e) => sum + e.balance, 0),
          recoveryThisPeriodPaise: everyone.reduce(
            (sum, e) => sum + required(pays, e.id).recoveryPaise,
            0,
          ),
          staffWithAdvance: withBalance.length,
          givenThisYearPaise: await d.repo.advancesGivenIn(d.db, year),
        },
        payPeriod: period ? { month: period.month } : null,
        items: withBalance.map((e) => {
          const pay = required(pays, e.id);
          return {
            employee: { code: e.code, name: e.name },
            givenPaise: e.given,
            recoveredPaise: e.recovered,
            balancePaise: e.balance,
            emiPaise: e.advance_emi_paise,
            monthsLeft: monthsLeft(e.balance, e.advance_emi_paise),
            nextDeduction:
              pay.recoveryBookedPaise > 0
                ? { kind: 'booked', amountPaise: pay.recoveryBookedPaise }
                : pay.plannedRecoveryPaise > 0
                  ? { kind: 'planned', amountPaise: pay.plannedRecoveryPaise }
                  : e.advance_emi_paise > 0
                    ? { kind: 'next_month' }
                    : { kind: 'not_set' },
          };
        }),
      };
    },

    /** #53: active employees for the "Pay advance" select; no salary for the Manager. */
    async employeeOptions(actor: AdminActor): Promise<AdvanceEmployeeOptionsResponse> {
      const showSalary = can(actor, 'finance:view_cost_profit');
      const everyone = await d.repo.employeesWithBalances(d.db);
      return {
        items: everyone
          .filter((e) => e.status === 'active')
          .map((e) => ({
            code: e.code,
            name: e.name,
            designation: e.designation,
            paysCashOnly: e.pays_cash_only,
            advanceBalancePaise: e.balance,
            advanceEmiPaise: e.advance_emi_paise,
            ...(showSalary ? { monthlySalaryPaise: e.monthly_salary_paise } : {}),
          })),
      };
    },
  };
}

export type PayrollService = ReturnType<typeof createPayrollService>;
