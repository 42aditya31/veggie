import {
  ADMIN_API_PREFIX,
  addEmployee,
  getEmployee,
  listEmployees,
  updateEmployee,
} from '@vp/admin-contracts';

import { PIN_ISSUING_RATE_LIMIT_PER_MINUTE } from '@/config/constants';
import { ifMatchOf, setEtag } from '@/plugins/if-match';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { EmployeesService } from './employees.service';

/** Employees endpoints #42–#45 (04 §C.10). The Manager reads without salary figures. */
export function registerEmployeesRoutes(app: ApiInstance, service: EmployeesService): void {
  app.get(
    routePath(listEmployees),
    {
      schema: {
        querystring: listEmployees.request.query,
        response: { 200: listEmployees.response[200] },
      },
      config: { permission: listEmployees.auth },
    },
    (req) => service.list(requireActor(req.actor), req.query),
  );

  app.get(
    routePath(getEmployee),
    {
      schema: { params: getEmployee.request.params, response: { 200: getEmployee.response[200] } },
      config: { permission: getEmployee.auth },
    },
    async (req, reply) => {
      const employee = await service.get(requireActor(req.actor), req.params.code);
      setEtag(reply, employee.version);
      return employee;
    },
  );

  app.post(
    routePath(addEmployee),
    {
      schema: { body: addEmployee.request.body, response: { 201: addEmployee.response[201] } },
      config: {
        permission: addEmployee.auth,
        // A POS login comes with a PIN (04 §E.8): the limit covers every add.
        rateLimit: { max: PIN_ISSUING_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
    },
    async (req, reply) => {
      const added = await service.add(requireActor(req.actor), req.body);
      return reply
        .code(201)
        .header('location', `${ADMIN_API_PREFIX}/employees/${added.employee.code}`)
        .send(added);
    },
  );

  app.patch(
    routePath(updateEmployee),
    {
      schema: {
        params: updateEmployee.request.params,
        body: updateEmployee.request.body,
        response: { 200: updateEmployee.response[200] },
      },
      config: { permission: updateEmployee.auth, ifMatch: updateEmployee.ifMatch },
    },
    async (req, reply) => {
      const result = await service.update(
        requireActor(req.actor),
        req.params.code,
        ifMatchOf(req),
        req.body,
      );
      setEtag(reply, result.employee.version);
      return result;
    },
  );
}
