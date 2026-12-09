import { getDailySalesReport, getPaymentModesReport, getWastageReport } from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { ReportsService } from './reports.service';

/** Reports (04 §C.9 #39–#41). */
export function registerReportsRoutes(app: ApiInstance, service: ReportsService): void {
  app.get(
    routePath(getDailySalesReport),
    {
      schema: {
        querystring: getDailySalesReport.request.query,
        response: { 200: getDailySalesReport.response[200] },
      },
      config: { permission: getDailySalesReport.auth },
    },
    (req) => service.dailySales(req.query),
  );

  app.get(
    routePath(getPaymentModesReport),
    {
      schema: {
        querystring: getPaymentModesReport.request.query,
        response: { 200: getPaymentModesReport.response[200] },
      },
      config: { permission: getPaymentModesReport.auth },
    },
    (req) => service.paymentModes(req.query),
  );

  app.get(
    routePath(getWastageReport),
    {
      schema: {
        querystring: getWastageReport.request.query,
        response: { 200: getWastageReport.response[200] },
      },
      config: { permission: getWastageReport.auth },
    },
    (req) => service.wastage(requireActor(req.actor), req.query),
  );
}
