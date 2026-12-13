import type { ComponentType } from 'react';
import { Navigate, type RouteObject } from 'react-router';

import { AppShell, navItems } from '@/features/shell';
import { SseProvider } from '@/shared/api';

import { NotFoundPage } from './NotFoundPage';
import { RequireAuth } from './RequireAuth';
import { RouteErrorBoundary } from './RouteErrorBoundary';
import { SessionWatcher } from './SessionWatcher';

const asRoute = (module: { default: ComponentType }) => ({ Component: module.default });
const placeholder = () => import('./PagePlaceholder').then(asRoute);

/** Pages whose feature has landed; every other nav item keeps the placeholder. */
const PAGES: Partial<Record<string, () => Promise<{ Component: ComponentType }>>> = {
  '/dashboard': () => import('@/features/dashboard/routes/DashboardPage').then(asRoute),
  '/prices': () => import('@/features/prices/routes/PricesPage').then(asRoute),
  '/products': () => import('@/features/products/routes/ProductsPage').then(asRoute),
  '/stock': () => import('@/features/stock/routes/StockPage').then(asRoute),
  '/employees': () => import('@/features/employees/routes/EmployeesPage').then(asRoute),
  '/expenses': () => import('@/features/expenses/routes/ExpensesPage').then(asRoute),
  '/settings': () => import('@/features/settings/routes/SettingsPage').then(asRoute),
  '/staff': () => import('@/features/staff/routes/StaffPage').then(asRoute),
  '/terminals': () => import('@/features/terminals/routes/TerminalsPage').then(asRoute),
  '/invoices': () => import('@/features/invoices/routes/InvoicesPage').then(asRoute),
  '/payments': () => import('@/features/payments/routes/PaymentsPage').then(asRoute),
  '/customers': () => import('@/features/customers/routes/CustomersPage').then(asRoute),
  '/reports': () => import('@/features/reports/routes/ReportsHub').then(asRoute),
};

/** Report sub-pages share the "Reports" title (03 B.5, 8a–8c). */
const REPORT_PAGES: [string, () => Promise<{ Component: ComponentType }>][] = [
  ['reports/daily-sales', () => import('@/features/reports/routes/DailySalesPage').then(asRoute)],
  [
    'reports/payment-modes',
    () => import('@/features/reports/routes/PaymentModesPage').then(asRoute),
  ],
  ['reports/wastage', () => import('@/features/reports/routes/WastagePage').then(asRoute)],
];

/**
 * Route table (03 B.5). Each page is a lazy placeholder until its feature lands; a feature PR
 * replaces its one `lazy` line with `import('@/features/<f>/routes/<Page>')`.
 */
export const routes: RouteObject[] = [
  {
    element: <SessionWatcher />,
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        path: '/login',
        errorElement: <RouteErrorBoundary />,
        lazy: () => import('@/features/auth/routes/LoginPage').then(asRoute),
      },
      {
        path: '/reset-pin',
        errorElement: <RouteErrorBoundary />,
        lazy: () => import('@/features/auth/routes/ResetPinPage').then(asRoute),
      },
      {
        path: '/',
        element: (
          <RequireAuth>
            <SseProvider>
              <AppShell />
            </SseProvider>
          </RequireAuth>
        ),
        errorElement: <RouteErrorBoundary />,
        children: [
          { index: true, element: <Navigate to="/dashboard" replace /> },
          ...navItems.map((item) => ({
            path: item.path.slice(1),
            handle: { title: item.label },
            errorElement: <RouteErrorBoundary />,
            lazy: PAGES[item.path] ?? placeholder,
          })),
          ...REPORT_PAGES.map(([path, lazy]) => ({
            path,
            handle: { title: 'Reports' },
            errorElement: <RouteErrorBoundary />,
            lazy,
          })),
          { path: '*', handle: { title: 'Page not found' }, element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
