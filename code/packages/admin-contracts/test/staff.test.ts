import { describe, expect, it } from 'vitest';

import {
  CreateManagerRequest,
  createManagerLogin,
  deactivateManager,
  getPermissionMatrix,
  resetManagerPin,
} from '../src';

const firstMessage = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('staff & roles descriptors (04 §C.14)', () => {
  it('are owner-only (staff:manage)', () => {
    for (const contract of [
      getPermissionMatrix,
      createManagerLogin,
      resetManagerPin,
      deactivateManager,
    ]) {
      expect(contract.auth).toBe('staff:manage');
    }
  });
});

describe('CreateManagerRequest (#84)', () => {
  it('trims the name and keeps the last 10 digits of the mobile', () => {
    expect(
      CreateManagerRequest.parse({ name: '  Sunita Rao ', mobile: '+91 98200 22331' }),
    ).toEqual({ name: 'Sunita Rao', mobile: '9820022331' });
    expect(
      CreateManagerRequest.parse({
        name: 'Sunita Rao',
        mobile: '9820022331',
        employeeCode: 'EMP-004',
      }),
    ).toMatchObject({ employeeCode: 'EMP-004' });
  });

  it('answers with the form copy, name first', () => {
    expect(firstMessage(CreateManagerRequest.safeParse({ name: '', mobile: '12' }))).toBe(
      'Enter the full name.',
    );
    expect(firstMessage(CreateManagerRequest.safeParse({ name: 'Sunita', mobile: '12' }))).toBe(
      'Enter a 10-digit mobile number.',
    );
  });
});
