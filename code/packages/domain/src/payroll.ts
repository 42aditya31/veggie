export interface PayStatusInput {
  /** Monthly salary (staff.employees.monthly_salary_paise). */
  grossPaise: number;
  active: boolean;
  /** Σ salary payments in the pay period. Advances and bonuses never count. */
  salaryPaidPaise: number;
  /** Σ recovery payments booked in the pay period. */
  recoveryBookedPaise: number;
  emiPaise: number;
  advanceBalancePaise: number;
}

export type PayStatusKind = 'paid' | 'partial' | 'pending' | 'inactive';

export interface PayStatus {
  /** The advance recovery the first salary payment of the period will book. */
  plannedRecoveryPaise: number;
  recoveryPaise: number;
  /** "Net payable": the salary minus the recovery. */
  duePaise: number;
  /** "₹X left" / "Still to pay". */
  leftPaise: number;
  status: PayStatusKind;
}

/**
 * One employee's salary position in the current pay period: the store's `empPay` in paise
 * (04 §C.10, verbatim). No pro-rating; leaves are display-only.
 */
export function payStatus(input: PayStatusInput): PayStatus {
  const { grossPaise, active, salaryPaidPaise, recoveryBookedPaise } = input;
  const plannedRecoveryPaise =
    recoveryBookedPaise > 0 || !active || salaryPaidPaise >= grossPaise
      ? 0
      : Math.min(input.emiPaise, input.advanceBalancePaise, grossPaise - salaryPaidPaise);
  const recoveryPaise = recoveryBookedPaise > 0 ? recoveryBookedPaise : plannedRecoveryPaise;
  const duePaise = grossPaise - recoveryPaise;
  const leftPaise = Math.max(0, duePaise - salaryPaidPaise);
  const status: PayStatusKind = !active
    ? 'inactive'
    : salaryPaidPaise >= duePaise
      ? 'paid'
      : salaryPaidPaise > 0
        ? 'partial'
        : 'pending';
  return { plannedRecoveryPaise, recoveryPaise, duePaise, leftPaise, status };
}

/**
 * The monthly recovery of an advance, rounded up to a whole rupee (04 §C.11 [Confirmed]):
 * ₹2,500 over 3 months → ₹834 a month; the last month takes what is left.
 */
export function advanceInstalmentPaise(amountPaise: number, months: number): number {
  return Math.ceil(amountPaise / (months * 100)) * 100;
}

/** Months left at the current deduction, or null when no deduction is set (04 #47). */
export function monthsLeft(balancePaise: number, emiPaise: number): number | null {
  return emiPaise > 0 ? Math.ceil(balancePaise / emiPaise) : null;
}
