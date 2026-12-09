import {
  getCustomer,
  getCustomerLedger,
  listCustomerBills,
  listCustomers,
  receiveUdhaarPayment,
} from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { CustomersService } from './customers.service';

/** Customers (04 §C.6): the directory and drawer (#26–#29) and udhaar payments (#30). */
export function registerCustomersRoutes(app: ApiInstance, service: CustomersService): void {
  app.get(
    routePath(listCustomers),
    {
      schema: {
        querystring: listCustomers.request.query,
        response: { 200: listCustomers.response[200] },
      },
      config: { permission: listCustomers.auth },
    },
    (req) => service.list(req.query),
  );

  app.get(
    routePath(getCustomer),
    {
      schema: { params: getCustomer.request.params, response: { 200: getCustomer.response[200] } },
      config: { permission: getCustomer.auth },
    },
    (req) => service.get(req.params.id),
  );

  app.get(
    routePath(getCustomerLedger),
    {
      schema: {
        params: getCustomerLedger.request.params,
        response: { 200: getCustomerLedger.response[200] },
      },
      config: { permission: getCustomerLedger.auth },
    },
    (req) => service.ledger(req.params.id),
  );

  app.get(
    routePath(listCustomerBills),
    {
      schema: {
        params: listCustomerBills.request.params,
        querystring: listCustomerBills.request.query,
        response: { 200: listCustomerBills.response[200] },
      },
      config: { permission: listCustomerBills.auth },
    },
    (req) => service.bills(req.params.id, req.query),
  );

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
