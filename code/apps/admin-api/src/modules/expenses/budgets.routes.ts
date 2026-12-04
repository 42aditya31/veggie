import { getExpenseBudgets, updateExpenseBudgets } from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { ExpensesService } from './expenses.service';

/** Monthly budgets #66–#67 (04 §C.12): everyone with Expenses reads them, the owner saves. */
export function registerBudgetsRoutes(app: ApiInstance, service: ExpensesService): void {
  app.get(
    routePath(getExpenseBudgets),
    {
      schema: { response: { 200: getExpenseBudgets.response[200] } },
      config: { permission: getExpenseBudgets.auth },
    },
    () => service.budgets(),
  );

  app.put(
    routePath(updateExpenseBudgets),
    {
      schema: {
        body: updateExpenseBudgets.request.body,
        response: { 200: updateExpenseBudgets.response[200] },
      },
      config: { permission: updateExpenseBudgets.auth },
    },
    (req) => service.setBudgets(requireActor(req.actor), req.body),
  );
}
