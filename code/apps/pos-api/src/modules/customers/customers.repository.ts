import type { Database } from '@vp/database';
import { sql } from 'kysely';

export interface UpsertedCustomer {
  id: number;
  name: string;
  nameIsPlaceholder: boolean;
  created: boolean;
}

/**
 * The customer behind a sale (06 §C.7), writing only the columns POS may (14 §2.3). New: the typed
 * name or "Customer", tag Counter, 1 visit. Existing: one more visit; a placeholder name is
 * replaced by a typed one, a real name never is. Spend is never stored (OD-27). Last in the lock
 * order (14 §6).
 */
export async function upsertCustomer(
  db: Database,
  input: { mobile: string; name: string | undefined; now: Date },
): Promise<UpsertedCustomer> {
  const name = input.name ?? null;
  const result = await sql<{
    id: string;
    name: string;
    name_is_placeholder: boolean;
    created: boolean;
  }>`
    insert into customers.customers as c (mobile, name, name_is_placeholder, tags, visits, last_seen_at)
    values (${input.mobile}, coalesce(${name}::text, 'Customer'), ${name === null}, '{Counter}', 1, ${input.now})
    on conflict (mobile) do update
       set visits = c.visits + 1,
           last_seen_at = excluded.last_seen_at,
           name = case when c.name_is_placeholder and not excluded.name_is_placeholder
                       then excluded.name else c.name end,
           name_is_placeholder = c.name_is_placeholder and excluded.name_is_placeholder,
           updated_at = excluded.last_seen_at
    returning id, name, name_is_placeholder, (xmax = 0) as created`.execute(db);
  const row = result.rows[0];
  if (!row) throw new Error('customer upsert returned no row');
  return {
    id: Number(row.id),
    name: row.name,
    nameIsPlaceholder: row.name_is_placeholder,
    created: row.created,
  };
}

/** The name a bill shows: a real name, else "Walk-in" ([Confirmed] A10). */
export const billNameOf = (customer: UpsertedCustomer): string =>
  customer.nameIsPlaceholder ? 'Walk-in' : customer.name;
