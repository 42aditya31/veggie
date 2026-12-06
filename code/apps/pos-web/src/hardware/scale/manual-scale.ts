import { createEmitter, type ScaleAdapter } from './scale-adapter';

/**
 * No scale (05 §D.3): weights are typed. Used on the Android tablet (OD-13) and in any browser
 * without Web Serial.
 */
export function createManualScale(): ScaleAdapter {
  const emitter = createEmitter();
  return {
    kind: 'manual',
    supported: false,
    connect: () => {
      emitter.emit({ type: 'connection', connection: 'disconnected' });
      return Promise.resolve();
    },
    disconnect: () => Promise.resolve(),
    markUnstable: () => undefined,
    subscribe: emitter.subscribe,
  };
}
