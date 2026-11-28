import type { RequestHandler } from 'msw';

/**
 * MSW handlers (13 §9), one file per feature in this folder (device, session, catalog, …), built
 * from @vp/pos-contracts fixtures. Handlers must return contract-valid data. Empty at bootstrap.
 */
export const handlers: RequestHandler[] = [];
