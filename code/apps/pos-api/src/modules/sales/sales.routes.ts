import { createSale, getSaleByTxn } from '@vp/pos-contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

import { requireActor } from '@/plugins/auth';
import { routePath } from '@/shared/route-path';

import type { SalesService } from './sales.service';

/** #11 and #19 (06 §C.7). Idempotency is the body `txn`: a replay answers 200. */
export const salesRoutes =
  (deps: { sales: SalesService }): FastifyPluginCallbackZod =>
  (app, _opts, done) => {
    app.post(
      routePath(createSale),
      {
        schema: { body: createSale.request.body, response: createSale.response },
        config: { auth: 'session' },
      },
      async (req, reply) => {
        const result = await deps.sales.completeSale(req.body, requireActor(req));
        return reply
          .code(result.replayed ? 200 : 201)
          .header('location', `/api/pos/v1/bills/${result.bill.billNo}`)
          .send(result.bill);
      },
    );

    app.get(
      routePath(getSaleByTxn),
      {
        schema: { params: getSaleByTxn.request.params, response: getSaleByTxn.response },
        config: { auth: 'session' },
      },
      async (req) => deps.sales.findByTxn(req.params.txn, requireActor(req)),
    );
    done();
  };
