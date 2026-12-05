import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { catalogFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { catalogClockOffset, useCatalog } from './use-catalog';

describe('useCatalog (05 §B.6.3 ETag)', () => {
  it('sends If-None-Match on refetch and keeps the same objects on 304', async () => {
    const seen: (string | null)[] = [];
    server.use(
      http.get('/api/pos/v1/catalog', ({ request }) => {
        const tag = request.headers.get('If-None-Match');
        seen.push(tag);
        if (tag === '"v1"') return new HttpResponse(null, { status: 304 });
        return HttpResponse.json(catalogFixtures.catalog, { headers: { ETag: '"v1"' } });
      }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useCatalog(), { wrapper });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    const first = result.current.data;
    expect(first?.index.all.map((p) => p.id)).toEqual([1, 12]);
    await result.current.refetch();
    expect(seen).toEqual([null, '"v1"']);
    expect(result.current.data?.index.all[0]).toBe(first?.index.all[0]);
    // Offset = server time − local time: the fixture's serverTime is in the past.
    expect(catalogClockOffset()).toBeLessThan(0);
  });
});
