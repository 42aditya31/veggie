import type { EndpointContract } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import { POS_API_PREFIX, posContracts } from '../src';

describe('POS contract registry', () => {
  const entries = Object.entries<EndpointContract>(posContracts);

  it('uses the POS API prefix for every path', () => {
    for (const [name, contract] of entries) {
      expect(contract.path.startsWith(`${POS_API_PREFIX}/`), name).toBe(true);
    }
  });

  it('has no duplicate method + path pairs', () => {
    const keys = entries.map(([, c]) => `${c.method} ${c.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
