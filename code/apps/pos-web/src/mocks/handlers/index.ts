import type { RequestHandler } from 'msw';

import { deviceHandlers } from './device';
import { metaHandlers } from './meta';
import { sessionHandlers } from './session';

/**
 * MSW handlers (13 §9), one file per feature, built from @vp/pos-contracts fixtures so they are
 * contract-valid. Shared by `dev:mock` and the tests.
 */
export const handlers: RequestHandler[] = [...metaHandlers, ...deviceHandlers, ...sessionHandlers];
