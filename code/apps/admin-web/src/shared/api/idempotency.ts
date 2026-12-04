import { useCallback, useRef } from 'react';

/**
 * Idempotency-Key per user action (03 B.10.3): one key per body, reused for every retry of that
 * body (after "No connection" or a 5xx); a changed body is a new action; `reset()` after success.
 */
export function useIdempotencyKey(): { keyFor: (body: unknown) => string; reset: () => void } {
  const current = useRef<{ hash: string; key: string } | null>(null);
  const keyFor = useCallback((body: unknown) => {
    const hash = JSON.stringify(body);
    if (current.current?.hash !== hash) {
      current.current = { hash, key: crypto.randomUUID() };
    }
    return current.current.key;
  }, []);
  const reset = useCallback(() => {
    current.current = null;
  }, []);
  return { keyFor, reset };
}
