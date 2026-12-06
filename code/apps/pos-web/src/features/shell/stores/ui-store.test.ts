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

describe('ui store modals and panels (05 §B.5.5)', () => {
  it('opens the weight modal, patches and shakes it, closes it', () => {
    ui().toBilling();
    ui().togglePopover('cashierMenu');
    ui().openWeight(1, 'manual', 'kg');
    expect(ui().modal).toEqual({
      kind: 'weightEntry',
      productId: 1,
      source: 'manual',
      mode: 'kg',
      entry: '',
      shake: 0,
    });
    expect(ui().popover).toEqual({ kind: 'none' });
    ui().patchModal({ entry: '1.2' });
    ui().shakeModal();
    expect(ui().modal).toMatchObject({ entry: '1.2', shake: 1 });
    ui().closeModal();
    expect(ui().modal).toEqual({ kind: 'none' });
  });

  it('opens the customer modal prefilled, and over the payment panel (I3)', () => {
    ui().toBilling();
    ui().openPayment();
    ui().openCustomer('bill', { digits: '9833344556', name: 'Asha Patil' });
    expect(ui().panel).toEqual({ kind: 'payment' });
    expect(ui().modal).toEqual({
      kind: 'customerMobile',
      mode: 'bill',
      digits: '9833344556',
      name: 'Asha Patil',
      error: null,
      shake: 0,
    });
    ui().closePanel();
    expect(ui().panel).toEqual({ kind: 'none' });
  });
});

describe('ui store sale complete (05 §C.7, I5)', () => {
  it('replaces the payment panel, closes the modal, and holds on a failed print', () => {
    ui().toBilling();
    ui().openPayment();
    ui().openCustomer('bill');
    ui().showSaleComplete('VP-C-2627-000213', 25_200);
    expect(ui().panel).toEqual({
      kind: 'saleComplete',
      billNo: 'VP-C-2627-000213',
      changePaise: 25_200,
      print: 'printing',
      held: false,
    });
    expect(ui().modal).toEqual({ kind: 'none' });
    ui().setPrintStatus('printed');
    expect(ui().panel).toMatchObject({ print: 'printed', held: false });
    ui().setPrintStatus('failed');
    expect(ui().panel).toMatchObject({ print: 'failed', held: true });
    ui().closePanel();
    ui().showSaleComplete('VP-C-2627-000214', 0);
    ui().holdSaleComplete();
    expect(ui().panel).toMatchObject({ held: true });
  });
});

describe('ui store bill history (05 §B.4.2, §C.8.1)', () => {
  it('opens on My bills, closes the weight modal and popovers (I2, I4)', () => {
    ui().toBilling();
    ui().openWeight(1, 'manual', 'kg');
    ui().openHistory();
    expect(ui().history).toEqual({ kind: 'view', scope: 'mine', q: '', selected: null });
    expect(ui().modal).toEqual({ kind: 'none' });
  });

  it('remembers scope and search for the session after closing', () => {
    ui().toBilling();
    ui().openHistory();
    ui().setScope('all');
    ui().setQuery('asha');
    ui().selectBill('VP-C-2627-000205');
    ui().closeHistory();
    expect(ui().history).toEqual({ kind: 'closed' });
    ui().openHistory();
    expect(ui().history).toEqual({ kind: 'view', scope: 'all', q: 'asha', selected: null });
  });

  it('edits with a fresh draft; scope, search and selection are inert while editing (I7)', () => {
    ui().toBilling();
    ui().openHistory();
    ui().selectBill('VP-C-2627-000205');
    ui().startEdit({ billNo: 'VP-C-2627-000205', rev: 2 });
    const h = ui().history;
    expect(h).toMatchObject({
      kind: 'edit',
      selected: 'VP-C-2627-000205',
      draft: {
        billNo: 'VP-C-2627-000205',
        expectRev: 2,
        qtyByLine: {},
        reason: 'customer_changed_mind',
        settlementMode: null,
        pin: '',
        saving: false,
      },
    });
    ui().setScope('all');
    ui().setQuery('x');
    ui().selectBill('VP-C-2627-000001');
    expect(ui().history).toMatchObject({
      kind: 'edit',
      scope: 'mine',
      q: '',
      selected: 'VP-C-2627-000205',
    });
    ui().patchDraft({ qtyByLine: { 1: 0 }, pin: '12' });
    expect(ui().history).toMatchObject({ draft: { qtyByLine: { 1: 0 }, pin: '12' } });
    ui().cancelEdit();
    expect(ui().history).toEqual({
      kind: 'view',
      scope: 'mine',
      q: '',
      selected: 'VP-C-2627-000205',
    });
  });
});
