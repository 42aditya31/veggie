import { SessionEndedReason } from '@vp/api-core';
import type { Database } from '@vp/database';

import { sessionEnded } from '@/shared/errors';

/**
 * First lock of every sale and edit (14 §6, Appendix Z-9): the cashier's own session row `FOR
 * SHARE`. It serialises against the session ender, so no bill commits after its session ended.
 */
export async function lockOwnSession(trx: Database, sessionId: number): Promise<void> {
  const row = await trx
    .selectFrom('sales.terminal_sessions')
    .select(['ended_at', 'ended_reason'])
    .where('id', '=', sessionId)
    .forShare()
    .executeTakeFirst();
  if (row?.ended_at !== null) {
    throw sessionEnded(SessionEndedReason.safeParse(row?.ended_reason).data ?? 'signed_out');
  }
}
