/**
 * Resource versions (04 §C.0.1): a mutable resource's `version` is its `updated_at` in epoch ms,
 * sent as `ETag: "<version>"` and returned in `If-Match` (plugins/if-match.ts).
 */
export const versionOf = (updatedAt: Date): number => updatedAt.getTime();

export const etagOf = (version: number): string => `"${String(version)}"`;
