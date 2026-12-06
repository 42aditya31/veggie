import { parseRupeesToPaise } from '@/shared/lib/decimal';

/** Rupee entry: digits only, at most 6, leading zeros stripped ([Confirmed] L438). */
export function appendRupeeDigit(rupees: string, d: string): string {
  return (rupees + d).replace(/^0+/, '').slice(0, 6);
}

/** Read from the text, never `Number(x) * 100` (05 §E.9 rule 2); empty or unreadable is ₹0. */
export const toPaise = (rupees: string): number => parseRupeesToPaise(rupees) ?? 0;

export interface CashOutcome {
  tenderedPaise: number;
  /** Complete stays disabled while short (05 §C.6.3). */
  short: boolean;
  duePaise: number;
  returnPaise: number;
}

export function cashOutcome(tenderedRupees: string, totalPaise: number): CashOutcome {
  const tenderedPaise = toPaise(tenderedRupees);
  const short = tenderedPaise < totalPaise;
  return {
    tenderedPaise,
    short,
    duePaise: short ? totalPaise - tenderedPaise : 0,
    returnPaise: short ? 0 : tenderedPaise - totalPaise,
  };
}

/** Cash part capped at the total; UPI takes the rest; either may be 0 ([Confirmed] L358). */
export function splitAmounts(
  splitCashRupees: string,
  totalPaise: number,
): { cashPaise: number; upiPaise: number } {
  const cashPaise = Math.min(totalPaise, toPaise(splitCashRupees));
  return { cashPaise, upiPaise: totalPaise - cashPaise };
}
