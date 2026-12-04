import type { Database } from '@vp/database';
import {
  type DeviceConfigResponse,
  type HeartbeatResponse,
  type PairDeviceResponse,
  PrinterWidthMm,
} from '@vp/pos-contracts';
import { sql } from 'kysely';

import type { Env } from '@/config/env';
import type { OutboxRepository } from '@/modules/outbox/outbox.repository';
import { closeInvalidSessions } from '@/modules/session/session-closer';
import { sessionEndedMessage } from '@/modules/session/session-reasons';
import type { SessionValidator } from '@/modules/session/session-validator';
import type { DeviceContext } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { deviceNotPaired, pairingCodeInvalid } from '@/shared/errors';
import { pairingCodeHash, randomToken, type TokenHasher } from '@/shared/tokens';
import { inTransaction } from '@/shared/transaction';

export interface DeviceDeps {
  db: Database;
  outbox: OutboxRepository;
  validator: SessionValidator;
  clock: Clock;
  hashToken: TokenHasher;
  env: Pick<Env, 'MIN_CLIENT_VERSION'>;
}

/** Device pairing (06 §C.1), counter configuration (§C.13) and the heartbeat (§B.9). */
export function createDeviceService(d: DeviceDeps) {
  return {
    /**
     * Binds this browser to the terminal the code was made for. One valid device per terminal
     * (PB-OQ-1): earlier devices, and this browser's old one, are revoked and their sessions end.
     */
    async pair(input: {
      pairingCode: string;
      userAgent: string;
      oldDeviceToken: string | undefined;
      requestId: string;
    }): Promise<{ response: PairDeviceResponse; token: string }> {
      const now = d.clock.now();
      const token = randomToken();
      const oldDevice = input.oldDeviceToken
        ? await d.validator.resolveDevice(d.hashToken(input.oldDeviceToken))
        : null;

      const response = await inTransaction(d.db, async (trx) => {
        const code = await trx
          .selectFrom('staff.terminal_pairing_codes')
          .select(['id', 'terminal_id'])
          .where('code_hash', '=', pairingCodeHash(input.pairingCode))
          .where('consumed_at', 'is', null)
          .where('expires_at', '>', now)
          .forUpdate()
          .executeTakeFirst();
        if (!code) throw pairingCodeInvalid();

        // A plain read: vp_pos_app may not lock staff.terminals (Appendix Z-18).
        const terminal = await trx
          .selectFrom('staff.terminals')
          .select(['code', 'name', 'location', 'printer_width_mm', 'device_epoch'])
          .where('id', '=', code.terminal_id)
          .executeTakeFirstOrThrow();

        await trx
          .updateTable('sales.terminal_devices')
          .set({ revoked_at: now })
          .where('revoked_at', 'is', null)
          .where((eb) =>
            eb.or([
              eb('terminal_id', '=', code.terminal_id),
              ...(oldDevice ? [eb('id', '=', oldDevice.deviceId)] : []),
            ]),
          )
          .execute();
        await closeInvalidSessions(trx, d.outbox, now);

        const device = await trx
          .insertInto('sales.terminal_devices')
          .values({
            terminal_id: code.terminal_id,
            token_hash: d.hashToken(token),
            device_epoch_at_pairing: terminal.device_epoch,
            user_agent: input.userAgent,
            paired_at: now,
            last_seen_at: now,
          })
          .returning('id')
          .executeTakeFirstOrThrow();

        await trx
          .updateTable('staff.terminal_pairing_codes')
          .set({ consumed_at: now, consumed_by_device_id: device.id })
          .where('id', '=', code.id)
          .execute();

        await trx
          .insertInto('platform.audit_log')
          .values({
            actor_type: 'system',
            action: 'terminal.paired',
            entity_type: 'terminal',
            entity_id: terminal.code,
            after: JSON.stringify({ deviceId: device.id, userAgent: input.userAgent }),
            request_id: input.requestId,
            created_at: now,
          })
          .execute();

        await d.outbox.insertEvents(trx, [
          {
            type: 'terminal_device.paired',
            entityType: 'terminal',
            entityId: terminal.code,
            cashierId: null,
            terminalId: code.terminal_id,
            payload: {
              terminalCode: terminal.code,
              deviceId: device.id,
              userAgent: input.userAgent,
            },
            createdAt: now,
          },
        ]);

        return {
          terminal: {
            code: terminal.code,
            name: terminal.name,
            location: terminal.location,
            printerWidthMm: PrinterWidthMm.parse(terminal.printer_width_mm),
          },
        };
      });
      return { response, token };
    },

    async config(device: DeviceContext): Promise<DeviceConfigResponse> {
      const row = await d.db
        .selectFrom('sales.terminal_devices as dv')
        .innerJoin('staff.terminals as t', 't.id', 'dv.terminal_id')
        .crossJoin('platform.store_settings as s')
        .select([
          'dv.id as deviceId',
          'dv.paired_at as pairedAt',
          't.code',
          't.name',
          't.location',
          't.printer_width_mm as printerWidthMm',
          's.shop_name as shopName',
          's.shop_phone as shopPhone',
          's.shop_address as shopAddress',
          's.upi_id as upiId',
          's.gst_mode as gstMode',
          's.gstin',
        ])
        .where('dv.id', '=', device.deviceId)
        .executeTakeFirst();
      if (!row) throw deviceNotPaired();
      return {
        terminal: {
          code: row.code,
          name: row.name,
          location: row.location,
          printerWidthMm: PrinterWidthMm.parse(row.printerWidthMm),
        },
        shop: {
          name: row.shopName,
          phone: row.shopPhone,
          address: row.shopAddress,
          upiId: row.upiId,
          gstMode: row.gstMode === 'regular' ? 'regular' : 'none',
          gstin: row.gstin,
        },
        device: { id: row.deviceId, pairedAt: row.pairedAt.toISOString() },
      };
    },

    /**
     * Every 20 s (06 §B.9): marks the device seen, clears an outage (with
     * `terminal.heartbeat_restored`), and reports the session state so a counter that missed
     * `session.ended` notices. Never answers 401 SESSION_ENDED.
     */
    async heartbeat(input: {
      device: DeviceContext;
      deviceToken: string;
      sessionToken: string | undefined;
      appVersion: string;
    }): Promise<HeartbeatResponse> {
      const now = d.clock.now();
      await inTransaction(d.db, async (trx) => {
        const seen = await sql<{ was_offline: boolean }>`
          with old as (
            select id, offline_since from sales.terminal_devices where id = ${input.device.deviceId} for update
          )
          update sales.terminal_devices dv
             set last_seen_at = ${now}, app_version = ${input.appVersion}, offline_since = null
            from old
           where dv.id = old.id
       returning old.offline_since is not null as was_offline`.execute(trx);
        if (seen.rows[0]?.was_offline === true) {
          await d.outbox.insertEvents(trx, [
            {
              type: 'terminal.heartbeat_restored',
              entityType: 'terminal',
              entityId: input.device.terminalCode,
              cashierId: null,
              terminalId: input.device.terminalId,
              payload: { terminalCode: input.device.terminalCode },
              createdAt: now,
            },
          ]);
        }
      });

      let session: HeartbeatResponse['session'] = { state: 'none' };
      if (input.sessionToken !== undefined) {
        const check = await d.validator.check(
          d.hashToken(input.sessionToken),
          d.hashToken(input.deviceToken),
        );
        if (check.state === 'active') {
          await d.db
            .updateTable('sales.terminal_sessions')
            .set({ last_seen_at: now })
            .where('id', '=', check.actor.sessionId)
            .execute();
          session = { state: 'active' };
        } else if (check.state === 'ended' || check.state === 'device_revoked') {
          const reason = check.state === 'ended' ? check.reason : 'device_revoked';
          const message = sessionEndedMessage(reason);
          session = { state: 'ended', reason, ...(message === null ? {} : { message }) };
        }
      }
      return {
        serverTime: now.toISOString(),
        minClientVersion: d.env.MIN_CLIENT_VERSION,
        session,
      };
    },
  };
}

export type DeviceService = ReturnType<typeof createDeviceService>;
