import { describe, expect, it } from 'vitest';

import {
  BillDetailResponse,
  BillsQuery,
  BillsResponse,
  getBill,
  listBills,
  ReprintResponse,
  reprintBill,
} from '../src';
import { billsFixtures } from '../src/fixtures';

describe('invoices (04 #31–#33)', () => {
  it('has example data that matches', () => {
    expect(() => BillsResponse.parse(billsFixtures.list)).not.toThrow();
    expect(() => BillsResponse.parse(billsFixtures.listWithEdits)).not.toThrow();
    expect(() => BillDetailResponse.parse(billsFixtures.detail)).not.toThrow();
    expect(() => ReprintResponse.parse(billsFixtures.reprintResponse)).not.toThrow();
  });

  it('takes one status or several, and dates in order', () => {
    expect(BillsQuery.parse({ status: 'edited' }).status).toEqual(['edited']);
    expect(BillsQuery.parse({ status: ['completed', 'voided'] }).status).toEqual([
      'completed',
      'voided',
    ]);
    expect(BillsQuery.safeParse({ status: 'online' }).success).toBe(false);
    expect(BillsQuery.safeParse({ from: '2026-12-02', to: '2026-12-01' }).success).toBe(false);
    expect(BillsQuery.parse({})).toMatchObject({ limit: 50, sort: '-createdAt' });
  });

  it('a bill drawer always has its edits', () => {
    const { edits: _edits, ...withoutEdits } = billsFixtures.detail.bill;
    expect(
      BillDetailResponse.safeParse({ ...billsFixtures.detail, bill: withoutEdits }).success,
    ).toBe(false);
  });

  it('uses the permissions of the matrix', () => {
    expect([listBills.auth, getBill.auth, reprintBill.auth]).toEqual([
      'invoices:view',
      'invoices:view',
      'invoices:reprint',
    ]);
  });
});
