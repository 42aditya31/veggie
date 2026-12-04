import type { Database } from '@vp/database';
import { type ApprovalReason, formatInr } from '@vp/domain';

import type { PinGuard } from '@/modules/session/pin-guard';
import type { PinVerifier } from '@/modules/session/pin-verifier';
import type { Actor } from '@/shared/actor';
import { approvalPinInvalid, pinLocked } from '@/shared/errors';

/** The reason line of the approval box ([Confirmed] L311). */
export function approvalReasonText(
  reason: ApprovalReason,
  billCashierShortName: string,
  limitPaise: number,
): string {
  switch (reason) {
    case 'billed_by_other':
      return `Billed by ${billCashierShortName}`;
    case 'void':
      return 'Removing every item voids the bill';
    case 'refund_above_limit':
      return `Refund above ${formatInr(limitPaise)}`;
  }
}

export interface Approver {
  cashierId: number | null;
  byOwner: boolean;
  /** "Sunita Rao" / "Anil Shah (owner)". */
  nameSnapshot: string;
}

/**
 * Whose PIN approves a restricted edit (06 §C.11, §F.3), outside any transaction: never the
 * actor's own, then active Managers, then the owner. Wrong PINs count towards the terminal's
 * approval lockout (PB-OQ-8).
 */
export async function resolveApprover(
  d: { db: Database; pinVerifier: PinVerifier; pinGuard: PinGuard },
  actor: Actor,
  pin: string,
  now: Date,
): Promise<Approver> {
  const scope = { kind: 'approval' as const, terminalId: actor.terminalId, cashierId: null };
  const until = await d.pinGuard.lockedUntil(d.db, scope, now, null);
  if (until) throw pinLocked(until);

  const fail = async (): Promise<never> => {
    await d.pinGuard.recordFailure(d.db, scope, actor.deviceId, now);
    throw approvalPinInvalid();
  };

  const own = await d.db
    .selectFrom('staff.cashiers')
    .select('pin_hash')
    .where('id', '=', actor.cashierId)
    .executeTakeFirst();
  if (own && (await d.pinVerifier.verify(own.pin_hash, pin))) return fail();

  const managers = await d.db
    .selectFrom('staff.cashiers')
    .select(['id', 'name', 'pin_hash'])
    .where('active', '=', true)
    .where('role', '=', 'manager')
    .where('id', '<>', actor.cashierId)
    .orderBy('id')
    .execute();
  for (const m of managers) {
    if (await d.pinVerifier.verify(m.pin_hash, pin)) {
      return { cashierId: m.id, byOwner: false, nameSnapshot: m.name };
    }
  }

  const owner = await d.db
    .selectFrom('platform.store_settings')
    .select(['owner_approval_pin_hash', 'owner_approver_name'])
    .executeTakeFirst();
  if (owner && (await d.pinVerifier.verify(owner.owner_approval_pin_hash, pin))) {
    return { cashierId: null, byOwner: true, nameSnapshot: `${owner.owner_approver_name} (owner)` };
  }
  return fail();
}
