import { readPrefs, type SerialPrinterPort, writePrefs } from '@/shared/lib/prefs';

import { encodeBitmap } from './escpos';
import { rasterLine } from './escpos-raster';
import { createPrintQueue } from './print-jobs';
import type { PrinterAdapter, PrintJob, PrintResult } from './printer-adapter';
import { usePrinterStore } from './printer-store';
import { createSerialPrinter, type PrinterSerialLike, type SerialPrinter } from './serial-printer';

let fallback: Promise<PrinterAdapter> | null = null;
let serialPrinter: SerialPrinter | null = null;

const hasSerial = (n: Navigator): n is Navigator & { serial: PrinterSerialLike } => 'serial' in n;

const savedPrinter = (): SerialPrinterPort | undefined => readPrefs().serialPrinter;

/** The Web Serial printer, when this browser has Web Serial (Chrome / Edge on the counter PC). */
function serialPrinterOrNull(): SerialPrinter | null {
  if (serialPrinter === null && typeof navigator !== 'undefined' && hasSerial(navigator)) {
    serialPrinter = createSerialPrinter(navigator.serial, {
      raster: rasterLine,
      image: async (job) => {
        const { receiptBitmap } = await import('./receipt-image');
        const bitmap = await receiptBitmap(job);
        return bitmap === null ? null : encodeBitmap(bitmap);
      },
      onLink: (serial) => {
        usePrinterStore.setState({ serial });
      },
    });
  }
  return serialPrinter;
}

/**
 * A counter with a Bluetooth / serial printer connected in Counter devices prints ESC/POS to it
 * directly, in every build. Otherwise non-production builds print to the on-screen preview and
 * production prints through the browser (05 §D.4–D.5). The MODE check is inlined so Rollup drops
 * the preview from production builds.
 */
function getAdapter(): Promise<PrinterAdapter> {
  const sp = serialPrinterOrNull();
  if (sp !== null && savedPrinter() !== undefined) return Promise.resolve(sp.adapter(savedPrinter));
  fallback ??=
    import.meta.env.MODE !== 'production'
      ? import('./screen-preview-printer').then((m) => m.createScreenPreviewPrinter())
      : import('./browser-print-printer').then((m) => m.createBrowserPrintPrinter());
  return fallback;
}

const queue = createPrintQueue(getAdapter);

export const printReceipt = (job: PrintJob): Promise<PrintResult> => queue.enqueue(job);

/** Load the print renderer right after sign-in, so the first print never waits (05 §B.13.4). */
export function prefetchPrinter(): void {
  if (savedPrinter() === undefined) void getAdapter();
}

/** At start: reconnect the saved serial printer without a picker. */
export async function initPrinter(): Promise<void> {
  const saved = savedPrinter();
  const sp = serialPrinterOrNull();
  if (saved === undefined || sp === null) return;
  await sp.resume(saved);
}

export const serialPrinterSupported = (): boolean => serialPrinterOrNull() !== null;

/** "Connect Bluetooth printer" (a user gesture: Chrome shows its port picker). */
export async function connectSerialPrinter(): Promise<boolean> {
  const sp = serialPrinterOrNull();
  if (sp === null) return false;
  const info = await sp.pick();
  if (info === null) {
    if (savedPrinter() === undefined) usePrinterStore.setState({ serial: 'off' });
    return false;
  }
  writePrefs({ ...readPrefs(), serialPrinter: info });
  usePrinterStore.setState({ serial: 'ready', lastFailed: false, lastError: null });
  return true;
}

/** Back to Windows printing. */
export async function disconnectSerialPrinter(): Promise<void> {
  const { serialPrinter: _drop, ...rest } = readPrefs();
  writePrefs(rest);
  await serialPrinterOrNull()?.disconnect();
  usePrinterStore.setState({ serial: 'off', lastFailed: false, lastError: null });
}

/** The scale must not take the printer's port. */
export function isPrinterPort(p: {
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}): boolean {
  if (serialPrinter?.holds(p) === true) return true;
  const saved = savedPrinter();
  if (saved === undefined) return false;
  const i = p.getInfo();
  return i.usbVendorId === saved.usbVendorId && i.usbProductId === saved.usbProductId;
}
