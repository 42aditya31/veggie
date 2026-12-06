import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPrintQueue } from './print-jobs';
import type { PrinterAdapter, PrintJob, PrintResult } from './printer-adapter';
import { resetPrinterStore, usePrinterStore } from './printer-store';

const job = (billNo: string): PrintJob => ({
  model: {
    shop: { name: 'Veggie Point', addressLines: [], phone: null, upiId: null, gstin: null },
    gstMode: 'none',
    billNo,
    cashier: null,
    terminalCode: null,
    issuedAt: '2026-12-06T10:00:00.000Z',
    customerName: 'Walk-in',
    lines: [],
    subtotalPaise: 0,
    deliveryPaise: null,
    roundOffPaise: 0,
    totalPaise: 0,
    paidModes: [],
    revision: null,
    mark: null,
  },
  paper: '80',
  purpose: 'sale',
});

beforeEach(() => {
  vi.useFakeTimers();
  resetPrinterStore();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('print jobs (05 §D.4)', () => {
  it('prints one job at a time, in order', async () => {
    const order: string[] = [];
    let release: (() => void) | undefined;
    const adapter: PrinterAdapter = {
      kind: 'screen-preview',
      print: (j) =>
        new Promise<PrintResult>((resolve) => {
          order.push(`start ${j.model.billNo}`);
          release = () => {
            order.push(`end ${j.model.billNo}`);
            resolve({ ok: true });
          };
        }),
    };
    const queue = createPrintQueue(() => Promise.resolve(adapter));
    const a = queue.enqueue(job('A'));
    const b = queue.enqueue(job('B'));
    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(['start A']);
    release?.();
    await expect(a).resolves.toEqual({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(['start A', 'end A', 'start B']);
    release?.();
    await expect(b).resolves.toEqual({ ok: true });
  });

  it('shows Printing for at least 1.2 s and remembers a failure until the next success', async () => {
    const results: PrintResult[] = [{ ok: false, reason: 'no-printer' }, { ok: true }];
    const adapter: PrinterAdapter = {
      kind: 'browser-print',
      print: () => Promise.resolve(results.shift() ?? { ok: true }),
    };
    const queue = createPrintQueue(() => Promise.resolve(adapter));
    const first = queue.enqueue(job('A'));
    await vi.advanceTimersByTimeAsync(0);
    expect(usePrinterStore.getState().printing).toBe(true);
    await expect(first).resolves.toEqual({ ok: false, reason: 'no-printer' });
    expect(usePrinterStore.getState().lastFailed).toBe(true);
    await vi.advanceTimersByTimeAsync(1_200);
    expect(usePrinterStore.getState().printing).toBe(false);
    await queue.enqueue(job('B'));
    expect(usePrinterStore.getState().lastFailed).toBe(false);
  });

  it('turns an adapter that throws into an error result', async () => {
    const adapter: PrinterAdapter = {
      kind: 'browser-print',
      print: () => Promise.reject(new Error('driver')),
    };
    const queue = createPrintQueue(() => Promise.resolve(adapter));
    await expect(queue.enqueue(job('A'))).resolves.toEqual({
      ok: false,
      reason: 'error',
      detail: 'driver',
    });
  });
});
