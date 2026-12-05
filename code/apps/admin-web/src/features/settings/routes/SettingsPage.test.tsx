import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  ChangeOwnerApprovalPinRequest,
  SettingsResponse,
  UpdateSettingsRequest,
} from '@vp/admin-contracts';
import { authFixtures, settingsFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';
const settings = settingsFixtures.settings;

const me = (who: 'owner' | 'manager') => {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
};

function backend(current: SettingsResponse = settings) {
  const patches: { body: UpdateSettingsRequest; ifMatch: string | null }[] = [];
  let state: SettingsResponse = current;
  server.use(
    http.get(`${API}/settings`, () => HttpResponse.json(state)),
    http.patch(`${API}/settings`, async ({ request }) => {
      const body = UpdateSettingsRequest.parse(await request.json());
      patches.push({ body, ifMatch: request.headers.get('if-match') });
      const changes = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
      state = SettingsResponse.parse({ ...state, ...changes, version: state.version + 1 });
      return HttpResponse.json(state);
    }),
  );
  return patches;
}

const openSettings = async (path = '/settings') => {
  const view = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Settings' });
  await screen.findByRole('textbox', { name: 'Shop name' });
  return view;
};
const card = (name: string) => screen.getByRole('region', { name });

describe('Settings — Owner (03 C.17)', () => {
  it('shows every card as designed', async () => {
    me('owner');
    backend();
    await openSettings();
    expect(screen.getByRole('textbox', { name: 'Shop name' })).toHaveValue('Veggie Point');
    expect(screen.getByRole('textbox', { name: 'Address on bills' })).toHaveValue(
      settings.shopAddress,
    );
    const gst = card('GST');
    expect(within(gst).getByRole('radio', { name: 'Not registered' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(
      within(gst).getByText(
        'Not registered: bills print as “Bill” with no tax lines. Switch any time when you register.',
      ),
    ).toBeInTheDocument();
    expect(within(gst).getByText('VEGGIE POINT')).toBeInTheDocument();
    expect(within(gst).getByText('BILL')).toBeInTheDocument();
    expect(
      within(gst).getByText('Bill title changes on every new receipt and invoice.'),
    ).toBeInTheDocument();
    const series = card('Invoice series');
    expect(series).toHaveTextContent('Counter bills');
    expect(series).toHaveTextContent('VP-C-2627-000213');
    expect(series).toHaveTextContent('Udhaar receipts');
    expect(screen.getByRole('textbox', { name: 'UPI ID shown on QR' })).toHaveValue(
      'veggiepoint@okaxis',
    );
    const rules = card('Counter rules');
    expect(within(rules).getByRole('textbox', { name: 'Refund limit without a PIN' })).toHaveValue(
      '500',
    );
    expect(rules).toHaveTextContent('PIN ••••');
    const setup = card('First-time setup');
    expect(setup).toHaveTextContent(
      'Six short steps: shop, GST, UPI, products, staff and printer.',
    );
    expect(within(setup).getByRole('button', { name: 'Run setup wizard' })).toBeDisabled();
    expect(setup).toHaveTextContent('Coming in a later version.');
  });

  it('saves only the changed fields with If-Match from the save bar', async () => {
    me('owner');
    const patches = backend();
    await openSettings();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Shop name' }), {
      target: { value: 'Veggie Point Andheri' },
    });
    const bar = screen.getByRole('region', { name: 'Unsaved changes' });
    fireEvent.click(within(bar).getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved')).toBeInTheDocument();
    expect(patches).toEqual([
      { body: { shopName: 'Veggie Point Andheri' }, ifMatch: `"${String(settings.version)}"` },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    });
  });

  it('shows the first failing rule and sends nothing; Discard resets', async () => {
    me('owner');
    const patches = backend();
    await openSettings();
    fireEvent.change(screen.getByRole('textbox', { name: 'UPI ID shown on QR' }), {
      target: { value: 'nope' },
    });
    const bar = screen.getByRole('region', { name: 'Unsaved changes' });
    fireEvent.click(within(bar).getByRole('button', { name: 'Save settings' }));
    expect(screen.getByText('Enter a valid UPI ID, e.g. veggiepoint@okaxis.')).toBeInTheDocument();
    expect(patches).toHaveLength(0);
    fireEvent.click(within(bar).getByRole('button', { name: 'Discard' }));
    expect(screen.getByRole('textbox', { name: 'UPI ID shown on QR' })).toHaveValue(
      'veggiepoint@okaxis',
    );
  });

  it('switches to Regular GST with a GSTIN, then back to Not registered', async () => {
    me('owner');
    const patches = backend();
    await openSettings();
    const gst = card('GST');
    fireEvent.click(within(gst).getByRole('radio', { name: 'Regular GST' }));
    const gstin = within(gst).getByRole('textbox', { name: 'GSTIN' });
    expect(gstin).toHaveFocus();
    expect(patches).toHaveLength(0);
    fireEvent.click(within(gst).getByRole('button', { name: 'Cancel' }));
    expect(within(gst).getByRole('radio', { name: 'Not registered' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.click(within(gst).getByRole('radio', { name: 'Regular GST' }));
    fireEvent.change(within(gst).getByRole('textbox', { name: 'GSTIN' }), {
      target: { value: '27aaapl1234c1z5' },
    });
    fireEvent.click(within(gst).getByRole('button', { name: 'Switch to Regular GST' }));
    expect(await screen.findByText('Bills now print as “Tax Invoice”')).toBeInTheDocument();
    expect(patches[0]?.body).toEqual({ gstMode: 'regular', gstin: '27AAAPL1234C1Z5' });
    expect(await within(gst).findByText('TAX INVOICE')).toBeInTheDocument();
    fireEvent.click(within(gst).getByRole('radio', { name: 'Not registered' }));
    expect(await screen.findByText('Bills now print as “Bill”')).toBeInTheDocument();
    expect(patches[1]?.body).toEqual({ gstMode: 'none' });
  });

  it('changes the owner approval PIN in a modal', async () => {
    me('owner');
    backend();
    const bodies: ChangeOwnerApprovalPinRequest[] = [];
    server.use(
      http.put(`${API}/settings/owner-approval-pin`, async ({ request }) => {
        const body = ChangeOwnerApprovalPinRequest.parse(await request.json());
        bodies.push(body);
        if (body.currentPin === '111111') {
          return HttpResponse.json(
            { error: { code: 'WRONG_PIN', message: 'Wrong PIN.', requestId: 'r' } },
            { status: 422 },
          );
        }
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = await openSettings();
    fireEvent.click(within(card('Counter rules')).getByRole('button', { name: 'Change PIN' }));
    const modal = await screen.findByRole('dialog', { name: 'Change owner approval PIN' });
    expect(router.state.location.search).toContain('approvalPin=1');
    expect(
      within(modal).getByText(
        "Used at the counter to approve bill edits. It must be different from every cashier's PIN.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Change PIN' }));
    expect(within(modal).getByText('Enter your 6-digit PIN.')).toBeInTheDocument();
    fireEvent.change(within(modal).getByLabelText('Your back-office PIN'), {
      target: { value: '111111' },
    });
    fireEvent.change(within(modal).getByLabelText('New approval PIN'), {
      target: { value: '4321' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Change PIN' }));
    expect(await within(modal).findByText('Wrong PIN. Try again.')).toBeInTheDocument();
    expect(within(modal).getByLabelText('Your back-office PIN')).toHaveValue('');
    fireEvent.change(within(modal).getByLabelText('Your back-office PIN'), {
      target: { value: '246810' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Change PIN' }));
    expect(await screen.findByText('Approval PIN changed')).toBeInTheDocument();
    expect(bodies.at(-1)).toEqual({ currentPin: '246810', newPin: '4321' });
    await waitFor(() => {
      expect(router.state.location.search).not.toContain('approvalPin');
    });
  });

  it('asks before leaving with unsaved changes', async () => {
    me('owner');
    backend();
    const { router } = await openSettings();
    fireEvent.change(screen.getByRole('textbox', { name: 'Phone' }), {
      target: { value: '+91 98200 99999' },
    });
    void router.navigate('/products');
    const confirm = await screen.findByRole('dialog', { name: 'Discard changes?' });
    expect(
      within(confirm).getByText('Your changes to these settings are not saved.'),
    ).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Discard' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/products');
    });
  });
});

describe('Settings — Manager (read-only)', () => {
  it('can read but not change anything', async () => {
    me('manager');
    backend();
    await openSettings();
    expect(screen.getByText('Only the owner can change settings.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Shop name' })).toHaveAttribute('readonly');
    expect(within(card('GST')).getByRole('radio', { name: 'Regular GST' })).toBeDisabled();
    expect(within(card('Counter rules')).queryByRole('button', { name: 'Change PIN' })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Shop name' }), {
      target: { value: 'x' },
    });
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
  });
});

describe('review fixes (milestone 8 review)', () => {
  it('keeps typed edits when the GST switch saves a new version', async () => {
    me('owner');
    const patches = backend(settingsFixtures.regularGst);
    await openSettings();
    fireEvent.change(screen.getByRole('textbox', { name: 'Shop name' }), {
      target: { value: 'Veggie Point Andheri' },
    });
    fireEvent.click(within(card('GST')).getByRole('radio', { name: 'Not registered' }));
    expect(await screen.findByText('Bills now print as “Bill”')).toBeInTheDocument();
    expect(patches[0]?.body).toEqual({ gstMode: 'none' });
    expect(screen.getByRole('textbox', { name: 'Shop name' })).toHaveValue('Veggie Point Andheri');
    const bar = screen.getByRole('region', { name: 'Unsaved changes' });
    fireEvent.click(within(bar).getByRole('button', { name: 'Save settings' }));
    await waitFor(() => {
      expect(patches).toHaveLength(2);
    });
    expect(patches[1]).toEqual({
      body: { shopName: 'Veggie Point Andheri' },
      ifMatch: `"${String(settingsFixtures.regularGst.version + 1)}"`,
    });
  });

  it('keeps typed edits when another device saves, taking its other changes', async () => {
    me('owner');
    let state: SettingsResponse = settings;
    server.use(http.get(`${API}/settings`, () => HttpResponse.json(state)));
    const { client } = await openSettings();
    fireEvent.change(screen.getByRole('textbox', { name: 'Phone' }), {
      target: { value: '+91 98200 99999' },
    });
    state = { ...settings, upiId: 'veggie@okicici', version: settings.version + 5 };
    await client.invalidateQueries({ queryKey: ['settings'] });
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'UPI ID shown on QR' })).toHaveValue(
        'veggie@okicici',
      );
    });
    expect(screen.getByRole('textbox', { name: 'Phone' })).toHaveValue('+91 98200 99999');
  });

  it('does not let a stored GSTIN be edited while Not registered', async () => {
    me('owner');
    backend({ ...settings, gstin: '27ABCDE1234F1Z5' });
    await openSettings();
    expect(within(card('GST')).getByRole('textbox', { name: 'GSTIN' })).toHaveAttribute('readonly');
  });

  it('shows the GSTIN error in the GST card on the field; Cancel returns focus', async () => {
    me('owner');
    backend();
    await openSettings();
    const gst = card('GST');
    fireEvent.click(within(gst).getByRole('radio', { name: 'Regular GST' }));
    fireEvent.click(within(gst).getByRole('button', { name: 'Switch to Regular GST' }));
    expect(within(gst).getByText('Enter the GSTIN.')).toBeInTheDocument();
    expect(within(gst).getByRole('textbox', { name: 'GSTIN' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    fireEvent.click(within(gst).getByRole('button', { name: 'Cancel' }));
    expect(within(gst).getByRole('radio', { name: 'Not registered' })).toHaveFocus();
  });

  it('focuses the PIN again after a wrong PIN and says when a locked PIN can retry', async () => {
    me('owner');
    backend();
    let calls = 0;
    server.use(
      http.put(`${API}/settings/owner-approval-pin`, () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json(
            { error: { code: 'WRONG_PIN', message: 'Wrong PIN.', requestId: 'r' } },
            { status: 422 },
          );
        }
        return HttpResponse.json(
          {
            error: {
              code: 'LOCKED',
              message: 'Too many tries. Wait 15 minutes and try again.',
              requestId: 'r',
              details: { until: new Date(Date.now() + 15 * 60_000).toISOString() },
            },
          },
          { status: 423 },
        );
      }),
    );
    await openSettings('/settings?approvalPin=1');
    const modal = await screen.findByRole('dialog', { name: 'Change owner approval PIN' });
    fireEvent.change(within(modal).getByLabelText('Your back-office PIN'), {
      target: { value: '111111' },
    });
    fireEvent.change(within(modal).getByLabelText('New approval PIN'), {
      target: { value: '4321' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Change PIN' }));
    await within(modal).findByText('Wrong PIN. Try again.');
    expect(within(modal).getByLabelText('Your back-office PIN')).toHaveFocus();
    fireEvent.change(within(modal).getByLabelText('Your back-office PIN'), {
      target: { value: '222222' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Change PIN' }));
    expect(
      await within(modal).findByText(/Try again after \d{1,2}:\d{2} [AP]M/),
    ).toBeInTheDocument();
  });
});
