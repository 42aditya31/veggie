import { WEIGHED_UNITS } from '@vp/pos-contracts';

export { billTotals, type BillTotals, lineAmount } from '@vp/domain';

/** kg and g are weighed; the rest are counted in whole units (06 §C.7). */
export const WEIGHED_UNITS_SET: ReadonlySet<string> = new Set(WEIGHED_UNITS);
