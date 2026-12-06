import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BillDetail } from '@vp/pos-contracts';
import { billsFixtures, editsFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetCartStore } from '@/features/cart';
import { resetCatalogView } from '@/features/catalog';
import { resetUiStore, useUiStore } from '@/features/shell';
import { resetSessionStore, useSessionStore } from '@/features/sign-in';

import { server } from '../../test/msw-server';
import { renderPos } from '../../test/render';
import { BillingScreen } from './BillingScreen';

const bill = billsFixtures.detail; // Ramesh's own bill, ₹250, rev 1
const edits: { body: unknown }[] = [];
let detail: BillDetail = bill;

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
  resetCartStore();
  resetCatalogView();
  edits.length = 0;
  detail = bill;
  useSessionStore.getState().signedIn(9412, 'POS-01');
  useUiStore.getState().toBilling();
  server.use(
    http.get('/api/pos/v1/bills', () =>
      HttpResponse.json({
        ...billsFixtures.list,
        items: [
          {
            ...billsFixtures.list.items[0],
            status: 'completed',
            rev: 1,
            totalPaise: 25_000,
            itemCount: 3,
          },
        ],
      }),
    ),
    http.get('/api/pos/v1/bills/:billNo', () => HttpResponse.json(detail)),
    http.post('/api/pos/v1/bills/:billNo/edits', async ({ request }) => {
      edits.push({ body: await request.json() });
      detail = editsFixtures.refund.bill;
      return HttpResponse.json(editsFixtures.refund, { status: 201 });
    }),
  );
});

async function openHistory() {
  renderPos(<BillingScreen />);
  await screen.findByRole('button', { name: /Counter 1/ });
  await userEvent.keyboard('{F6}');
  return screen.findByRole('region', { name: `Bill ${bill.billNo}` });
}

describe('Bill history (05 §C.8)', () => {
  it('F6 opens it on My bills with the first bill selected and its detail', async () => {
    const pane = await openHistory();
    expect(screen.getByRole('tab', { name: /My bills/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /All counters/ })).toHaveTextContent('4');
    expect(screen.getByText('1 bills · ₹190')).toBeInTheDocument();
    expect(pane).toHaveTextContent('Completed');
    expect(pane).toHaveTextContent('Ramesh (CSH-001) · Counter 1 · Asha Patil · +91 98333 44556');
    expect(pane).toHaveTextContent('Cash ₹250');
    expect(within(pane).getByRole('button', { name: /^Edit bill/ })).toBeEnabled();
  });

  it('Esc closes it', async () => {
    await openHistory();
    await userEvent.keyboard('{Escape}');
    expect(useUiStore.getState().history).toEqual({ kind: 'closed' });
  });

  it('E edits; removing a line previews the refund; Enter saves and prints the revision', async () => {
    const pane = await openHistory();
    await userEvent.keyboard('e');
    expect(pane).toHaveTextContent(
      'Change quantities or remove items. Stock, sales and the back office update when you save.',
    );
    expect(within(pane).getByRole('button', { name: /^Save changes/ })).toBeDisabled();
    await userEvent.click(within(pane).getAllByRole('button', { name: 'Remove item' })[0] ?? pane);
    expect(pane).toHaveTextContent('Refund to customer');
    expect(pane).toHaveTextContent('New total ₹190 · items go back to stock');
    expect(within(pane).getByRole('button', { name: 'Cash' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(pane).getByRole('button', { name: /^Save · refund ₹60/ })).toBeEnabled();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      expect(useUiStore.getState().history.kind).toBe('view');
    });
    expect(edits[0]?.body).toEqual({
      expectRev: 1,
      lines: [{ lineNo: 1, qtyMilli: 0 }],
      reason: 'customer_changed_mind',
      settlementMode: 'cash',
    });
    expect(useUiStore.getState().toastMessage?.text).toBe(
      'Saved · refund ₹60 in cash · VP-R-2627-000045',
    );
    expect(await screen.findByText('Edit history')).toBeInTheDocument();
  });

  it('voiding needs the PIN: the block shows, digits fill it, the PIN is sent', async () => {
    const pane = await openHistory();
    await userEvent.keyboard('e');
    for (const btn of within(pane).getAllByRole('button', { name: 'Remove item' }))
      await userEvent.click(btn);
    expect(pane).toHaveTextContent('Manager PIN needed');
    expect(pane).toHaveTextContent('Removing every item voids the bill. Ask Sunita or Anil Shah.');
    expect(
      within(pane).getByRole('button', { name: /^Void bill · refund ₹250/ }),
    ).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(pane).toHaveTextContent('Enter the manager PIN to save');
    expect(edits).toHaveLength(0);
    await userEvent.keyboard('4321{Enter}');
    await waitFor(() => {
      expect(edits).toHaveLength(1);
    });
    expect(edits[0]?.body).toMatchObject({
      approvalPin: '4321',
      lines: [
        { lineNo: 1, qtyMilli: 0 },
        { lineNo: 2, qtyMilli: 0 },
        { lineNo: 3, qtyMilli: 0 },
      ],
    });
  });

  it('steps a kg line by 0.5 kg, and Undo restores a removed line', async () => {
    const pane = await openHistory();
    await userEvent.keyboard('e');
    await userEvent.click(within(pane).getAllByRole('button', { name: 'More' })[0] ?? pane);
    expect(pane).toHaveTextContent('Was 1.500 kg');
    expect(pane).toHaveTextContent('2.000 kg');
    expect(pane).toHaveTextContent('Collect from customer');
    await userEvent.click(within(pane).getAllByRole('button', { name: 'Remove item' })[1] ?? pane);
    await userEvent.click(within(pane).getByRole('button', { name: /Undo/ }));
    expect(within(pane).queryByRole('button', { name: /Undo/ })).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(useUiStore.getState().history.kind).toBe('view');
  });

  it('Reprint records it on the server and toasts DUPLICATE', async () => {
    let reprints = 0;
    server.use(
      http.post('/api/pos/v1/bills/:billNo/reprints', () => {
        reprints += 1;
        return HttpResponse.json(billsFixtures.reprint, { status: 201 });
      }),
    );
    const pane = await openHistory();
    await userEvent.click(within(pane).getByRole('button', { name: 'Reprint' }));
    await waitFor(() => {
      expect(useUiStore.getState().toastMessage?.text).toBe(
        `Reprinted ${bill.billNo} · marked DUPLICATE`,
      );
    });
    expect(reprints).toBe(1);
  });

  it("someone else's bill needs a manager PIN to edit", async () => {
    detail = { ...bill, cashier: { code: 'CSH-002', name: 'Pooja Sharma', shortName: 'Pooja' } };
    const pane = await openHistory();
    expect(
      within(pane).getByRole('button', { name: /^Edit bill · manager PIN/ }),
    ).toBeInTheDocument();
    await userEvent.keyboard('e');
    expect(pane).toHaveTextContent(
      'Billed by Pooja on Counter 1. A manager PIN is needed to save.',
    );
  });
});
