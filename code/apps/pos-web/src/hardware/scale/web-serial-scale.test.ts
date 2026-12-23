import { describe, expect, it, vi } from 'vitest';

import type { ScaleEvent } from './scale-adapter';
import { createWebSerialScale, type PortLike, type SerialLike } from './web-serial-scale';

function fakePort(chunks: string[]) {
  const enc = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const port = {
    opened: null as null | { baudRate: number },
    forgotten: false,
    readable: null as ReadableStream<Uint8Array> | null,
    open: vi.fn((opts: { baudRate: number }) => {
      port.opened = opts;
      port.readable = new ReadableStream<Uint8Array>({
        start(c) {
          controller = c;
          for (const ch of chunks) c.enqueue(enc.encode(ch));
        },
      });
      return Promise.resolve();
    }),
    close: vi.fn(() => Promise.resolve()),
    forget: vi.fn(() => {
      port.forgotten = true;
      return Promise.resolve();
    }),
    getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }),
    push: (text: string) => controller?.enqueue(enc.encode(text)),
    fail: () => controller?.error(new Error('device lost')),
  };
  return port;
}

function fakeSerial(
  port: ReturnType<typeof fakePort> | null,
  granted: ReturnType<typeof fakePort>[] = [],
) {
  const listeners = new Map<string, () => void>();
  const serial: SerialLike & { fire: (t: string) => void } = {
    requestPort: vi.fn(() =>
      port === null
        ? Promise.reject(new DOMException('No port selected', 'NotFoundError'))
        : Promise.resolve(port satisfies PortLike),
    ),
    getPorts: vi.fn(() => Promise.resolve(granted)),
    addEventListener: (type, cb) => {
      listeners.set(type, cb);
    },
    fire: (t) => listeners.get(t)?.(),
  };
  return serial;
}

const collect = (scale: ReturnType<typeof createWebSerialScale>) => {
  const events: ScaleEvent[] = [];
  scale.subscribe((e) => events.push(e));
  return events;
};
const readings = (events: ScaleEvent[]) =>
  events.flatMap((e) => (e.type === 'reading' ? [e.reading] : []));
const flush = () => new Promise((r) => setTimeout(r, 10));

describe('WebSerialScale (05 §D.2)', () => {
  it('opens the picked port at 9600 baud and reads lines split across chunks', async () => {
    const port = fakePort(['ST,GS,+001.2', '35kg\r\nUS,GS,  0.86', '5 kg\n']);
    const scale = createWebSerialScale(fakeSerial(port));
    const events = collect(scale);
    await scale.connect({ interactive: true });
    await flush();
    expect(port.opened).toEqual({ baudRate: 9600 });
    expect(events).toContainEqual({ type: 'connection', connection: 'connected' });
    expect(readings(events).map((r) => [r.grossMilli, r.stable])).toEqual([
      [1235, true],
      [865, false],
    ]);
  });

  it('is steady after close readings for 0.5 s; Weigh again starts over', async () => {
    const port = fakePort(['1.000\n1.001\n1.000\n']);
    let t = -250;
    const scale = createWebSerialScale(fakeSerial(port), { now: () => (t += 250) });
    const events = collect(scale);
    await scale.connect({ interactive: true });
    await flush();
    expect(readings(events).map((r) => r.stable)).toEqual([false, false, true]);
    scale.markUnstable();
    port.push('1.000\n');
    await flush();
    expect(readings(events).at(-1)?.stable).toBe(false);
  });

  it('reports an error when the picker is cancelled', async () => {
    const scale = createWebSerialScale(fakeSerial(null));
    const events = collect(scale);
    await scale.connect({ interactive: true });
    expect(events).toContainEqual({ type: 'connection', connection: 'error' });
  });

  it('reopens a granted port silently at start; none granted → disconnected', async () => {
    const port = fakePort(['0.500\n']);
    const scale = createWebSerialScale(fakeSerial(null, [port]));
    const events = collect(scale);
    await scale.connect({ interactive: false });
    await flush();
    expect(port.opened).toEqual({ baudRate: 9600 });
    expect(events).toContainEqual({ type: 'connection', connection: 'connected' });
    const none = createWebSerialScale(fakeSerial(null, []));
    const noneEvents = collect(none);
    await none.connect({ interactive: false });
    expect(noneEvents).toContainEqual({ type: 'connection', connection: 'disconnected' });
  });

  it('goes disconnected when the device is lost, and reopens on re-plug', async () => {
    const port = fakePort([]);
    const serial = fakeSerial(port, [port]);
    const scale = createWebSerialScale(serial);
    const events = collect(scale);
    await scale.connect({ interactive: true });
    port.fail();
    await flush();
    expect(events.at(-1)).toEqual({ type: 'connection', connection: 'disconnected' });
    serial.fire('connect');
    await flush();
    expect(port.open).toHaveBeenCalledTimes(2);
  });

  it('Disconnect closes and forgets the port', async () => {
    const port = fakePort([]);
    const scale = createWebSerialScale(fakeSerial(port));
    const events = collect(scale);
    await scale.connect({ interactive: true });
    await scale.disconnect({ forget: true });
    expect(port.close).toHaveBeenCalled();
    expect(port.forgotten).toBe(true);
    expect(events.at(-1)).toEqual({ type: 'connection', connection: 'disconnected' });
  });
});
