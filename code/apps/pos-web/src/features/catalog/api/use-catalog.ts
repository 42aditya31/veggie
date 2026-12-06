import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type CatalogResponse, getCatalog } from '@vp/pos-contracts';

import { request } from '@/shared/api/client';
import { catalogKeys } from '@/shared/api/query-keys';

import { buildCatalogIndex, type CatalogIndex } from '../lib/search';

let lastEtag: string | null = null;
let clockOffsetMs = 0;

/** `serverTime − Date.now()` at the last catalogue answer, for the price flash (05 §C.3.5). */
export const catalogClockOffset = (): number => clockOffsetMs;

export interface CatalogView {
  /** When the server answered: the clock the price flash is judged on (05 §C.3.5). */
  serverTime: string;
  categories: CatalogResponse['categories'];
  index: CatalogIndex;
}

/** One index per catalogue object; a 304 returns the same object, so this is reused. */
const views = new WeakMap<CatalogResponse, CatalogView>();
function toView(data: CatalogResponse): CatalogView {
  let view = views.get(data);
  if (view === undefined) {
    view = {
      serverTime: data.serverTime,
      categories: [...data.categories].sort((a, b) => a.sortOrder - b.sortOrder),
      index: buildCatalogIndex(data.products),
    };
    views.set(data, view);
  }
  return view;
}

/**
 * `GET /catalog` with ETag (05 §B.6.3): `If-None-Match` only while the data is cached; a 304
 * returns the cached object unchanged, so memoised tiles neither re-render nor flash. SSE keeps it
 * fresh (`staleTime: Infinity`).
 */
export function useCatalog() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: catalogKeys.all,
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const cached = qc.getQueryData<CatalogResponse>(catalogKeys.all);
      if (cached === undefined) lastEtag = null;
      let etag: string | null = null;
      const body = await request(getCatalog, {
        signal,
        ...(cached !== undefined && lastEtag !== null ? { ifNoneMatch: lastEtag } : {}),
        onResponse: (res) => {
          etag = res.headers.get('ETag');
        },
      });
      if (body === undefined) {
        if (cached !== undefined) return cached;
        // A 304 without a cached copy cannot happen (no If-None-Match was sent); refetch plainly.
        lastEtag = null;
        return request(getCatalog, { signal }).then(
          (b) => b ?? Promise.reject(new Error('empty catalogue')),
        );
      }
      lastEtag = etag;
      clockOffsetMs = Date.parse(body.serverTime) - Date.now();
      return body;
    },
    select: toView,
  });
}
