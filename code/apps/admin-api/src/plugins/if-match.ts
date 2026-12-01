import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { ifMatchRequired } from '@/shared/errors';
import { etagOf } from '@/shared/version';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** The route needs `If-Match: "<version>"` (04 §C.0.1). Taken from the contract. */
    ifMatch?: boolean;
  }
  interface FastifyRequest {
    /** The version sent in `If-Match` on routes with `config.ifMatch`, else null. */
    ifMatchVersion: number | null;
  }
}

/** A resource version (`updated_at` in epoch ms) in double quotes: `"1796025600000"`. */
const IF_MATCH = /^"(\d{1,16})"$/;

/**
 * Optimistic concurrency for routes declaring `config.ifMatch` (04 §B.2 step 8, §C.0.1): the
 * version must be sent, or the request ends with `400` "Refresh and try again." before any work.
 * The service compares it with the stored version under the row lock and answers `412` if stale.
 */
export function registerIfMatch(api: FastifyInstance): void {
  api.decorateRequest('ifMatchVersion', null);
  api.addHook('preValidation', (req, _reply, done) => {
    if (req.routeOptions.config.ifMatch !== true) {
      done();
      return;
    }
    const version = IF_MATCH.exec(req.headers['if-match'] ?? '')?.[1];
    if (version === undefined) {
      done(ifMatchRequired());
      return;
    }
    req.ifMatchVersion = Number(version);
    done();
  });
}

/** The `If-Match` version of a route declared with `config.ifMatch`. */
export function ifMatchOf(req: FastifyRequest): number {
  if (req.ifMatchVersion === null) throw ifMatchRequired();
  return req.ifMatchVersion;
}

/** `ETag: "<version>"` on a response carrying a versioned resource (04 §C.0.1). */
export function setEtag(reply: FastifyReply, version: number): void {
  void reply.header('etag', etagOf(version));
}
