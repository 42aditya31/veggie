import type { Database } from '@vp/database';
import { sql } from 'kysely';

/** Customers and their udhaar ledger, as the payment endpoint needs them (14 §4.6). */
export function createCustomersRepository() {
  return {
    /** The customer's debt, locked for a change (14 §6). */
    lockById: (db: Database, customerId: number) =>
      db
        .selectFrom('customers.customers')
        .select(['id', 'udhaar_due_paise'])
        .where('id', '=', customerId)
        .forUpdate()
        .executeTakeFirst(),

    insertLedgerPayment: (
      db: Database,
      entry: {
        customerId: number;
        amountPaise: number;
        description: string;
        businessDate: string;
        actorId: number;
      },
    ) =>
      db
        .insertInto('customers.udhaar_ledger')
        .values({
          customer_id: entry.customerId,
          entry_type: 'payment',
          amount_paise: entry.amountPaise,
          description: entry.description,
          business_date: entry.businessDate,
          actor_type: 'admin_user',
          actor_id: entry.actorId,
        })
        .returning('id')
        .executeTakeFirstOrThrow(),

    async insertReceipt(
      db: Database,
      receipt: {
        code: string;
        customerId: number;
        amountPaise: number;
        businessDate: string;
        receivedByUserId: number;
        ledgerEntryId: number;
      },
    ): Promise<void> {
      await db
        .insertInto('finance.udhaar_receipts')
        .values({
          code: receipt.code,
          customer_id: receipt.customerId,
          amount_paise: receipt.amountPaise,
          mode: 'cash',
          business_date: receipt.businessDate,
          received_by_user_id: receipt.receivedByUserId,
          ledger_entry_id: receipt.ledgerEntryId,
        })
        .execute();
    },

    /** Lowers the debt and answers what is left (the CHECK keeps it at 0 or more). */
    async decrementDue(db: Database, customerId: number, amountPaise: number): Promise<number> {
      const row = await db
        .updateTable('customers.customers')
        .set({ udhaar_due_paise: sql`udhaar_due_paise - ${amountPaise}` })
        .where('id', '=', customerId)
        .returning('udhaar_due_paise')
        .executeTakeFirstOrThrow();
      return row.udhaar_due_paise;
    },
  };
}

export type CustomersRepository = ReturnType<typeof createCustomersRepository>;
