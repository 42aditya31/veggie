import { type BillDetail, reprintBill } from '@vp/pos-contracts';

import { request } from './client';
import { isRetryableCommand } from './retry';

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * `POST /bills/{billNo}/reprints` (OD-38): every reprint is recorded before it prints. One
 * `Idempotency-Key` per press, reused on the automatic retries (05 §B.7.3–B.7.4).
 */
export async function reprint(billNo: string): Promise<BillDetail> {
  const key = crypto.randomUUID();
  for (let attempt = 1; ; attempt += 1) {
    try {
      return (
        await request(reprintBill, {
          params: { billNo },
          body: {},
          idempotencyKey: key,
          timeoutMs: 10_000,
        })
      ).bill;
    } catch (error) {
      if (!isRetryableCommand(error) || attempt === 3) throw error;
      await sleep(attempt * 1_000);
    }
  }
}
