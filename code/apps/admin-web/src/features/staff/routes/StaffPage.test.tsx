import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { CreateManagerRequest } from '@vp/admin-contracts';
import {
  authFixtures,
  employeesFixtures,
  settingsFixtures,
  staffFixtures,
} from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';

const me = (who: 'owner' | 'manager') => {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
};

function backend() {
  server.use(
    http.get(`${API}/permissions/matrix`, () => HttpResponse.json(staffFixtures.permissionMatrix)),
    http.get(`${API}/settings`, () => HttpResponse.json(settingsFixtures.settings)),
    http.get(`${API}/employees`, () => HttpResponse.json(employeesFixtures.list)),
  );
}

describe('Staff & roles — Owner (03 C.16)', () => {
  it('shows the enforced back-office matrix and the counter rules', async () => {
    me('owner');
    backend();
    renderApp('/staff');
    const office = await screen.findByRole('table', { name: 'Back office' });
    const cost = await within(office).findByRole('row', { name: /See cost & profit/ });
    expect(within(cost).getAllByRole('cell')[1]).toHaveTextContent('Yes');
    expect(within(cost).getAllByRole('cell')[2]).toHaveTextContent('No');
    expect(within(office).getByRole('row', { name: /Employees & salary/ })).toHaveTextContent(
      'view',
    );
    const counter = screen.getByRole('table', { name: 'At the counter' });
    expect(
      await within(counter).findByRole('row', { name: /Edit own bill, refund up to ₹500/ }),
    ).toBeInTheDocument();
    expect(within(counter).getByRole('row', { name: /Refund above ₹500/ })).toHaveTextContent(
      'PIN',
    );
  });

  it('adds a manager login linked to an employee and shows the PIN once', async () => {
    me('owner');
    backend();
    const bodies: CreateManagerRequest[] = [];
    server.use(
      http.post(`${API}/admin-users`, async ({ request }) => {
        bodies.push(CreateManagerRequest.parse(await request.json()));
        if (bodies.length === 1)
          return HttpResponse.json(staffFixtures.duplicateAdminMobile, { status: 409 });
        return HttpResponse.json(staffFixtures.createManagerResponse, { status: 201 });
      }),
    );
    const { router } = renderApp('/staff');
    fireEvent.click(await screen.findByRole('button', { name: 'Add staff' }));
    const modal = await screen.findByRole('dialog', { name: 'Add manager login' });
    expect(router.state.location.search).toContain('addManager=1');
    expect(
      within(modal).getByText(
        "Managers sign in to the back office with their mobile number and a 6-digit PIN. They can't see cost, profit or salaries.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Add manager login' }));
    expect(within(modal).getByText('Enter the full name.')).toBeInTheDocument();
    fireEvent.click(await within(modal).findByRole('radio', { name: 'Pooja · EMP-003' }));
    expect(within(modal).getByRole('textbox', { name: 'Full name' })).toHaveValue('Pooja Patil');
    expect(within(modal).getByRole('textbox', { name: 'Mobile' })).toHaveValue('9820033444');
    fireEvent.click(within(modal).getByRole('button', { name: 'Add manager login' }));
    expect(
      await within(modal).findByText('This mobile number already has a back-office login.'),
    ).toBeInTheDocument();
    fireEvent.change(within(modal).getByRole('textbox', { name: 'Mobile' }), {
      target: { value: '98200 22331' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Add manager login' }));
    const pin = await screen.findByRole('alertdialog', { name: 'Back-office PIN for Sunita Rao' });
    expect(within(pin).getByLabelText('PIN 6 5 4 3 2 1')).toBeInTheDocument();
    expect(
      within(pin).getByText('They sign in with their mobile number and this PIN.'),
    ).toBeInTheDocument();
    expect(bodies.at(-1)).toEqual({
      name: 'Pooja Patil',
      mobile: '9820022331',
      employeeCode: 'EMP-003',
    });
    fireEvent.click(within(pin).getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });
});

describe('Staff & roles — Manager', () => {
  it('shows the lock card and nothing else', async () => {
    me('manager');
    backend();
    renderApp('/staff');
    expect(await screen.findByText('No access for this role')).toBeInTheDocument();
    expect(
      screen.getByText('Only the owner can manage back-office staff and roles.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add staff' })).toBeNull();
    expect(screen.queryByRole('table', { name: 'Back office' })).toBeNull();
  });
});

describe('review fixes (staff review)', () => {
  const bad = () =>
    HttpResponse.json({ error: { code: 'BAD', message: 'x', requestId: 'r' } }, { status: 400 });

  it('says when the counter rules could not load', async () => {
    me('owner');
    backend();
    server.use(http.get(`${API}/settings`, bad));
    renderApp('/staff');
    await screen.findByRole('table', { name: 'Back office' });
    expect(await screen.findByText("Couldn't load this.")).toBeInTheDocument();
  });

  it('does not show a failed staff list as "nobody on staff"', async () => {
    me('owner');
    backend();
    server.use(http.get(`${API}/employees`, bad));
    renderApp('/staff?addManager=1');
    const modal = await screen.findByRole('dialog', { name: 'Add manager login' });
    expect(await within(modal).findByText("Couldn't load this.")).toBeInTheDocument();
    expect(within(modal).queryByRole('radio', { name: 'Not on staff list' })).toBeNull();
  });
});

describe('Staff & roles — staff cards (03 C.16, #82)', () => {
  it('shows back-office logins and counter staff with their presence', async () => {
    me('owner');
    backend();
    renderApp('/staff');
    const cards = await screen.findByRole('region', { name: 'Staff' });
    const owner = await within(cards).findByRole('article', { name: 'Anil Shah' });
    expect(owner).toHaveTextContent('Owner');
    expect(owner).toHaveTextContent('+91 98200 12345');
    expect(within(owner).queryByRole('button', { name: /More actions/ })).not.toBeInTheDocument();
    const manager = within(cards).getByRole('article', { name: 'Sunita Rao' });
    expect(manager).toHaveTextContent('Manager · EMP-004');
    expect(manager).toHaveTextContent('Never signed in');
    expect(within(cards).getByRole('article', { name: 'Ramesh Patel' })).toHaveTextContent(
      'Billing now',
    );
  });

  it("resets a manager's PIN after a confirmation and shows it once", async () => {
    me('owner');
    backend();
    let reset = 0;
    server.use(
      http.post(`${API}/admin-users/2/pin-reset`, () => {
        reset += 1;
        return HttpResponse.json(staffFixtures.resetManagerPinResponse);
      }),
    );
    renderApp('/staff');
    const cards = await screen.findByRole('region', { name: 'Staff' });
    fireEvent.click(
      await within(cards).findByRole('button', { name: 'More actions for Sunita Rao' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reset PIN' }));
    const confirm = await screen.findByRole('dialog', { name: "Reset Sunita Rao's PIN?" });
    expect(reset).toBe(0);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Reset PIN' }));
    const pin = await screen.findByRole('alertdialog', {
      name: 'New back-office PIN for Sunita Rao',
    });
    expect(within(pin).getByText('304917')).toBeInTheDocument();
    expect(reset).toBe(1);
  });

  it('deactivates a manager login after a confirmation', async () => {
    me('owner');
    backend();
    renderApp('/staff');
    const cards = await screen.findByRole('region', { name: 'Staff' });
    fireEvent.click(
      await within(cards).findByRole('button', { name: 'More actions for Sunita Rao' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Deactivate login' }));
    const confirm = await screen.findByRole('dialog', { name: "Deactivate Sunita Rao's login?" });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText("Sunita Rao's login deactivated")).toBeInTheDocument();
  });
});

describe('mobile box takes no more than 10 digits (BUG-001 follow-up)', () => {
  it('Add manager login', async () => {
    me('owner');
    backend();
    renderApp('/staff');
    fireEvent.click(await screen.findByRole('button', { name: 'Add staff' }));
    const modal = await screen.findByRole('dialog', { name: 'Add manager login' });
    const box = within(modal).getByRole('textbox', { name: 'Mobile' });
    fireEvent.change(box, { target: { value: '9909779160000' } });
    expect(box).toHaveValue('9909779160');
  });
});
