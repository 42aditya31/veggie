import {
  MobileNumberInput,
  type AddEmployeeRequest,
  type EmployeeDetail,
  type NewEmployeeDesignation,
  type UpdateEmployeeRequest,
} from '@vp/admin-contracts';
import { formatInr, formatPayMonth, formatRupeesPlain } from '@vp/domain';

import { parseAmountInput } from '@/shared/lib/format';

/** Ruling: controlled forms with pure validators (React Hook Form is not approved yet). */

export type PayKind = 'salary' | 'advance' | 'bonus';

/**
 * Pay form (03 C.13, E7, E9): first failing rule. Bonus has no cap; an advance is capped at one
 * month's salary (the Owner's client check; the server repeats it).
 */
export function validatePayment(
  kind: PayKind,
  amountText: string,
  card: { leftPaise: number; payMonth: string },
  monthlySalaryPaise: number,
): string | null {
  const amount = parseAmountInput(amountText);
  if (amount === null) return 'Enter an amount.';
  const month = formatPayMonth(card.payMonth);
  if (kind === 'salary') {
    if (card.leftPaise === 0) return `${month} salary is already fully paid. Use Advance or Bonus.`;
    if (amount > card.leftPaise) {
      return `Only ${formatInr(card.leftPaise)} of ${month} salary is left. Pay the extra as Bonus.`;
    }
  }
  if (kind === 'advance' && amount > monthlySalaryPaise) {
    return `An advance can’t be more than one month’s salary (${formatInr(monthlySalaryPaise)}).`;
  }
  return null;
}

/** "Role / designation" chips of Add employee (03 C.13). */
export const DESIGNATIONS: readonly { value: NewEmployeeDesignation; label: string }[] = [
  { value: 'cashier', label: 'Cashier' },
  { value: 'store_manager', label: 'Store manager' },
  { value: 'delivery_rider', label: 'Delivery rider' },
  { value: 'packer_helper', label: 'Packer & helper' },
  { value: 'cleaner', label: 'Cleaner' },
];

/** Only Cashier and Store manager get a POS login (04 #44). */
export const hasPosRole = (designation: NewEmployeeDesignation): boolean =>
  designation === 'cashier' || designation === 'store_manager';

export interface AddForm {
  name: string;
  mobile: string;
  salary: string;
  joinedOn: string;
  shiftText: string;
  designation: NewEmployeeDesignation;
  createPosLogin: boolean;
}

/** Add employee (03 C.13 [Confirmed] order). Duplicate mobile comes back from the server. */
export function validateAdd(form: AddForm): string | null {
  if (form.name.trim() === '') return 'Enter the full name.';
  const mobile = MobileNumberInput.safeParse(form.mobile);
  if (!mobile.success) return mobile.error.issues[0]?.message ?? 'Enter a 10-digit mobile number.';
  if (parseAmountInput(form.salary) === null) return 'Enter the monthly salary.';
  if (form.joinedOn === '') return 'Pick the joining date.';
  return null;
}

/** #44 body from a valid form; a blank shift is left out so the server default applies. */
export function toAddRequest(form: AddForm): AddEmployeeRequest {
  const shift = form.shiftText.trim();
  return {
    name: form.name.trim(),
    mobile: MobileNumberInput.parse(form.mobile),
    monthlySalaryPaise: parseAmountInput(form.salary) ?? 0,
    joinedOn: form.joinedOn,
    ...(shift === '' ? {} : { shiftText: shift }),
    designation: form.designation,
    createPosLogin: hasPosRole(form.designation) && form.createPosLogin,
  };
}

export interface EditForm {
  designation: string;
  salary: string;
  mobile: string;
  email: string;
  shiftText: string;
  weeklyOff: string;
  address: string;
  emergencyContact: string;
  idProofMasked: string;
  salaryAccountMasked: string;
  status: 'active' | 'inactive';
}

export function editFormFrom(e: EmployeeDetail): EditForm {
  return {
    designation: e.designation,
    salary: e.monthlySalaryPaise === undefined ? '' : formatRupeesPlain(e.monthlySalaryPaise),
    mobile: e.mobile,
    email: e.details.email,
    shiftText: e.shiftText,
    weeklyOff: e.details.weeklyOff,
    address: e.details.address,
    emergencyContact: e.details.emergencyContact,
    idProofMasked: e.details.idProofMasked,
    salaryAccountMasked: e.details.salaryAccountMasked ?? '',
    status: e.status,
  };
}

/** Client rules only (03 C.13 order); mobile, duplicates and masked numbers are server rules. */
export function validateEdit(form: EditForm): string | null {
  if (form.designation.trim() === '') return 'Role is required.';
  if (parseAmountInput(form.salary) === null) return 'Enter a monthly salary.';
  return null;
}

const TEXT_FIELDS = [
  'email',
  'shiftText',
  'weeklyOff',
  'address',
  'emergencyContact',
  'idProofMasked',
  'salaryAccountMasked',
] as const;

/** #45 body: only the changed fields (name and joining date are not editable). */
export function toUpdateRequest(form: EditForm, e: EmployeeDetail): UpdateEmployeeRequest {
  const initial = editFormFrom(e);
  const body: UpdateEmployeeRequest = {};
  if (form.designation.trim() !== initial.designation) body.designation = form.designation.trim();
  const salary = parseAmountInput(form.salary);
  if (form.salary !== initial.salary && salary !== null && salary !== e.monthlySalaryPaise) {
    body.monthlySalaryPaise = salary;
  }
  if (form.mobile !== initial.mobile) body.mobile = form.mobile;
  for (const key of TEXT_FIELDS) {
    if (form[key].trim() !== initial[key]) body[key] = form[key].trim();
  }
  if (form.status !== initial.status) body.status = form.status;
  return body;
}

/** Typing filter for rupee amounts: digits with ≤ 2 decimals; ₹, spaces and grouping stripped. */
export function acceptAmountText(text: string): string | null {
  const cleaned = text.replace(/[₹,\s]/g, '');
  return /^\d{0,9}(\.\d{0,2})?$/.test(cleaned) ? cleaned : null;
}

/** "Pooja Patil" → "Pooja" (toasts and helper lines). */
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;
