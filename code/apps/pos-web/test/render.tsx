import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { type Mock, vi } from 'vitest';

import { RuntimeContext, useGlobalKeys } from '@/features/shell';

type Fn = Mock<() => void>;

export interface TestRuntime {
  connectivity: { reportFailure: Fn; tryNow: Fn; stop: Fn };
  startLive: Fn;
}

export function testRuntime(): TestRuntime {
  return {
    connectivity: { reportFailure: vi.fn(), tryNow: vi.fn(), stop: vi.fn() },
    startLive: vi.fn(),
  };
}

function Keys({ children }: { children: ReactNode }) {
  useGlobalKeys();
  return children;
}

/** Renders inside a fresh query client (no retries), a fake runtime and the global key handler. */
export function renderPos(ui: ReactElement, runtime: TestRuntime = testRuntime()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const result = render(
    <QueryClientProvider client={client}>
      <RuntimeContext value={runtime}>
        <Keys>{ui}</Keys>
      </RuntimeContext>
    </QueryClientProvider>,
  );
  return { ...result, client, runtime };
}
