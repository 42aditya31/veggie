import { type ErrorEnvelope, INTERNAL_ERROR_MESSAGE } from '@vp/api-core';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

import { AppError } from './errors';
import { captureError, type ErrorActor } from './glitchtip';

export interface ErrorHandlingOptions {
  /**
   * App-specific translation (e.g. SQLSTATE + constraint name → AppError, 04 §B.6 / 06 §B.6);
   * the request lets the copy depend on the route. Return undefined for the generic handling.
   */
  mapError?: (err: unknown, req: FastifyRequest) => AppError | undefined;
  /** Who is signed in, for the report of an unexpected error. */
  actorOf?: (req: FastifyRequest) => ErrorActor | null;
}

const VALIDATION_MESSAGE = 'Some fields are not valid.';

/**
 * A PostgreSQL error carries the failing row's values in `detail` and the statement in `where`;
 * either can hold a mobile number or a name, so the log gets the error without them (review F-18).
 */
const ROW_VALUES = new Set(['detail', 'where', 'internalQuery']);

function withoutRowValues(err: unknown): unknown {
  if (!(err instanceof Error) || !('detail' in err || 'where' in err)) return err;
  const kept = Object.fromEntries(Object.entries(err).filter(([key]) => !ROW_VALUES.has(key)));
  return { type: err.name, message: err.message, stack: err.stack, ...kept };
}

function send(reply: FastifyReply, req: FastifyRequest, err: AppError): FastifyReply {
  const body: ErrorEnvelope = {
    error: {
      code: err.code,
      message: err.message,
      requestId: req.id,
      ...(err.details ? { details: err.details } : {}),
    },
  };
  return reply.status(err.statusCode).send(body);
}

function toAppError(
  err: unknown,
  req: FastifyRequest,
  opts: ErrorHandlingOptions,
): AppError | undefined {
  if (err instanceof AppError) return err;
  const mapped = opts.mapError?.(err, req);
  if (mapped) return mapped;

  if (hasZodFastifySchemaValidationErrors(err)) {
    // Schemas declare fields in the screen's validation order and carry the product copy, so the
    // first issue is the message the screen shows first (04 §B.5). Each path keeps its first issue.
    const fieldErrors: Record<string, string> = {};
    let first: string | undefined;
    for (const v of err.validation) {
      // instancePath is "/a/b" built from the Zod issue path; "" or "/" means the whole input.
      const path = v.instancePath.replace(/^\//, '').replaceAll('/', '.');
      const message = v.message ?? 'Invalid value';
      fieldErrors[path || '(root)'] ??= message;
      first ??= message;
    }
    return new AppError({
      code: 'VALIDATION_FAILED',
      statusCode: 400,
      message: first ?? VALIDATION_MESSAGE,
      details: { fieldErrors },
    });
  }

  // Fastify's own client errors: malformed JSON, body too large, unsupported content type.
  const statusCode = (err as Partial<FastifyError>).statusCode;
  if (statusCode === 400 || statusCode === 413 || statusCode === 415) {
    return new AppError({ code: 'VALIDATION_FAILED', statusCode, message: VALIDATION_MESSAGE });
  }
  return undefined;
}

/**
 * Installs the error envelope (02 §8.2) for the whole instance. Call it right after creating the
 * Fastify instance, before registering any plugin, so every encapsulated context inherits it.
 * 4xx errors are logged at info without a stack. A deliberate 503 (`BUSY_RETRY`: someone else
 * is saving) is logged at warn (04 §F.6). Other 5xx errors are logged at error and sent to
 * GlitchTip with the requestId.
 */
export function registerErrorHandling(app: FastifyInstance, opts: ErrorHandlingOptions = {}): void {
  app.setErrorHandler((err: unknown, req, reply) => {
    const appErr = toAppError(err, req, opts);
    if (appErr && appErr.statusCode < 500) {
      req.log.info({ code: appErr.code, statusCode: appErr.statusCode }, 'request rejected');
      return send(reply, req, appErr);
    }
    if (appErr?.statusCode === 503) {
      req.log.warn({ code: appErr.code }, 'request refused while busy');
      return send(reply, req, appErr);
    }
    req.log.error({ err: withoutRowValues(err) }, 'unexpected error');
    captureError(err, {
      requestId: req.id,
      route: req.routeOptions.url ?? req.url,
      actor: opts.actorOf?.(req) ?? null,
    });
    return send(
      reply,
      req,
      appErr ??
        new AppError({ code: 'INTERNAL', statusCode: 500, message: INTERNAL_ERROR_MESSAGE }),
    );
  });

  app.setNotFoundHandler((req, reply) =>
    send(reply, req, new AppError({ code: 'NOT_FOUND', statusCode: 404, message: 'Not found.' })),
  );
}
