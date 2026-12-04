import { ErrorEnvelope } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import {
  AddEmployeeRequest,
  AddEmployeeResponse,
  addEmployee,
  EmployeeConflictDetails,
  EmployeeDetail,
  EmployeeRow,
  EmployeesResponse,
  getEmployee,
  listEmployees,
  UpdateEmployeeRequest,
  UpdateEmployeeResponse,
  updateEmployee,
} from '../src';
import { employeesFixtures } from '../src/fixtures';

const firstMessage = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

const validAdd = {
  name: 'Imran Shaikh',
  mobile: '+91 98200 44555',
  monthlySalaryPaise: 1_200_000,
  joinedOn: '2026-12-01',
  designation: 'cashier',
  createPosLogin: true,
};

describe('employees descriptors (04 §C.10)', () => {
  it('let the Manager read and only employees:manage change', () => {
    expect(listEmployees.auth).toBe('employees:view');
    expect(getEmployee.auth).toBe('employees:view');
    expect(addEmployee.auth).toBe('employees:manage');
    expect(updateEmployee.auth).toBe('employees:manage');
    expect(updateEmployee.ifMatch).toBe(true);
  });
});

describe('AddEmployeeRequest (#44)', () => {
  it('normalises the mobile and accepts the chips', () => {
    expect(AddEmployeeRequest.parse(validAdd).mobile).toBe('9820044555');
  });

  it.each([
    [{ name: '' }, 'Enter the full name.'],
    [{ mobile: '98200' }, 'Enter a 10-digit mobile number.'],
    [{ monthlySalaryPaise: 0 }, 'Enter the monthly salary.'],
    [{ monthlySalaryPaise: undefined }, 'Enter the monthly salary.'],
    [{ joinedOn: '2026-02-30' }, 'Pick the joining date.'],
    [{ designation: 'owner' }, 'Role is required.'],
  ])('rejects %j with the form copy', (change, message) => {
    expect(firstMessage(AddEmployeeRequest.safeParse({ ...validAdd, ...change }))).toBe(message);
  });
});

describe('UpdateEmployeeRequest (#45)', () => {
  it.each([
    [{ designation: '  ' }, 'Role is required.'],
    [{ monthlySalaryPaise: -1 }, 'Enter a monthly salary.'],
    [{ mobile: '12345' }, 'Enter a 10-digit mobile number.'],
    [
      { salaryAccountMasked: 'HDFC 50100234567' },
      'Enter only the last 4 digits, e.g. HDFC •••• 2207.',
    ],
    [{ idProofMasked: '1234 5678 9012' }, undefined],
    [{ address: 'x'.repeat(301) }, 'Use at most 300 characters.'],
  ])('checks %j', (body, message) => {
    expect(firstMessage(UpdateEmployeeRequest.safeParse(body))).toBe(message);
  });
});

describe('employees fixtures', () => {
  it('parse with their schemas', () => {
    expect(EmployeesResponse.parse(employeesFixtures.list)).toEqual(employeesFixtures.list);
    const managerRow = EmployeeRow.parse(employeesFixtures.rowForManager);
    expect(managerRow.monthlySalaryPaise).toBeUndefined();
    expect(managerRow.pay.leftPaise).toBeUndefined();
    expect(EmployeeDetail.parse(employeesFixtures.detail).salaryCard?.leftPaise).toBe(400_000);
    expect(AddEmployeeRequest.parse(employeesFixtures.addRequest)).toEqual(
      employeesFixtures.addRequest,
    );
    expect(AddEmployeeResponse.parse(employeesFixtures.addResponse).posLogin?.pin).toMatch(
      /^\d{4}$/,
    );
    expect(UpdateEmployeeRequest.parse(employeesFixtures.updateRequest)).toEqual(
      employeesFixtures.updateRequest,
    );
    expect(UpdateEmployeeResponse.parse(employeesFixtures.updateResponse).cashierDisabled).toBe(
      false,
    );
    for (const body of [
      employeesFixtures.duplicateMobileOnAdd,
      employeesFixtures.duplicateMobileOnEdit,
      employeesFixtures.duplicateCashierName,
      employeesFixtures.preconditionFailed,
    ]) {
      expect(ErrorEnvelope.parse(body)).toEqual(body);
    }
    expect(
      EmployeeConflictDetails.parse(employeesFixtures.preconditionFailed.error.details).current
        .code,
    ).toBe('EMP-003');
  });
});
