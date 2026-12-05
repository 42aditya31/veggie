import { createEmitter, type ScaleAdapter } from './scale-adapter';

const TICKS = 12;
const TICK_MS = 90;

/**
 * DemoScale — **non-production builds only** (05 §D.3): `use-scale.ts` imports it behind a static
 * MODE check, so a production bundle never contains it (`check:bundle` forbids "DemoScale").
 * Each weighing approaches a target of 0.300–2.500 kg in 5 g steps over 12 ticks of 90 ms with
 * decaying noise, steady on the last tick, then stops (fixes B19's runaway timer).
 */
export function createDemoScale(random: () => number = Math.random): ScaleAdapter {
  const emitter = createEmitter();
  let timer: ReturnType<typeof setInterval> | undefined;

  const weigh = () => {
    clearInterval(timer);
    const target = 300 + Math.round((random() * 2200) / 5) * 5;
    let tick = 0;
    timer = setInterval(() => {
      tick += 1;
      const left = TICKS - tick;
      const noise = left === 0 ? 0 : Math.round((random() - 0.5) * 40 * (left / TICKS) + left * 8);
      emitter.emit({
        type: 'reading',
        reading: { grossMilli: target + noise, stable: left === 0, at: performance.now() },
      });
      if (left === 0) clearInterval(timer);
    }, TICK_MS);
  };

  return {
    kind: 'demo',
    supported: true,
    connect: () => {
      emitter.emit({ type: 'connection', connection: 'connected' });
      return Promise.resolve();
    },
    disconnect: () => {
      clearInterval(timer);
      emitter.emit({ type: 'connection', connection: 'disconnected' });
      return Promise.resolve();
    },
    markUnstable: weigh,
    subscribe: emitter.subscribe,
  };
}
