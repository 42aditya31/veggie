import type { Database } from '@vp/database';
import { businessDate, fyCode } from '@vp/domain';
import {
  CashierRole,
  type SessionOptionsResponse,
  type SessionResponse,
  type SessionSummaryResponse,
  type SignInRequest,
  type SignInResponse,
} from '@vp/pos-contracts';

import { SESSION_RACE_RETRIES } from '@/config/constants';
import type { NumberSeriesRepository } from '@/modules/numbering/number-series.repository';
import { signedInText, signedOutText } from '@/modules/outbox/activity-text';
import type { OutboxRepository, PosEvent } from '@/modules/outbox/outbox.repository';
import type { Actor, DeviceContext } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import {
  busyRetry,
  fieldInvalid,
  pinLocked,
  SIGN_IN_MESSAGES,
  terminalAssignedToOther,
  terminalLocked,
  terminalNotPaired,
  wrongPin,
} from '@/shared/errors';
import { uniqueViolation } from '@/shared/pg-error-map';
import { randomToken, type TokenHasher } from '@/shared/tokens';
import { inTransaction } from '@/shared/transaction';

import type { PinGuard } from './pin-guard';
import type { PinVerifier } from './pin-verifier';
import { type EndedSession, endedSessionEvents } from './session-closer';

const PIN_PATTERN = /^\d{4}$/;
const OPEN_SESSION_CONSTRAINTS = new Set([
  'terminal_sessions_one_open_per_terminal',
  'terminal_sessions_one_open_per_cashier',
]);

/** Thrown inside the sign-in transaction when Admin changed the counter meanwhile. */
class SignInRefused extends Error {
  constructor(readonly refusal: Error) {
    super('sign-in refused');
  }
}

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

export interface SessionDeps {
  db: Database;
  outbox: OutboxRepository;
  series: NumberSeriesRepository;
  clock: Clock;
  pinVerifier: PinVerifier;
  pinGuard: PinGuard;
  hashToken: TokenHasher;
}

/** The names that can approve an edit: active Managers, then the owner (06 §C.11, Z-4). */
export async function approverNames(db: Database): Promise<string[]> {
  const managers = await db
    .selectFrom('staff.cashiers')
    .select('short_name')
    .where('active', '=', true)
    .where('role', '=', 'manager')
    .orderBy('short_name')
    .execute();
  const owner = await db
    .selectFrom('platform.store_settings')
    .select('owner_approver_name')
    .executeTakeFirst();
  return [...managers.map((m) => m.short_name), ...(owner ? [owner.owner_approver_name] : [])];
}

const sessionBlock = (actor: Actor) => ({
  session: { id: actor.sessionId, startedAt: actor.startedAt.toISOString() },
  terminal: {
    code: actor.terminalCode,
    name: actor.terminalName,
    location: actor.terminalLocation,
  },
  cashier: {
    code: actor.cashierCode,
    name: actor.name,
    shortName: actor.shortName,
    role: actor.role,
  },
});

