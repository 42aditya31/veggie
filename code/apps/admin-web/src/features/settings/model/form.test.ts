import { settingsFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { areaLine, formFromSettings, seriesLabel, toUpdateRequest, validateSettings } from './form';

const settings = settingsFixtures.settings;

describe('settings form (03 C.17)', () => {
  it('fills the editable fields as typed text', () => {
    expect(formFromSettings(settings)).toEqual({
      shopName: 'Veggie Point',
      shopPhone: '+91 98200 12345',
      shopAddress: 'Shop 4, Green Market Road, Andheri West, Mumbai 400053',
      gstin: '',
      upiId: 'veggiepoint@okaxis',
      editLimit: '500',
    });
  });

  it('sends only the changed fields; the GSTIN only while Regular', () => {
    const form = formFromSettings(settings);
    expect(toUpdateRequest(form, settings)).toEqual({});
    expect(
      toUpdateRequest({ ...form, shopName: 'Veggie Point Andheri', editLimit: '750' }, settings),
    ).toEqual({
      shopName: 'Veggie Point Andheri',
      editLimitPaise: 75_000,
    });
    expect(toUpdateRequest({ ...form, gstin: '27AAAPL1234C1Z5' }, settings)).toEqual({});
    const regular = { ...settings, gstMode: 'regular' as const, gstin: '27AAAPL1234C1Z5' };
    expect(
      toUpdateRequest({ ...formFromSettings(regular), gstin: '27AAAPL1234C1Z6' }, regular),
    ).toEqual({ gstin: '27AAAPL1234C1Z6' });
  });

  it('shows the first failing rule in the contract copy', () => {
    const form = formFromSettings(settings);
    expect(validateSettings({ ...form, shopName: ' ' }, settings)).toBe('Enter the shop name.');
    expect(validateSettings({ ...form, upiId: 'nope' }, settings)).toBe(
      'Enter a valid UPI ID, e.g. veggiepoint@okaxis.',
    );
    expect(validateSettings({ ...form, editLimit: '200000' }, settings)).toBe(
      'Enter an amount between ₹0 and ₹1,00,000.',
    );
    expect(validateSettings(form, settings)).toBeNull();
  });

  it('labels the series and picks the area line', () => {
    expect(seriesLabel('VP-C')).toBe('Counter bills');
    expect(seriesLabel('VP-R')).toBe('Credit notes');
    expect(seriesLabel('VP-P')).toBe('Udhaar receipts');
    expect(areaLine('Shop 4, Green Market Road\nAndheri West, Mumbai 400053')).toBe(
      'Andheri West, Mumbai 400053',
    );
  });
});
