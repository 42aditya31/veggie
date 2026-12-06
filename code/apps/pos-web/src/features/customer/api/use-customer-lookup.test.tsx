import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { customersFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { useCustomerLookup } from './use-customer-lookup';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

describe('useCustomerLookup (05 §C.5.3)', () => {
  it('waits for 4 digits, then asks with the typed digits', async () => {
    const asked: string[] = [];
    server.use(
      http.get('/api/pos/v1/customers/lookup', ({ request }) => {
        asked.push(new URL(request.url).searchParams.get('digits') ?? '');
        return HttpResponse.json(customersFixtures.lookup);
      }),
    );
    const { result, rerender } = renderHook(({ d }: { d: string }) => useCustomerLookup(d), {
      wrapper,
      initialProps: { d: '983' },
    });
    await new Promise((r) => setTimeout(r, 200));
    expect(asked).toEqual([]);
    rerender({ d: '9833' });
    await waitFor(() => {
      expect(result.current.data?.items[0]?.name).toBe('Asha Patil');
    });
    expect(asked).toEqual(['9833']);
  });
});
