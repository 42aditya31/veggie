import { getCatalog } from '@vp/pos-contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

import { routePath } from '@/shared/route-path';

import type { CatalogService } from './catalog.service';

/** #9 (06 §C.5): ETag'd, `Cache-Control: private, no-cache` (13 §3). */
export const catalogRoutes =
  (deps: { catalog: CatalogService }): FastifyPluginCallbackZod =>
  (app, _opts, done) => {
    app.get(
      routePath(getCatalog),
      { schema: { response: getCatalog.response }, config: { auth: 'session' } },
      async (req, reply) => {
        const etag = await deps.catalog.etag();
        void reply.header('etag', etag).header('cache-control', 'private, no-cache');
        if (req.headers['if-none-match'] === etag) return reply.code(304).send();
        return deps.catalog.catalog();
      },
    );
    done();
  };
