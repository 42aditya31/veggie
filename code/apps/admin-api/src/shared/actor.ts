import type { AdminRole, Permission } from '@vp/admin-contracts';

import { unauthenticated } from './errors';

/** The signed-in back-office user for one request (04 §E.5), built from the session cookie. */
export interface AdminActor {
  readonly userId: number;
  readonly name: string;
  readonly role: AdminRole;
  readonly permissions: ReadonlySet<Permission>;
  readonly sessionId: number;
  /** Written to audit rows (04 §E.9). */
  readonly requestId: string;
}

/** For handlers of routes whose permission already guarantees a session (RBAC ran first). */
export function requireActor(actor: AdminActor | null): AdminActor {
  if (!actor) throw unauthenticated();
  return actor;
}
