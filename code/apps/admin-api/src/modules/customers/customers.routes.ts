import { receiveUdhaarPayment } from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { CustomersService } from './customers.service';

/** Customers (04 §C.6): udhaar payments, #30. */
export function registerCustomersRoutes(app: ApiInstance, service: CustomersService): void {
  app.post(
    routePath(receiveUdhaarPayment),
    {
      schema: {
        params: receiveUdhaarPayment.request.params,
        body: receiveUdhaarPayment.request.body,
        response: { 201: receiveUdhaarPayment.response[201] },
      },
      config: { permission: receiveUdhaarPayment.auth, idempotency: true },
    },
    async (req, reply) => {
      const result = await service.receiveUdhaarPayment(
        requireActor(req.actor),
        req.params.id,
        req.body.amountPaise,
      );
      return reply
        .code(201)
        .header('location', `/api/admin/v1/customers/${String(req.params.id)}/ledger`)
        .send(result);
    },
  );
}
