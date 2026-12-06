import { QueryClient } from '@tanstack/react-query';
import { billsFixtures, deviceFixtures, editsFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetUiStore, useUiStore } from '@/features/shell';
import { billKeys, deviceKeys } from '@/shared/api/query-keys';

import { server } from '../../../../test/msw-server';
import { saveEdit } from './save-edit';

const bill = billsFixtures.detail; // rev 1, Ramesh's bill, ₹250
let qc: QueryClient;
const bodies: { body: unknown; key: string | null }[] = [];
const me = {
  role: 'cashier' as const,
  code: 'CSH-001',
  limitPaise: 50_000,
  approverNames: ['Sunita', 'Anil Shah'],
};

beforeEach(() => {
  resetUiStore();
  bodies.length = 0;
  qc = new QueryClient();
  qc.setQueryData(deviceKeys.config, deviceFixtures.config);
  useUiStore.getState().toBilling();
  useUiStore.getState().openHistory();
  useUiStore.getState().selectBill(bill.billNo);
  useUiStore.getState().startEdit({ billNo: bill.billNo, rev: bill.rev });
});

const answer = (status: number, body: Parameters<typeof HttpResponse.json>[0]) =>
  http.post('/api/pos/v1/bills/:billNo/edits', async ({ request }) => {
    bodies.push({ body: await request.json(), key: request.headers.get('Idempotency-Key') });
    return HttpResponse.json(body, { status });
  });

const draft = () => {
  const h = useUiStore.getState().history;
  if (h.kind !== 'edit') throw new Error('not editing');
  return h.draft;
};
const run = () => saveEdit({ qc, connectivity: { reportFailure: vi.fn() }, bill, me });

describe('saveEdit (05 §C.8.9)', () => {
  it('saves an own refund within the limit without a PIN, then prints and shows the new revision', async () => {
    server.use(answer(201, editsFixtures.refund));
    useUiStore.getState().patchDraft({ qtyByLine: { 1: 0 } });
    await run();
    expect(bodies[0]?.body).toEqual({
      expectRev: 1,
      lines: [{ lineNo: 1, qtyMilli: 0 }],
      reason: 'customer_changed_mind',
      settlementMode: 'cash',
    });
    expect(bodies[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(useUiStore.getState().history.kind).toBe('view');
    expect(qc.getQueryData(billKeys.detail(bill.billNo))).toMatchObject({
      rev: editsFixtures.refund.bill.rev,
    });
    expect(useUiStore.getState().toastMessage?.text).toMatch(/^Saved · refund/);
  });

  it('asks for the PIN first when the rule needs one (void), without calling the server', async () => {
    useUiStore.getState().patchDraft({ qtyByLine: { 1: 0, 2: 0, 3: 0 } });
    await run();
    expect(bodies).toHaveLength(0);
    expect(draft().pinMessage).toEqual({ text: 'Enter the manager PIN to save', tone: 'error' });
  });

  it('sends the PIN when the block shows, and clears it after a wrong one', async () => {
    server.use(
      answer(422, {
        error: { code: 'APPROVAL_PIN_INVALID', message: 'Wrong PIN', requestId: 'r' },
      }),
    );
    useUiStore.getState().patchDraft({ qtyByLine: { 1: 0, 2: 0, 3: 0 }, pin: '1234' });
    await run();
    expect(bodies[0]?.body).toMatchObject({ approvalPin: '1234' });
    expect(draft()).toMatchObject({
      pin: '',
      pinMessage: { text: 'Wrong PIN', tone: 'error' },
      saving: false,
    });
  });

  it('shows the PIN block when the server says approval is needed', async () => {
    server.use(
      answer(422, {
        error: {
          code: 'APPROVAL_REQUIRED',
          message: 'x',
          requestId: 'r',
          details: {
            reason: 'refund_above_limit',
            reasonText: 'Refund above ₹500',
            approverNames: ['Sunita'],
          },
        },
      }),
    );
    useUiStore.getState().patchDraft({ qtyByLine: { 1: 0 } });
    await run();
    expect(draft().approval).toEqual({
      reasonText: 'Refund above ₹500',
      approverNames: ['Sunita'],
    });
    expect(draft().pinMessage).toEqual({ text: 'Enter the manager PIN to save', tone: 'error' });
  });

  it('leaves edit mode on a revision conflict and shows the latest bill', async () => {
    server.use(
      answer(409, {
        error: {
          code: 'BILL_REVISION_CONFLICT',
          message: 'x',
          requestId: 'r',
          details: { bill: billsFixtures.editedDetail },
        },
      }),
    );
    useUiStore.getState().patchDraft({ qtyByLine: { 2: 1_000 } });
    await run();
    expect(useUiStore.getState().history.kind).toBe('view');
    expect(qc.getQueryData(billKeys.detail(bill.billNo))).toMatchObject({ rev: 2 });
    expect(useUiStore.getState().toastMessage?.text).toBe(
      'This bill changed on another counter. Showing the latest.',
    );
  });

  it('retries a 503 with the same Idempotency-Key', async () => {
    let n = 0;
    server.use(
      http.post('/api/pos/v1/bills/:billNo/edits', async ({ request }) => {
        bodies.push({ body: await request.json(), key: request.headers.get('Idempotency-Key') });
        n += 1;
        return n === 1
          ? HttpResponse.json(
              { error: { code: 'BUSY_RETRY', message: 'Busy', requestId: 'r' } },
              { status: 503 },
            )
          : HttpResponse.json(editsFixtures.refund, { status: 200 });
      }),
    );
    useUiStore.getState().patchDraft({ qtyByLine: { 1: 0 } });
    await run();
    expect(bodies).toHaveLength(2);
    expect(bodies[0]?.key).toBe(bodies[1]?.key);
  });
});
