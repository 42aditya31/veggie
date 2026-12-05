/** Expenses keys (03 B.8.2). */
export interface ExpensesFilter {
  month: string;
  categoryId?: number;
  status?: 'paid' | 'unpaid';
  q?: string;
}

export const expenseKeys = {
  all: ['expenses'] as const,
  overview: (month: string) => [...expenseKeys.all, 'overview', month] as const,
  lists: () => [...expenseKeys.all, 'list'] as const,
  list: (f: ExpensesFilter) => [...expenseKeys.lists(), f] as const,
  detail: (code: string) => [...expenseKeys.all, 'detail', code] as const,
};

export const expenseCategoryKeys = { all: ['expense-categories'] as const };
export const budgetKeys = { all: ['expense-budgets'] as const };
export const advanceListKeys = {
  running: () => ['advances', 'running'] as const,
  history: () => ['advances', 'history'] as const,
};
