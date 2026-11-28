import type { RouteObject } from 'react-router';

import { HomePlaceholder } from './HomePlaceholder';
import { NotFoundPage } from './NotFoundPage';
import { RouteErrorBoundary } from './RouteErrorBoundary';

/**
 * Route table (03 §B.5). Feature routes are added one line each, behind RequireAuth and inside
 * AppShell, when those land. The placeholder index route is removed by the first feature PR.
 */
export const routes: RouteObject[] = [
  {
    path: '/',
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, element: <HomePlaceholder /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
