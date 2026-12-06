import { ErrorEnvelope } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import {
  AssignCashierRequest,
  CashierRow,
  CashiersResponse,
  CreateCashierRequest,
  CreateCashierResponse,
  CreateTerminalRequest,
  enableCashier,
  EnableCashierResponse,
  lockTerminal,
  PAIRING_CODE_ALPHABET,
  PairingCodeResponse,
  ReceiveUdhaarRequest,
  receiveUdhaarPayment,
  ReceiveUdhaarResponse,
  ResetCashierPinResponse,
  signOutTerminal,
  TerminalConflictDetails,
  TerminalRow,
  TerminalsResponse,
  unlockTerminal,
  unpairTerminal,
  updateTerminal,
  UpdateTerminalRequest,
} from '../src';
import { customersFixtures, posAdminFixtures } from '../src/fixtures';

describe('udhaar payments (04 #30)', () => {
  it('takes an Idempotency-Key and a positive amount', () => {
    expect(receiveUdhaarPayment.idempotency).toBe('header');
    const issue = ReceiveUdhaarRequest.safeParse({ amountPaise: 0 });
    expect(issue.error?.issues[0]?.message).toBe('Enter an amount');
  });

  it('has example data that matches', () => {
    const f = customersFixtures;
    expect(() => ReceiveUdhaarRequest.parse(f.udhaarRequest)).not.toThrow();
    expect(() => ReceiveUdhaarResponse.parse(f.udhaarResponse)).not.toThrow();
    expect(() => ErrorEnvelope.parse(f.udhaarInvalid422)).not.toThrow();
  });
});

describe('pairing codes and PIN resets (04 #75, #81)', () => {
  it('uses letters and digits that are hard to mix up', () => {
    expect(PAIRING_CODE_ALPHABET).not.toMatch(/[ILO01]/);
    expect(() => PairingCodeResponse.parse(posAdminFixtures.pairingCodeResponse)).not.toThrow();
    expect(
      PairingCodeResponse.safeParse({ code: 'O0IL-3XTP', expiresAt: '2026-12-02T06:15:00.000Z' })
        .success,
    ).toBe(false);
    expect(() => ResetCashierPinResponse.parse(posAdminFixtures.pinResetResponse)).not.toThrow();
  });
});

describe('counters and cashiers (04 #68–#80)', () => {
  const f = posAdminFixtures;

  it('has example data that matches', () => {
    expect(() => TerminalsResponse.parse(f.terminals)).not.toThrow();
    expect(() => CreateTerminalRequest.parse(f.createTerminalRequest)).not.toThrow();
    expect(() => TerminalRow.parse(f.terminal)).not.toThrow();
    expect(() => UpdateTerminalRequest.parse(f.updateTerminalRequest)).not.toThrow();
    expect(() => CashiersResponse.parse(f.cashiers)).not.toThrow();
    expect(() => CreateCashierRequest.parse(f.createCashierRequest)).not.toThrow();
    expect(() => CreateCashierResponse.parse(f.createCashierResponse)).not.toThrow();
    expect(() => EnableCashierResponse.parse(f.enableCashierResponse)).not.toThrow();
    expect(enableCashier.path).toBe('/api/admin/v1/cashiers/{code}/enable');
    for (const envelope of [
      f.terminalStale412,
      f.duplicateTerminalName409,
      f.duplicateCashierPin409,
    ]) {
      expect(() => ErrorEnvelope.parse(envelope)).not.toThrow();
    }
    expect(() => TerminalConflictDetails.parse(f.terminalStale412.error.details)).not.toThrow();
  });

  it('uses the product messages for a counter name', () => {
    const messages = (body: unknown) =>
      CreateTerminalRequest.safeParse(body).error?.issues.map((issue) => issue.message);
    expect(messages({ name: '  ' })).toEqual(['Name the counter.']);
    expect(messages({ name: 'x'.repeat(41) })).toEqual(['Use at most 40 characters.']);
    expect(CreateTerminalRequest.parse({ name: ' Counter 4 ', location: '' })).toEqual({
      name: 'Counter 4',
      location: '',
    });
    expect(UpdateTerminalRequest.safeParse({ printerWidthMm: 70 }).error?.issues[0]?.message).toBe(
      'Pick 58 mm or 80 mm.',
    );
  });

  it('needs a name or an employee, and a 4-digit PIN, for a new cashier', () => {
    const issues = (body: unknown) =>
      CreateCashierRequest.safeParse(body).error?.issues.map((issue) => [
        issue.path.join('.'),
        issue.message,
      ]);
    expect(issues({ role: 'cashier', name: 'Ravi', pin: '12a4' })).toEqual([
      ['pin', 'PIN must be 4 digits.'],
    ]);
    expect(issues({ role: 'cashier', name: ' ' })).toEqual([
      ['name', 'Enter a name or link an employee.'],
    ]);
    expect(
      CreateCashierRequest.safeParse({ role: 'manager', employeeCode: 'EMP-004' }).success,
    ).toBe(true);
  });

  it('lets "— No cashier —" clear a counter', () => {
    expect(AssignCashierRequest.parse({ cashierCode: null })).toEqual({ cashierCode: null });
    expect(AssignCashierRequest.safeParse({ cashierCode: '' }).error?.issues[0]?.message).toBe(
      'Pick an active cashier.',
    );
  });

  it('marks the edit for If-Match and never carries a PIN in a row', () => {
    expect(updateTerminal.ifMatch).toBe(true);
    expect(Object.keys(CashierRow.shape)).not.toContain('pin');
    expect(Object.keys(TerminalRow.shape).filter((key) => /pin|token|hash/i.test(key))).toEqual([]);
    expect(
      [lockTerminal, unlockTerminal, signOutTerminal, unpairTerminal].map((e) => e.path),
    ).toEqual([
      '/api/admin/v1/terminals/{code}/lock',
      '/api/admin/v1/terminals/{code}/unlock',
      '/api/admin/v1/terminals/{code}/sign-out',
      '/api/admin/v1/terminals/{code}/unpair',
    ]);
  });
});
