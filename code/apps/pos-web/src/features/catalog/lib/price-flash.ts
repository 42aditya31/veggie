/** How long after a price change a tile still flashes (05 §C.3.5, [Confirmed] L612). */
export const FLASH_WINDOW_MS = 2_500;

/**
 * True when the price changed less than 2.5 s ago on the **server** clock: `clockOffsetMs` is
 * `serverTime − Date.now()` from the catalogue response, so a wrong counter clock never breaks it.
 */
export function shouldFlash(
  priceChangedAt: string | null,
  nowMs: number,
  clockOffsetMs: number,
): boolean {
  if (priceChangedAt === null) return false;
  return nowMs + clockOffsetMs - Date.parse(priceChangedAt) < FLASH_WINDOW_MS;
}
