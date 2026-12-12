import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ApproveDayCloseRequest, ReopenDayCloseRequest } from '@vp/admin-contracts';
import { authFixtures, dayCloseFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';
const D = dayCloseFixtures;
const closed = D.closedDay.close;

const me = (who: 'owner' | 'manager') => {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
};

const drawer = () => screen.findByRole('region', { name: 'Count the cash drawer' });
const expectedCard = () => screen.findByRole('region', { name: 'Expected vs counted' });
const setCount = async (label: string, value: string) => {
  fireEvent.change(within(await drawer()).getByRole('spinbutton', { name: `${label} count` }), {
    target: { value },
  });
};

beforeEach(() => {
  me('manager');
});

describe('Payments & day close — open day (03 C.11)', () => {
  it('a typed count drops the leading 0 (0 then 120 shows 120, not 0120)', async () => {
    renderApp('/payments');
    const count = within(await drawer()).getByRole('spinbutton', { name: '₹100 count' });
    expect(count).toHaveDisplayValue('0');
    fireEvent.change(count, { target: { value: '0120' } });
    expect(count).toHaveDisplayValue('120');
    fireEvent.change(count, { target: { value: '' } });
    expect(count).toHaveDisplayValue('0');
    fireEvent.change(count, { target: { value: '04' } });
    expect(count).toHaveDisplayValue('4');
  });

  it('shows the KPIs and counts the drawer', async () => {
    renderApp('/payments');
    expect(await screen.findByText('₹12,030')).toBeInTheDocument();
    expect(screen.getByText('veggiepoint@okaxis')).toBeInTheDocument();
    await setCount('₹500', '2');
    const fiveMore = within(await drawer()).getAllByRole('button', { name: 'More' })[6];
    if (fiveMore === undefined) throw new Error('the ₹5 row');
    fireEvent.click(fiveMore);
    expect(await drawer()).toHaveTextContent('Notes ₹1,000');
    expect(await drawer()).toHaveTextContent('Coins ₹5');
    expect(await drawer()).toHaveTextContent('Counted cash₹1,005');
  });

  it('a short count needs a reason before approving, then posts it once per press', async () => {
    const seen: { body: ApproveDayCloseRequest; key: string | null }[] = [];
    server.use(
      http.post(`${API}/day-closes`, async ({ request }) => {
        seen.push({
          body: ApproveDayCloseRequest.parse(await request.json()),
          key: request.headers.get('Idempotency-Key'),
        });
        return HttpResponse.json(D.approveResponse, { status: 201 });
      }),
    );
    renderApp('/payments');
    await setCount('₹500', '21');
    const card = await expectedCard();
    // Expected = float ₹2,000 + ₹8,910 = ₹10,910; counted ₹10,500.
    expect(card).toHaveTextContent('₹10,910');
    expect(within(card).getByText('Short ₹410')).toBeInTheDocument();
    const approve = within(card).getByRole('button', { name: 'Approve day close' });
    expect(approve).toBeDisabled();
    fireEvent.click(within(card).getByRole('radio', { name: 'Counting error' }));
    expect(approve).toBeEnabled();
    fireEvent.click(approve);
    expect(await screen.findByText('Day closed')).toBeInTheDocument();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.body).toEqual({
      businessDate: '2026-12-02',
      openingFloatPaise: 200_000,
      denominations: {
        ...closed.denominations,
        '500': 21,
        '200': 0,
        '100': 0,
        '50': 0,
        '20': 0,
        '10': 0,
      },
      differenceReason: 'counting_error',
    });
    expect(seen[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('a perfect count needs no reason and sends none', async () => {
    const seen: ApproveDayCloseRequest[] = [];
    server.use(
      http.post(`${API}/day-closes`, async ({ request }) => {
        seen.push(ApproveDayCloseRequest.parse(await request.json()));
        return HttpResponse.json(D.approveResponse, { status: 201 });
      }),
    );
    renderApp('/payments');
    await setCount('₹500', '21');
    await setCount('₹200', '2');
    await setCount('₹10', '1');
    const card = await expectedCard();
    expect(within(card).getByText('Perfect close · counted matches expected')).toBeInTheDocument();
    expect(within(card).queryByRole('radio', { name: 'Counting error' })).not.toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'Approve day close' }));
    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(seen[0]?.differenceReason).toBeUndefined();
  });

  it('shows the server refusal when the day was closed elsewhere', async () => {
    server.use(
      http.post(`${API}/day-closes`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'DAY_ALREADY_CLOSED',
              message: 'This day is already closed.',
              requestId: 'r',
            },
          },
          { status: 409 },
        ),
      ),
    );
    renderApp('/payments');
    await setCount('₹500', '21');
    await setCount('₹200', '2');
    await setCount('₹10', '1');
    fireEvent.click(
      within(await expectedCard()).getByRole('button', { name: 'Approve day close' }),
    );
    expect(await screen.findByText('This day is already closed.')).toBeInTheDocument();
  });

  it('lists UPI receipts; ticks are local only', async () => {
    renderApp('/payments');
    const upi = await screen.findByRole('region', { name: 'UPI received today' });
    expect(await within(upi).findByText('VP-C-2627-000231')).toBeInTheDocument();
    expect(within(upi).getByText('Collected on edit')).toBeInTheDocument();
    expect(upi).toHaveTextContent('0 of 2 matched with the bank app');
    fireEvent.click(within(upi).getByRole('checkbox', { name: /VP-C-2627-000231/ }));
    expect(upi).toHaveTextContent('1 of 2 matched with the bank app');
  });
});

