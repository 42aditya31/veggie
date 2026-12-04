import { formatInr } from '@vp/domain';

/** The activity-feed lines the POS writes, word for word (06 §B.11, [Confirmed]). */

/** "Counter bill ₹248 · POS-02" */
export const saleText = (totalPaise: number, terminalCode: string): string =>
  `Counter bill ${formatInr(totalPaise)} · ${terminalCode}`;

/** "Ramesh signed in on Counter 1" */
export const signedInText = (shortName: string, terminalName: string): string =>
  `${shortName} signed in on ${terminalName}`;

/** "Ramesh signed out of Counter 1" */
export const signedOutText = (shortName: string, terminalName: string): string =>
  `${shortName} signed out of ${terminalName}`;

/**
 * "Bill VP-C-2627-000205 edited · refund ₹60", "… voided · refund ₹248", "… edited · collected
 * ₹30", "… edited · no change in total".
 */
export function editText(billNo: string, voided: boolean, deltaPaise: number): string {
  const verb = voided ? 'voided' : 'edited';
  const money =
    deltaPaise < 0
      ? `refund ${formatInr(-deltaPaise)}`
      : deltaPaise > 0
        ? `collected ${formatInr(deltaPaise)}`
        : 'no change in total';
  return `Bill ${billNo} ${verb} · ${money}`;
}
