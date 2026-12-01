import { pino, type Logger, type LevelWithSilent } from 'pino';

/**
 * Paths never written to logs (02 §8.2, 06 §F.4): PINs, pairing codes, tokens, cookies and the
 * Authorization header.
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.pin',
  '*.approvalPin',
  '*.currentPin',
  '*.newPin',
  '*.pairingCode',
  '*.password',
  '*.token',
];

export interface CreateLoggerOptions {
  /** Service name in every line, e.g. "admin-api". */
  name: string;
  level: LevelWithSilent;
}

/**
 * Structured JSON logs to stdout (02 §13). In development, pipe through pino-pretty
 * (the apps' `dev` script does this). There is no transport in-process.
 */
export function createLogger({ name, level }: CreateLoggerOptions): Logger {
  return pino({
    name,
    level,
    redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
    // The URL is logged without its query string: lookups carry mobiles in the query (06 §B.2).
    serializers: {
      req: (req: { method: string; url: string; id: string }) => ({
        id: req.id,
        method: req.method,
        url: req.url.split('?')[0],
      }),
    },
  });
}

export type { Logger };
