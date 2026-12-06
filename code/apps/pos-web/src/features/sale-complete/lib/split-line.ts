import { formatInr } from '@vp/domain';

const LABELS = { cash: 'Cash', upi: 'UPI', credit: 'Udhaar' } as const;

/**
 * "Cash ₹248 · Return ₹252" / "UPI ₹248" / "Cash ₹200 + UPI ₹48" (05 §C.7), from the server's
 * `payments.net` and `payments.changePaise`, never from the cart.
 */
export function splitLine(payments: {
  net: readonly { mode: 'cash' | 'upi' | 'credit'; amountPaise: number }[];
  changePaise: number | null;
}): string {
  const parts = payments.net
    .filter((p) => p.amountPaise > 0)
    .map((p) => `${LABELS[p.mode]} ${formatInr(p.amountPaise)}`);
  const change = payments.changePaise ?? 0;
  return `${parts.join(' + ')}${change > 0 ? ` · Return ${formatInr(change)}` : ''}`;
}
