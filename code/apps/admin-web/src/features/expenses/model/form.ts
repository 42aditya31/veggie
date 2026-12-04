import type {
  CreateExpenseRequest,
  ExpenseDetail,
  MarkExpensePaidRequest,
  UpdateExpenseRequest,
} from '@vp/admin-contracts';
import { formatInr, formatRupeesPlain } from '@vp/domain';

import { parseAmountInput } from '@/shared/lib/format';

/** Ruling: controlled form with pure validators (React Hook Form is not approved yet). */

export type ExpenseMode = 'cash' | 'upi' | 'bank' | 'card';
export type Segment = 'paid' | 'unpaid';
export type FormMode =
  { kind: 'new' } | { kind: 'edit'; code: string } | { kind: 'pay'; code: string };

export interface PhotoRef {
  fileId: string;
  /** The picked file's name, or "Saved with {EXP-id}". */
  label: string;
}

export interface ExpenseForm {
  segment: Segment;
  categoryId: number;
  payee: string;
  amount: string;
  /** "Paid on" / "Bill date". */
  date: string;
  /** "Due date" (bill to pay later only). */
  dueOn: string;
  mode: ExpenseMode;
  reference: string;
  note: string;
  photo: PhotoRef | null;
}

/** `YYYY-MM-DD` + n days. */
export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** "Add expense" defaults (03 C.14): already paid, today, due in 7 days, Cash. */
export function newExpenseForm(today: string, categoryId: number): ExpenseForm {
  return {
    segment: 'paid',
    categoryId,
    payee: '',
    amount: '',
    date: today,
    dueOn: addDays(today, 7),
    mode: 'cash',
    reference: '',
    note: '',
    photo: null,
  };
}

export function formFromExpense(e: ExpenseDetail): ExpenseForm {
  return {
    segment: e.status,
    categoryId: e.categoryId,
    payee: e.payee,
    amount: formatRupeesPlain(e.amountPaise),
    date: e.date,
    dueOn: e.dueOn ?? addDays(e.date, 7),
    mode: e.mode,
    reference: e.reference,
    note: e.note,
    photo: e.photo === null ? null : { fileId: e.photo.fileId, label: `Saved with ${e.code}` },
  };
}

export function titleFor(mode: FormMode): string {
  if (mode.kind === 'new') return 'Add expense';
  return mode.kind === 'pay' ? `Pay bill · ${mode.code}` : `Expense ${mode.code}`;
}

export function saveLabel(
  kind: FormMode['kind'],
  segment: Segment,
  amountPaise: number | null,
): string {
  const suffix = amountPaise === null ? '' : ` · ${formatInr(amountPaise)}`;
  if (kind === 'pay') return `Mark paid${suffix}`;
  if (kind === 'edit') return 'Save changes';
  return `${segment === 'unpaid' ? 'Save bill' : 'Save expense'}${suffix}`;
}

/** First failing rule (03 C.14 [Confirmed] order, + the due-before-date rule from 04 #60). */
export function validateExpense(form: ExpenseForm): string | null {
  if (form.payee.trim() === '') return 'Enter who was paid or what it was for.';
  if (parseAmountInput(form.amount) === null) return 'Enter the amount.';
  if (form.date === '') return 'Pick the date.';
  if (form.segment === 'unpaid') {
    if (form.dueOn === '') return 'Pick the due date.';
    if (form.dueOn < form.date) return 'The due date can’t be before the bill date.';
  }
  return null;
}

const optional = (text: string) => (text.trim() === '' ? undefined : text.trim());

/** #60 body from a valid form. */
export function toCreateRequest(form: ExpenseForm): CreateExpenseRequest {
  const reference = optional(form.reference);
  const note = optional(form.note);
  return {
    payee: form.payee.trim(),
    amountPaise: parseAmountInput(form.amount) ?? 0,
    date: form.date,
    ...(form.segment === 'unpaid' ? { dueOn: form.dueOn } : {}),
    status: form.segment,
    categoryId: form.categoryId,
    mode: form.mode,
    ...(reference === undefined ? {} : { reference }),
    ...(note === undefined ? {} : { note }),
    ...(form.photo === null ? {} : { photoFileId: form.photo.fileId }),
  };
}

/** Fields both #61 and #62 may change, when they differ from the stored expense. */
function changedCommon(form: ExpenseForm, e: ExpenseDetail) {
  const body: {
    payee?: string;
    amountPaise?: number;
    categoryId?: number;
    reference?: string;
    note?: string;
    photoFileId?: string | null;
  } = {};
  if (form.payee.trim() !== e.payee) body.payee = form.payee.trim();
  const amount = parseAmountInput(form.amount);
  if (amount !== null && amount !== e.amountPaise) body.amountPaise = amount;
  if (form.categoryId !== e.categoryId) body.categoryId = form.categoryId;
  if (form.reference.trim() !== e.reference) body.reference = form.reference.trim();
  if (form.note.trim() !== e.note) body.note = form.note.trim();
  const storedPhoto = e.photo?.fileId ?? null;
  const photo = form.photo?.fileId ?? null;
  if (photo !== storedPhoto) body.photoFileId = photo;
  return body;
}

/** #61 body: only the changed fields; `photoFileId: null` removes the photo. */
export function toUpdateRequest(form: ExpenseForm, e: ExpenseDetail): UpdateExpenseRequest {
  const body: UpdateExpenseRequest = changedCommon(form, e);
  if (form.date !== e.date) body.date = form.date;
  if (form.segment !== e.status) body.status = form.segment;
  if (form.segment === 'unpaid' && form.dueOn !== (e.dueOn ?? '')) body.dueOn = form.dueOn;
  if (form.mode !== e.mode) body.mode = form.mode;
  return body;
}

/** #62 body: `paidOn` from the date field, the mode, and any other changed field. */
export function toMarkPaidRequest(form: ExpenseForm, e: ExpenseDetail): MarkExpensePaidRequest {
  return { paidOn: form.date, mode: form.mode, ...changedCommon(form, e) };
}
