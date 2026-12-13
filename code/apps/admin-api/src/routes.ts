import type { Container } from './container';
import { registerActivityRoutes } from './modules/activity/activity.routes';
import { registerAuthRoutes } from './modules/auth/auth.routes';
import { registerBillsRoutes } from './modules/bills/bills.routes';
import { registerCustomersRoutes } from './modules/customers/customers.routes';
import { registerDashboardRoutes } from './modules/dashboard/dashboard.routes';
import { registerDayCloseRoutes } from './modules/day-close/day-close.routes';
import { registerEmployeesRoutes } from './modules/employees/employees.routes';
import { registerEventsRoutes } from './modules/events/events.routes';
import { registerBudgetsRoutes } from './modules/expenses/budgets.routes';
import { registerExpensePhotoRoutes } from './modules/expenses/expense-photos.routes';
import { registerExpensesRoutes } from './modules/expenses/expenses.routes';
import { registerPayrollRoutes } from './modules/payroll/payroll.routes';
import { registerPosAdminRoutes } from './modules/pos-admin/pos-admin.routes';
import { registerPricesRoutes } from './modules/prices/prices.routes';
import { registerProductPhotoRoutes } from './modules/products/product-photos.routes';
import { registerProductsRoutes } from './modules/products/products.routes';
import { registerReportsRoutes } from './modules/reports/reports.routes';
import { registerSettingsRoutes } from './modules/settings/settings.routes';
import { registerOwnerRecoveryRoutes } from './modules/staff/owner-recovery.routes';
import { registerStaffRoutes } from './modules/staff/staff.routes';
import { registerStockRoutes } from './modules/stock/stock.routes';
import type { ApiInstance } from './shared/api-instance';

/**
 * Every feature module, registered under /api/admin/v1 after the CSRF, session, rate-limit and RBAC
 * plugins (04 §B.2). One line per module (08 §2.2). Modules are plain functions called inside the
 * async API scope, so a route that breaks a rule (e.g. no permission) fails `buildApp` cleanly.
 */
export function registerRoutes(api: ApiInstance, c: Container): void {
  registerAuthRoutes(api, c.auth);
  registerOwnerRecoveryRoutes(api, c.ownerRecovery);
  registerEmployeesRoutes(api, c.employees);
  registerPayrollRoutes(api, c.payroll);
  registerExpensesRoutes(api, c.expenses);
  registerBudgetsRoutes(api, c.expenses);
  registerExpensePhotoRoutes(api, c.expenses);
  registerSettingsRoutes(api, c.settings);
  registerStaffRoutes(api, c.staff);
  registerActivityRoutes(api, c.activity);
  registerProductsRoutes(api, c.products);
  registerProductPhotoRoutes(api, c.products);
  registerPricesRoutes(api, c.prices);
  registerStockRoutes(api, c.stock);
  registerCustomersRoutes(api, c.customers);
  registerPosAdminRoutes(api, c.posAdmin);
  registerBillsRoutes(api, c.bills);
  registerDashboardRoutes(api, c.dashboard);
  registerDayCloseRoutes(api, c.dayClose);
  registerReportsRoutes(api, c.reports);
  registerEventsRoutes(api, c.events.hub, c.auth);
}
