import { describe, expect, it } from 'vitest';

import { lockedUntilLabel, loginNotice, loginUrl, safeReturnTo } from './session';

describe('safeReturnTo (03 B.5: must start with / and not //)', () => {
  it.each(['/payments?x=1', '/stock?tab=wastage', '/dashboard'])('keeps %s', (path) => {
    expect(safeReturnTo(path)).toBe(path);
  });

  it.each([
    '//evil.com',
    '/\\evil.com',
    'https://evil.com',
    'javascript:alert(1)',
    '',
    null,
    '/login',
    '/login?returnTo=/x',
  ])('falls back to /dashboard for %s', (raw) => {
    expect(safeReturnTo(raw)).toBe('/dashboard');
  });
});

describe('loginUrl', () => {
  it('carries the place to come back to', () => {
    expect(loginUrl('/products?filter=out_of_stock')).toBe(
      '/login?returnTo=%2Fproducts%3Ffilter%3Dout_of_stock',
    );
  });

  it('adds a notice', () => {
    expect(loginUrl('/stock', 'session-ended')).toBe(
      '/login?returnTo=%2Fstock&notice=session-ended',
    );
  });

  it('omits returnTo for the start page', () => {
    expect(loginUrl('/dashboard', 'signed-out')).toBe('/login?notice=signed-out');
  });
});

describe('loginNotice', () => {
  it('maps the notice codes to copy', () => {
    expect(loginNotice('session-ended')).toBe('Your session ended. Sign in again.');
    expect(loginNotice('signed-out')).toBe('You signed out.');
    expect(loginNotice('other')).toBeNull();
    expect(loginNotice(null)).toBeNull();
  });
});

describe('lockedUntilLabel (IST, h:mm AM)', () => {
  it('formats the lock end in India time', () => {
    expect(lockedUntilLabel('2026-11-30T08:15:00.000Z')).toBe('Try again after 1:45 PM');
    expect(lockedUntilLabel('2026-11-30T03:05:00.000Z')).toBe('Try again after 8:35 AM');
  });
});
