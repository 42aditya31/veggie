import type { ReceiptModel } from '@vp/receipt';
import { describe, expect, it, vi } from 'vitest';

import {
  COVER_OPEN,
  createSerialPrinter,
  NO_ANSWER,
  PAPER_OUT,
  type PrinterPortLike,
  type PrinterSerialLike,
} from './serial-printer';

const model: ReceiptModel = {
  shop: { name: 'Veggie Point', addressLines: [], phone: null, upiId: null, gstin: null },
  gstMode: 'none',
  billNo: 'VP-C-2627-000001',
  cashier: null,
  terminalCode: null,
  issuedAt: '2026-12-14T10:15:00.000Z',
  customerName: 'Walk-in',
  lines: [],
  subtotalPaise: 0,
  deliveryPaise: null,
  roundOffPaise: 0,
  totalPaise: 0,
  paidModes: [],
  revision: null,
  mark: null,
  testBill: true,
};
const job = { model, paper: '80' as const, purpose: 'test' as const };

/** A printer on a serial port: answers DLE EOT n with `status[n]`, or not at all when off. */
function fakePrinter(opts: { status?: Partial<Record<1 | 2 | 4, number>>; on?: boolean } = {}) {
  const status = { 1: 0x16, 2: 0x12, 4: 0x12, ...opts.status };
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const printer = {
    on: opts.on ?? true,
    received: [] as number[],
    opens: 0,
  };
  const port: PrinterPortLike = {
    readable: null,
    writable: null,
    open: vi.fn(() => {
      printer.opens += 1;
      Object.assign(port, {
        readable: new ReadableStream<Uint8Array>({
          start(c) {
            controller = c;
          },
        }),
        writable: new WritableStream<Uint8Array>({
          write(chunk) {
            if (!printer.on) return;
            printer.received.push(...chunk);
            if (chunk.length === 3 && chunk[0] === 0x10 && chunk[1] === 0x04) {
              const n = chunk[2];
              const answer = n === 1 || n === 2 || n === 4 ? status[n] : undefined;
              if (answer !== undefined) controller?.enqueue(Uint8Array.from([answer]));
            }
          },
        }),
      });
      return Promise.resolve();
    }),
    close: vi.fn(() => Promise.resolve()),
    getInfo: () => ({}),
  };
  const requestPort = vi.fn(() => Promise.resolve(port));
  const serial: PrinterSerialLike = {
    requestPort,
    getPorts: vi.fn(() => Promise.resolve([port])),
  };
  return { printer, port, serial, requestPort };
}

describe('serial ESC/POS printer', () => {
  it('connects only when a printer answers, then prints and confirms', async () => {
    const { printer, serial } = fakePrinter();
    const links: string[] = [];
    const sp = createSerialPrinter(serial, { onLink: (l) => links.push(l) });
    expect(await sp.pick()).toEqual({});
    const result = await sp.adapter(() => ({})).print(job);
    expect(result).toEqual({ ok: true });
    expect(String.fromCharCode(...printer.received)).toContain('TEST BILL');
    expect(links.at(-1)).toBe('ready');
  });

  it('a port with no printer behind it is not connected', async () => {
    vi.useFakeTimers();
    const { serial } = fakePrinter({ on: false });
    const sp = createSerialPrinter(serial);
    const picked = sp.pick();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await picked).toBeNull();
    vi.useRealTimers();
  });

  it('fails the bill, not "printed", when the printer is off', async () => {
    vi.useFakeTimers();
    const { printer, serial } = fakePrinter();
    const sp = createSerialPrinter(serial);
    await sp.pick();
    printer.on = false;
    const result = sp.adapter(() => ({})).print(job);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await result).toEqual({ ok: false, reason: 'no-printer', detail: NO_ANSWER });
    vi.useRealTimers();
  });

  it('reports paper out and cover open before printing', async () => {
    const paper = fakePrinter({ status: { 4: 0x72 } });
    const sp1 = createSerialPrinter(paper.serial);
    await sp1.pick();
    expect(await sp1.adapter(() => ({})).print(job)).toEqual({
      ok: false,
      reason: 'error',
      detail: PAPER_OUT,
    });
    const cover = fakePrinter({ status: { 2: 0x16 } });
    const sp2 = createSerialPrinter(cover.serial);
    await sp2.pick();
    expect(await sp2.adapter(() => ({})).print(job)).toEqual({
      ok: false,
      reason: 'error',
      detail: COVER_OPEN,
    });
  });

  it('reopens the saved printer without a picker at start', async () => {
    const { printer, serial, requestPort } = fakePrinter();
    const sp = createSerialPrinter(serial);
    expect(await sp.resume({})).toBe(true);
    expect(requestPort).not.toHaveBeenCalled();
    expect(printer.opens).toBe(1);
    expect(await sp.adapter(() => ({})).print(job)).toEqual({ ok: true });
  });
});
