import type { Container } from './container';
import { registerAuthRoutes } from './modules/auth/auth.routes';
import { registerSettingsRoutes } from './modules/settings/settings.routes';
import type { ApiInstance } from './shared/api-instance';

/**
 * Every feature module, registered under /api/admin/v1 after the CSRF, session, rate-limit and RBAC
 * plugins (04 §B.2). One line per module (08 §2.2). Modules are plain functions called inside the
 * async API scope, so a route that breaks a rule (e.g. no permission) fails `buildApp` cleanly.
 */
export function registerRoutes(api: ApiInstance, c: Container): void {
  registerAuthRoutes(api, c.auth);
  registerSettingsRoutes(api, c.settings);
}
