import { PairingCodeResponse } from '@vp/admin-contracts';
import Fastify, { type FastifyBaseLogger } from 'fastify';
import { describe, expect, it } from 'vitest';

import { captureLogs } from '../../test/helpers/log-capture';
import { generatePairingCode, pairingCodeHash, pairingLogger } from './pairing-code';

describe('pairing codes (04 #75)', () => {
  it('are eight characters of the safe alphabet with a dash in the middle', () => {
    let n = 0;
    expect(generatePairingCode(() => n++)).toBe('ABCD-EFGH');
    for (let i = 0; i < 50; i += 1) {
      expect(PairingCodeResponse.shape.code.safeParse(generatePairingCode()).success).toBe(true);
    }
  });

  it('stay out of every log line of a pairing route (04 §B.10)', async () => {
    const logs = captureLogs();
    const loggerInstance: FastifyBaseLogger = logs.logger;
    const app = Fastify({ loggerInstance });
    app.get('/pairing', { childLoggerFactory: pairingLogger }, (req) => {
      req.log.info({ result: { code: 'K7QM-3XTP' }, device: { pin: '1234' } }, 'made');
      return 'ok';
    });

    await app.inject('/pairing');
    await app.close();

    expect(logs.text()).toContain('"msg":"made"');
    expect(logs.text()).not.toMatch(/K7QM-3XTP|1234/);
  });

  it('are stored as a hash that ignores the dash', () => {
    expect(pairingCodeHash('K7QM-3XTP')).toEqual(pairingCodeHash('K7QM3XTP'));
    expect(pairingCodeHash('K7QM-3XTP').toString('hex')).not.toContain('K7QM');
    // SHA-256 of "K7QM3XTP", the value the POS must also arrive at (K6).
    expect(pairingCodeHash('K7QM-3XTP').toString('hex')).toBe(
      'a37118ea8be9a808c8337681549056eabb78cf099f5418dc38281dc8c540bb98',
    );
  });
});
