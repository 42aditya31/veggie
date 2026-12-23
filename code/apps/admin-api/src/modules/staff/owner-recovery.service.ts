import type { OwnerRecoveryRequest } from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import type { Logger } from '@vp/server-core';

import { OWNER_RECOVERY_MAX_FAILURES } from '@/config/constants';
import type { Clock } from '@/shared/clock';
import { ownerRecoveryRefused, wrongSetupKey } from '@/shared/errors';
import type { PinService } from '@/shared/pin';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import { setupKeyId, setupKeyMatches } from '@/shared/setup-key';
import { inTransaction } from '@/shared/transaction';

import {
  type OwnerRecoveryRepository,
  SETUP_KEY_ENTITY,
  SETUP_KEY_FAILED,
  SETUP_KEY_USED,
} from './owner-recovery.repository';
import type { StaffRepository } from './staff.repository';

export interface RecoveryContext {
  requestId: string;
  ip: string;
}

type Outcome =
  | { kind: 'reset'; ownerId: number; revokedSessions: number }
  | { kind: 'wrong_key'; failures: number }
  | { kind: 'refused'; reason: 'key_used' | 'key_switched_off' | 'no_owner' };

/**
 * Owner PIN reset with the setup key (spec 17 §2). The key's hash is in the server's
 * environment; the key itself is on paper with the owner. Each key resets the PIN once, and
 * 10 wrong tries switch it off. Both are counted in the audit log, under the key's short name,
 * so a new key starts afresh and no table is needed.
 */
export function createOwnerRecoveryService(d: {
  db: Database;
  repo: OwnerRecoveryRepository;
  staff: StaffRepository;
  audit: AuditRepository;
  pins: PinService;
  clock: Clock;
  logger: Logger;
  /** OWNER_RECOVERY_KEY_HASH; empty = the reset is off. */
  keyHash: string;
}) {
  const system = { actorType: 'system' as const, actorId: null };

  return {
    /** #100: checks the key, then sets the PIN, clears the lock and ends the owner's sessions. */
    async recover(input: OwnerRecoveryRequest, ctx: RecoveryContext): Promise<void> {
      if (d.keyHash === '') throw ownerRecoveryRefused('recovery_off');
      const keyId = setupKeyId(d.keyHash);
      const keyRight = setupKeyMatches(input.setupKey, d.keyHash);
      // Argon2 work only for the right key: a wrong one must not cost the server anything.
      const pinHash = keyRight ? await d.pins.hash(input.newPin) : null;

      const outcome = await inTransaction(d.db, async (trx): Promise<Outcome> => {
        await d.repo.lock(trx);
        const state = await d.repo.keyState(trx, keyId);
        if (state.used) return { kind: 'refused', reason: 'key_used' };
        if (state.failures >= OWNER_RECOVERY_MAX_FAILURES) {
          return { kind: 'refused', reason: 'key_switched_off' };
        }

        if (pinHash === null) {
          // Committed with the transaction, before the error is thrown below.
          await d.audit.insert(trx, {
            ...system,
            action: SETUP_KEY_FAILED,
            entityType: SETUP_KEY_ENTITY,
            entityId: keyId,
            after: { ip: ctx.ip },
            requestId: ctx.requestId,
          });
          return { kind: 'wrong_key', failures: state.failures + 1 };
        }

        const found = await d.staff.findActiveOwner(trx);
        const owner = found ? await d.staff.lockUser(trx, found.id) : undefined;
        if (owner?.role !== 'owner' || !owner.active)
          return { kind: 'refused', reason: 'no_owner' };

        await d.staff.resetPin(trx, owner.id, pinHash);
        const revokedSessions = await d.staff.revokeAllSessions(trx, owner.id, d.clock.now());
        await d.audit.insert(trx, {
          ...system,
          action: SETUP_KEY_USED,
          entityType: SETUP_KEY_ENTITY,
          entityId: keyId,
          after: { ip: ctx.ip, ownerId: owner.id },
          requestId: ctx.requestId,
        });
        await d.audit.insert(trx, {
          ...system,
          action: 'admin_user.reset_pin',
          entityType: 'admin_user',
          entityId: String(owner.id),
          after: { via: 'setup_key', ip: ctx.ip, revokedSessions },
          requestId: ctx.requestId,
        });
        return { kind: 'reset', ownerId: owner.id, revokedSessions };
      });

      switch (outcome.kind) {
        case 'reset':
          d.logger.warn(
            { keyId, ip: ctx.ip, revokedSessions: outcome.revokedSessions },
            'owner PIN reset with the setup key',
          );
          return;
        case 'wrong_key':
          d.logger.warn({ keyId, ip: ctx.ip, failures: outcome.failures }, 'wrong owner setup key');
          if (outcome.failures >= OWNER_RECOVERY_MAX_FAILURES) {
            d.logger.error({ keyId }, 'owner setup key switched off after too many wrong tries');
          }
          throw wrongSetupKey();
        case 'refused':
          throw ownerRecoveryRefused(outcome.reason);
      }
    },
  };
}

export type OwnerRecoveryService = ReturnType<typeof createOwnerRecoveryService>;
