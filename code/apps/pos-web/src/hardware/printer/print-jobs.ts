import type { PrinterAdapter, PrintJob, PrintResult } from './printer-adapter';
import { usePrinterStore } from './printer-store';

const MIN_PRINTING_MS = 1_200;

/**
 * One job at a time, first in first out (05 §D.4). A job never blocks input; its result goes back
 * to the caller (sale complete row, toasts) and into the printer store.
 */
export function createPrintQueue(getAdapter: () => Promise<PrinterAdapter>) {
  let tail: Promise<unknown> = Promise.resolve();
  let shownUntil = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const run = async (job: PrintJob): Promise<PrintResult> => {
    clearTimeout(timer);
    usePrinterStore.setState({ printing: true });
    shownUntil = Date.now() + MIN_PRINTING_MS;
    let result: PrintResult;
    try {
      result = await (await getAdapter()).print(job);
    } catch (error) {
      result = {
        ok: false,
        reason: 'error',
        detail: error instanceof Error ? error.message : String(error),
      };
    }
    usePrinterStore.setState({
      lastFailed: !result.ok,
      lastError: result.ok ? null : (result.detail ?? null),
    });
    timer = setTimeout(
      () => {
        usePrinterStore.setState({ printing: false });
      },
      Math.max(0, shownUntil - Date.now()),
    );
    return result;
  };

  return {
    enqueue(job: PrintJob): Promise<PrintResult> {
      const next = tail.then(() => run(job));
      tail = next.catch(() => undefined);
      return next;
    },
  };
}
