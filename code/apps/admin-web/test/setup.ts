import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';

import { resetAuthMock } from '@/mocks/handlers/auth';

import { matchMediaStub } from './match-media';
import { server } from './msw-server';

// jsdom has no matchMedia; tests choose reduced motion with setReducedMotion().
Object.defineProperty(window, 'matchMedia', { configurable: true, value: matchMediaStub });

// Integration tests chain several requests and renders; parallel workers can push one past
// findBy's 1 s default. A real failure still fails, just later.
configure({ asyncUtilTimeout: 3000 });

// Any request without a handler fails the test, so tests never hit a real network.
beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'error' });
  // The data router renders nothing until a route's lazy() module loads; in a cold worker that
  // first transform can outlast findBy's 1 s. Load the route modules once, up front.
  await Promise.all([
    import('@/app/PagePlaceholder'),
    import('@/features/auth/routes/LoginPage'),
    import('@/features/prices/routes/PricesPage'),
    import('@/features/products/routes/ProductsPage'),
    import('@/features/stock/routes/StockPage'),
    import('@/features/employees/routes/EmployeesPage'),
    import('@/features/expenses/routes/ExpensesPage'),
    import('@/features/settings/routes/SettingsPage'),
    import('@/features/staff/routes/StaffPage'),
    import('@/features/dashboard/routes/DashboardPage'),
  ]);
});
afterEach(() => {
  server.resetHandlers();
  resetAuthMock();
  cleanup();
});
afterAll(() => {
  server.close();
});
