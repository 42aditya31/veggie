import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useIdempotencyKey } from './idempotency';

describe('useIdempotencyKey (03 B.10.3)', () => {
  it('reuses the key for a retry of the same body', () => {
    const { result } = renderHook(() => useIdempotencyKey());
    const first = result.current.keyFor({ productId: 1, qtyMilli: 5_000 });
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.current.keyFor({ productId: 1, qtyMilli: 5_000 })).toBe(first);
  });

  it('starts a new action when the body changes or after reset', () => {
    const { result } = renderHook(() => useIdempotencyKey());
    const first = result.current.keyFor({ productId: 1, qtyMilli: 5_000 });
    const changed = result.current.keyFor({ productId: 1, qtyMilli: 6_000 });
    expect(changed).not.toBe(first);
    act(() => {
      result.current.reset();
    });
    expect(result.current.keyFor({ productId: 1, qtyMilli: 6_000 })).not.toBe(changed);
  });
});
