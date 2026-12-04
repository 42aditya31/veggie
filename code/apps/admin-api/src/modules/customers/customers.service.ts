import type { ReceiveUdhaarResponse } from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { businessDate, fyCode } from '@vp/domain';

import { UDHAAR_RECEIPT_PAD } from '@/config/constants';
import { activityText } from '@/shared/activity-text';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { notFound, udhaarAmountInvalid } from '@/shared/errors';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { NumberSeriesRepository } from '@/shared/repositories/number-series.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';

import type { CustomersRepository } from './customers.repository';

/** Customers (04 §C.6). So far udhaar (credit) payments, #30. */
export function createCustomersService(d: {
  db: Database;
  repo: CustomersRepository;
  series: NumberSeriesRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
}) {
  return {
    /**
     * #30: the customer pays part of their debt. The receipt number is taken first (14 §6 lock
     * order), then the customer is locked. Paying more than the debt takes just the debt.
     */
    receiveUdhaarPayment(
      actor: AdminActor,
      customerId: number,
      requestedPaise: number,
    ): Promise<ReceiveUdhaarResponse> {
      const today = businessDate(d.clock.now());
      const year = fyCode(today);
      return inTransaction(d.db, async (trx): Promise<ReceiveUdhaarResponse> => {
        await d.series.ensure(trx, 'VP-P', year, UDHAAR_RECEIPT_PAD);
        const code = await d.series.allocate(trx, 'VP-P', year);
        const customer = await d.repo.lockById(trx, customerId);
        if (!customer) throw notFound();
        const amountPaise = Math.min(requestedPaise, customer.udhaar_due_paise);
        if (amountPaise <= 0) throw udhaarAmountInvalid();
        const ledger = await d.repo.insertLedgerPayment(trx, {
          customerId,
          amountPaise: -amountPaise,
          description: `Payment received ${code}`,
          businessDate: today,
          actorId: actor.userId,
        });
        await d.repo.insertReceipt(trx, {
          code,
          customerId,
          amountPaise,
          businessDate: today,
          receivedByUserId: actor.userId,
          ledgerEntryId: ledger.id,
        });
        const udhaarDuePaise = await d.repo.decrementDue(trx, customerId, amountPaise);
        const entity = { entityType: 'customer', entityId: String(customerId) };
        await d.outbox.insert(trx, {
          type: 'customer.updated',
          ...entity,
          actorId: actor.userId,
          payload: { customerId, change: 'udhaar_payment', receiptCode: code },
          activity: { type: 'sale', text: activityText.udhaarReceived(amountPaise) },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'customer.udhaar_payment',
          ...entity,
          before: { udhaarDuePaise: customer.udhaar_due_paise },
          after: { udhaarDuePaise, receiptCode: code, amountPaise },
          requestId: actor.requestId,
        });
        return {
          receipt: { code, amountPaise, businessDate: today, mode: 'cash' },
          customer: { id: customerId, udhaarDuePaise },
        };
      });
    },
  };
}

export type CustomersService = ReturnType<typeof createCustomersService>;
