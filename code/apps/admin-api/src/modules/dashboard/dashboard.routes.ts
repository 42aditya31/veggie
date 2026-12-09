import {
  getDashboardAttention,
  getDashboardSummary,
  getMoneyFlow,
  getSalesByHour,
  getTopProducts,
} from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { DashboardService } from './dashboard.service';

/** Dashboard (04 §C.2 #4–#8). */
export function registerDashboardRoutes(app: ApiInstance, service: DashboardService): void {
  app.get(
    routePath(getDashboardSummary),
    {
      schema: {
        querystring: getDashboardSummary.request.query,
        response: { 200: getDashboardSummary.response[200] },
      },
      config: { permission: getDashboardSummary.auth },
    },
    (req) => service.summary(requireActor(req.actor), req.query.range),
  );

  app.get(
    routePath(getTopProducts),
    {
      schema: {
        querystring: getTopProducts.request.query,
        response: { 200: getTopProducts.response[200] },
      },
      config: { permission: getTopProducts.auth },
    },
    (req) => service.topProducts(req.query.date),
  );

  app.get(
    routePath(getSalesByHour),
    {
      schema: {
        querystring: getSalesByHour.request.query,
        response: { 200: getSalesByHour.response[200] },
      },
      config: { permission: getSalesByHour.auth },
    },
    (req) => service.salesByHour(req.query.date),
  );

  app.get(
    routePath(getMoneyFlow),
    {
      schema: {
        querystring: getMoneyFlow.request.query,
        response: { 200: getMoneyFlow.response[200] },
      },
      config: { permission: getMoneyFlow.auth },
    },
    (req) => service.moneyFlow(req.query.range),
  );

  app.get(
    routePath(getDashboardAttention),
    {
      schema: { response: { 200: getDashboardAttention.response[200] } },
      config: { permission: getDashboardAttention.auth },
    },
    (req) => service.attention(requireActor(req.actor)),
  );
}
