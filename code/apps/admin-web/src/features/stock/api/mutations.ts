import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  countStock,
  receiveStock,
  recordWastage,
  type CountStockRequest,
  type ReceiveStockRequest,
  type RecordWastageRequest,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { stockKeys } from './keys';

/** Codes each form shows itself (the global handler stays quiet for these). */
const HANDLED = ['VALIDATION_FAILED', 'NOT_FOUND', 'PRODUCT_ARCHIVED', 'PRODUCT_NOT_TRACKED'];

/** A stock change moves levels, the product list, prices' stock column and the dashboard. */
function useInvalidateStock() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: stockKeys.all }),
      client.invalidateQueries({ queryKey: ['products', 'list'] }),
      client.invalidateQueries({ queryKey: ['prices', 'list'] }),
      client.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };
}

/** #21 "Add to stock" (Idem). */
export function useReceiveStock() {
  const invalidate = useInvalidateStock();
  return useMutation({
    mutationFn: ({ body, key }: { body: ReceiveStockRequest; key: string }) =>
      apiRequest(receiveStock, { body, idempotencyKey: key }),
    meta: { handledCodes: HANDLED },
    onSettled: invalidate,
  });
}

/** #22 "Save wastage" (Idem). */
export function useRecordWastage() {
  const invalidate = useInvalidateStock();
  return useMutation({
    mutationFn: ({ body, key }: { body: RecordWastageRequest; key: string }) =>
      apiRequest(recordWastage, { body, idempotencyKey: key }),
    meta: { handledCodes: HANDLED },
    onSettled: invalidate,
  });
}

/** #25 "Count & correct" (Idem). */
export function useCountStock() {
  const invalidate = useInvalidateStock();
  return useMutation({
    mutationFn: ({ body, key }: { body: CountStockRequest; key: string }) =>
      apiRequest(countStock, { body, idempotencyKey: key }),
    meta: { handledCodes: HANDLED },
    onSettled: invalidate,
  });
}
