import { type EndpointContract, toFastifyPath } from '@vp/api-core';
import { POS_API_PREFIX } from '@vp/pos-contracts';

/**
 * The route path for a contract, relative to the API prefix, in Fastify syntax:
 * `/api/pos/v1/bills/{billNo}` → `/bills/:billNo`. Routes take their paths from the contract,
 * so the two cannot drift (13 §11).
 */
export function routePath(contract: Pick<EndpointContract, 'path'>): string {
  if (!contract.path.startsWith(`${POS_API_PREFIX}/`)) {
    throw new Error(`${contract.path} is not a POS API path`);
  }
  return toFastifyPath(contract.path.slice(POS_API_PREFIX.length));
}
