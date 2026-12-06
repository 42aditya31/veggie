import type { CreateSaleRequest, SalePayment } from '@vp/pos-contracts';

import type { CartLine, Customer } from '@/features/cart';

/** `POST /sales` body (05 §C.6.7): the server recomputes everything; `expectedTotalPaise` checks it. */
export function buildSaleRequest(input: {
  txn: string;
  lines: readonly CartLine[];
  customer: Customer;
  payment: SalePayment;
  totalPaise: number;
}): CreateSaleRequest {
  const { customer } = input;
  // A typed name only for a new customer; a stored name is never overwritten ([Confirmed] L398).
  const name =
    !customer.nameKnown && customer.name !== null && customer.name.trim() !== ''
      ? customer.name.trim()
      : null;
  return {
    txn: input.txn,
    lines: input.lines.map((l) => ({
      productId: l.productId,
      qtyMilli: l.qtyMilli,
      unitPricePaise: l.unitPricePaise,
      entryMode: l.entryMode,
    })),
    payment: input.payment,
    expectedTotalPaise: input.totalPaise,
    customer: name === null ? { mobile: customer.mobile } : { mobile: customer.mobile, name },
    delivery: 'print',
  };
}
