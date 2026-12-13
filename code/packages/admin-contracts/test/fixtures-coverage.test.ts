// Review PR #1, F-05 (13 §9, 03 K1): every built endpoint has a success example, and the screens
// that hide figures from the Manager have a Manager example without those keys.
import { describe, expect, it } from 'vitest';

import {
  AdvanceEmployeeOptionsResponse,
  ArchiveProductResponse,
  ProductPhotoUploadResponse,
  DailyCostsPreviewResponse,
  ExpenseDuplicatesResponse,
  ExpensePhotoResponse,
  PayEmployeeResponse,
  PayPeriodsResponse,
  PricesResponse,
  SetAdvanceEmiRequest,
  SetAdvanceEmiResponse,
  StockOverviewResponse,
} from '../src';
import {
  expensesFixtures,
  payrollFixtures,
  pricesFixtures,
  productsFixtures,
  stockFixtures,
} from '../src/fixtures';

/** Every key in a body, nested ones included. */
const keys = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(keys)
    : typeof value === 'object' && value !== null
      ? Object.entries(value).flatMap(([key, inner]) => [key, ...keys(inner)])
      : [];

describe('success examples for every built endpoint', () => {
  it('parse with their schemas', () => {
    expect(() =>
      AdvanceEmployeeOptionsResponse.parse(payrollFixtures.employeeOptions),
    ).not.toThrow();
    expect(() => SetAdvanceEmiRequest.parse(payrollFixtures.setEmiRequest)).not.toThrow();
    expect(() => SetAdvanceEmiResponse.parse(payrollFixtures.setEmiResponse)).not.toThrow();
    expect(() => PayPeriodsResponse.parse(payrollFixtures.payPeriods)).not.toThrow();
    expect(() => ExpenseDuplicatesResponse.parse(expensesFixtures.duplicateFound)).not.toThrow();
    expect(() => ExpenseDuplicatesResponse.parse(expensesFixtures.duplicateNone)).not.toThrow();
    expect(() => ExpensePhotoResponse.parse(expensesFixtures.photoUploadResponse)).not.toThrow();
    expect(() => ArchiveProductResponse.parse(productsFixtures.archiveResponse)).not.toThrow();
    expect(() =>
      ProductPhotoUploadResponse.parse(productsFixtures.photoUploadResponse),
    ).not.toThrow();
  });
});

describe('Manager examples (04 §E.5)', () => {
  const salaryCard = ['grossPaise', 'recoveryPaise', 'duePaise', 'paidPaise', 'leftPaise'];
  const cases = [
    ['prices', PricesResponse, pricesFixtures.listForManager, ['costPaise', 'marginPct']],
    [
      'price preview',
      DailyCostsPreviewResponse,
      pricesFixtures.previewForManager,
      ['oldCostPaise', 'newCostPaise'],
    ],
    [
      'stock overview',
      StockOverviewResponse,
      stockFixtures.overviewForManager,
      ['stockValueAtCostPaise', 'costPaise'],
    ],
    [
      'advance paid from the drawer',
      PayEmployeeResponse,
      payrollFixtures.payAdvanceForManager,
      ['amountPaise', ...salaryCard],
    ],
    [
      'advance options',
      AdvanceEmployeeOptionsResponse,
      payrollFixtures.employeeOptionsForManager,
      ['monthlySalaryPaise'],
    ],
  ] as const;

  it.each(cases)('%s: parses, with no hidden key', (_name, schema, body, hidden) => {
    expect(schema.parse(body)).toEqual(body);
    expect(keys(body).filter((key) => (hidden as readonly string[]).includes(key))).toEqual([]);
  });
});
