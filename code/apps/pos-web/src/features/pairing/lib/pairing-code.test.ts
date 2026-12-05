import { describe, expect, it } from 'vitest';

import { displayPairingCode, normalisePairingCode } from './pairing-code';

describe('pairing code entry (05 §B.10)', () => {
  it('upper-cases, strips spaces and hyphens, keeps 8 characters', () => {
    expect(normalisePairingCode('k7qm 3x-tp')).toBe('K7QM3XTP');
    expect(normalisePairingCode('K7QM-3XTP-EXTRA')).toBe('K7QM3XTP');
  });

  it('shows a hyphen after the fourth character', () => {
    expect(displayPairingCode('K7Q')).toBe('K7Q');
    expect(displayPairingCode('K7QM')).toBe('K7QM');
    expect(displayPairingCode('K7QM3')).toBe('K7QM-3');
    expect(displayPairingCode('K7QM3XTP')).toBe('K7QM-3XTP');
  });
});