/** Sign-in options (06 §C.2), sign-in (§C.3), sign-out (§C.4), session and my day (§C.12). */
export function createSessionService(d: SessionDeps) {
  /** The checks that need no PIN, in the confirmed order (06 §C.3 #1–#6). */
  async function precheck(device: DeviceContext, input: SignInRequest) {
    const terminalCode = input.terminalCode?.trim() ?? '';
    const terminal = terminalCode
      ? await d.db
          .selectFrom('staff.terminals')
          .select(['id', 'code', 'name', 'location', 'locked', 'assigned_cashier_id'])
          .where('code', '=', terminalCode)
          .executeTakeFirst()
      : undefined;
    if (!terminal) throw fieldInvalid('terminalCode', SIGN_IN_MESSAGES.pickCounter);
    if (terminal.id !== device.terminalId) throw terminalNotPaired(device.terminalName);
    if (terminal.locked) throw terminalLocked();

    const cashierCode = input.cashierCode?.trim() ?? '';
    const cashier = cashierCode
      ? await d.db
          .selectFrom('staff.cashiers')
          .select(['id', 'code', 'name', 'short_name', 'role', 'pin_hash', 'active'])
          .where('code', '=', cashierCode)
          .where('active', '=', true)
          .executeTakeFirst()
      : undefined;
    if (!cashier) throw fieldInvalid('cashierCode', SIGN_IN_MESSAGES.pickName);

    const pin = input.pin ?? '';
    if (!PIN_PATTERN.test(pin)) throw fieldInvalid('pin', SIGN_IN_MESSAGES.enterPin);

    if (terminal.assigned_cashier_id !== null && terminal.assigned_cashier_id !== cashier.id) {
      const assigned = await d.db
        .selectFrom('staff.cashiers')
        .select('short_name')
        .where('id', '=', terminal.assigned_cashier_id)
        .executeTakeFirst();
      throw terminalAssignedToOther(assigned?.short_name ?? 'another cashier');
    }
    return { terminal, cashier, pin };
  }

  /** The sign-in transaction (14 §6 "Sign in cashier"); a race on the open-session indexes retries. */
  async function openSession(
    device: DeviceContext,
    terminalId: number,
    cashierId: number,
    tokenHash: Buffer,
    now: Date,
  ) {
    return inTransaction(d.db, async (trx) => {
      const terminal = await trx
        .selectFrom('staff.terminals')
        .select(['code', 'name', 'location', 'locked', 'session_epoch', 'assigned_cashier_id'])
        .where('id', '=', terminalId)
        .executeTakeFirstOrThrow();
      if (terminal.locked) throw new SignInRefused(terminalLocked());
      const cashier = await trx
        .selectFrom('staff.cashiers')
        .select(['code', 'name', 'short_name', 'role', 'active', 'credential_version'])
        .where('id', '=', cashierId)
        .executeTakeFirstOrThrow();
      if (!cashier.active) {
        throw new SignInRefused(fieldInvalid('cashierCode', SIGN_IN_MESSAGES.pickName));
      }
      await refuseIfAssignedElsewhere(trx, terminal.assigned_cashier_id, cashierId);

      const endedRows = await trx
        .updateTable('sales.terminal_sessions as s')
        .set((eb) => ({
          ended_at: now,
          last_seen_at: now,
          ended_reason: eb
            .case()
            .when('s.terminal_id', '=', terminalId)
            .then('taken_over')
            .else('signed_in_elsewhere')
            .end(),
        }))
        .from('staff.terminals as t')
        .whereRef('t.id', '=', 's.terminal_id')
        .where('s.ended_at', 'is', null)
        .where((eb) =>
          eb.or([eb('s.terminal_id', '=', terminalId), eb('s.cashier_id', '=', cashierId)]),
        )
        .returning(['s.id', 's.terminal_id', 't.code', 's.cashier_id', 's.ended_reason'])
        .execute();

      const session = await trx
        .insertInto('sales.terminal_sessions')
        .values({
          terminal_id: terminalId,
          cashier_id: cashierId,
          device_id: device.deviceId,
          token_hash: tokenHash,
          session_epoch_at_start: terminal.session_epoch,
          credential_version_at_start: cashier.credential_version,
          started_at: now,
          last_seen_at: now,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      const ended = await withCashierCodes(trx, endedRows);
      const events: PosEvent[] = [
        ...endedSessionEvents(ended, now),
        {
          type: 'terminal_session.changed',
          entityType: 'terminal',
          entityId: terminal.code,
          cashierId,
          terminalId,
          payload: {
            terminalCode: terminal.code,
            cashierCode: cashier.code,
            sessionId: session.id,
            change: 'started',
          },
          activity: { type: 'pos', text: signedInText(cashier.short_name, terminal.name) },
          createdAt: now,
        },
      ];
      await d.outbox.insertEvents(trx, events);

      // Final re-read under a new statement snapshot: Admin may have locked or reassigned.
      const latest = await trx
        .selectFrom('staff.terminals')
        .select(['locked', 'session_epoch', 'assigned_cashier_id'])
        .where('id', '=', terminalId)
        .executeTakeFirstOrThrow();
      if (latest.locked) throw new SignInRefused(terminalLocked());
      await refuseIfAssignedElsewhere(trx, latest.assigned_cashier_id, cashierId);
      if (latest.session_epoch !== terminal.session_epoch) throw new SignInRefused(busyRetry());

      return {
        session: { id: session.id, startedAt: now.toISOString() },
        terminal: { code: terminal.code, name: terminal.name, location: terminal.location },
        cashier: {
          code: cashier.code,
          name: cashier.name,
          shortName: cashier.short_name,
          role: CashierRole.parse(cashier.role),
        },
      } satisfies SignInResponse;
    });
  }

  async function refuseIfAssignedElsewhere(
    db: Database,
    assignedCashierId: number | null,
    cashierId: number,
  ): Promise<void> {
    if (assignedCashierId === null || assignedCashierId === cashierId) return;
    const assigned = await db
      .selectFrom('staff.cashiers')
      .select('short_name')
      .where('id', '=', assignedCashierId)
      .executeTakeFirst();
    throw new SignInRefused(terminalAssignedToOther(assigned?.short_name ?? 'another cashier'));
  }

  async function withCashierCodes(
    db: Database,
    rows: readonly {
      id: number;
      terminal_id: number;
      code: string;
      cashier_id: number;
      ended_reason: string | null;
    }[],
  ): Promise<EndedSession[]> {
    if (rows.length === 0) return [];
    const cashiers = await db
      .selectFrom('staff.cashiers')
      .select(['id', 'code'])
      .where(
        'id',
        'in',
        rows.map((r) => r.cashier_id),
      )
      .execute();
    const codeOf = new Map(cashiers.map((c) => [c.id, c.code]));
    return rows.map((r) => ({
      id: r.id,
      terminalId: r.terminal_id,
      terminalCode: r.code,
      cashierId: r.cashier_id,
      cashierCode: codeOf.get(r.cashier_id) ?? '',
      reason: r.ended_reason === 'taken_over' ? 'taken_over' : 'signed_in_elsewhere',
    }));
  }

  return {
    async options(device: DeviceContext): Promise<SessionOptionsResponse> {
      const terminals = await d.db
        .selectFrom('staff.terminals as t')
        .leftJoin('sales.terminal_sessions as s', (join) =>
          join.onRef('s.terminal_id', '=', 't.id').on('s.ended_at', 'is', null),
        )
        .leftJoin('staff.cashiers as c', 'c.id', 's.cashier_id')
        .leftJoin('staff.cashiers as a', 'a.id', 't.assigned_cashier_id')
        .select([
          't.id',
          't.code',
          't.name',
          't.location',
          't.locked',
          'c.code as sessionCashierCode',
          'c.short_name as sessionCashierShort',
          'a.code as assignedCashierCode',
        ])
        .orderBy('t.code')
        .execute();
      const cashiers = await d.db
        .selectFrom('staff.cashiers')
        .select(['code', 'name', 'short_name', 'role'])
        .where('active', '=', true)
        .orderBy((eb) => eb.fn('lower', ['name']))
        .execute();
      return {
        pairedTerminalCode: device.terminalCode,
        terminals: terminals.map((t) => ({
          code: t.code,
          name: t.name,
          location: t.location,
          status: t.locked ? 'locked' : t.sessionCashierCode === null ? 'free' : 'in_use',
          inUseBy:
            t.sessionCashierCode === null || t.sessionCashierShort === null
              ? null
              : { cashierCode: t.sessionCashierCode, shortName: t.sessionCashierShort },
          assignedCashierCode: t.assignedCashierCode,
          selectable: t.id === device.terminalId && !t.locked,
        })),
        cashiers: cashiers.map((c) => ({
          code: c.code,
          name: c.name,
          shortName: c.short_name,
          role: CashierRole.parse(c.role),
        })),
      };
    },

    /** Returns the response and the new `vp_pos_sid` token. */
    async signIn(
      device: DeviceContext,
      input: SignInRequest,
    ): Promise<{ response: SignInResponse; token: string }> {
      const { terminal, cashier, pin } = await precheck(device, input);
      const now = d.clock.now();
      const scope = { kind: 'sign_in' as const, terminalId: terminal.id, cashierId: cashier.id };
      const lastSuccess = await d.db
        .selectFrom('sales.terminal_sessions')
        .select((eb) => eb.fn.max('started_at').as('at'))
        .where('terminal_id', '=', terminal.id)
        .where('cashier_id', '=', cashier.id)
        .executeTakeFirst();
      const until = await d.pinGuard.lockedUntil(d.db, scope, now, lastSuccess?.at ?? null);
      if (until) throw pinLocked(until);

      if (!(await d.pinVerifier.verify(cashier.pin_hash, pin))) {
        // The wrong PIN is answered as such; the lock applies from the next attempt (06 §C.3).
        await d.pinGuard.recordFailure(d.db, scope, device.deviceId, now);
        throw wrongPin();
      }

      const token = randomToken();
      for (let attempt = 0; ; attempt += 1) {
        try {
          const response = await openSession(
            device,
            terminal.id,
            cashier.id,
            d.hashToken(token),
            now,
          );
          return { response, token };
        } catch (error) {
          if (error instanceof SignInRefused) throw error.refusal;
          const constraint = uniqueViolation(error);
          if (constraint === undefined || !OPEN_SESSION_CONSTRAINTS.has(constraint)) throw error;
          if (attempt >= SESSION_RACE_RETRIES) throw busyRetry();
          await pause(20 + Math.floor(Math.random() * 40));
        }
      }
    },

    /** Ends this device's session for the token, if still open. Idempotent (06 §C.4). */
    async signOut(device: DeviceContext, sessionToken: string | undefined): Promise<void> {
      if (sessionToken === undefined) return;
      const now = d.clock.now();
      await inTransaction(d.db, async (trx) => {
        const row = await trx
          .updateTable('sales.terminal_sessions')
          .set({ ended_at: now, ended_reason: 'signed_out', last_seen_at: now })
          .where('token_hash', '=', d.hashToken(sessionToken))
          .where('device_id', '=', device.deviceId)
          .where('ended_at', 'is', null)
          .returning(['id', 'terminal_id', 'cashier_id'])
          .executeTakeFirst();
        if (!row) return;
        const names = await trx
          .selectFrom('staff.terminals as t')
          .crossJoin('staff.cashiers as c')
          .select([
            't.code as terminalCode',
            't.name as terminalName',
            'c.code as cashierCode',
            'c.short_name as shortName',
          ])
          .where('t.id', '=', row.terminal_id)
          .where('c.id', '=', row.cashier_id)
          .executeTakeFirstOrThrow();
        await d.outbox.insertEvents(trx, [
          {
            type: 'terminal_session.changed',
            entityType: 'terminal',
            entityId: names.terminalCode,
            cashierId: row.cashier_id,
            terminalId: row.terminal_id,
            payload: {
              terminalCode: names.terminalCode,
              cashierCode: names.cashierCode,
              sessionId: row.id,
              change: 'ended',
              reason: 'signed_out',
            },
            activity: { type: 'pos', text: signedOutText(names.shortName, names.terminalName) },
            createdAt: now,
          },
        ]);
      });
    },

    async current(actor: Actor): Promise<SessionResponse> {
      const settings = await d.db
        .selectFrom('platform.store_settings')
        .select('edit_limit_paise')
        .executeTakeFirstOrThrow();
      return {
        ...sessionBlock(actor),
        edit: { limitPaise: settings.edit_limit_paise, approverNames: await approverNames(d.db) },
      };
    },

    /** "My bills today" and "My sales" for today's business date only (PB-OQ-4). */
    async summary(actor: Actor): Promise<SessionSummaryResponse> {
      const today = businessDate(d.clock.now());
      const row = await d.db
        .selectFrom('sales.bills')
        .select((eb) => [
          eb.fn.countAll<string>().as('count'),
          eb.fn.coalesce(eb.fn.sum<string>('total_paise'), eb.lit(0)).as('total'),
        ])
        .where('cashier_id', '=', actor.cashierId)
        .where('business_date', '=', today)
        .where('status', '<>', 'voided')
        .executeTakeFirstOrThrow();
      return {
        ...sessionBlock(actor),
        billsToday: Number(row.count),
        salesTodayPaise: Number(row.total),
        nextBillNoPreview: await d.series.peek(d.db, 'VP-C', fyCode(today)),
      };
    },
  };
}

export type SessionService = ReturnType<typeof createSessionService>;
