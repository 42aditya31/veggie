import {
  type EmployeeDetail,
  type EmployeeRow,
  EmployeeStatus,
  type SalaryCard,
  type StaffPayment,
} from '@vp/admin-contracts';

import type { EmployeePay } from '@/modules/payroll/payroll.service';
import type { PosLogin } from '@/modules/pos-admin/pos-admin.service';
import { versionOf } from '@/shared/version';

import type { EmployeeRecord } from './employees.repository';

/**
 * Field omission lives here only (04 §E.5): without `finance:view_cost_profit` (the Manager)
 * every salary figure is left out (‡ in 04 §C.10), keys and all.
 */

export function toEmployeeRow(
  employee: EmployeeRecord,
  pay: EmployeePay,
  posLogin: PosLogin | null,
  showAmounts: boolean,
): EmployeeRow {
  return {
    code: employee.code,
    name: employee.name,
    designation: employee.designation,
    shiftText: employee.shift_text,
    joinedOn: employee.joined_on,
    ...(showAmounts ? { monthlySalaryPaise: employee.monthly_salary_paise } : {}),
    mobile: employee.mobile,
    status: EmployeeStatus.parse(employee.status),
    pay: {
      status: pay.status,
      ...(showAmounts ? { leftPaise: pay.leftPaise } : {}),
      lastSalaryPaidOn: pay.lastSalaryPaidOn,
    },
    posLogin,
    version: versionOf(employee.updated_at),
  };
}

/** The drawer's payroll parts, built by the payroll service with the same omission rule. */
export interface EmployeePayroll {
  salaryCard: SalaryCard | null;
  payments: StaffPayment[];
  stats: { paid_this_year: number; payments_count: number };
}

export function toEmployeeDetail(
  employee: EmployeeRecord,
  pay: EmployeePay,
  posLogin: PosLogin | null,
  payroll: EmployeePayroll,
  showAmounts: boolean,
): EmployeeDetail {
  return {
    ...toEmployeeRow(employee, pay, posLogin, showAmounts),
    details: {
      email: employee.email,
      address: employee.address,
      emergencyContact: employee.emergency_contact,
      idProofMasked: employee.id_proof_masked,
      ...(showAmounts ? { salaryAccountMasked: employee.salary_account_masked } : {}),
      paysCashOnly: employee.pays_cash_only,
      weeklyOff: employee.weekly_off,
      leavesThisMonth: employee.leaves_this_month,
    },
    stats: {
      ...(showAmounts ? { salaryPaidThisYearPaise: payroll.stats.paid_this_year } : {}),
      salaryPaymentsCount: payroll.stats.payments_count,
      ...(showAmounts
        ? {
            advanceBalancePaise: pay.advanceBalancePaise,
            advanceEmiPaise: employee.advance_emi_paise,
          }
        : {}),
    },
    salaryCard: payroll.salaryCard,
    payments: payroll.payments,
  };
}
