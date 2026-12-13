import { pino, type Logger, type LevelWithSilent } from 'pino';

/** Hidden in every log line, on the line itself or one level down (02 §8.2, 04 §B.10, 06 §F.4). */
const HIDDEN_FIELDS = [
  'pin',
  'approvalPin',
  'currentPin',
  'newPin',
  'pinHash',
  'pairingCode',
  'password',
  'token',
  'mobile',
];

/**
 * What a log hides: PINs, their hashes, pairing codes, tokens, mobile numbers, cookies, the
 * Authorization header and the platform key header. With `mobileEnd` a mobile number keeps its
 * last 5 digits (Admin, 04 §B.10); the POS hides all of it (06 §F.4).
 */
export const redaction = ({ mobileEnd = false }: { mobileEnd?: boolean } = {}) => ({
  paths: [
    'req.headers.authorization',
    'req.headers.cookie',
    'req.headers["x-vp-platform-key"]',
    'res.headers["set-cookie"]',
    ...HIDDEN_FIELDS.flatMap((field) => [field, `*.${field}`]),
  ],
  censor: (value: unknown, path: string[]): string =>
    mobileEnd && path.at(-1) === 'mobile' && typeof value === 'string'
      ? `XXXXX${value.slice(-5)}`
      : '[REDACTED]',
});

export interface CreateLoggerOptions {
  /** Service name in every line, e.g. "admin-api". */
  name: string;
  level: LevelWithSilent;
  /** Show the last 5 digits of mobile numbers; otherwise they are hidden ({@link redaction}). */
  mobileEnd?: boolean;
}

/**
 * Structured JSON logs to stdout (02 §13). In development, pipe through pino-pretty
 * (the apps' `dev` script does this). There is no transport in-process.
 */
export function createLogger({ name, level, mobileEnd = false }: CreateLoggerOptions): Logger {
  return pino({
    name,
    level,
    redact: redaction({ mobileEnd }),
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
