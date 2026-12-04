import { ErrorEnvelope } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import {
  PAIRING_CODE_ALPHABET,
  PairingCodeResponse,
  ReceiveUdhaarRequest,
  receiveUdhaarPayment,
  ReceiveUdhaarResponse,
  ResetCashierPinResponse,
} from '../src';
import { customersFixtures, posAdminFixtures } from '../src/fixtures';

describe('udhaar payments (04 #30)', () => {
  it('takes an Idempotency-Key and a positive amount', () => {
    expect(receiveUdhaarPayment.idempotency).toBe('header');
    const issue = ReceiveUdhaarRequest.safeParse({ amountPaise: 0 });
    expect(issue.error?.issues[0]?.message).toBe('Enter an amount');
  });

  it('has example data that matches', () => {
    const f = customersFixtures;
    expect(() => ReceiveUdhaarRequest.parse(f.udhaarRequest)).not.toThrow();
    expect(() => ReceiveUdhaarResponse.parse(f.udhaarResponse)).not.toThrow();
    expect(() => ErrorEnvelope.parse(f.udhaarInvalid422)).not.toThrow();
  });
});

describe('pairing codes and PIN resets (04 #75, #81)', () => {
  it('uses letters and digits that are hard to mix up', () => {
    expect(PAIRING_CODE_ALPHABET).not.toMatch(/[ILO01]/);
    expect(() => PairingCodeResponse.parse(posAdminFixtures.pairingCodeResponse)).not.toThrow();
    expect(
      PairingCodeResponse.safeParse({ code: 'O0IL-3XTP', expiresAt: '2026-12-02T06:15:00.000Z' })
        .success,
    ).toBe(false);
    expect(() => ResetCashierPinResponse.parse(posAdminFixtures.pinResetResponse)).not.toThrow();
  });
});
