import type { RequestHandler } from 'msw';

import { activityHandlers } from './activity';
import { authHandlers } from './auth';
import { billsHandlers } from './bills';
import { customersHandlers } from './customers';
import { dashboardHandlers } from './dashboard';
import { employeesHandlers } from './employees';
import { eventsHandlers } from './events';
import { expensesHandlers } from './expenses';
import { paymentsHandlers } from './payments';
import { pricesHandlers } from './prices';
import { productsHandlers } from './products';
import { reportsHandlers } from './reports';
import { settingsHandlers } from './settings';
import { staffHandlers } from './staff';
import { stockHandlers } from './stock';
import { terminalsHandlers } from './terminals';

/**
 * MSW handlers (13 §9), one file per feature in this folder, built from @vp/admin-contracts
 * fixtures. Handlers must return contract-valid data.
 */
export const handlers: RequestHandler[] = [
  ...authHandlers,
  ...activityHandlers,
  ...eventsHandlers,
  ...pricesHandlers,
  ...productsHandlers,
  ...stockHandlers,
  ...employeesHandlers,
  ...expensesHandlers,
  ...settingsHandlers,
  ...staffHandlers,
  ...dashboardHandlers,
  ...terminalsHandlers,
  ...billsHandlers,
  ...paymentsHandlers,
  ...customersHandlers,
  ...reportsHandlers,
];
