import { formatInr } from '@vp/domain';

/** "Sunita or Anil Shah" / "A, B or C" from `session.edit.approverNames` (05 §C.8.7). */
export function approverList(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} or ${names.at(-1) ?? ''}`;
}

/** Why the PIN is needed ([Confirmed] reason texts). */
export function approvalReasonText(
  reason: 'billed_by_other' | 'void' | 'refund_above_limit',
  billCashierShortName: string,
  limitPaise: number,
): string {
  if (reason === 'billed_by_other') return `Billed by ${billCashierShortName}`;
  if (reason === 'void') return 'Removing every item voids the bill';
  return `Refund above ${formatInr(limitPaise)}`;
}
