import type { ExpenseDetail } from '@vp/admin-contracts';
import { expensesFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import {
  addDays,
  formFromExpense,
  newExpenseForm,
  saveLabel,
  titleFor,
  toCreateRequest,
  toMarkPaidRequest,
  toUpdateRequest,
  validateExpense,
} from './form';

const bill: ExpenseDetail = expensesFixtures.detailResponse;

describe('expense form defaults and labels (03 C.14)', () => {
  it('starts as an already-paid expense today, due in a week', () => {
    expect(newExpenseForm('2026-11-17', 1)).toEqual({
      segment: 'paid',
      categoryId: 1,
      payee: '',
      amount: '',
      date: '2026-11-17',
      dueOn: '2026-11-24',
      mode: 'cash',
      reference: '',
      note: '',
      photo: null,
    });
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
  });

  it('names the modal and its save button per mode', () => {
    expect(titleFor({ kind: 'new' })).toBe('Add expense');
    expect(titleFor({ kind: 'edit', code: 'EXP-0039' })).toBe('Expense EXP-0039');
    expect(titleFor({ kind: 'pay', code: 'EXP-0039' })).toBe('Pay bill · EXP-0039');
    expect(saveLabel('new', 'paid', 450_000)).toBe('Save expense · ₹4,500');
    expect(saveLabel('new', 'paid', null)).toBe('Save expense');
    expect(saveLabel('new', 'unpaid', 980_000)).toBe('Save bill · ₹9,800');
    expect(saveLabel('edit', 'paid', 980_000)).toBe('Save changes');
    expect(saveLabel('pay', 'paid', 980_000)).toBe('Mark paid · ₹9,800');
  });
});

describe('validateExpense (first failing rule, exact copy)', () => {
  const ok = { ...newExpenseForm('2026-11-17', 1), payee: 'Vashi APMC', amount: '4500' };

  it('walks the order', () => {
    expect(validateExpense({ ...ok, payee: ' ' })).toBe('Enter who was paid or what it was for.');
    expect(validateExpense({ ...ok, amount: '' })).toBe('Enter the amount.');
    expect(validateExpense({ ...ok, date: '' })).toBe('Pick the date.');
    expect(validateExpense({ ...ok, segment: 'unpaid', dueOn: '' })).toBe('Pick the due date.');
    expect(validateExpense({ ...ok, segment: 'unpaid', dueOn: '2026-11-16' })).toBe(
      'The due date can’t be before the bill date.',
    );
    expect(validateExpense(ok)).toBeNull();
  });
});

describe('request builders', () => {
  it('#60: a paid expense has no due date; a bill has one', () => {
    const form = { ...newExpenseForm('2026-11-17', 1), payee: ' Vashi APMC ', amount: '4500' };
    expect(toCreateRequest(form)).toEqual({
      payee: 'Vashi APMC',
      amountPaise: 450_000,
      date: '2026-11-17',
      status: 'paid',
      categoryId: 1,
      mode: 'cash',
    });
    expect(
      toCreateRequest({
        ...form,
        segment: 'unpaid',
        reference: 'INV-1',
        photo: { fileId: 'f1', label: 'a.jpg' },
      }),
    ).toMatchObject({
      status: 'unpaid',
      dueOn: '2026-11-24',
      reference: 'INV-1',
      photoFileId: 'f1',
    });
  });

  it('#61: only the changed fields; Remove sends photoFileId null', () => {
    const form = formFromExpense(bill);
    expect(toUpdateRequest(form, bill)).toEqual({});
    expect(toUpdateRequest({ ...form, note: 'paid half', amount: '9900' }, bill)).toEqual({
      note: 'paid half',
      amountPaise: 990_000,
    });
    const withPhoto = { ...bill, photo: { fileId: 'f1', mimeType: 'image/jpeg', sizeBytes: 1 } };
    expect(toUpdateRequest({ ...formFromExpense(withPhoto), photo: null }, withPhoto)).toEqual({
      photoFileId: null,
    });
  });

  it('#62: paidOn from the date field, the mode, plus any changed field', () => {
    const form = {
      ...formFromExpense(bill),
      segment: 'paid' as const,
      date: '2026-11-20',
      mode: 'cash' as const,
    };
    expect(toMarkPaidRequest(form, bill)).toEqual({ paidOn: '2026-11-20', mode: 'cash' });
    expect(toMarkPaidRequest({ ...form, amount: '9500' }, bill)).toEqual({
      paidOn: '2026-11-20',
      mode: 'cash',
      amountPaise: 950_000,
    });
  });
});
