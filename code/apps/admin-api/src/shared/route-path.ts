import { ADMIN_API_PREFIX } from '@vp/admin-contracts';
import { type EndpointContract, toFastifyPath } from '@vp/api-core';

/**
 * The route path for a contract, relative to the API prefix, in Fastify syntax:
 * `/api/admin/v1/bills/{billNo}` → `/bills/:billNo`. Routes take their paths from the contract,
 * so the two cannot drift (13 §11).
 */
export function routePath(contract: Pick<EndpointContract, 'path'>): string {
  if (!contract.path.startsWith(`${ADMIN_API_PREFIX}/`)) {
    throw new Error(`${contract.path} is not an Admin API path`);
  }
  return toFastifyPath(contract.path.slice(ADMIN_API_PREFIX.length));
}
