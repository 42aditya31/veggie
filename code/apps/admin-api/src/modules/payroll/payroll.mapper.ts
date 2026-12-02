import { type SalaryCard, StaffPayment } from '@vp/admin-contracts';
import type { PayStatus } from '@vp/domain';

import { maskAmounts } from '@/shared/mask';

/**
 * Payroll responses. Without `finance:view_cost_profit` (the Manager) every employee amount is
 * left out here, keys and all (04 §E.5, ‡ in 04 §C.10). Payment notes are sentences with amounts
 * in them ("Part payment · ₹4,000 balance"): the Manager gets the words with "₹ ••••".
 */

export interface PayPeriod {
  month: string;
  dueOn: string;
}

/** One employee's position in the pay month: `payStatus` plus the sums it was computed from. */
export interface EmployeePay extends PayStatus {
  salaryPaidPaise: number;
  recoveryBookedPaise: number;
  advanceBalancePaise: number;
  /** The latest salary payment of the current pay month. */
  lastSalaryPaidOn: string | null;
}

export interface PaymentRecord {
  code: string;
  kind: string;
  pay_month: string;
  amount_paise: number;
  paid_on: string;
  mode: string;
  reference: string;
  note: string;
}

export function toStaffPayment(payment: PaymentRecord, showAmounts: boolean): StaffPayment {
  return {
    code: payment.code,
    kind: StaffPayment.shape.kind.parse(payment.kind),
    payMonth: payment.pay_month,
    ...(showAmounts ? { amountPaise: payment.amount_paise } : {}),
    paidOn: payment.paid_on,
    mode: StaffPayment.shape.mode.parse(payment.mode),
    reference: payment.reference,
    note: showAmounts ? payment.note : maskAmounts(payment.note),
  };
}

/** The drawer's salary card for the pay month (04 #43, #46). */
export function toSalaryCard(
  period: PayPeriod,
  grossPaise: number,
  pay: EmployeePay,
  showAmounts: boolean,
): SalaryCard {
  return {
    payMonth: period.month,
    dueOn: period.dueOn,
    ...(showAmounts
      ? {
          grossPaise,
          recoveryPaise: pay.recoveryPaise,
          duePaise: pay.duePaise,
          paidPaise: pay.salaryPaidPaise,
          leftPaise: pay.leftPaise,
        }
      : {}),
    recoveryBooked: pay.recoveryBookedPaise > 0,
    status: pay.status,
  };
}
