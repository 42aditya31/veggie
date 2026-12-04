import { readdir } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { LATEST_MIGRATION } from '../src/migration-state';
import { isMigrationFile, MIGRATION_NAME_PATTERN, MIGRATIONS_DIR } from '../src/migrator';

describe('migration files', () => {
  it('all follow the 14 §7 naming rule', async () => {
    const files = (await readdir(MIGRATIONS_DIR)).filter(isMigrationFile);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(MIGRATION_NAME_PATTERN.test(file), file).toBe(true);
    }
  });

  it('the newest one is LATEST_MIGRATION (src/migration-state.ts)', async () => {
    const files = (await readdir(MIGRATIONS_DIR)).filter(isMigrationFile).sort();
    expect(LATEST_MIGRATION).toBe(files.at(-1)?.replace(/\.ts$/, ''));
  });

  it('accepts schema-scoped names and rejects others', () => {
    expect(MIGRATION_NAME_PATTERN.test('202612011030_sales_add_bill_delivery.ts')).toBe(true);
    expect(MIGRATION_NAME_PATTERN.test('202612011030_billing_add_x.ts')).toBe(false);
    expect(MIGRATION_NAME_PATTERN.test('20261201_sales_add_x.ts')).toBe(false);
    expect(MIGRATION_NAME_PATTERN.test('202612011030_sales_Add-X.ts')).toBe(false);
  });
});
