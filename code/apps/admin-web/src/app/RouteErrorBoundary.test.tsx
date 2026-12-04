import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RouteErrorBoundary } from './RouteErrorBoundary';

const capture = vi.hoisted(() => vi.fn());
vi.mock('@sentry/react', () => ({ captureException: capture }));

afterEach(() => {
  vi.restoreAllMocks();
  capture.mockReset();
});

const renderFailing = (error: Error) => {
  const router = createMemoryRouter(
    [
      {
        path: '/stock',
        errorElement: <RouteErrorBoundary />,
        Component: () => {
          throw error;
        },
      },
    ],
    { initialEntries: ['/stock'] },
  );
  render(<RouterProvider router={router} />);
};

describe('RouteErrorBoundary (03 B.11)', () => {
  it('offers Reload and the Dashboard and reports with the route tag', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderFailing(new Error('x'));
    expect(await screen.findByText('Something went wrong on this page.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Dashboard' })).toHaveAttribute(
      'href',
      '/dashboard',
    );
    await waitFor(() => {
      expect(capture).toHaveBeenCalledWith(expect.any(Error), { tags: { route: '/stock' } });
    });
  });

  it.each([
    'Failed to fetch dynamically imported module: /assets/StockPage-1.js',
    'Importing a module script failed.',
    'error loading dynamically imported module: http://localhost:5173/assets/StockPage-1.js',
  ])('treats "%s" as a new deploy', async (message) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderFailing(new TypeError(message));
    expect(await screen.findByText('A new version is available.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong on this page.')).not.toBeInTheDocument();
    expect(capture).not.toHaveBeenCalled();
  });
});
