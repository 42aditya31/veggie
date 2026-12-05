/**
 * Query keys (05 §B.6.2). Keys read by several features live here, so no feature imports another
 * feature's internals to invalidate them.
 */
export const metaKeys = { meta: ['meta'] as const };
export const deviceKeys = { config: ['device', 'config'] as const };
export const sessionKeys = {
  all: ['session'] as const,
  options: ['session', 'options'] as const,
  current: ['session', 'current'] as const,
  summary: ['session', 'summary'] as const,
};
export const catalogKeys = { all: ['catalog'] as const };
export const customerKeys = { all: ['customers'] as const };
export const billKeys = {
  all: ['bills'] as const,
  lists: ['bills', 'list'] as const,
  detail: (billNo: string) => ['bills', 'detail', billNo] as const,
};
