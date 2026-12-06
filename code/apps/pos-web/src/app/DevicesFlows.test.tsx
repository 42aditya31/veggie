import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { catalogFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetCartStore } from '@/features/cart';
import { resetCatalogView } from '@/features/catalog';
import { resetUiStore, useUiStore } from '@/features/shell';
import { resetSessionStore, useSessionStore } from '@/features/sign-in';
import { usePrinterStore } from '@/hardware/printer';
import { resetScaleStore, type ScaleAdapter, useScaleStore } from '@/hardware/scale';
import type * as ScaleModule from '@/hardware/scale';
import { readPrefs, writePrefs } from '@/shared/lib/prefs';

import { server } from '../../test/msw-server';
import { renderPos } from '../../test/render';
import { BillingScreen } from './BillingScreen';

/** The scale is hardware: the popover talks to whatever adapter `scaleAdapter()` returns. */
const fake = vi.hoisted(() => {
  const state: { connectResult: 'connected' | 'disconnected'; calls: string[] } = {
    connectResult: 'connected',
    calls: [],
  };
  return state;
});

vi.mock('@/hardware/scale', async (importOriginal) => {
  const real = await importOriginal<typeof ScaleModule>();
  const adapter: ScaleAdapter = {
    kind: 'webserial',
    supported: true,
    connect: (opts) => {
      fake.calls.push(`connect:${String(opts.interactive)}`);
      real.useScaleStore.getState().setConnection(fake.connectResult, 'webserial');
      return Promise.resolve();
    },
    disconnect: (opts) => {
      fake.calls.push(`disconnect:${String(opts.forget)}`);
      real.useScaleStore.getState().setConnection('disconnected', 'webserial');
      return Promise.resolve();
    },
    markUnstable: () => undefined,
    subscribe: () => () => undefined,
  };
  return { ...real, scaleAdapter: () => adapter };
});

const toast = () => useUiStore.getState().toastMessage?.text;

beforeEach(() => {
  localStorage.clear();
  resetUiStore();
  resetSessionStore();
  resetCartStore();
  resetCatalogView();
  resetScaleStore();
  usePrinterStore.setState({ printing: false, lastFailed: false });
  fake.connectResult = 'connected';
  fake.calls.length = 0;
  useSessionStore.getState().signedIn(9412, 'POS-01');
  useUiStore.getState().toBilling();
  server.use(http.get('/api/pos/v1/catalog', () => HttpResponse.json(catalogFixtures.catalog)));
});

async function openDevices() {
  renderPos(<BillingScreen />);
  await userEvent.click(screen.getByRole('button', { name: /^Scale/ }));
  return screen.findByRole('dialog', { name: 'Counter devices' });
}

