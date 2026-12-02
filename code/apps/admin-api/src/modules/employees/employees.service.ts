import type {
  AddEmployeeRequest,
  AddEmployeeResponse,
  EmployeeDetail,
  EmployeeRow,
  EmployeesQuery,
  EmployeesResponse,
  NewEmployeeDesignation,
  UpdateEmployeeRequest,
  UpdateEmployeeResponse,
} from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { businessDate } from '@vp/domain';
import type { z } from 'zod';

import type { PayrollService } from '@/modules/payroll/payroll.service';
import type { PosAdminService } from '@/modules/pos-admin/pos-admin.service';
import { activityText } from '@/shared/activity-text';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { duplicateEmployeeMobile, notFound, preconditionFailed } from '@/shared/errors';
import { can } from '@/shared/permissions';
import { uniqueViolation } from '@/shared/pg-errors';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { NumberSeriesRepository } from '@/shared/repositories/number-series.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';
import { versionOf } from '@/shared/version';

import { toEmployeeDetail, toEmployeeRow } from './employees.mapper';
import type { EmployeeChanges, EmployeeRecord, EmployeesRepository } from './employees.repository';

/** The "Role / designation" chips are stored as their labels [Confirmed] (04 #44). */
const DESIGNATION_LABELS: Record<NewEmployeeDesignation, string> = {
  cashier: 'Cashier',
  store_manager: 'Store manager',
  delivery_rider: 'Delivery rider',
  packer_helper: 'Packer & helper',
  cleaner: 'Cleaner',
};

/** Only these roles get a POS login; a Store manager signs in as a POS manager [Confirmed]. */
const POS_LOGIN_ROLES: Partial<Record<NewEmployeeDesignation, 'cashier' | 'manager'>> = {
  cashier: 'cashier',
  store_manager: 'manager',
};

/** "Cash only" in the salary account field means the salary is paid in cash (04 #45). */
const paysCashOnly = (salaryAccountMasked: string): boolean =>
  salaryAccountMasked.trim().toLowerCase() === 'cash only';

/** `q` matches part of the name, designation or code in any case, or digits of the mobile. */
function matchesQuery(employee: EmployeeRecord, q: string): boolean {
  const needle = q.toLowerCase();
  const digits = q.replace(/\D/g, '');
  return (
    employee.name.toLowerCase().includes(needle) ||
    employee.designation.toLowerCase().includes(needle) ||
    employee.code.toLowerCase().includes(needle) ||
    (digits !== '' && employee.mobile.includes(digits))
  );
}

const isActive = (employee: EmployeeRecord): boolean => employee.status === 'active';

const toPayrollEmployee = (employee: EmployeeRecord) => ({
  id: employee.id,
  monthlySalaryPaise: employee.monthly_salary_paise,
  active: isActive(employee),
  advanceEmiPaise: employee.advance_emi_paise,
});

/** A value that must be in the map: the ids come from the same rows. */
function required<V>(map: ReadonlyMap<number, V>, id: number): V {
  const value = map.get(id);
  if (value === undefined) throw new Error(`no entry for employee ${String(id)}`);
  return value;
}

/** The changed fields of a PATCH body: columns to write, before/after for the audit row. */
function diffEmployee(employee: EmployeeRecord, input: UpdateEmployeeRequest) {
  const changes: EmployeeChanges = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const compare = <K extends keyof EmployeeChanges & keyof EmployeeRecord>(
    field: keyof UpdateEmployeeRequest,
    column: K,
    value: EmployeeChanges[K] | undefined,
  ): void => {
    if (value === undefined || value === employee[column]) return;
    changes[column] = value;
    before[field] = employee[column];
    after[field] = value;
  };
  compare('designation', 'designation', input.designation);
  compare('monthlySalaryPaise', 'monthly_salary_paise', input.monthlySalaryPaise);
  compare('mobile', 'mobile', input.mobile);
  compare('email', 'email', input.email);
  compare('shiftText', 'shift_text', input.shiftText);
  compare('weeklyOff', 'weekly_off', input.weeklyOff);
  compare('address', 'address', input.address);
  compare('emergencyContact', 'emergency_contact', input.emergencyContact);
  compare('idProofMasked', 'id_proof_masked', input.idProofMasked);
  compare('salaryAccountMasked', 'salary_account_masked', input.salaryAccountMasked);
  compare('status', 'status', input.status);
  if (changes.salary_account_masked !== undefined) {
    changes.pays_cash_only = paysCashOnly(changes.salary_account_masked);
  }
  return { changes, before, after, changed: Object.keys(after).length > 0 };
}

