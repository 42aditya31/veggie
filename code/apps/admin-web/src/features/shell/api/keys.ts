/** Activity feed keys (03 B.8.2): `['activity', {types, limit}]`; every SSE event invalidates `['activity']`. */
export interface ActivityFilter {
  /** Comma list such as `sale,edit,pos`; omitted = every type. */
  types?: string;
  limit: number;
}

export const activityKeys = {
  all: ['activity'] as const,
  list: (filter: ActivityFilter) => [...activityKeys.all, filter] as const,
};
