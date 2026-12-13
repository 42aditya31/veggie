import { ErrorEnvelope } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import {
  ChangeOwnerApprovalPinRequest,
  CreateManagerRequest,
  CreateManagerResponse,
  DeactivateManagerResponse,
  LockedDetails,
  LoginRequest,
  MeResponse,
  OwnerRecoveryRefusal,
  OwnerRecoveryRequest,
  PERMISSIONS,
  PermissionMatrixResponse,
  ResetManagerPinResponse,
  SettingsConflictDetails,
  SettingsResponse,
  UpdateSettingsRequest,
} from '../src';
import { authFixtures, settingsFixtures, staffFixtures } from '../src/fixtures';

// 13 §11: every fixture parses with its schema, so MSW mocks can never drift from the contract.
describe('auth fixtures', () => {
  it('login request parses, keeping the last 10 digits of the mobile', () => {
    expect(LoginRequest.parse(authFixtures.loginRequest)).toEqual({
      mobile: '9820012345',
      pin: '123456',
    });
  });

  it('owner recovery request parses; the two PINs must match (spec 17 §2)', () => {
    expect(OwnerRecoveryRequest.parse(authFixtures.ownerRecoveryRequest).newPin).toBe('482913');
    const mismatch = OwnerRecoveryRequest.safeParse({
      ...authFixtures.ownerRecoveryRequest,
      confirmPin: '000000',
    });
    expect(mismatch.success).toBe(false);
    expect(mismatch.error?.issues[0]).toMatchObject({
      path: ['confirmPin'],
      message: "The PINs don't match.",
    });
    const blankKey = OwnerRecoveryRequest.safeParse({
      ...authFixtures.ownerRecoveryRequest,
      setupKey: '   ',
    });
    expect(blankKey.error?.issues[0]?.message).toBe('Enter the setup key.');
    expect(OwnerRecoveryRefusal.parse(authFixtures.ownerRecoveryKeyUsed.error.details).reason).toBe(
      'key_used',
    );
  });

  it('owner and manager /auth/me responses parse', () => {
    expect(MeResponse.parse(authFixtures.ownerMe).permissions).toEqual([...PERMISSIONS]);
    const manager = MeResponse.parse(authFixtures.managerMe);
    expect(manager.permissions).not.toContain('finance:view_cost_profit');
  });

  it('error examples parse as error envelopes', () => {
    for (const body of [
      authFixtures.validationFailed,
      authFixtures.invalidCredentials,
      authFixtures.locked,
      authFixtures.ownerRecoveryWrongKey,
      authFixtures.ownerRecoveryKeyUsed,
    ]) {
      expect(ErrorEnvelope.parse(body)).toEqual(body);
    }
    expect(LockedDetails.parse(authFixtures.locked.error.details)).toEqual({
      until: '2026-11-30T08:15:00.000Z',
    });
  });
});

describe('settings fixtures', () => {
  it('responses and requests parse', () => {
    expect(SettingsResponse.parse(settingsFixtures.settings)).toEqual(settingsFixtures.settings);
    expect(SettingsResponse.parse(settingsFixtures.regularGst).gstin).toBe('27ABCDE1234F1Z5');
    expect(UpdateSettingsRequest.parse(settingsFixtures.updateRequest)).toEqual(
      settingsFixtures.updateRequest,
    );
    expect(ChangeOwnerApprovalPinRequest.parse(settingsFixtures.changeApprovalPinRequest)).toEqual(
      settingsFixtures.changeApprovalPinRequest,
    );
  });

  it('error examples parse as error envelopes', () => {
    for (const body of [
      settingsFixtures.validationFailed,
      settingsFixtures.ifMatchMissing,
      settingsFixtures.preconditionFailed,
      settingsFixtures.wrongPin,
      settingsFixtures.duplicateCashierPin,
    ]) {
      expect(ErrorEnvelope.parse(body)).toEqual(body);
    }
    expect(
      SettingsConflictDetails.parse(settingsFixtures.preconditionFailed.error.details).current,
    ).toEqual(settingsFixtures.settings);
  });
});

describe('staff fixtures', () => {
  it('responses and requests parse', () => {
    const matrix = PermissionMatrixResponse.parse(staffFixtures.permissionMatrix);
    expect(matrix.permissions.map((p) => p.key)).toEqual([...PERMISSIONS]);
    expect(matrix.permissions.filter((p) => p.manager)).toHaveLength(17);
    expect(CreateManagerRequest.parse(staffFixtures.createManagerRequest)).toEqual(
      staffFixtures.createManagerRequest,
    );
    expect(CreateManagerResponse.parse(staffFixtures.createManagerResponse).user.role).toBe(
      'manager',
    );
    expect(ResetManagerPinResponse.parse(staffFixtures.resetManagerPinResponse).pin).toMatch(
      /^\d{6}$/,
    );
    expect(DeactivateManagerResponse.parse(staffFixtures.deactivateManagerResponse).active).toBe(
      false,
    );
  });

  it('error examples parse as error envelopes', () => {
    for (const body of [
      staffFixtures.duplicateAdminMobile,
      staffFixtures.employeeInactive,
      staffFixtures.employeeAlreadyHasLogin,
      staffFixtures.ownerPinResetRefused,
      staffFixtures.cannotDeactivateOwner,
    ]) {
      expect(ErrorEnvelope.parse(body)).toEqual(body);
    }
  });
});
