import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  archiveProduct,
  createProduct,
  updateMargins,
  updateProduct,
  type CreateProductRequest,
  type UpdateMarginsRequest,
  type UpdateProductRequest,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { productKeys } from './keys';

/** A product change moves prices, stock and the dashboard (03 B.8.3). */
function useInvalidateProducts() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: productKeys.all }),
      client.invalidateQueries({ queryKey: ['prices'] }),
      client.invalidateQueries({ queryKey: ['stock'] }),
      client.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };
}

/** Business codes each form shows itself (the global handler stays quiet for these). */
const FORM_CODES = [
  'VALIDATION_FAILED',
  'NOT_FOUND',
  'PRODUCT_ARCHIVED',
  'PRECONDITION_FAILED',
  'PRICE_ABOVE_MRP',
  'MRP_BELOW_PRICE',
  'PRODUCT_NOT_TRACKED',
  'PRODUCT_HAS_STOCK',
];

/** #16 "New product" (Owner). */
export function useCreateProduct() {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: (body: CreateProductRequest) => apiRequest(createProduct, { body }),
    meta: { handledCodes: FORM_CODES },
    onSettled: invalidate,
  });
}

/** #17 "Save product": dirty fields + `If-Match: version`. */
export function useUpdateProduct() {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: ({
      id,
      version,
      body,
    }: {
      id: number;
      version: number;
      body: UpdateProductRequest;
    }) => apiRequest(updateProduct, { params: { id }, body, ifMatch: version }),
    meta: { handledCodes: FORM_CODES },
    onSettled: invalidate,
  });
}

/** #18 "Delete product" = archive (OD-19). */
export function useArchiveProduct() {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: (id: number) => apiRequest(archiveProduct, { params: { id } }),
    meta: { handledCodes: ['NOT_FOUND', 'PRODUCT_ARCHIVED'] },
    onSettled: invalidate,
  });
}

/** #19 "Save margins": the changed products only. */
export function useSaveMargins() {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: (body: UpdateMarginsRequest) => apiRequest(updateMargins, { body }),
    meta: { handledCodes: FORM_CODES },
    onSettled: invalidate,
  });
}
