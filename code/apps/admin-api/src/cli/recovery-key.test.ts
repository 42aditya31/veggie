import { Readable, Writable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { hashSetupKey } from '@/shared/setup-key';

import { runCli } from './run';

/** Runs the CLI; `connect` fails the test if a command opens the database. */
async function cli(argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const sink = (into: string[]) =>
    new Writable({
      write(chunk: Buffer, _encoding, done) {
        into.push(chunk.toString());
        done();
      },
    });
  let connected = false;
  const code = await runCli(argv, {
    io: { input: Readable.from([]), output: sink(out), error: sink(err) },
    connect: () => {
      connected = true;
      throw new Error('recovery-key must not open the database');
    },
  });
  return { code, out: out.join(''), err: err.join(''), connected };
}

describe('cli recovery-key (spec 17 §2.2)', () => {
  it('prints a new key once and the env line with its hash, without the database', async () => {
    const { code, out, connected } = await cli(['recovery-key']);

    expect(code).toBe(0);
    expect(connected).toBe(false);
    const key = /^ {2}(vpsk_[\w-]{43})$/m.exec(out)?.[1];
    const hash = /^ {2}OWNER_RECOVERY_KEY_HASH=([0-9a-f]{64})$/m.exec(out)?.[1];
    expect(key).toBeDefined();
    expect(hash).toBe(hashSetupKey(key ?? ''));
  });

  it('makes a different key every time', async () => {
    const first = await cli(['recovery-key']);
    const second = await cli(['recovery-key']);
    expect(first.out).not.toBe(second.out);
  });

  it('takes no options', async () => {
    const { code, err, connected } = await cli(['recovery-key', '--mobile', '9820012345']);
    expect(code).toBe(1);
    expect(err).toContain('Usage:');
    expect(connected).toBe(false);
  });
});
