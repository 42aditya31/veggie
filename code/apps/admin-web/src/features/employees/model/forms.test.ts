import { employeesFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import {
  editFormFrom,
  toAddRequest,
  toUpdateRequest,
  validateAdd,
  validateEdit,
  validatePayment,
  type AddForm,
} from './forms';

const card = { leftPaise: 400_000, payMonth: '2026-11-01' };

describe('validatePayment (C.13 pay form, E7, E9)', () => {
  it('walks the first failing rule', () => {
    expect(validatePayment('salary', '', card, 1_300_000)).toBe('Enter an amount.');
    expect(validatePayment('salary', '0', card, 1_300_000)).toBe('Enter an amount.');
    expect(validatePayment('salary', '4000', { ...card, leftPaise: 0 }, 1_300_000)).toBe(
      'Nov 2026 salary is already fully paid. Use Advance or Bonus.',
    );
    expect(validatePayment('salary', '4500', card, 1_300_000)).toBe(
      'Only ₹4,000 of Nov 2026 salary is left. Pay the extra as Bonus.',
    );
    expect(validatePayment('salary', '4000', card, 1_300_000)).toBeNull();
    expect(validatePayment('advance', '13001', card, 1_300_000)).toBe(
      'An advance can’t be more than one month’s salary (₹13,000).',
    );
    expect(validatePayment('advance', '13000', card, 1_300_000)).toBeNull();
    expect(validatePayment('bonus', '50000', card, 1_300_000)).toBeNull();
  });
});

const addForm: AddForm = {
  name: ' Imran Shaikh ',
  mobile: '+91 98200 44555',
  salary: '12000',
  joinedOn: '2026-12-01',
  shiftText: '',
  designation: 'cashier',
  createPosLogin: true,
};

describe('add employee (C.13 validation order)', () => {
  it('walks the first failing rule', () => {
    expect(validateAdd({ ...addForm, name: ' ' })).toBe('Enter the full name.');
    expect(validateAdd({ ...addForm, mobile: '98200' })).toBe('Enter a 10-digit mobile number.');
    expect(validateAdd({ ...addForm, salary: '' })).toBe('Enter the monthly salary.');
    expect(validateAdd({ ...addForm, joinedOn: '' })).toBe('Pick the joining date.');
    expect(validateAdd(addForm)).toBeNull();
  });

  it('builds the #44 body; a blank shift is omitted; POS login only for Cashier / Store manager', () => {
    expect(toAddRequest(addForm)).toEqual({
      name: 'Imran Shaikh',
      mobile: '9820044555',
      monthlySalaryPaise: 1_200_000,
      joinedOn: '2026-12-01',
      designation: 'cashier',
      createPosLogin: true,
    });
    expect(
      toAddRequest({ ...addForm, designation: 'cleaner', shiftText: '7 AM – 3 PM' }),
    ).toMatchObject({ createPosLogin: false, shiftText: '7 AM – 3 PM' });
  });
});

describe('edit details (C.13)', () => {
  const detail = employeesFixtures.detail;

  it('sends only the changed fields', () => {
    const form = editFormFrom(detail);
    expect(toUpdateRequest(form, detail)).toEqual({});
    expect(
      toUpdateRequest(
        { ...form, salary: '14000', weeklyOff: 'Monday', status: 'inactive' },
        detail,
      ),
    ).toEqual({ monthlySalaryPaise: 1_400_000, weeklyOff: 'Monday', status: 'inactive' });
  });

  it('checks the role and salary first; the server checks the rest', () => {
    const form = editFormFrom(detail);
    expect(validateEdit({ ...form, designation: ' ' })).toBe('Role is required.');
    expect(validateEdit({ ...form, salary: '' })).toBe('Enter a monthly salary.');
    expect(validateEdit(form)).toBeNull();
  });
});
