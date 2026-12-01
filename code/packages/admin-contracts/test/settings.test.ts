import { describe, expect, it } from 'vitest';

import {
  ChangeOwnerApprovalPinRequest,
  changeOwnerApprovalPin,
  getSettings,
  UpdateSettingsRequest,
  updateSettings,
} from '../src';

const firstMessage = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('settings descriptors (04 §C.15)', () => {
  it('lets both roles read and only settings:edit change', () => {
    expect(getSettings.auth).toBe('authenticated');
    expect(updateSettings.auth).toBe('settings:edit');
    expect(changeOwnerApprovalPin.auth).toBe('settings:edit');
  });

  it('marks PATCH /settings as needing If-Match', () => {
    expect(updateSettings.ifMatch).toBe(true);
    expect('ifMatch' in changeOwnerApprovalPin).toBe(false);
  });
});

describe('UpdateSettingsRequest (#88)', () => {
  it('accepts any subset of fields, trimmed, and drops unknown keys', () => {
    expect(UpdateSettingsRequest.parse({})).toEqual({});
    expect(
      UpdateSettingsRequest.parse({ shopName: '  Veggie Point  ', gstin: null, version: 3 }),
    ).toEqual({ shopName: 'Veggie Point', gstin: null });
  });

  it.each([
    [{ shopName: '' }, 'Enter the shop name.'],
    [{ shopName: 'x'.repeat(61) }, 'Enter the shop name.'],
    [{ shopName: 'Veggie\u0007Point' }, 'Enter the shop name.'],
    [{ shopPhone: 'call me' }, 'Enter a valid phone number.'],
    [{ shopPhone: '12345' }, 'Enter a valid phone number.'],
    [{ shopAddress: '   ' }, 'Enter the address printed on bills.'],
    [{ gstin: '27abcde1234f1z5' }, 'Enter a valid GSTIN.'],
    [{ upiId: 'veggiepoint' }, 'Enter a valid UPI ID, e.g. veggiepoint@okaxis.'],
    [{ editLimitPaise: -1 }, 'Enter an amount between ₹0 and ₹1,00,000.'],
    [{ editLimitPaise: 10_000_001 }, 'Enter an amount between ₹0 and ₹1,00,000.'],
    [{ editLimitPaise: 100.5 }, 'Enter an amount between ₹0 and ₹1,00,000.'],
  ])('rejects %j with the product message', (body, message) => {
    expect(firstMessage(UpdateSettingsRequest.safeParse(body))).toBe(message);
  });

  it('accepts the documented formats', () => {
    expect(
      UpdateSettingsRequest.safeParse({
        shopName: 'Veggie Point',
        shopPhone: '+91 98200 12345',
        shopAddress: 'Shop 4, Green Market Road, Andheri West, Mumbai 400053',
        gstMode: 'regular',
        gstin: '27ABCDE1234F1Z5',
        upiId: 'veggiepoint@okaxis',
        editLimitPaise: 10_000_000,
      }).success,
    ).toBe(true);
  });

  it('reports the first failing field in form order', () => {
    expect(firstMessage(UpdateSettingsRequest.safeParse({ upiId: 'x', shopName: '' }))).toBe(
      'Enter the shop name.',
    );
  });
});

describe('ChangeOwnerApprovalPinRequest (#89)', () => {
  it('needs the 6-digit back-office PIN first, then a 4-digit approval PIN', () => {
    expect(firstMessage(ChangeOwnerApprovalPinRequest.safeParse({ newPin: '12' }))).toBe(
      'Enter your 6-digit PIN.',
    );
    expect(
      firstMessage(
        ChangeOwnerApprovalPinRequest.safeParse({ currentPin: '123456', newPin: '12345' }),
      ),
    ).toBe('PIN must be 4 digits.');
    expect(
      ChangeOwnerApprovalPinRequest.safeParse({ currentPin: '123456', newPin: '0042' }).success,
    ).toBe(true);
  });
});
