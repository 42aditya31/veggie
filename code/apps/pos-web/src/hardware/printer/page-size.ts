import type { ReceiptPaper } from '@vp/receipt';

/** A custom page exactly as long as the receipt, so roll printers feed no blank A4 (05 §D.5). */
export const pageHeightMm = (heightPx: number): number => Math.ceil((heightPx * 25.4) / 96) + 4;

export const pageRule = (paper: ReceiptPaper, heightPx: number): string =>
  `@page { size: ${paper}mm ${String(pageHeightMm(heightPx))}mm; margin: 0 }`;
