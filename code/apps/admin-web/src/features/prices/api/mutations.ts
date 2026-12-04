import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  saveDailyCosts,
  setAvailability,
  type DailyCostsRequest,
  type PricesResponse,
} from '@vp/admin-contracts';

import { apiRequest, isApiError } from '@/shared/api';
import { toastBus } from '@/shared/ui';

import { pricesKeys } from './keys';

/** #11 (03 B.8.3): invalidates prices, products and the dashboard. */
export function useSaveDailyCosts() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ items, key }: { items: DailyCostsRequest['items']; key: string }) =>
      apiRequest(saveDailyCosts, { body: { items }, idempotencyKey: key }),
    meta: {
      handledCodes: ['PRICE_ABOVE_MRP', 'PRODUCT_ARCHIVED', 'VALIDATION_FAILED', 'NOT_FOUND'],
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: pricesKeys.all }),
        client.invalidateQueries({ queryKey: ['products'] }),
        client.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
  });
}

const flip = (productId: number, available: boolean) => (data: PricesResponse | undefined) =>
  data === undefined
    ? data
    : {
        ...data,
        items: data.items.map((row) => (row.productId === productId ? { ...row, available } : row)),
      };

/**
 * #12: optimistic flip in every cached price list. A failure flips back only that row (a
 * whole-list snapshot would undo other toggles and newer refetches) and shows the server message;
 * either way the lists refetch so they match the server.
 */
export function useSetAvailability() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, available }: { productId: number; available: boolean }) =>
      apiRequest(setAvailability, { params: { id: productId }, body: { available } }),
    meta: { handledCodes: ['PRODUCT_TRACKED', 'PRODUCT_ARCHIVED', 'NOT_FOUND'] },
    onMutate: async ({ productId, available }) => {
      await client.cancelQueries({ queryKey: pricesKeys.lists() });
      client.setQueriesData<PricesResponse>(
        { queryKey: pricesKeys.lists() },
        flip(productId, available),
      );
    },
    onError: (error, { productId, available }) => {
      client.setQueriesData<PricesResponse>(
        { queryKey: pricesKeys.lists() },
        flip(productId, !available),
      );
      if (
        isApiError(error) &&
        ['PRODUCT_TRACKED', 'PRODUCT_ARCHIVED', 'NOT_FOUND'].includes(error.code)
      ) {
        toastBus.show({ tone: 'error', text: error.message });
      }
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: pricesKeys.lists() }),
        client.invalidateQueries({ queryKey: ['products', 'list'] }),
      ]);
    },
  });
}
