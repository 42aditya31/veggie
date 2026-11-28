// 13 §11 route-schema binding: every descriptor in @vp/admin-contracts must be served by
// admin-api with exactly that method and path. Passes trivially until the first contract lands.
import { adminContracts } from '@vp/admin-contracts';
import { type EndpointContract, toFastifyPath } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import { buildTestApp } from '../helpers/build-test-app';

const contracts = Object.entries<EndpointContract>(adminContracts);

describe('admin-api serves every Admin contract', () => {
  it('registers a route with the contract method and path', async () => {
    const app = await buildTestApp();
    await app.ready();
    for (const [name, contract] of contracts) {
      const url = toFastifyPath(contract.path);
      expect(app.hasRoute({ method: contract.method, url }), name).toBe(true);
    }
    await app.close();
  });
});
