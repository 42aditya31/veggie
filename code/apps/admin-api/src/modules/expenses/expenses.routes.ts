import { Readable } from 'node:stream';

import {
  ADMIN_API_PREFIX,
  createExpense,
  deleteExpense,
  exportExpensesCsv,
  findExpenseDuplicate,
  getExpense,
  getExpensesOverview,
  listExpenseCategories,
  listExpenses,
  markExpensePaid,
  updateExpense,
} from '@vp/admin-contracts';

import { EXPENSES_EXPORT_RATE_LIMIT_PER_MINUTE } from '@/config/constants';
import { ifMatchOf, setEtag } from '@/plugins/if-match';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { ExpensesService } from './expenses.service';

/** Expense endpoints #54–#63 (04 §C.12). Amounts are shown to the Manager here (AB-OQ-13). */
export function registerExpensesRoutes(app: ApiInstance, service: ExpensesService): void {
  app.get(
    routePath(listExpenseCategories),
    {
      schema: { response: { 200: listExpenseCategories.response[200] } },
      config: { permission: listExpenseCategories.auth },
    },
    () => service.categories(),
  );

  app.get(
    routePath(getExpensesOverview),
    {
      schema: {
        querystring: getExpensesOverview.request.query,
        response: { 200: getExpensesOverview.response[200] },
      },
      config: { permission: getExpensesOverview.auth },
    },
    (req) => service.overview(req.query),
  );

  app.get(
    routePath(listExpenses),
    {
      schema: {
        querystring: listExpenses.request.query,
        response: { 200: listExpenses.response[200] },
      },
      config: { permission: listExpenses.auth },
    },
    (req) => service.list(req.query),
  );

  app.get(
    routePath(exportExpensesCsv),
    {
      schema: { querystring: exportExpensesCsv.request.query },
      config: {
        permission: exportExpensesCsv.auth,
        rateLimit: { max: EXPENSES_EXPORT_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
    },
    async (req, reply) => {
      const file = await service.exportCsv(req.query);
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${file.filename}"`)
        .header('x-total-count', String(file.count))
        .send(Readable.from(file.body));
    },
  );

  app.get(
    routePath(findExpenseDuplicate),
    {
      schema: {
        querystring: findExpenseDuplicate.request.query,
        response: { 200: findExpenseDuplicate.response[200] },
      },
      config: { permission: findExpenseDuplicate.auth },
    },
    (req) => service.duplicate(req.query),
  );

  app.get(
    routePath(getExpense),
    {
      schema: { params: getExpense.request.params, response: { 200: getExpense.response[200] } },
      config: { permission: getExpense.auth },
    },
    async (req, reply) => {
      const expense = await service.get(req.params.code);
      if (expense.version !== null) setEtag(reply, expense.version);
      return expense;
    },
  );

  app.post(
    routePath(createExpense),
    {
      schema: { body: createExpense.request.body, response: { 201: createExpense.response[201] } },
      config: { permission: createExpense.auth, idempotency: true },
    },
    async (req, reply) => {
      const expense = await service.create(requireActor(req.actor), req.body);
      setEtag(reply, expense.version);
      return reply
        .code(201)
        .header('location', `${ADMIN_API_PREFIX}/expenses/${expense.code}`)
        .send(expense);
    },
  );

  app.patch(
    routePath(updateExpense),
    {
      schema: {
        params: updateExpense.request.params,
        body: updateExpense.request.body,
        response: { 200: updateExpense.response[200] },
      },
      config: { permission: updateExpense.auth, ifMatch: updateExpense.ifMatch },
    },
    async (req, reply) => {
      const expense = await service.update(
        requireActor(req.actor),
        req.params.code,
        ifMatchOf(req),
        req.body,
      );
      setEtag(reply, expense.version);
      return expense;
    },
  );

  app.post(
    routePath(markExpensePaid),
    {
      schema: {
        params: markExpensePaid.request.params,
        body: markExpensePaid.request.body,
        response: { 200: markExpensePaid.response[200] },
      },
      config: {
        permission: markExpensePaid.auth,
        ifMatch: markExpensePaid.ifMatch,
        idempotency: true,
      },
    },
    async (req, reply) => {
      const expense = await service.markPaid(
        requireActor(req.actor),
        req.params.code,
        ifMatchOf(req),
        req.body,
      );
      setEtag(reply, expense.version);
      return expense;
    },
  );

  app.delete(
    routePath(deleteExpense),
    {
      schema: {
        params: deleteExpense.request.params,
        response: { 204: deleteExpense.response[204] },
      },
      config: { permission: deleteExpense.auth, ifMatch: deleteExpense.ifMatch },
    },
    async (req, reply) => {
      await service.remove(requireActor(req.actor), req.params.code, ifMatchOf(req));
      return reply.code(204).send();
    },
  );
}
