import { createPrintQueue } from './print-jobs';
import type { PrinterAdapter, PrintJob, PrintResult } from './printer-adapter';

let adapter: Promise<PrinterAdapter> | null = null;

/**
 * Non-production builds print to the on-screen preview; production prints through the browser
 * (05 §D.4–D.5). The MODE check is inlined so Rollup drops the preview from production builds.
 */
function getAdapter(): Promise<PrinterAdapter> {
  adapter ??=
    import.meta.env.MODE !== 'production'
      ? import('./screen-preview-printer').then((m) => m.createScreenPreviewPrinter())
      : import('./browser-print-printer').then((m) => m.createBrowserPrintPrinter());
  return adapter;
}

const queue = createPrintQueue(getAdapter);

export const printReceipt = (job: PrintJob): Promise<PrintResult> => queue.enqueue(job);

/** Load the print renderer right after sign-in, so the first print never waits (05 §B.13.4). */
export function prefetchPrinter(): void {
  void getAdapter();
}