describe('top-bar device chips (05 §C.3.1 #6–7)', () => {
  it('shows "Scale off" and "Ready" on a browser without Web Serial', () => {
    renderPos(<BillingScreen />);
    expect(screen.getByRole('button', { name: 'Scale off' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ready' })).toBeInTheDocument();
  });

  it('the printer chip says "Printing" while a job runs and opens Counter devices', async () => {
    renderPos(<BillingScreen />);
    act(() => {
      usePrinterStore.setState({ printing: true });
    });
    await userEvent.click(screen.getByRole('button', { name: 'Printing' }));
    expect(await screen.findByRole('dialog', { name: 'Counter devices' })).toBeInTheDocument();
  });

  it('shows the live net weight while the weight modal reads a connected scale', () => {
    useScaleStore.getState().setConnection('connected', 'webserial');
    renderPos(<BillingScreen />);
    expect(screen.getByRole('button', { name: 'Scale · USB' })).toBeInTheDocument();
    act(() => {
      useScaleStore.getState().setReading({ grossMilli: 1_235, stable: true });
      useUiStore.getState().openWeight(1, 'scale', 'kg');
    });
    expect(screen.getByRole('button', { name: '1.235 kg' })).toBeInTheDocument();
  });
});

describe('Counter devices (05 §C.10)', () => {
  it('lists exactly the scale, the bill printer and sounds (05 §C.10.1)', async () => {
    const card = await openDevices();
    expect(
      within(card)
        .getAllByRole('group')
        .map((g) => g.getAttribute('aria-label')),
    ).toEqual(['Weighing scale', 'Bill printer', 'Sounds']);
    expect(card).toHaveTextContent('Off · weights are typed by hand');
    expect(card).toHaveTextContent("80 mm thermal · prints to this computer's default printer");
    expect(card).toHaveTextContent('On · beeps for add, sale and error');
  });

  it('a browser without Web Serial: the unsupported toast, and no "Turn on"', async () => {
    const card = await openDevices();
    expect(within(card).queryByRole('button', { name: 'Turn on' })).not.toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Connect USB scale' }));
    expect(toast()).toBe(
      'This browser can’t open USB scales. Use Chrome or Edge on the counter PC.',
    );
    expect(fake.calls).toEqual([]);
  });

  it('Connect USB scale: picker, scale on, popover closes, toast', async () => {
    useScaleStore.getState().setConnection('disconnected', 'webserial');
    useScaleStore.getState().setEnabled(false);
    const card = await openDevices();
    await userEvent.click(within(card).getByRole('button', { name: 'Connect USB scale' }));
    expect(fake.calls).toEqual(['connect:true']);
    expect(toast()).toBe('Scale connected over USB');
    expect(useScaleStore.getState().enabled).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Counter devices' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scale · USB' })).toBeInTheDocument();
  });

  it('a cancelled port picker toasts "Scale not connected"', async () => {
    useScaleStore.getState().setConnection('disconnected', 'webserial');
    fake.connectResult = 'disconnected';
    const card = await openDevices();
    expect(card).toHaveTextContent('Not connected · connect the scale over USB');
    await userEvent.click(within(card).getByRole('button', { name: 'Connect USB scale' }));
    expect(toast()).toBe('Scale not connected');
  });

  it('Disconnect forgets the port and toasts', async () => {
    useScaleStore.getState().setConnection('connected', 'webserial');
    const card = await openDevices();
    expect(card).toHaveTextContent('Connected over USB · weight comes in by itself');
    await userEvent.click(within(card).getByRole('button', { name: 'Disconnect' }));
    expect(fake.calls).toEqual(['disconnect:true']);
    expect(toast()).toBe('Scale disconnected · weights are typed by hand');
    expect(within(card).getByRole('button', { name: 'Connect USB scale' })).toBeInTheDocument();
  });

  it('"Turn off · type weights" turns the scale off and keeps the preference', async () => {
    useScaleStore.getState().setConnection('connected', 'webserial');
    const card = await openDevices();
    await userEvent.click(within(card).getByRole('button', { name: 'Turn off · type weights' }));
    expect(card).toHaveTextContent('Off · weights are typed by hand');
    expect(readPrefs().scaleEnabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Scale off' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Turn on' })).toBeInTheDocument();
  });

  it('turns sounds off and on, kept in the preferences', async () => {
    const card = await openDevices();
    await userEvent.click(within(card).getByRole('button', { name: 'Turn off sounds' }));
    expect(card).toHaveTextContent('Off · no beeps');
    expect(readPrefs().soundsMuted).toBe(true);
    await userEvent.click(within(card).getByRole('button', { name: 'Turn on sounds' }));
    expect(card).toHaveTextContent('On · beeps for add, sale and error');
    expect(readPrefs().soundsMuted).toBe(false);
  });

  it('reads the sounds preference saved earlier', async () => {
    writePrefs({ scaleEnabled: true, soundsMuted: true });
    const card = await openDevices();
    expect(card).toHaveTextContent('Off · no beeps');
  });

  it('Print test bill closes the popover and toasts "Test bill printed"', async () => {
    const card = await openDevices();
    await userEvent.click(within(card).getByRole('button', { name: 'Print test bill' }));
    expect(screen.queryByRole('dialog', { name: 'Counter devices' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(toast()).toBe('Test bill printed');
    });
  });

  it('Print test bill without the device config toasts the printer failure', async () => {
    server.use(http.get('/api/pos/v1/device', () => HttpResponse.json({}, { status: 500 })));
    const card = await openDevices();
    await userEvent.click(within(card).getByRole('button', { name: 'Print test bill' }));
    await waitFor(() => {
      expect(toast()).toBe('Printer not found. Check the printer and try again.');
    });
  });

  it('clicking outside closes it', async () => {
    await openDevices();
    await userEvent.click(screen.getByRole('button', { name: 'Close counter devices' }));
    expect(screen.queryByRole('dialog', { name: 'Counter devices' })).not.toBeInTheDocument();
  });
});
