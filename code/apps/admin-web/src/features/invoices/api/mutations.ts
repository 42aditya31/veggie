import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type BillDetailResponse, reprintBill } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { billKeys } from './keys';

/** #33: records the reprint first, so the printed copy carries "DUPLICATE" (OD-38). */
export function useReprintBill() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (billNo: string) => apiRequest(reprintBill, { params: { billNo } }),
    meta: { handledCodes: ['NOT_FOUND', 'RATE_LIMITED'] },
    onSuccess: (r) => {
      client.setQueryData<BillDetailResponse>(billKeys.detail(r.billNo), (d) =>
        d === undefined ? d : { ...d, reprintCount: r.reprintCount },
      );
    },
  });
}
