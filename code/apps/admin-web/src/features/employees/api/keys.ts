/** Employees keys (03 B.8.2). */
export interface EmployeesFilter {
  payStatus?: 'paid' | 'partial' | 'pending';
  q?: string;
}

export const employeeKeys = {
  all: ['employees'] as const,
  lists: () => [...employeeKeys.all, 'list'] as const,
  list: (f: EmployeesFilter) => [...employeeKeys.lists(), f] as const,
  detail: (code: string) => [...employeeKeys.all, 'detail', code] as const,
};

export const payPeriodKeys = { all: ['pay-periods'] as const };

export const advanceKeys = {
  all: ['advances'] as const,
  options: () => [...advanceKeys.all, 'options'] as const,
};
