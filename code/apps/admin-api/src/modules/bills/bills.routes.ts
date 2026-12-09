import { getBill, listBills, reprintBill } from '@vp/admin-contracts';

import { REPRINT_RATE_LIMIT_PER_MINUTE } from '@/config/constants';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { BillsService } from './bills.service';

/** Invoices and the Billing history (04 §C.7 #31–#33). */
export function registerBillsRoutes(app: ApiInstance, service: BillsService): void {
  app.get(
    routePath(listBills),
    {
      schema: { querystring: listBills.request.query, response: { 200: listBills.response[200] } },
      config: { permission: listBills.auth },
    },
    (req) => service.list(req.query),
  );

  app.get(
    routePath(getBill),
    {
      schema: { params: getBill.request.params, response: { 200: getBill.response[200] } },
      config: { permission: getBill.auth },
    },
    (req) => service.detail(req.params.billNo),
  );

  app.post(
    routePath(reprintBill),
    {
      schema: { params: reprintBill.request.params, response: { 201: reprintBill.response[201] } },
      config: {
        permission: reprintBill.auth,
        rateLimit: { max: REPRINT_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
    },
    async (req, reply) =>
      reply.code(201).send(await service.reprint(requireActor(req.actor), req.params.billNo)),
  );
}
