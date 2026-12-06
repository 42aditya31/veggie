import { describe, expect, it } from 'vitest';

import { formatTime, initials } from './format';

describe('formatTime (05 §C.0 "Numbers & dates")', () => {
  it('writes the Asia/Kolkata time as "7:42 PM", whatever the machine zone', () => {
    expect(formatTime('2026-11-28T14:12:00.000Z')).toBe('7:42 PM');
    expect(formatTime(new Date('2026-11-28T01:45:00.000Z'))).toBe('7:15 AM');
  });
});

describe('initials (sign-in avatars, POS v3 L189)', () => {
  it('takes the first letter of the first two words', () => {
    expect(initials('Ramesh Yadav')).toBe('RY');
    expect(initials('Sunita')).toBe('S');
    expect(initials('  Pooja   Kadam ')).toBe('PK');
  });
});
