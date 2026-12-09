import type { BillStatus } from '@vp/admin-contracts';

/** A bill list filter: Invoices (q, status) and the Cashiers & POS Billing history. */
export interface BillsFilter {
  q?: string;
  status?: BillStatus[];
  terminal?: string;
  cashier?: string;
  from?: string;
  to?: string;
  include?: 'edits';
}

/** Bills keys (03 B.8.2): SSE `bill.*` invalidates `['bills','list']` and the open detail. */
export const billKeys = {
  all: ['bills'] as const,
  lists: () => [...billKeys.all, 'list'] as const,
  list: (f: BillsFilter) => [...billKeys.lists(), f] as const,
  detail: (billNo: string) => [...billKeys.all, 'detail', billNo] as const,
};
