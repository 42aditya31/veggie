// Integration test: the 14 §2.3 grant matrix for the six Admin-owned schemas (ADR-001), plus the
// row-level security policies of 14 §5.3. Needs PostgreSQL with roles provisioned (README).
// The `sales` schema belongs to the POS Backend and is covered by its own migrations' tests.
import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMigrator } from '../src/migrator';

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('MIGRATION_DATABASE_URL is required for integration tests');

const db = new Kysely<unknown>({
  dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 1 }) }),
});

beforeAll(async () => {
  const { error } = await createMigrator(db).migrateToLatest();
  if (error) throw error instanceof Error ? error : new Error(JSON.stringify(error));
});

afterAll(async () => {
  await db.destroy();
});

type Privilege = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';
const PRIVILEGES: readonly Privilege[] = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];
const S = 'SELECT';
const I = 'INSERT';
const U = 'UPDATE';
const D = 'DELETE';

interface Expected {
  admin: readonly Privilege[];
  pos: readonly Privilege[];
  /** Column-level UPDATE for vp_pos_app, written "U(cols)" in 14 §2.3. */
  posUpdateColumns?: readonly string[];
  /** vp_readonly: SELECT on everything except the session tables (14 §2.2). */
  readonly: boolean;
}

const adminCrud = { admin: [S, I, U], pos: [], readonly: true } as const;

/** 14 §2.3, Admin-owned rows. Every table and view in these schemas must be listed. */
const MATRIX: Record<string, Expected> = {
  'platform.store_settings': { admin: [S, U], pos: [S], readonly: true },
  'platform.number_series': {
    admin: [S, I, U],
    pos: [S, I],
    posUpdateColumns: ['next_value'],
    readonly: true,
  },
  'platform.app_events': { admin: [S, I, D], pos: [S, I], readonly: true },
  'platform.admin_users': adminCrud,
  'platform.admin_sessions': { admin: [S, I, U, D], pos: [], readonly: false },
  'platform.audit_log': { admin: [S, I], pos: [I], readonly: true },
  'platform.files': { admin: [S, I, U, D], pos: [], readonly: true },
  'platform.idempotency_keys': { admin: [S, I, U, D], pos: [], readonly: true },
  'platform.applied_migrations': { admin: [S], pos: [], readonly: true },

  'catalog.categories': { admin: [S, I, U], pos: [S], readonly: true },
  'catalog.products': { admin: [S, I, U], pos: [S], readonly: true },
  'catalog.price_history': { admin: [S, I, U], pos: [S], readonly: true },
  'catalog.product_photos': { admin: [S, I, D], pos: [], readonly: true },

  'inventory.stock_levels': {
    admin: [S, I, U],
    pos: [S],
    posUpdateColumns: ['on_hand_milli', 'mismatch', 'mismatch_since', 'updated_at'],
    readonly: true,
  },
  'inventory.stock_movements': { admin: [S, I], pos: [S, I], readonly: true },
  'inventory.wastage_entries': { admin: [S, I], pos: [], readonly: true },
  'inventory.stock_counts': { admin: [S, I], pos: [], readonly: true },

  'staff.employees': adminCrud,
  'staff.staff_payments': adminCrud,
  'staff.advances': adminCrud,
  'staff.pay_periods': adminCrud,
  'staff.cashiers': { admin: [S, I, U], pos: [S], readonly: true },
  'staff.terminals': { admin: [S, I, U], pos: [S], readonly: true },
  'staff.terminal_pairing_codes': {
    admin: [S, I, U],
    pos: [S],
    posUpdateColumns: ['consumed_at', 'consumed_by_device_id'],
    readonly: true,
  },
  'staff.employee_balances': { admin: [S], pos: [], readonly: true },

  'finance.expense_categories': adminCrud,
  'finance.expense_budgets': adminCrud,
  'finance.expenses': adminCrud,
  'finance.day_closes': adminCrud,
  'finance.udhaar_receipts': adminCrud,
  'finance.expense_book': { admin: [S], pos: [], readonly: true },

  'customers.customers': {
    admin: [S, I, U],
    pos: [S, I],
    posUpdateColumns: ['name', 'name_is_placeholder', 'visits', 'last_seen_at', 'updated_at'],
    readonly: true,
  },
  'customers.udhaar_ledger': { admin: [S, I], pos: [S], readonly: true },
};

const ADMIN_SCHEMAS = ['platform', 'catalog', 'inventory', 'staff', 'finance', 'customers'];

const tablePrivilege = async (role: string, table: string, privilege: Privilege) => {
  const { rows } = await sql<{ ok: boolean }>`
    select has_table_privilege(${role}, ${table}, ${privilege}) as ok`.execute(db);
  return rows[0]?.ok === true;
};

