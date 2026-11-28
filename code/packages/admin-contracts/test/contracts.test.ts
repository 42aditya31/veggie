import type { EndpointContract } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import { ADMIN_API_PREFIX, adminContracts } from '../src';

describe('admin contract registry', () => {
  const entries = Object.entries<EndpointContract>(adminContracts);

  it('uses the Admin API prefix for every path', () => {
    for (const [name, contract] of entries) {
      expect(contract.path.startsWith(`${ADMIN_API_PREFIX}/`), name).toBe(true);
    }
  });

  it('has no duplicate method + path pairs', () => {
    const keys = entries.map(([, c]) => `${c.method} ${c.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
