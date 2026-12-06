import { useEffect, useRef } from 'react';

import type { KeyAction, KeyActionType } from './keymap';

type Handler<T extends KeyActionType> = (action: Extract<KeyAction, { type: T }>) => void;

const handlers = new Map<KeyActionType, (action: KeyAction) => void>();

/** Runs the handler a screen registered for this action; false when none is registered. */
export function dispatchKeyAction(action: KeyAction): boolean {
  const handler = handlers.get(action.type);
  if (handler === undefined) return false;
  handler(action);
  return true;
}

/**
 * Lets the mounted screen own an action (its state is local, e.g. the sign-in PIN). The latest
 * handler is always called, so it may close over fresh state without re-registering.
 */
export function useKeyAction<T extends KeyActionType>(type: T, handler: Handler<T>): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const run = (action: KeyAction) => {
      if (action.type === type) ref.current(action as Extract<KeyAction, { type: T }>);
    };
    handlers.set(type, run);
    return () => {
      if (handlers.get(type) === run) handlers.delete(type);
    };
  }, [type]);
}