const columnPrivilege = async (role: string, table: string, column: string) => {
  const { rows } = await sql<{ ok: boolean }>`
    select has_column_privilege(${role}, ${table}, ${column}, 'UPDATE') as ok`.execute(db);
  return rows[0]?.ok === true;
};

const columnsOf = async (table: string): Promise<string[]> => {
  const [schema, name] = table.split('.');
  const { rows } = await sql<{ column_name: string }>`
    select column_name from information_schema.columns
    where table_schema = ${schema} and table_name = ${name}`.execute(db);
  return rows.map((r) => r.column_name);
};

describe('14 §2.3 grant matrix (Admin-owned schemas)', () => {
  it('lists every table and view of the Admin-owned schemas', async () => {
    const { rows } = await sql<{ name: string }>`
      select table_schema || '.' || table_name as name from information_schema.tables
      where table_schema = any(${ADMIN_SCHEMAS})`.execute(db);
    expect(rows.map((r) => r.name).sort()).toEqual(Object.keys(MATRIX).sort());
  });

  for (const [table, expected] of Object.entries(MATRIX)) {
    it(`${table}: table privileges`, async () => {
      for (const privilege of PRIVILEGES) {
        expect(await tablePrivilege('vp_admin_app', table, privilege), `admin ${privilege}`).toBe(
          expected.admin.includes(privilege),
        );
        expect(await tablePrivilege('vp_pos_app', table, privilege), `pos ${privilege}`).toBe(
          expected.pos.includes(privilege),
        );
        expect(await tablePrivilege('vp_readonly', table, privilege), `readonly ${privilege}`).toBe(
          privilege === 'SELECT' && expected.readonly,
        );
      }
    });

    const posColumns = expected.posUpdateColumns;
    if (posColumns) {
      it(`${table}: vp_pos_app may update only ${posColumns.join(', ')}`, async () => {
        const columns = await columnsOf(table);
        expect(columns).toEqual(expect.arrayContaining([...posColumns]));
        for (const column of columns) {
          expect(await columnPrivilege('vp_pos_app', table, column), column).toBe(
            posColumns.includes(column),
          );
        }
      });
    }
  }
});

interface PolicyRow {
  policyname: string;
  cmd: string;
  roles: string[];
  qual: string | null;
  with_check: string | null;
}

const policiesOf = async (schema: string, table: string): Promise<PolicyRow[]> => {
  const { rows } = await sql<PolicyRow>`
    select policyname, cmd, roles::text[] as roles, qual, with_check from pg_policies
    where schemaname = ${schema} and tablename = ${table} order by policyname`.execute(db);
  return rows;
};

const rlsEnabled = async (table: string) => {
  const { rows } = await sql<{ enabled: boolean }>`
    select relrowsecurity as enabled from pg_class where oid = ${table}::regclass`.execute(db);
  return rows[0]?.enabled === true;
};

describe('14 §5.3 row-level security', () => {
  it('inventory.stock_movements: POS inserts only sale and bill_edit movements', async () => {
    expect(await rlsEnabled('inventory.stock_movements')).toBe(true);
    const policies = await policiesOf('inventory', 'stock_movements');
    expect(policies.map((p) => [p.policyname, p.cmd, p.roles])).toEqual([
      ['admin_all', 'ALL', ['vp_admin_app']],
      ['pos_insert_sale_types', 'INSERT', ['vp_pos_app']],
      ['pos_select', 'SELECT', ['vp_pos_app']],
      ['readonly_select', 'SELECT', ['vp_readonly']],
    ]);
    const posInsert = policies.find((p) => p.policyname === 'pos_insert_sale_types');
    expect(posInsert?.with_check).toContain('sale');
    expect(posInsert?.with_check).toContain('bill_edit');
    expect(posInsert?.with_check).not.toContain('receive');
  });

  it('platform.number_series: each app writes only its own series', async () => {
    expect(await rlsEnabled('platform.number_series')).toBe(true);
    const policies = await policiesOf('platform', 'number_series');
    expect(policies.map((p) => [p.policyname, p.cmd, p.roles])).toEqual([
      ['admin_own_series', 'ALL', ['vp_admin_app']],
      ['pos_own_series', 'ALL', ['vp_pos_app']],
      ['readonly_select', 'SELECT', ['vp_readonly']],
    ]);
    const pos = policies.find((p) => p.policyname === 'pos_own_series');
    expect(pos?.qual).toContain(`'pos'`);
    expect(pos?.with_check).toContain(`'pos'`);
    const admin = policies.find((p) => p.policyname === 'admin_own_series');
    expect(admin?.qual).toBe('true');
    expect(admin?.with_check).toContain(`'admin'`);
  });
});
