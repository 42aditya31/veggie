import type { PairingCodeResponse, ResetCashierPinResponse } from '../pos-admin';

/** Example data for #75 and #81 (13 §9). */
export const posAdminFixtures = {
  pairingCodeResponse: {
    code: 'K7QM-3XTP',
    expiresAt: '2026-12-02T06:15:00.000Z',
  } satisfies PairingCodeResponse,
  pinResetResponse: { cashierCode: 'CSH-003', pin: '4827' } satisfies ResetCashierPinResponse,
};