describe('Payments & day close — closed day (03 C.11)', () => {
  beforeEach(() => {
    server.use(http.get(`${API}/day-closes/:date`, () => HttpResponse.json(D.closedDay)));
  });

  it('shows the banner and the stored count, read-only; the Manager cannot reopen', async () => {
    renderApp('/payments');
    expect(await screen.findByText('Day closed · 02-12-2026')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Expected ₹10,910 · counted ₹10,890 · short ₹20 (Wrong change given) · approved by Ramesh Patel',
      ),
    ).toBeInTheDocument();
    const count = within(await drawer()).getByRole('spinbutton', { name: '₹500 count' });
    expect(count).toHaveValue(15);
    expect(count).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Approve day close' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reopen · owner only' })).not.toBeInTheDocument();
  });

  it('the Owner reopens with an optional reason', async () => {
    me('owner');
    const seen: ReopenDayCloseRequest[] = [];
    server.use(
      http.post(`${API}/day-closes/:date/reopen`, async ({ request }) => {
        seen.push(ReopenDayCloseRequest.parse(await request.json()));
        return HttpResponse.json(D.reopenResponse);
      }),
    );
    renderApp('/payments');
    fireEvent.click(await screen.findByRole('button', { name: 'Reopen · owner only' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reopen 02-12-2026?' });
    expect(dialog).toHaveTextContent(
      'The close is undone so the cash can be counted and approved again.',
    );
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Reason (optional)' }), {
      target: { value: 'Recount' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reopen' }));
    expect(await screen.findByText('Day reopened')).toBeInTheDocument();
    expect(seen).toEqual([{ reason: 'Recount' }]);
  });

  it('a reopened day is counted again from the stored figures', async () => {
    server.use(
      http.get(`${API}/day-closes/:date`, () =>
        HttpResponse.json({
          ...D.closedDay,
          status: 'reopened',
          close: {
            ...closed,
            reopenedBy: { id: 1, name: 'Anil Shah' },
            reopenedAt: '2026-12-02T16:00:00.000Z',
          },
        }),
      ),
    );
    renderApp('/payments');
    expect(
      await screen.findByText('Reopened by Anil Shah at 9:30 PM. Count and approve again.'),
    ).toBeInTheDocument();
    const count = within(await drawer()).getByRole('spinbutton', { name: '₹500 count' });
    expect(count).toHaveValue(15);
    expect(count).toBeEnabled();
    const card = await expectedCard();
    expect(within(card).getByRole('button', { name: 'Approve day close' })).toBeDisabled();
  });
});
