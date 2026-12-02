import {
  listAdvanceEmployeeOptions,
  listAdvances,
  listPayPeriods,
  listRunningAdvances,
  openPayPeriod,
  payAdvance,
  payEmployee,
  setAdvanceEmi,
} from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { PayrollService } from './payroll.service';

/** Payroll & advances endpoints #46–#53 (04 §C.11). #46 and #50 take an Idempotency-Key. */
export function registerPayrollRoutes(app: ApiInstance, service: PayrollService): void {
  app.post(
    routePath(payEmployee),
    {
      schema: {
        params: payEmployee.request.params,
        body: payEmployee.request.body,
        response: { 201: payEmployee.response[201] },
      },
      // Signed in is enough here: the service checks payroll:pay or advances:pay by kind.
      config: { permission: payEmployee.auth, idempotency: true },
    },
    async (req, reply) =>
      reply.code(201).send(await service.pay(requireActor(req.actor), req.params.code, req.body)),
  );

  app.put(
    routePath(setAdvanceEmi),
    {
      schema: {
        params: setAdvanceEmi.request.params,
        body: setAdvanceEmi.request.body,
        response: { 200: setAdvanceEmi.response[200] },
      },
      config: { permission: setAdvanceEmi.auth },
    },
    (req) => service.setEmi(requireActor(req.actor), req.params.code, req.body.advanceEmiPaise),
  );

  app.get(
    routePath(listPayPeriods),
    {
      schema: { response: { 200: listPayPeriods.response[200] } },
      config: { permission: listPayPeriods.auth },
    },
    () => service.listPeriods(),
  );

  app.post(
    routePath(openPayPeriod),
    {
      schema: {
        body: openPayPeriod.request.body,
        response: { 201: openPayPeriod.response[201] },
      },
      config: { permission: openPayPeriod.auth },
    },
    async (req, reply) =>
      reply.code(201).send(await service.openPeriod(requireActor(req.actor), req.body)),
  );

  app.post(
    routePath(payAdvance),
    {
      schema: { body: payAdvance.request.body, response: { 201: payAdvance.response[201] } },
      config: { permission: payAdvance.auth, idempotency: true },
    },
    async (req, reply) =>
      reply.code(201).send(await service.payAdvance(requireActor(req.actor), req.body)),
  );

  app.get(
    routePath(listAdvances),
    {
      schema: {
        querystring: listAdvances.request.query,
        response: { 200: listAdvances.response[200] },
      },
      config: { permission: listAdvances.auth },
    },
    (req) => service.listAdvances(req.query),
  );

  app.get(
    routePath(listRunningAdvances),
    {
      schema: { response: { 200: listRunningAdvances.response[200] } },
      config: { permission: listRunningAdvances.auth },
    },
    () => service.running(),
  );

  app.get(
    routePath(listAdvanceEmployeeOptions),
    {
      schema: { response: { 200: listAdvanceEmployeeOptions.response[200] } },
      config: { permission: listAdvanceEmployeeOptions.auth },
    },
    (req) => service.employeeOptions(requireActor(req.actor)),
  );
}
