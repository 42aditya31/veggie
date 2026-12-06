import { QueryClient } from '@tanstack/react-query';
import { deviceFixtures, salesFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resetCartStore, useCartStore } from '@/features/cart';
import { resetUiStore, useUiStore } from '@/features/shell';
import { resetSessionStore, useSessionStore } from '@/features/sign-in';
import { billKeys, deviceKeys, sessionKeys } from '@/shared/api/query-keys';

import { server } from '../../../../test/msw-server';
import { resetPaymentStore, usePaymentStore } from '../stores/payment-store';
import { completeSale, resolveUnresolvedSale, startPayment } from './complete-sale';

const tomato = {
  id: 1,
  name: 'Tomato',
  nameHi: 'Tamatar',
  nameDev: null,
  categoryId: 1,
  unit: 'kg' as const,
  pricePaise: 4000,
  trackStock: true,
  available: true,
  favourite: true,
  icon: null,
  priceChangedAt: null,
  onHandMilli: 18_500,
  out: false,
};

let qc: QueryClient;
const deps = () => ({ qc, connectivity: { reportFailure: vi.fn() } });
const bodies: unknown[] = [];

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
  resetCartStore();
  resetPaymentStore();
  bodies.length = 0;
  qc = new QueryClient();
  qc.setQueryData(deviceKeys.config, deviceFixtures.config);
  useSessionStore.getState().signedIn(9412, 'POS-01');
  useUiStore.getState().toBilling();
  useCartStore.getState().addWeighed(tomato, 1500, 'scale'); // ₹60
  useCartStore
    .getState()
    .setCustomer({ mobile: '9833344556', name: 'Asha Patil', nameKnown: true });
  useUiStore.getState().openPayment();
});
afterEach(() => {
  vi.useRealTimers();
});

const answer = (status: number, body: Parameters<typeof HttpResponse.json>[0]) =>
  http.post('/api/pos/v1/sales', async ({ request }) => {
    bodies.push(await request.json());
    return HttpResponse.json(body, { status });
  });

async function open() {
  await startPayment(deps());
  usePaymentStore.getState().setTendered(100);
}

describe('completeSale (05 §B.7.5, §C.6.7)', () => {
  it('sends the sale and shows the server bill on sale complete', async () => {
    server.use(answer(201, salesFixtures.created));
    await open();
    await completeSale(deps());
    expect(bodies[0]).toMatchObject({
      payment: { mode: 'cash', cashTenderedPaise: 10_000 },
      expectedTotalPaise: 6_000,
      customer: { mobile: '9833344556' },
      delivery: 'print',
    });
    expect(useUiStore.getState().panel).toMatchObject({
      kind: 'saleComplete',
      billNo: salesFixtures.created.billNo,
    });
    expect(qc.getQueryData(billKeys.detail(salesFixtures.created.billNo))).toMatchObject({
      billNo: salesFixtures.created.billNo,
      totalPaise: salesFixtures.created.totalPaise,
    });
    expect(usePaymentStore.getState()).toMatchObject({ txn: null, unresolved: null });
    await vi.waitFor(() => {
      expect(useUiStore.getState().panel).toMatchObject({ print: 'printed' });
    });
  });

  it('retries a 503 with the same txn (B.7.5)', async () => {
    let n = 0;
    server.use(
      http.post('/api/pos/v1/sales', async ({ request }) => {
        bodies.push(await request.json());
        n += 1;
        return n === 1
          ? HttpResponse.json(
              { error: { code: 'BUSY_RETRY', message: 'Busy', requestId: 'r' } },
              { status: 503 },
            )
          : HttpResponse.json(salesFixtures.replayed, { status: 200 });
      }),
    );
    await open();
    await completeSale(deps());
    expect(bodies).toHaveLength(2);
    expect((bodies[0] as { txn: string }).txn).toBe((bodies[1] as { txn: string }).txn);
    expect(useUiStore.getState().panel.kind).toBe('saleComplete');
  });

  it('after three lost answers keeps the panel and the txn, and reports the outage', async () => {
    server.use(http.post('/api/pos/v1/sales', () => HttpResponse.error()));
    await open();
    const txn = usePaymentStore.getState().txn;
    const d = deps();
    await completeSale(d);
    expect(usePaymentStore.getState()).toMatchObject({
      txn,
      submission: {
        status: 'failed',
        message: 'Something went wrong. Try again.',
        outcome: 'unknown',
      },
    });
    expect(useUiStore.getState().panel).toEqual({ kind: 'payment' });
    expect(d.connectivity.reportFailure).toHaveBeenCalledTimes(1);
  }, 10_000);

  it('a changed price closes the panel, drops the txn and selects the line', async () => {
    server.use(
      answer(409, {
        error: {
          code: 'PRICE_CHANGED',
          message: 'Price of Tomato changed. Check the bill.',
          requestId: 'r',
          details: { productId: 1 },
        },
      }),
    );
    await open();
    await completeSale(deps());
    expect(useUiStore.getState().panel).toEqual({ kind: 'none' });
    expect(useUiStore.getState().toastMessage?.text).toBe(
      'Price of Tomato changed. Check the bill.',
    );
    expect(usePaymentStore.getState().txn).toBeNull();
    expect(useCartStore.getState().selectedKey).toBe(useCartStore.getState().lines[0]?.key);
  });

  it('a payment mismatch stays on the panel with the server message', async () => {
    server.use(
      answer(422, {
        error: {
          code: 'PAYMENT_MISMATCH',
          message: "Payment doesn't match the total.",
          requestId: 'r',
        },
      }),
    );
    await open();
    await completeSale(deps());
    expect(useUiStore.getState().panel).toEqual({ kind: 'payment' });
    expect(usePaymentStore.getState().submission).toEqual({
      status: 'failed',
      message: "Payment doesn't match the total.",
      outcome: 'definitive',
    });
  });

  it('refuses to send while cash is short (bop only)', async () => {
    await startPayment(deps());
    usePaymentStore.getState().setTendered(10);
    await completeSale(deps());
    expect(bodies).toHaveLength(0);
  });
});

describe('an unknown outcome is resolved before the next panel (PF-OQ-10)', () => {
  it('200: that sale committed, so its sale complete shows', async () => {
    usePaymentStore.setState({ unresolved: { txn: 'POS-01-mf3k2a-x7q2', fingerprint: 'x' } });
    server.use(http.get('/api/pos/v1/sales/:txn', () => HttpResponse.json(salesFixtures.created)));
    expect(await resolveUnresolvedSale(deps())).toBe('committed');
    expect(useUiStore.getState().panel).toMatchObject({
      kind: 'saleComplete',
      billNo: salesFixtures.created.billNo,
    });
    expect(usePaymentStore.getState().unresolved).toBeNull();
  });

  it('404: nothing committed, a new txn is used', async () => {
    usePaymentStore.setState({ unresolved: { txn: 'POS-01-mf3k2a-x7q2', fingerprint: 'x' } });
    server.use(
      http.get('/api/pos/v1/sales/:txn', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'x', requestId: 'r' } },
          { status: 404 },
        ),
      ),
    );
    await startPayment(deps());
    expect(usePaymentStore.getState().unresolved).toBeNull();
    expect(usePaymentStore.getState().txn).not.toBe('POS-01-mf3k2a-x7q2');
    expect(qc.getQueryData(sessionKeys.summary)).toBeUndefined();
  });
});
