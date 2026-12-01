import { Writable } from 'node:stream';

import { pino, type Logger } from 'pino';
import { z } from 'zod';

const LogEntry = z.record(z.string(), z.unknown());
export type LogEntry = z.infer<typeof LogEntry>;

export interface LogCapture {
  /** A trace-level logger that writes into this capture. */
  logger: Logger;
  /** Every line written so far, as raw JSON. */
  text(): string;
  /** Every line written so far, parsed. */
  entries(): LogEntry[];
}

/** Collects the JSON log lines of an app under test. */
export function captureLogs(): LogCapture {
  const chunks: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _encoding, done) {
      chunks.push(chunk.toString());
      done();
    },
  });
  const text = () => chunks.join('');
  return {
    logger: pino({ level: 'trace' }, sink),
    text,
    entries: () =>
      text()
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line) => LogEntry.parse(JSON.parse(line))),
  };
}
