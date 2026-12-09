/** Customers keys (03 B.8.2); SSE `customer.updated` / `bill.*` refresh the list and the drawer. */
export interface CustomersFilter {
  q?: string;
  filter: 'all' | 'udhaar';
}

export const customerKeys = {
  all: ['customers'] as const,
  lists: () => [...customerKeys.all, 'list'] as const,
  list: (f: CustomersFilter) => [...customerKeys.lists(), f] as const,
  detail: (id: number) => [...customerKeys.all, 'detail', id] as const,
  ledger: (id: number) => [...customerKeys.all, 'detail', id, 'ledger'] as const,
  bills: (id: number) => [...customerKeys.all, 'detail', id, 'bills'] as const,
};
