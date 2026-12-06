import * as Sentry from '@sentry/react';
import type { QueryClient } from '@tanstack/react-query';
import {
  type BillDetail,
  createSale,
  type CreateSaleRequest,
  type DeviceConfigResponse,
  getSaleByTxn,
  type SalePayment,
  type SaleResponse,
  type SessionSummaryResponse,
} from '@vp/pos-contracts';
import { z } from 'zod';

import { selectTotals, useCartStore } from '@/features/cart';
import { playSound, useUiStore } from '@/features/shell';
import { useSessionStore } from '@/features/sign-in';
import { paperOf, printReceipt, toReceiptModel } from '@/hardware/printer';
import { GENERIC_MESSAGE, isApiError, isNoAnswer } from '@/shared/api/api-error';
import { request } from '@/shared/api/client';
import { ensureDeviceConfig } from '@/shared/api/queries';
import { billKeys, catalogKeys, sessionKeys } from '@/shared/api/query-keys';
import { isRetryableCommand } from '@/shared/api/retry';

import { cartFingerprint } from '../lib/cart-fingerprint';
import { cashOutcome, splitAmounts } from '../lib/cash';
import { buildSaleRequest } from '../lib/sale-request';
import { usePaymentStore } from '../stores/payment-store';

export interface SaleDeps {
  qc: QueryClient;
  connectivity: { reportFailure: () => void };
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const ProductDetails = z.object({ productId: z.number() });
const FieldErrors = z.object({ fieldErrors: z.record(z.string(), z.string()) });

/** Prints a server bill at the counter's paper width; the result drives the sale complete row. */
async function printSale(qc: QueryClient, bill: BillDetail): Promise<void> {
  const ui = useUiStore.getState;
  let device: DeviceConfigResponse;
  try {
    device = await ensureDeviceConfig(qc);
  } catch {
    ui().setPrintStatus('failed');
    return;
  }
  void printReceipt({
    model: toReceiptModel(bill, device, { duplicate: false }),
    paper: paperOf(device),
    purpose: 'sale',
  }).then((r) => {
    ui().setPrintStatus(r.ok ? 'printed' : 'failed');
  });
}

/**
 * A committed sale, from `POST /sales` or `GET /sales/{txn}` (05 §B.6.4): cache the bill, move the
 * next-bill preview, refresh lists, summary and stock, show the server's numbers, print from them.
 */
export function onSaleCommitted(
  qc: QueryClient,
  bill: BillDetail,
  nextBillNoPreview?: string,
): void {
  qc.setQueryData(billKeys.detail(bill.billNo), bill);
  if (nextBillNoPreview !== undefined) {
    qc.setQueryData<SessionSummaryResponse>(sessionKeys.summary, (s) =>
      s === undefined ? s : { ...s, nextBillNoPreview },
    );
  }
  void qc.invalidateQueries({ queryKey: billKeys.lists });
  void qc.invalidateQueries({ queryKey: sessionKeys.summary });
  void qc.invalidateQueries({ queryKey: catalogKeys.all });
  usePaymentStore.getState().succeeded();
  useUiStore.getState().showSaleComplete(bill.billNo, bill.payments.changePaise ?? 0);
  playSound('chime');
  void printSale(qc, bill);
}

/**
 * Before a payment panel opens, a sale whose answer was lost is looked up (PF-OQ-10): it either
 * committed (show it) or not (a new `txn`). No answer → the blocking state; the cashier retries.
 */
export async function resolveUnresolvedSale(
  deps: SaleDeps,
): Promise<'committed' | 'not-found' | 'blocked'> {
  const pay = usePaymentStore.getState();
  if (pay.unresolved === null) return 'not-found';
  try {
    const bill = await request(getSaleByTxn, { params: { txn: pay.unresolved.txn } });
    onSaleCommitted(deps.qc, bill);
    return 'committed';
  } catch (error) {
    if (isApiError(error) && error.code === 'NOT_FOUND') {
      usePaymentStore.getState().clearUnresolved();
      return 'not-found';
    }
    useUiStore.getState().closePanel();
    if (isNoAnswer(error)) deps.connectivity.reportFailure();
    else useUiStore.getState().toast(isApiError(error) ? error.message : GENERIC_MESSAGE);
    return 'blocked';
  }
}

/** The payment panel opens: resolve a lost sale first, then a `txn` for this cart (05 §C.6.1). */
export async function startPayment(deps: SaleDeps): Promise<void> {
  if ((await resolveUnresolvedSale(deps)) !== 'not-found') return;
  const { lines, customer } = useCartStore.getState();
  const terminalCode = useSessionStore.getState().terminalCode;
  if (customer === null || terminalCode === null) return;
  usePaymentStore.getState().open(terminalCode, cartFingerprint(customer.mobile, lines, 'sale'));
}

function currentPayment(totalPaise: number): SalePayment | null {
  const p = usePaymentStore.getState();
  if (p.mode === 'upi') return { mode: 'upi' };
  if (p.mode === 'split')
    return { mode: 'split', cashPaise: splitAmounts(p.splitCashRupees, totalPaise).cashPaise };
  const cash = cashOutcome(p.tenderedRupees, totalPaise);
  return cash.short ? null : { mode: 'cash', cashTenderedPaise: cash.tenderedPaise };
}

/** Three attempts with the **same** `txn` (0, 1 s, 2 s): a repeat answers the original bill. */
async function submit(body: CreateSaleRequest): Promise<SaleResponse> {
  const delays = [0, 1_000, 2_000] as const;
  for (const [i, delay] of delays.entries()) {
    if (delay > 0) await sleep(delay);
    usePaymentStore.getState().submitting((i + 1) as 1 | 2 | 3);
    try {
      return await request(createSale, { body, timeoutMs: 15_000 });
    } catch (error) {
      if (!isRetryableCommand(error) || i === delays.length - 1) throw error;
    }
  }
  throw new Error('unreachable');
}

/** "Complete" / Enter on the payment panel (05 §C.6.7). */
export async function completeSale(deps: SaleDeps): Promise<void> {
  const pay = usePaymentStore.getState();
  const cart = useCartStore.getState();
  if (pay.submission.status === 'submitting' || pay.txn === null || cart.customer === null) return;
  const totalPaise = selectTotals(cart).totalPaise;
  const payment = currentPayment(totalPaise);
  if (payment === null) {
    // Enter while short: a bop and nothing else ([Confirmed] L356).
    playSound('bop');
    return;
  }
  const body = buildSaleRequest({
    txn: pay.txn,
    lines: cart.lines,
    customer: cart.customer,
    payment,
    totalPaise,
  });
  try {
    const res = await submit(body);
    const { replayed: _replayed, nextBillNoPreview, ...bill } = res;
    onSaleCommitted(deps.qc, bill, nextBillNoPreview);
  } catch (error) {
    handleFailure(deps, error);
  }
}

function handleFailure(deps: SaleDeps, error: unknown): void {
  const ui = useUiStore.getState();
  const payment = usePaymentStore.getState();
  if (!isApiError(error)) {
    payment.failed(GENERIC_MESSAGE, 'definitive');
    return;
  }
  switch (error.code) {
    case 'PRICE_CHANGED':
    case 'PRODUCT_UNAVAILABLE': {
      // Definitive: nothing was committed, so the txn goes (05 §C.6.7).
      payment.reset();
      ui.closePanel();
      void deps.qc.invalidateQueries({ queryKey: catalogKeys.all });
      const details = ProductDetails.safeParse(error.details);
      const line = details.success
        ? useCartStore.getState().lines.find((l) => l.productId === details.data.productId)
        : undefined;
      if (line !== undefined) useCartStore.getState().select(line.key);
      playSound('bop');
      ui.toast(error.message);
      return;
    }
    case 'BILL_TOTAL_ZERO':
      payment.reset();
      ui.closePanel();
      ui.toast(error.message);
      return;
    case 'PAYMENT_MISMATCH':
      payment.failed(error.message, 'definitive');
      Sentry.captureMessage('PAYMENT_MISMATCH', {
        level: 'error',
        tags: { request_id: error.requestId ?? 'none' },
      });
      return;
    case 'VALIDATION_FAILED': {
      const fields = FieldErrors.safeParse(error.details);
      const mobile = fields.success ? fields.data.fieldErrors['customer.mobile'] : undefined;
      payment.failed(error.message, 'definitive');
      if (mobile !== undefined) {
        const customer = useCartStore.getState().customer;
        ui.openCustomer(
          'bill',
          customer === null ? undefined : { digits: customer.mobile, name: customer.name ?? '' },
        );
        ui.patchModal({ error: mobile });
      } else {
        ui.toast(error.message);
        Sentry.captureMessage('Sale VALIDATION_FAILED', {
          level: 'error',
          tags: { request_id: error.requestId ?? 'none' },
        });
      }
      return;
    }
    case 'SESSION_ENDED':
    case 'UNAUTHENTICATED':
    case 'DEVICE_NOT_PAIRED':
      // The auth router has signed the counter out; the cart stays in memory (05 §C.13).
      payment.reset();
      return;
    case 'IDEMPOTENCY_KEY_REUSED':
      payment.failed(error.message, 'definitive');
      ui.toast(error.message);
      Sentry.captureMessage('IDEMPOTENCY_KEY_REUSED', { level: 'error' });
      return;
    default: {
      // 503 / 5xx / no answer after the retries: keep the panel and the txn (05 §B.7.5).
      const unknown = isNoAnswer(error);
      payment.failed(GENERIC_MESSAGE, unknown ? 'unknown' : 'definitive');
      if (unknown) deps.connectivity.reportFailure();
    }
  }
}
