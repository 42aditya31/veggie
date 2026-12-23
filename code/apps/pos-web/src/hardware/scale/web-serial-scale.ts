import { createEmitter, type ScaleAdapter } from './scale-adapter';
import { parseScaleLine } from './scale-line-parser';
import { createStability } from './stability';

/** The part of the Web Serial API this adapter uses (Chrome/Edge desktop). */
export interface PortLike {
  open(opts: { baudRate: number }): Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  close(): Promise<void>;
  forget?: () => Promise<void>;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}
export interface SerialLike {
  requestPort(): Promise<PortLike>;
  getPorts(): Promise<PortLike[]>;
  addEventListener(type: 'connect' | 'disconnect', listener: () => void): void;
}

/** [Confirmed] integrations §1: 9600 baud; 8 data bits, 1 stop bit, no parity, no flow control. */
const BAUD = 9600;
const LINE_END = /[\r\n]+/;
const RAW_LINES = import.meta.env.MODE !== 'production';

/**
 * The USB scale over Web Serial (05 §D.2, ADR-009). The port Chrome remembers is reopened at start
 * without a picker; an unplug shows "Scale not connected" and a re-plug reopens it.
 */
export function createWebSerialScale(
  serial: SerialLike,
  opts: { skipPort?: (p: PortLike) => boolean; now?: () => number } = {},
): ScaleAdapter {
  const now = opts.now ?? (() => performance.now());
  const emitter = createEmitter();
  const stability = createStability();
  let port: PortLike | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let lastInfo: { usbVendorId?: number; usbProductId?: number } | null = null;
  let wanted = false;

  const connection = (c: 'disconnected' | 'connecting' | 'connected' | 'error') => {
    emitter.emit({ type: 'connection', connection: c });
  };

  const onLine = (line: string) => {
    if (RAW_LINES) emitter.emit({ type: 'rawLine', line });
    const parsed = parseScaleLine(line);
    if (parsed === null) return;
    const at = now();
    const { grossMilli, stable } = stability.push(parsed.grossMilli, parsed.hasStToken, at);
    emitter.emit({
      type: 'reading',
      reading: { grossMilli, stable, at },
    });
  };

  async function readLoop(p: PortLike): Promise<void> {
    if (p.readable === null) return;
    reader = p.readable.getReader();
    const decoder = new TextDecoder();
    let carry = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        carry += decoder.decode(value, { stream: true });
        const parts = carry.split(LINE_END);
        carry = parts.pop() ?? '';
        if (carry.length > 256) carry = '';
        for (const line of parts) if (line !== '') onLine(line);
      }
    } catch {
      // Device lost: the port is released and a re-plug reopens it.
    } finally {
      reader.releaseLock();
      reader = null;
    }
    if (port === p) {
      port = null;
      await p.close().catch(() => undefined);
      connection('disconnected');
    }
  }

  async function open(p: PortLike): Promise<void> {
    connection('connecting');
    try {
      await p.open({ baudRate: BAUD });
    } catch {
      connection('error');
      return;
    }
    port = p;
    lastInfo = p.getInfo();
    stability.reset();
    connection('connected');
    void readLoop(p);
  }

  /**
   * Several granted ports: the one used last, else the first USB one, else the first. The bill
   * printer's port (Bluetooth) is never the scale's.
   */
  async function grantedPort(): Promise<PortLike | null> {
    const ports = (await serial.getPorts()).filter((p) => opts.skipPort?.(p) !== true);
    const last =
      lastInfo === null
        ? undefined
        : ports.find((p) => {
            const i = p.getInfo();
            return (
              i.usbVendorId === lastInfo?.usbVendorId && i.usbProductId === lastInfo?.usbProductId
            );
          });
    return last ?? ports.find((p) => p.getInfo().usbVendorId !== undefined) ?? ports[0] ?? null;
  }

  serial.addEventListener('connect', () => {
    if (wanted && port === null) {
      void grantedPort().then((p) => (p === null ? undefined : open(p)));
    }
  });
  serial.addEventListener('disconnect', () => {
    if (port !== null && reader === null) {
      port = null;
      connection('disconnected');
    }
  });

  return {
    kind: 'webserial',
    supported: true,
    async connect({ interactive }) {
      wanted = true;
      if (port !== null) return;
      if (interactive) {
        let picked: PortLike;
        try {
          picked = await serial.requestPort();
        } catch {
          connection('error');
          return;
        }
        await open(picked);
        return;
      }
      const granted = await grantedPort();
      if (granted === null) connection('disconnected');
      else await open(granted);
    },
    async disconnect({ forget }) {
      wanted = false;
      const p = port;
      port = null;
      await reader?.cancel().catch(() => undefined);
      if (p !== null) {
        await p.close().catch(() => undefined);
        if (forget) await p.forget?.().catch(() => undefined);
      }
      connection('disconnected');
    },
    markUnstable() {
      stability.reset();
    },
    subscribe: emitter.subscribe,
  };
}
