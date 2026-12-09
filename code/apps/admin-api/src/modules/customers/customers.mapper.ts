import {
  BillStatus,
  type CustomerRow,
  type CustomerTag,
  SettlementMode,
} from '@vp/admin-contracts';

import type { CustomersRepository } from './customers.repository';

type RowRecord = Awaited<ReturnType<CustomersRepository['page']>>[number];

/** The labels `customers.customers.tags` keeps (its CHECK constraint), as the API's tags. */
const TAGS: Readonly<Record<string, CustomerTag>> = {
  Counter: 'counter',
  Udhaar: 'udhaar',
  Weekly: 'weekly',
  Online: 'online',
};

export function toCustomerRow(row: RowRecord): CustomerRow {
  return {
    id: row.id,
    name: row.name,
    mobile: row.mobile,
    pincode: row.pincode,
    tags: row.tags.flatMap((tag) => {
      const known = TAGS[tag];
      return known === undefined ? [] : [known];
    }),
    visits: row.visits,
    lifetimeSpendPaise: row.spend_paise,
    lastSeenAt: row.last_seen_at.toISOString(),
    udhaarDuePaise: row.udhaar_due_paise,
    udhaarLimitPaise: row.udhaar_limit_paise,
  };
}

const ENTRY_TYPES = ['opening_balance', 'credit_bill', 'bill_edit', 'payment'] as const;
type EntryType = (typeof ENTRY_TYPES)[number];

export function entryType(value: string): EntryType {
  const found = ENTRY_TYPES.find((type) => type === value);
  if (found === undefined) throw new Error(`unknown udhaar ledger entry type ${value}`);
  return found;
}

/** Cash, UPI, credit: always in this order. */
export const modesOf = (modes: readonly string[]): SettlementMode[] =>
  SettlementMode.options.filter((mode) => modes.includes(mode));

export const billStatus = (status: string): BillStatus => BillStatus.parse(status);
