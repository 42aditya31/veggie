import { getBill, listBills, reprintBill, setBillCustomer } from '@vp/pos-contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

import { requireActor } from '@/plugins/auth';
import { routePath } from '@/shared/route-path';

import type { BillsService } from './bills.service';

/** #12–#15 (06 §C.8–C.10). */
export const billsRoutes =
  (deps: { bills: BillsService }): FastifyPluginCallbackZod =>
  (app, _opts, done) => {
    app.get(
      routePath(listBills),
      {
        schema: { querystring: listBills.request.query, response: listBills.response },
        config: { auth: 'session' },
      },
      async (req) => deps.bills.list(req.query, requireActor(req)),
    );

    app.get(
      routePath(getBill),
      {
        schema: { params: getBill.request.params, response: getBill.response },
        config: { auth: 'session' },
      },
      async (req) => {
        requireActor(req);
        return deps.bills.detail(req.params.billNo);
      },
    );

    app.post(
      routePath(setBillCustomer),
      {
        schema: {
          params: setBillCustomer.request.params,
          body: setBillCustomer.request.body,
          response: setBillCustomer.response,
        },
        config: { auth: 'session', idempotency: true },
      },
      async (req) => deps.bills.setCustomer(req.params.billNo, req.body, requireActor(req)),
    );

    app.post(
      routePath(reprintBill),
      {
        schema: {
          params: reprintBill.request.params,
          body: reprintBill.request.body,
          response: reprintBill.response,
        },
        config: { auth: 'session', idempotency: true },
      },
      async (req, reply) =>
        reply
          .code(201)
          .send(await deps.bills.reprint(req.params.billNo, requireActor(req), req.id)),
    );
    done();
  };
