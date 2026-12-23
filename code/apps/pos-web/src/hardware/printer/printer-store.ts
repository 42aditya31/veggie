import { create } from 'zustand';

/** Drives the printer chip (M5) and Counter devices (05 §D.4). */
interface PrinterState {
  /** "Printing" — shown for at least 1.2 s so the paper animation is seen. */
  printing: boolean;
  /** The printer row stays red until the next successful job (05 §D.5). */
  lastFailed: boolean;
  /** Why the last job failed, in the cashier's words (serial printer only). */
  lastError: string | null;
  /** The serial (Bluetooth) printer link; `off` = bills go through Windows printing. */
  serial: 'off' | 'connecting' | 'ready' | 'lost';
}

export const usePrinterStore = create<PrinterState>()(() => ({
  printing: false,
  lastFailed: false,
  lastError: null,
  serial: 'off',
}));

/** Tests only. */
export function resetPrinterStore(): void {
  usePrinterStore.setState({ printing: false, lastFailed: false, lastError: null, serial: 'off' });
}
