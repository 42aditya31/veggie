import type { SerialPrinterPort } from '@/shared/lib/prefs';

import { encodeReceipt, type RasterLine } from './escpos';
import type { PrinterAdapter, PrintJob, PrintResult } from './printer-adapter';

/** The part of Web Serial the printer uses. */
export interface PrinterPortLike {
  open(opts: { baudRate: number; bufferSize?: number }): Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  close(): Promise<void>;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}
export interface PrinterSerialLike {
  requestPort(): Promise<PrinterPortLike>;
  getPorts(): Promise<PrinterPortLike[]>;
}

export type SerialLink = 'connecting' | 'ready' | 'lost';

/** A Bluetooth serial port ignores the baud rate; a USB-serial printer is usually 9600. */
const BAUD = 9600;
/** Opening a Bluetooth port connects the radio link: about 2.6 s seen on the counter PC. */
const OPEN_TIMEOUT_MS = 12_000;
const STATUS_TIMEOUT_MS = 2_000;
/** After the bill: the status answer comes once the bytes before it have reached the printer. */
const CONFIRM_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 20_000;

const DLE_EOT = (n: 1 | 2 | 4) => Uint8Array.from([0x10, 0x04, n]);

export const NO_ANSWER = 'The printer did not answer. Check it is switched on and near the PC.';
export const PAPER_OUT = 'The printer is out of paper.';
export const COVER_OPEN = 'The printer cover is open.';

const sleep = (ms: number) =>
  new Promise<null>((resolve) => {
    setTimeout(() => {
      resolve(null);
    }, ms);
  });

export const sameInfo = (
  a: { usbVendorId?: number; usbProductId?: number },
  b: SerialPrinterPort,
): boolean => a.usbVendorId === b.usbVendorId && a.usbProductId === b.usbProductId;

/** Only the ids, so exactOptionalPropertyTypes holds when it is saved. */
export function portInfo(p: PrinterPortLike): SerialPrinterPort {
  const i = p.getInfo();
  return {
    ...(i.usbVendorId === undefined ? {} : { usbVendorId: i.usbVendorId }),
    ...(i.usbProductId === undefined ? {} : { usbProductId: i.usbProductId }),
  };
}

/**
 * ESC/POS straight to a serial thermal printer over Web Serial (Bluetooth SPP or USB-serial).
 * Windows printing cannot drive a Bluetooth serial printer (live test P-16: the spooler swallows
 * the job and reports success), so the POS writes the bill itself, the way it reads the scale.
 *
 * Unlike the spooler, the printer answers: before a bill the POS asks for its status (DLE EOT),
 * so "printer off", "out of paper" and "cover open" fail the job; after the bill it asks again,
 * and only an answer counts as printed.
 */
