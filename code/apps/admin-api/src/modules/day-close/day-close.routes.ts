import {
  approveDayClose,
  getDayClose,
  getPaymentsSummary,
  listUpiReceipts,
  reopenDayClose,
} from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { DayCloseService } from './day-close.service';

/** Payments and day close (04 §C.8 #34–#38). */
export function registerDayCloseRoutes(app: ApiInstance, service: DayCloseService): void {
  app.get(
    routePath(getPaymentsSummary),
    {
      schema: {
        querystring: getPaymentsSummary.request.query,
        response: { 200: getPaymentsSummary.response[200] },
      },
      config: { permission: getPaymentsSummary.auth },
    },
    (req) => service.summary(req.query.date),
  );

  app.get(
    routePath(listUpiReceipts),
    {
      schema: {
        querystring: listUpiReceipts.request.query,
        response: { 200: listUpiReceipts.response[200] },
      },
      config: { permission: listUpiReceipts.auth },
    },
    (req) => service.upiReceipts(req.query.date),
  );

  app.get(
    routePath(getDayClose),
    {
      schema: { params: getDayClose.request.params, response: { 200: getDayClose.response[200] } },
      config: { permission: getDayClose.auth },
    },
    (req) => service.get(req.params.date),
  );

  app.post(
    routePath(approveDayClose),
    {
      schema: {
        body: approveDayClose.request.body,
        response: { 201: approveDayClose.response[201] },
      },
      config: { permission: approveDayClose.auth, idempotency: true },
    },
    async (req, reply) =>
      reply.code(201).send(await service.approve(requireActor(req.actor), req.body)),
  );

  app.post(
    routePath(reopenDayClose),
    {
      schema: {
        params: reopenDayClose.request.params,
        body: reopenDayClose.request.body,
        response: { 200: reopenDayClose.response[200] },
      },
      config: { permission: reopenDayClose.auth },
    },
    (req) => service.reopen(requireActor(req.actor), req.params.date, req.body.reason),
  );
}
