import { catalogFixtures, customersFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';

/** Catalogue #9 (with ETag) and customer lookup #10 from the contract fixtures (13 §9). */
export const catalogHandlers = [
  http.get('/api/pos/v1/catalog', ({ request }) =>
    request.headers.get('If-None-Match') === '"mock-1"'
      ? new HttpResponse(null, { status: 304 })
      : HttpResponse.json(catalogFixtures.catalog, { headers: { ETag: '"mock-1"' } }),
  ),
  http.get('/api/pos/v1/customers/lookup', ({ request }) => {
    const digits = new URL(request.url).searchParams.get('digits') ?? '';
    const items = customersFixtures.lookup.items.filter((m) => m.mobile.startsWith(digits));
    return HttpResponse.json({ items: items.map((m) => ({ ...m, exact: m.mobile === digits })) });
  }),
];