export function createSerialPrinter(
  serial: PrinterSerialLike,
  opts: {
    raster?: RasterLine;
    /** The bill as an image (logo, watermark, ₹, Hindi); null → the text layout prints. */
    image?: (job: PrintJob) => Promise<Uint8Array | null>;
    onLink?: (link: SerialLink) => void;
  } = {},
) {
  let port: PrinterPortLike | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let waiter: ((b: number) => void) | null = null;
  let busy: Promise<unknown> = Promise.resolve();

  const link = (l: SerialLink) => opts.onLink?.(l);

  async function readLoop(p: PrinterPortLike): Promise<void> {
    if (p.readable === null) return;
    const r = p.readable.getReader();
    reader = r;
    try {
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        for (const b of value) {
          const w = waiter;
          waiter = null;
          w?.(b);
        }
      }
    } catch {
      // Link lost (printer off or out of range): the next job reopens the port.
    } finally {
      r.releaseLock();
      if (reader === r) reader = null;
    }
    if (port === p) {
      port = null;
      await p.close().catch(() => undefined);
      link('lost');
    }
  }

  async function closePort(): Promise<void> {
    const p = port;
    port = null;
    waiter = null;
    await reader?.cancel().catch(() => undefined);
    if (p !== null) await p.close().catch(() => undefined);
  }

  async function openPort(p: PrinterPortLike): Promise<boolean> {
    let timedOut = false;
    const opened = p.open({ baudRate: BAUD, bufferSize: 4096 }).then(
      () => {
        if (timedOut) void p.close().catch(() => undefined);
        return true;
      },
      () => false,
    );
    const ok = await Promise.race([opened, sleep(OPEN_TIMEOUT_MS).then(() => null)]);
    if (ok !== true) {
      timedOut = ok === null;
      return false;
    }
    port = p;
    void readLoop(p);
    return true;
  }

  async function write(bytes: Uint8Array): Promise<boolean> {
    const p = port;
    const writable = p?.writable ?? null;
    if (writable === null) return false;
    const w = writable.getWriter();
    try {
      const done = await Promise.race([
        w.write(bytes).then(() => true),
        sleep(WRITE_TIMEOUT_MS).then(() => false),
      ]);
      if (!done) await w.abort().catch(() => undefined);
      return done;
    } catch {
      return false;
    } finally {
      w.releaseLock();
    }
  }

  /** One real-time status byte, or null when the printer does not answer. */
  async function status(n: 1 | 2 | 4, timeoutMs = STATUS_TIMEOUT_MS): Promise<number | null> {
    const answer = new Promise<number>((resolve) => {
      waiter = resolve;
    });
    if (!(await write(DLE_EOT(n)))) {
      waiter = null;
      return null;
    }
    const b = await Promise.race([answer, sleep(timeoutMs)]);
    if (b === null) waiter = null;
    return b;
  }

  /** Opens a port and checks a printer answers on it. */
  async function tryPort(p: PrinterPortLike): Promise<boolean> {
    if (!(await openPort(p))) return false;
    if ((await status(1)) !== null) {
      link('ready');
      return true;
    }
    await closePort();
    return false;
  }

  /** The saved printer among the granted ports: the first one a printer answers on. */
  async function reopen(saved: SerialPrinterPort): Promise<boolean> {
    link('connecting');
    const ports = (await serial.getPorts()).filter((p) => sameInfo(p.getInfo(), saved));
    for (const p of ports) if (await tryPort(p)) return true;
    link('lost');
    return false;
  }

  async function printBytes(bytes: Uint8Array, saved: SerialPrinterPort): Promise<PrintResult> {
    if (port === null && !(await reopen(saved))) {
      return { ok: false, reason: 'no-printer', detail: NO_ANSWER };
    }
    let s2 = await status(2);
    if (s2 === null) {
      // A stale link (the printer was switched off and on): reconnect once.
      await closePort();
      if (!(await reopen(saved))) return { ok: false, reason: 'no-printer', detail: NO_ANSWER };
      s2 = await status(2);
      if (s2 === null) return { ok: false, reason: 'no-printer', detail: NO_ANSWER };
    }
    // DLE EOT 2: bit 2 cover open, bit 5 stopped for paper end. DLE EOT 4: bits 5–6 paper end.
    if ((s2 & 0x04) !== 0) return { ok: false, reason: 'error', detail: COVER_OPEN };
    const s4 = await status(4);
    if ((s2 & 0x20) !== 0 || (s4 !== null && (s4 & 0x60) === 0x60)) {
      return { ok: false, reason: 'error', detail: PAPER_OUT };
    }
    if (!(await write(bytes))) {
      await closePort();
      link('lost');
      return { ok: false, reason: 'error', detail: NO_ANSWER };
    }
    if ((await status(1, CONFIRM_TIMEOUT_MS)) === null) {
      await closePort();
      link('lost');
      return { ok: false, reason: 'error', detail: NO_ANSWER };
    }
    link('ready');
    return { ok: true };
  }

  /** One job at a time on the port (the print queue already serialises bills; this covers connect). */
  function exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const next = busy.then(fn, fn);
    busy = next.catch(() => undefined);
    return next;
  }

  return {
    /** From a user gesture: the port picker. Resolves with the port's ids when a printer answered. */
    pick(): Promise<SerialPrinterPort | null> {
      return exclusive(async () => {
        let picked: PrinterPortLike;
        try {
          picked = await serial.requestPort();
        } catch {
          return null;
        }
        await closePort();
        link('connecting');
        if (await tryPort(picked)) return portInfo(picked);
        link('lost');
        return null;
      });
    },
    /** At start: reopen the saved printer without a picker. */
    resume(saved: SerialPrinterPort): Promise<boolean> {
      return exclusive(() => reopen(saved));
    },
    disconnect(): Promise<void> {
      return exclusive(closePort);
    },
    /** True while a port is open (the scale must not take it). */
    holds(p: unknown): boolean {
      return port !== null && port === p;
    },
    adapter(saved: () => SerialPrinterPort | undefined): PrinterAdapter {
      return {
        kind: 'serial-escpos',
        print: (job: PrintJob) =>
          exclusive(async () => {
            const s = saved();
            if (s === undefined) return { ok: false, reason: 'no-printer' };
            const image = (await opts.image?.(job).catch(() => null)) ?? null;
            return printBytes(image ?? encodeReceipt(job.model, job.paper, opts.raster), s);
          }),
      };
    },
  };
}

export type SerialPrinter = ReturnType<typeof createSerialPrinter>;
