import type { Container } from './container';
import { registerActivityRoutes } from './modules/activity/activity.routes';
import { registerAuthRoutes } from './modules/auth/auth.routes';
import { registerEmployeesRoutes } from './modules/employees/employees.routes';
import { registerEventsRoutes } from './modules/events/events.routes';
import { registerBudgetsRoutes } from './modules/expenses/budgets.routes';
import { registerExpensePhotoRoutes } from './modules/expenses/expense-photos.routes';
import { registerExpensesRoutes } from './modules/expenses/expenses.routes';
import { registerPayrollRoutes } from './modules/payroll/payroll.routes';
import { registerSettingsRoutes } from './modules/settings/settings.routes';
import { registerStaffRoutes } from './modules/staff/staff.routes';
import type { ApiInstance } from './shared/api-instance';

/**
 * Every feature module, registered under /api/admin/v1 after the CSRF, session, rate-limit and RBAC
 * plugins (04 §B.2). One line per module (08 §2.2). Modules are plain functions called inside the
 * async API scope, so a route that breaks a rule (e.g. no permission) fails `buildApp` cleanly.
 */
export function registerRoutes(api: ApiInstance, c: Container): void {
  registerAuthRoutes(api, c.auth);
  registerEmployeesRoutes(api, c.employees);
  registerPayrollRoutes(api, c.payroll);
  registerExpensesRoutes(api, c.expenses);
  registerBudgetsRoutes(api, c.expenses);
  registerExpensePhotoRoutes(api, c.expenses);
  registerSettingsRoutes(api, c.settings);
  registerStaffRoutes(api, c.staff);
  registerActivityRoutes(api, c.activity);
  registerEventsRoutes(api, c.events.hub, c.auth);
}
