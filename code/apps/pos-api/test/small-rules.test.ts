import { AppError } from '@vp/server-core';
import { describe, expect, it } from 'vitest';

import { decodeCursor, encodeCursor, likePattern } from '@/modules/bills/bills.service';
import { approvalReasonText } from '@/modules/edits/approval';
import { lockEnd } from '@/modules/session/pin-guard';

const MIN = 60_000;

describe('approvalReasonText ([Confirmed] L311)', () => {
  it('names the reason', () => {
    expect(approvalReasonText('billed_by_other', 'Ramesh', 5999)).toBe('Billed by Ramesh');
    expect(approvalReasonText('void', 'Ramesh', 5999)).toBe('Removing every item voids the bill');
    expect(approvalReasonText('refund_above_limit', 'Ramesh', 5999)).toBe('Refund above ₹59.99');
  });
});

describe('lockEnd (02 §6.2: 5 wrong PINs in 10 minutes lock for 5)', () => {
  const at = (...minutes: number[]) => minutes.map((m) => m * MIN);
  const now = (minute: number) => new Date(minute * MIN);

  it('4 failures never lock', () => {
    expect(lockEnd(at(0, 1, 2, 3), now(3))).toBeNull();
  });

  it('the 5th failure within 10 minutes locks for 5 minutes from it', () => {
    expect(lockEnd(at(0, 1, 2, 3, 4), now(4))).toEqual(new Date(9 * MIN));
  });

  it('exactly 10 minutes between the 1st and 5th still locks', () => {
    expect(lockEnd(at(0, 1, 2, 3, 10), now(10))).toEqual(new Date(15 * MIN));
  });

  it('5 failures spread over more than 10 minutes do not lock', () => {
    expect(lockEnd(at(0, 3, 6, 9, 10.01), now(11))).toBeNull();
  });

  it('a lock that has run out is over', () => {
    expect(lockEnd(at(0, 1, 2, 3, 4), now(9))).toBeNull();
  });

  it('a later run of 5 inside a longer list locks', () => {
    expect(lockEnd(at(0, 20, 21, 22, 23, 24), now(24))).toEqual(new Date(29 * MIN));
  });
});

describe('bill history cursor (06 §C.9)', () => {
  it('round-trips the keyset', () => {
    const at = new Date('2026-12-04T06:00:00.000Z');
    expect(decodeCursor(encodeCursor(at, 42))).toEqual({ createdAt: at, id: 42 });
  });

  it('refuses a cursor it did not make', () => {
    const code = (cursor: string) => {
      try {
        decodeCursor(cursor);
      } catch (error) {
        if (error instanceof AppError) return error.code;
      }
      return 'none';
    };
    expect(code('not-a-cursor')).toBe('VALIDATION_FAILED');
    expect(
      code(
        Buffer.from(JSON.stringify({ k: ['2026-12-04T06:00:00.000Z', -1] })).toString('base64url'),
      ),
    ).toBe('VALIDATION_FAILED');
  });
});

describe('likePattern (06 §F.5)', () => {
  it('makes \\, % and _ literal and matches anywhere', () => {
    expect(likePattern('VP-C')).toBe('%VP-C%');
    expect(likePattern('50%_off\\')).toBe('%50\\%\\_off\\\\%');
  });
});
