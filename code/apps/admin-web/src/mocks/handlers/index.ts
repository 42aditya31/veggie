import type { RequestHandler } from 'msw';

/**
 * MSW handlers (13 §9), one file per feature in this folder, built from @vp/admin-contracts
 * fixtures. Handlers must return contract-valid data (Schema.parse in dev). Empty at bootstrap.
 */
export const handlers: RequestHandler[] = [];
