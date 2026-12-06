import {
  assignTerminalCashier,
  createCashier,
  createPairingCode,
  createTerminal,
  disableCashier,
  enableCashier,
  listCashiers,
  listTerminals,
  lockTerminal,
  resetCashierPin,
  signOutTerminal,
  unlockTerminal,
  unpairTerminal,
  updateTerminal,
} from '@vp/admin-contracts';
import type { TerminalRow } from '@vp/admin-contracts';

import {
  PAIRING_CODE_RATE_LIMIT_PER_MINUTE,
  PIN_ISSUING_RATE_LIMIT_PER_MINUTE,
} from '@/config/constants';
import { ifMatchOf, setEtag } from '@/plugins/if-match';
import { requireActor } from '@/shared/actor';
import type { AdminActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { pairingLogger } from '@/shared/pairing-code';
import { routePath } from '@/shared/route-path';

import type { PosAdminService } from './pos-admin.service';

/**
 * Counters and cashiers (04 §C.13): #68–#81. The pairing code (#75), a new cashier (#78), an
 * enabled cashier (#79) and a PIN reset (#81) show a secret once, so they are rate limited (E.8).
 */
export function registerPosAdminRoutes(app: ApiInstance, service: PosAdminService): void {
  app.get(
    routePath(listTerminals),
    {
      schema: { response: { 200: listTerminals.response[200] } },
      config: { permission: listTerminals.auth },
    },
    () => service.listTerminals(),
  );

  app.post(
    routePath(createTerminal),
    {
      schema: {
        body: createTerminal.request.body,
        response: { 201: createTerminal.response[201] },
      },
      config: { permission: createTerminal.auth },
    },
    async (req, reply) => {
      const terminal = await service.createTerminal(requireActor(req.actor), req.body);
      setEtag(reply, terminal.version);
      return reply.code(201).send(terminal);
    },
  );

  app.patch(
    routePath(updateTerminal),
    {
      schema: {
        params: updateTerminal.request.params,
        body: updateTerminal.request.body,
        response: { 200: updateTerminal.response[200] },
      },
      config: { permission: updateTerminal.auth, ifMatch: updateTerminal.ifMatch },
    },
    async (req, reply) => {
      const terminal = await service.updateTerminal(
        requireActor(req.actor),
        req.params.code,
        ifMatchOf(req),
        req.body,
      );
      setEtag(reply, terminal.version);
      return terminal;
    },
  );

  app.put(
    routePath(assignTerminalCashier),
    {
      schema: {
        params: assignTerminalCashier.request.params,
        body: assignTerminalCashier.request.body,
        response: { 200: assignTerminalCashier.response[200] },
      },
      config: { permission: assignTerminalCashier.auth },
    },
    (req) => service.assignCashier(requireActor(req.actor), req.params.code, req.body.cashierCode),
  );

  const terminalActions = [
    [lockTerminal, (actor, code) => service.setLocked(actor, code, true)],
    [unlockTerminal, (actor, code) => service.setLocked(actor, code, false)],
    [signOutTerminal, (actor, code) => service.signOut(actor, code)],
    [unpairTerminal, (actor, code) => service.unpair(actor, code)],
  ] as const satisfies readonly (readonly [
    typeof lockTerminal,
    (actor: AdminActor, code: string) => Promise<TerminalRow>,
  ])[];
  for (const [contract, run] of terminalActions) {
    app.post(
      routePath(contract),
      {
        schema: { params: contract.request.params, response: { 200: contract.response[200] } },
        config: { permission: contract.auth },
      },
      (req) => run(requireActor(req.actor), req.params.code),
    );
  }

  app.get(
    routePath(listCashiers),
    {
      schema: { response: { 200: listCashiers.response[200] } },
      config: { permission: listCashiers.auth },
    },
    () => service.listCashiers(),
  );

  app.post(
    routePath(createCashier),
    {
      schema: {
        body: createCashier.request.body,
        response: { 201: createCashier.response[201] },
      },
      config: {
        permission: createCashier.auth,
        rateLimit: { max: PIN_ISSUING_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
    },
    async (req, reply) =>
      reply.code(201).send(await service.createCashier(requireActor(req.actor), req.body)),
  );

  app.post(
    routePath(enableCashier),
    {
      schema: {
        params: enableCashier.request.params,
        response: { 200: enableCashier.response[200] },
      },
      config: {
        permission: enableCashier.auth,
        rateLimit: { max: PIN_ISSUING_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
    },
    (req) => service.enableCashier(requireActor(req.actor), req.params.code),
  );

  app.post(
    routePath(disableCashier),
    {
      schema: {
        params: disableCashier.request.params,
        response: { 200: disableCashier.response[200] },
      },
      config: { permission: disableCashier.auth },
    },
    (req) => service.disableCashier(requireActor(req.actor), req.params.code),
  );

  app.post(
    routePath(createPairingCode),
    {
      schema: {
        params: createPairingCode.request.params,
        response: { 201: createPairingCode.response[201] },
      },
      config: {
        permission: createPairingCode.auth,
        rateLimit: { max: PAIRING_CODE_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
      childLoggerFactory: pairingLogger,
    },
    async (req, reply) =>
      reply
        .code(201)
        .send(await service.createPairingCode(requireActor(req.actor), req.params.code)),
  );

  app.post(
    routePath(resetCashierPin),
    {
      schema: {
        params: resetCashierPin.request.params,
        response: { 200: resetCashierPin.response[200] },
      },
      config: {
        permission: resetCashierPin.auth,
        rateLimit: { max: PIN_ISSUING_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
    },
    (req) => service.resetCashierPin(requireActor(req.actor), req.params.code),
  );
}
