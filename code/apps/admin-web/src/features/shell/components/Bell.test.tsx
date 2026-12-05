import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ActivityResponse } from '@vp/admin-contracts';
import { activityFixtures, authFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const ACTIVITY = '*/api/admin/v1/activity';
const SEEN_KEY = 'vp-admin:bell-seen:1';
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

const signedIn = (me: typeof authFixtures.ownerMe = authFixtures.ownerMe) => {
  server.use(http.get('/api/admin/v1/auth/me', () => HttpResponse.json(me)));
};
const activity = (body: ActivityResponse) => {
  const queries: URLSearchParams[] = [];
  server.use(
    http.get(ACTIVITY, ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return HttpResponse.json(body);
    }),
  );
  return queries;
};

const openShell = async (path = '/stock') => {
  const view = renderApp(path);
  await screen.findByRole('navigation', { name: 'Main' });
  return view;
};
const bell = () => screen.getByRole('button', { name: 'Notifications' });
const dot = () => screen.queryByTestId('bell-dot');
const panel = () => screen.queryByRole('region', { name: 'Activity' });

beforeEach(() => {
  localStorage.clear();
});

describe('Bell and Activity panel (03 B.6)', () => {
  it('asks for the 12 newest of every type and shows the unseen dot', async () => {
    signedIn();
    const queries = activity(activityFixtures.owner);
    await openShell();
    expect(bell()).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => {
      expect(dot()).toBeInTheDocument();
    });
    expect(queries[0]?.get('limit')).toBe('12');
    expect(queries[0]?.has('types')).toBe(false);
  });

  it('opens "Activity" with each row verbatim and its relative time', async () => {
    signedIn();
    activity({
      items: [
        { ...activityFixtures.owner.items[0], at: minutesAgo(5) },
      ] as ActivityResponse['items'],
      nextCursor: null,
    });
    await openShell();
    fireEvent.click(bell());
    expect(bell()).toHaveAttribute('aria-expanded', 'true');
    const region = await screen.findByRole('region', { name: 'Activity' });
    expect(await within(region).findByText('Salary ₹4,000 paid · Pooja Patil')).toBeInTheDocument();
    expect(within(region).getByText('5 min ago')).toBeInTheDocument();
  });

  it('opening marks everything seen for this user', async () => {
    signedIn();
    activity(activityFixtures.owner);
    await openShell();
    await waitFor(() => {
      expect(dot()).toBeInTheDocument();
    });
    fireEvent.click(bell());
    expect(dot()).not.toBeInTheDocument();
    expect(localStorage.getItem(SEEN_KEY)).toBe('1042');
    fireEvent.click(bell());
    expect(dot()).not.toBeInTheDocument();
  });

  it('shows no dot when the newest seq was already seen', async () => {
    localStorage.setItem(SEEN_KEY, '1042');
    signedIn();
    const queries = activity(activityFixtures.owner);
    await openShell();
    await waitFor(() => {
      expect(queries).toHaveLength(1);
    });
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(dot()).not.toBeInTheDocument();
  });

  it('treats a corrupt stored value as nothing seen', async () => {
    localStorage.setItem(SEEN_KEY, '{"seq":"x"}');
    signedIn();
    activity(activityFixtures.owner);
    await openShell();
    await waitFor(() => {
      expect(dot()).toBeInTheDocument();
    });
  });

  it('says "No activity yet today." when the feed is empty', async () => {
    signedIn();
    activity(activityFixtures.empty);
    await openShell();
    fireEvent.click(bell());
    expect(await screen.findByText('No activity yet today.')).toBeInTheDocument();
    expect(dot()).not.toBeInTheDocument();
  });

  it('shows the icon of each activity type', async () => {
    signedIn();
    const at = minutesAgo(1);
    const row = (seq: number, activityType: ActivityResponse['items'][number]['activityType']) => ({
      seq,
      activityType,
      text: `row ${String(seq)}`,
      at,
      entity: { type: 'x', id: String(seq) },
      terminalCode: null,
    });
    activity({
      items: [
        row(7, 'sale'),
        row(6, 'price'),
        row(5, 'expense'),
        row(4, 'staff'),
        row(3, 'pos'),
        row(2, 'edit'),
        row(1, 'stock'),
      ],
      nextCursor: null,
    });
    await openShell();
    fireEvent.click(bell());
    const region = await screen.findByRole('region', { name: 'Activity' });
    await within(region).findByText('row 7');
    const icons = within(region)
      .getAllByRole('listitem')
      .map((li) => li.querySelector('[data-icon]')?.getAttribute('data-icon'));
    expect(icons).toEqual(['receipt', 'tag', 'ledger', 'wallet', 'monitor', 'info', 'info']);
  });

  it('closes on Escape and gives focus back to the bell', async () => {
    signedIn();
    activity(activityFixtures.owner);
    await openShell();
    fireEvent.click(bell());
    expect(panel()).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(panel()).not.toBeInTheDocument();
    expect(bell()).toHaveFocus();
  });

  it('closes on a click outside, not on a click inside', async () => {
    signedIn();
    activity(activityFixtures.owner);
    await openShell();
    fireEvent.click(bell());
    const region = screen.getByRole('region', { name: 'Activity' });
    fireEvent.mouseDown(region);
    expect(panel()).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(panel()).not.toBeInTheDocument();
  });

  it('closes when the page changes', async () => {
    signedIn();
    activity(activityFixtures.owner);
    const { router } = await openShell();
    fireEvent.click(bell());
    expect(panel()).toBeInTheDocument();
    await act(() => router.navigate('/products'));
    expect(panel()).not.toBeInTheDocument();
    // Coming back to the page it was opened on must not reopen it.
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/stock');
    expect(panel()).not.toBeInTheDocument();
  });

  it('a page-change close marks rows that arrived while open as seen', async () => {
    signedIn();
    activity(activityFixtures.owner);
    const { router, client } = await openShell();
    fireEvent.click(bell());
    await screen.findByText('Salary ₹4,000 paid · Pooja Patil');
    const newer = {
      seq: 1_050,
      activityType: 'expense' as const,
      text: 'Newer row',
      at: minutesAgo(0),
      entity: { type: 'expense', id: 'EXP-0040' },
      terminalCode: null,
    };
    activity({ items: [newer, ...activityFixtures.owner.items], nextCursor: null });
    await act(() => client.invalidateQueries({ queryKey: ['activity'] }));
    await screen.findByText('Newer row');
    await act(() => router.navigate('/products'));
    expect(dot()).not.toBeInTheDocument();
    expect(localStorage.getItem(SEEN_KEY)).toBe('1050');
  });

  it('is not shown without dashboard:view', async () => {
    signedIn({
      ...authFixtures.ownerMe,
      permissions: authFixtures.ownerMe.permissions.filter((p) => p !== 'dashboard:view'),
    });
    activity(activityFixtures.owner);
    await openShell();
    expect(screen.queryByRole('button', { name: 'Notifications' })).not.toBeInTheDocument();
  });
});
