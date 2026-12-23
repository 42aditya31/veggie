import type { ReceiptModel, ReceiptPaper } from '@vp/receipt';

/** The printer boundary (05 §D.4, ADR-009): features never talk to a printer directly. */
export interface PrintJob {
  model: ReceiptModel;
  paper: ReceiptPaper;
  purpose: 'sale' | 'reprint' | 'edit' | 'test';
}

export type PrintResult =
  { ok: true } | { ok: false; reason: 'no-printer' | 'blocked' | 'error'; detail?: string };

export interface PrinterAdapter {
  readonly kind: 'browser-print' | 'screen-preview' | 'serial-escpos';
  /** Resolves when the browser has handed the job to the OS spooler. */
  print: (job: PrintJob) => Promise<PrintResult>;
}
