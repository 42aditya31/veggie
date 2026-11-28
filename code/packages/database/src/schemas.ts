/**
 * PostgreSQL schemas and their owning team (14 §2.1). The `<schema>` segment of a migration file
 * name must be one of these. It drives CODEOWNERS review routing.
 */
export const SCHEMA_OWNERS = {
  platform: 'admin-api',
  catalog: 'admin-api',
  inventory: 'admin-api',
  staff: 'admin-api',
  finance: 'admin-api',
  customers: 'admin-api',
  sales: 'pos-api',
} as const;

export type SchemaName = keyof typeof SCHEMA_OWNERS;

export const SCHEMA_NAMES = Object.keys(SCHEMA_OWNERS) as SchemaName[];
