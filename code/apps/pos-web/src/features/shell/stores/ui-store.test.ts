import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resetUiStore, useUiStore } from './ui-store';

const ui = () => useUiStore.getState();

beforeEach(() => {
  resetUiStore();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('ui store (05 §B.4, §B.5.5)', () => {
  it('starts booting with every layer closed', () => {
    expect(ui().screen).toEqual({ kind: 'booting' });
    expect(ui().popover).toEqual({ kind: 'none' });
    expect(ui().blocking).toEqual({ kind: 'none' });
  });

  it('I1: leaving billing closes the layers above the screen', () => {
    ui().toBilling();
    ui().togglePopover('cashierMenu');
    ui().toSignIn('Counter locked from the back office');
    expect(ui().screen).toEqual({ kind: 'signIn', notice: 'Counter locked from the back office' });
    expect(ui().popover).toEqual({ kind: 'none' });
    expect(ui().panel).toEqual({ kind: 'none' });
    expect(ui().history).toEqual({ kind: 'closed' });
    expect(ui().modal).toEqual({ kind: 'none' });
  });

  it('goes to pairing with an optional notice', () => {
    ui().toPairing(null);
    expect(ui().screen).toEqual({ kind: 'pairing', notice: null });
  });

  it('I4: opening a popover closes the other; toggling the same one closes it', () => {
    ui().toBilling();
    ui().togglePopover('cashierMenu');
    ui().togglePopover('devices');
    expect(ui().popover).toEqual({ kind: 'devices' });
    ui().togglePopover('devices');
    expect(ui().popover).toEqual({ kind: 'none' });
  });

  it('I6: the connectivity block keeps every layer as it is', () => {
    ui().toBilling();
    ui().togglePopover('cashierMenu');
    ui().showConnectivity(1000);
    expect(ui().blocking).toEqual({ kind: 'connectivity', since: 1000, probing: false });
    expect(ui().popover).toEqual({ kind: 'cashierMenu' });
    ui().setProbing(true);
    expect(ui().blocking).toMatchObject({ probing: true });
    ui().hideConnectivity();
    expect(ui().blocking).toEqual({ kind: 'none' });
    expect(ui().screen).toEqual({ kind: 'billing' });
  });

  it('shows the connectivity block once: a second report keeps the first time', () => {
    ui().showConnectivity(1000);
    ui().showConnectivity(5000);
    expect(ui().blocking).toMatchObject({ since: 1000 });
  });

  it('a toast replaces the current one and clears after 2600 ms', () => {
    vi.useFakeTimers();
    ui().toast('First');
    ui().toast('Second');
    expect(ui().toastMessage?.text).toBe('Second');
    vi.advanceTimersByTime(2599);
    expect(ui().toastMessage?.text).toBe('Second');
    vi.advanceTimersByTime(1);
    expect(ui().toastMessage).toBeNull();
  });

  it('records update availability and requirement (05 §B.14)', () => {
    ui().setUpdateAvailable();
    ui().setUpdateRequired();
    expect(ui().updateAvailable).toBe(true);
    expect(ui().updateRequired).toBe(true);
  });
});
