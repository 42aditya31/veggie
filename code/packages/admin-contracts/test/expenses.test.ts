import { ErrorEnvelope } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import {
  createExpense,
  CreateExpenseRequest,
  ExpenseBudgetsResponse,
  ExpenseCategoriesResponse,
  ExpenseDetail,
  ExpensesOverviewResponse,
  ExpensesQuery,
  ExpensesResponse,
  markExpensePaid,
  MarkExpensePaidRequest,
  SavedExpense,
  updateExpense,
  UpdateExpenseBudgetsRequest,
} from '../src';
import { expensesFixtures } from '../src/fixtures';

const firstMessage = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('expense descriptors (04 §C.12)', () => {
  it('take an Idempotency-Key where money leaves the shop, If-Match on changes', () => {
    expect(createExpense.idempotency).toBe('header');
    expect(markExpensePaid.idempotency).toBe('header');
    expect(markExpensePaid.ifMatch).toBe(true);
    expect(updateExpense.ifMatch).toBe(true);
  });
});

describe('"Add expense" validation order [Confirmed]', () => {
  const valid = {
    payee: 'Vashi APMC · vegetables',
    amountPaise: 1_250_000,
    date: '2026-11-17',
    status: 'paid',
    categoryId: 1,
    mode: 'cash',
  };

  it.each([
    [{ payee: '  ', amountPaise: 0 }, 'Enter who was paid or what it was for.'],
    [{ amountPaise: 0 }, 'Enter the amount.'],
    [{ amountPaise: 1_000_000_001 }, 'Enter the amount.'],
    [{ date: '' }, 'Pick the date.'],
    [{ status: 'unpaid' }, 'Pick the due date.'],
    [{ status: 'unpaid', dueOn: '2026-11-16' }, 'The due date can’t be before the bill date.'],
    [{ categoryId: undefined }, 'Pick a category.'],
    [{ note: 'x'.repeat(301) }, 'Use at most 300 characters.'],
    [{ photoFileId: 'photo.jpg' }, 'Pick the photo again.'],
  ])('%j', (change, message) => {
    expect(firstMessage(CreateExpenseRequest.safeParse({ ...valid, ...change }))).toBe(message);
  });

  it('ignores the due date of a paid expense', () => {
    expect(CreateExpenseRequest.safeParse({ ...valid, dueOn: '2026-11-01' }).success).toBe(true);
  });

  it('"Mark paid" asks for the date', () => {
    expect(firstMessage(MarkExpensePaidRequest.safeParse({ mode: 'upi' }))).toBe('Pick the date.');
  });
});

describe('filters and budgets', () => {
  it('takes a month, "all" or nothing', () => {
    expect(ExpensesQuery.parse({ month: 'all' })).toMatchObject({ month: 'all', limit: 50 });
    expect(ExpensesQuery.safeParse({ month: '2026-13' }).success).toBe(false);
  });

  it('lists each category once, at ₹0 or more', () => {
    expect(
      firstMessage(
        UpdateExpenseBudgetsRequest.safeParse({
          items: [{ categoryId: 1, monthlyBudgetPaise: -100 }],
        }),
      ),
    ).toBe('Enter a budget of ₹0 or more.');
    expect(
      firstMessage(
        UpdateExpenseBudgetsRequest.safeParse({
          items: [
            { categoryId: 1, monthlyBudgetPaise: 100 },
            { categoryId: 1, monthlyBudgetPaise: 200 },
          ],
        }),
      ),
    ).toBe('Refresh and try again.');
  });
});

describe('expense fixtures', () => {
  it('parse with their schemas', () => {
    const f = expensesFixtures;
    expect(() => ExpenseCategoriesResponse.parse(f.categoriesResponse)).not.toThrow();
    expect(() => CreateExpenseRequest.parse(f.createBillRequest)).not.toThrow();
    expect(() => SavedExpense.parse(f.createBillResponse)).not.toThrow();
    expect(() => ExpensesResponse.parse(f.listResponse)).not.toThrow();
    expect(() => ExpenseDetail.parse(f.detailResponse)).not.toThrow();
    expect(() => MarkExpensePaidRequest.parse(f.markPaidRequest)).not.toThrow();
    expect(() => SavedExpense.parse(f.markPaidResponse)).not.toThrow();
    expect(() => ExpensesOverviewResponse.parse(f.overviewResponse)).not.toThrow();
    expect(() => UpdateExpenseBudgetsRequest.parse(f.budgetsRequest)).not.toThrow();
    expect(() => ExpenseBudgetsResponse.parse(f.budgetsResponse)).not.toThrow();
    for (const envelope of [
      f.duplicate409,
      f.payrollCategory400,
      f.payrollReadOnly409,
      f.alreadyPaid409,
    ]) {
      expect(() => ErrorEnvelope.parse(envelope)).not.toThrow();
    }
  });
});
