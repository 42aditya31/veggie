import type { DailyCostsRequest } from '@vp/admin-contracts';

/** Filters hold only defined values, so keys stay stable (03 B.8.2). */
export interface PricesFilter {
  categoryId?: number;
  q?: string;
}

export const pricesKeys = {
  all: ['prices'] as const,
  lists: () => [...pricesKeys.all, 'list'] as const,
  list: (filter: PricesFilter) => [...pricesKeys.lists(), filter] as const,
  preview: (items: DailyCostsRequest['items']) =>
    [
      ...pricesKeys.all,
      'preview',
      items.map((i) => `${String(i.productId)}:${String(i.costPaise)}`).join(','),
    ] as const,
};
