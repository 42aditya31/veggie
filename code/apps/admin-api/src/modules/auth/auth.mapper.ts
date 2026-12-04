import { AdminRole, type MeResponse } from '@vp/admin-contracts';

import { SESSION_IDLE_MS } from '@/config/constants';
import { permissionList } from '@/shared/permissions';

export interface SessionUser {
  id: number;
  name: string;
  /** As stored; the CHECK constraint allows only owner | manager, parsed here. */
  role: string;
  mobile: string;
  expiresAt: Date;
}

/** Body of `POST /auth/login` and `GET /auth/me` (04 §C.1). */
export function toMeResponse(user: SessionUser): MeResponse {
  const role = AdminRole.parse(user.role);
  return {
    user: { id: user.id, name: user.name, role, mobile: user.mobile },
    permissions: permissionList(role),
    session: {
      expiresAt: user.expiresAt.toISOString(),
      idleTimeoutSeconds: SESSION_IDLE_MS / 1000,
    },
  };
}