/** The staff list and each employee's details (04 §C.10 #42–#45). */
export function createEmployeesService(d: {
  db: Database;
  repo: EmployeesRepository;
  payroll: PayrollService;
  posAdmin: PosAdminService;
  series: NumberSeriesRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
}) {
  /** One employee's list row, with pay status and POS login. */
  async function rowOf(
    db: Database,
    actor: AdminActor,
    employee: EmployeeRecord,
  ): Promise<EmployeeRow> {
    const period = await d.payroll.currentPeriod(db);
    const pays = await d.payroll.payOf(db, [toPayrollEmployee(employee)], period);
    const logins = await d.posAdmin.posLoginsOf(db, [employee.id]);
    return toEmployeeRow(
      employee,
      required(pays, employee.id),
      logins.get(employee.id) ?? null,
      can(actor, 'finance:view_cost_profit'),
    );
  }

  async function detailOf(
    db: Database,
    actor: AdminActor,
    employee: EmployeeRecord,
  ): Promise<EmployeeDetail> {
    const showAmounts = can(actor, 'finance:view_cost_profit');
    const period = await d.payroll.currentPeriod(db);
    const pay = required(
      await d.payroll.payOf(db, [toPayrollEmployee(employee)], period),
      employee.id,
    );
    const logins = await d.posAdmin.posLoginsOf(db, [employee.id]);
    const year = Number(businessDate(d.clock.now()).slice(0, 4));
    return toEmployeeDetail(
      employee,
      pay,
      logins.get(employee.id) ?? null,
      {
        salaryCard: period
          ? d.payroll.salaryCardOf(period, employee.monthly_salary_paise, pay, showAmounts)
          : null,
        payments: await d.payroll.paymentHistory(db, employee.id, showAmounts),
        stats: await d.payroll.salaryStats(db, employee.id, year),
      },
      showAmounts,
    );
  }

  return {
    /** #42: the register with pay status, the KPIs over everyone, `q` and `payStatus` filters. */
    async list(
      actor: AdminActor,
      query: z.infer<typeof EmployeesQuery>,
    ): Promise<EmployeesResponse> {
      const showAmounts = can(actor, 'finance:view_cost_profit');
      const everyone = await d.repo.listAll(d.db);
      const period = await d.payroll.currentPeriod(d.db);
      const pays = await d.payroll.payOf(d.db, everyone.map(toPayrollEmployee), period);
      const logins = await d.posAdmin.posLoginsOf(
        d.db,
        everyone.map((e) => e.id),
      );
      const nextEmployeeCode = await d.series.peek(d.db, 'EMP');

      const active = everyone.filter(isActive);
      const activePay = active.map((e) => required(pays, e.id));
      const countStatus = (status: string) => activePay.filter((p) => p.status === status).length;
      const summary: EmployeesResponse['summary'] = {
        activeCount: active.length,
        inactiveCount: everyone.length - active.length,
        withPosLogin: everyone.filter((e) => logins.get(e.id)?.active === true).length,
        ...(showAmounts
          ? { monthlyPayrollPaise: active.reduce((sum, e) => sum + e.monthly_salary_paise, 0) }
          : {}),
        paidCount: countStatus('paid'),
        ...(showAmounts
          ? { stillToPayPaise: activePay.reduce((sum, p) => sum + p.leftPaise, 0) }
          : {}),
        stillToPayCount: activePay.filter((p) => p.leftPaise > 0).length,
        chipCounts: {
          all: everyone.length,
          paid: countStatus('paid'),
          partial: countStatus('partial'),
          pending: countStatus('pending'),
        },
        payPeriod: period,
        nextEmployeeCode,
      };

      const items = everyone
        .filter((e) => query.q === undefined || query.q === '' || matchesQuery(e, query.q))
        .filter(
          (e) =>
            query.payStatus === undefined ||
            (isActive(e) && required(pays, e.id).status === query.payStatus),
        )
        .map((e) => toEmployeeRow(e, required(pays, e.id), logins.get(e.id) ?? null, showAmounts));
      return { items, summary };
    },

    /** #43: the drawer. */
    async get(actor: AdminActor, code: string): Promise<EmployeeDetail> {
      const employee = await d.repo.findByCode(d.db, code);
      if (!employee) throw notFound();
      return detailOf(d.db, actor, employee);
    },

    /**
     * #44: lock 7101 and the CSH code first when a POS login comes with it (lock order 04 §D.4),
     * then the EMP code, the employee, and the login. An active cashier with the same name
     * rolls everything back (`409 DUPLICATE_CASHIER_NAME`).
     */
    async add(actor: AdminActor, input: AddEmployeeRequest): Promise<AddEmployeeResponse> {
      const loginRole = input.createPosLogin ? POS_LOGIN_ROLES[input.designation] : undefined;
      try {
        return await inTransaction(d.db, async (trx): Promise<AddEmployeeResponse> => {
          if (await d.repo.findIdByMobile(trx, input.mobile)) throw duplicateEmployeeMobile('add');
          const cashierCode = loginRole ? await d.posAdmin.reserveCashierCode(trx) : null;
          const code = await d.series.allocate(trx, 'EMP');
          const employee = await d.repo.insert(trx, {
            code,
            name: input.name,
            designation: DESIGNATION_LABELS[input.designation],
            joinedOn: input.joinedOn,
            monthlySalaryPaise: input.monthlySalaryPaise,
            mobile: input.mobile,
            shiftText: input.shiftText,
          });
          await d.outbox.insert(trx, {
            type: 'staff.changed',
            entityType: 'employee',
            entityId: code,
            actorId: actor.userId,
            payload: { employeeCode: code, change: 'employee_created' },
            activity: { type: 'staff', text: activityText.employeeAdded(employee.name) },
          });
          await d.audit.insert(trx, {
            actorType: 'admin_user',
            actorId: actor.userId,
            action: 'employee.create',
            entityType: 'employee',
            entityId: code,
            after: {
              name: employee.name,
              designation: employee.designation,
              monthlySalaryPaise: employee.monthly_salary_paise,
              joinedOn: employee.joined_on,
            },
            requestId: actor.requestId,
          });
          const posLogin =
            loginRole && cashierCode
              ? await d.posAdmin.createCashierForEmployee(trx, actor, {
                  cashierCode,
                  role: loginRole,
                  employee: { id: employee.id, code, name: employee.name, mobile: employee.mobile },
                })
              : null;
          return { employee: await rowOf(trx, actor, employee), posLogin };
        });
      } catch (error) {
        if (uniqueViolation(error) === 'employees_mobile_key') throw duplicateEmployeeMobile('add');
        throw error;
      }
    },

    /**
     * #45: lock → version check → mobile check → update the changed fields; turning the employee
     * inactive also switches off their active POS login (cascade, 04 #45).
     */
    async update(
      actor: AdminActor,
      code: string,
      version: number,
      input: UpdateEmployeeRequest,
    ): Promise<UpdateEmployeeResponse> {
      try {
        return await inTransaction(d.db, async (trx): Promise<UpdateEmployeeResponse> => {
          const employee = await d.repo.lockByCode(trx, code);
          if (!employee) throw notFound();
          if (versionOf(employee.updated_at) !== version) {
            throw preconditionFailed(await detailOf(trx, actor, employee));
          }
          if (input.mobile !== undefined && input.mobile !== employee.mobile) {
            const holder = await d.repo.findIdByMobile(trx, input.mobile);
            if (holder && holder.id !== employee.id) throw duplicateEmployeeMobile('edit');
          }
          const diff = diffEmployee(employee, input);
          if (!diff.changed) {
            return { employee: await rowOf(trx, actor, employee), cashierDisabled: false };
          }

          const updated = await d.repo.update(trx, employee.id, diff.changes);
          const leaving = isActive(employee) && !isActive(updated);
          const disabledCashier = leaving
            ? await d.posAdmin.disableCashierOfEmployee(trx, actor, employee.id)
            : null;
          await d.outbox.insert(trx, {
            type: 'staff.changed',
            entityType: 'employee',
            entityId: code,
            actorId: actor.userId,
            payload: { employeeCode: code, change: 'employee_updated' },
            activity: { type: 'staff', text: activityText.employeeUpdated(updated.name) },
          });
          await d.audit.insert(trx, {
            actorType: 'admin_user',
            actorId: actor.userId,
            action: 'employee.update',
            entityType: 'employee',
            entityId: code,
            before: diff.before,
            after: diff.after,
            requestId: actor.requestId,
          });
          return {
            employee: await rowOf(trx, actor, updated),
            cashierDisabled: disabledCashier !== null,
          };
        });
      } catch (error) {
        if (uniqueViolation(error) === 'employees_mobile_key')
          throw duplicateEmployeeMobile('edit');
        throw error;
      }
    },
  };
}

export type EmployeesService = ReturnType<typeof createEmployeesService>;
