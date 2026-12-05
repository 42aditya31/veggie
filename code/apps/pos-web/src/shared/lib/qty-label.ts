import { formatQtyNumber, type Unit, unitLabel } from '@vp/domain';

/**
 * A stock quantity as the design writes it (POS v3 store `qtyLabel`, L252): weighed under 1 kg in
 * grams ("500 g"), otherwise kg without trailing zeros ("18.5 kg"); counted with the unit label
 * ("20 dozen", "3 pkt"). Cart lines use `formatQty` ("1.250 kg") instead.
 */
export function qtyLabel(unit: Unit, qtyMilli: number): string {
  if ((unit === 'kg' || unit === 'g') && qtyMilli < 1_000) return `${String(qtyMilli)} g`;
  return `${formatQtyNumber(qtyMilli)} ${unitLabel(unit)}`;
}
