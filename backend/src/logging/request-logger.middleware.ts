import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AppLogger } from './app-logger.js';
import { requestContext } from './request-context.js';

/** Probes hit these constantly; they are logged only when something is wrong (or at verbose level). */
const QUIET_PATHS = new Set(['/health', '/ready']);

const SAFE_REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

/** `res.locals` key the exception filter uses to hand the failure reason to the request line. */
export const LOG_REASON = 'logReason';

/**
 * Logs one line per request when it finishes: method, path, status, time, caller IP, request id and
 * signed-in user. It never reads the body, the query string, headers like Authorization, or cookies, so
 * passwords and tokens cannot end up in the log. Every request gets an `X-Request-Id` header, so a
 * user's report can be matched to the exact log lines.
 */
export function createRequestLogger(logger: AppLogger): RequestHandler {
  return (request: Request, response: Response, next: NextFunction) => {
    const incoming = request.headers['x-request-id'];
    const requestId = typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
    response.setHeader('X-Request-Id', requestId);

    const started = process.hrtime.bigint();
    const context = { requestId, ip: request.ip };
    let logged = false;

    const log = (aborted: boolean) => {
      if (logged) return;
      logged = true;
      const path = request.originalUrl.split('?')[0] ?? request.path; // never the query string
      const status = response.statusCode;
      const entry = {
        method: request.method,
        path,
        status,
        durationMs: Math.round(Number(process.hrtime.bigint() - started) / 1e6),
        bytes: Number(response.getHeader('content-length')) || undefined,
        ip: request.ip,
        requestId,
        userId: (request as Request & { user?: { id?: string } }).user?.id,
        reason: typeof response.locals[LOG_REASON] === 'string' ? (response.locals[LOG_REASON] as string) : undefined,
        userAgent: truncate(request.headers['user-agent'], 200),
        aborted: aborted || undefined,
      };
      if (QUIET_PATHS.has(path) && status < 400 && !aborted) {
        logger.verbose(`${entry.method} ${path} ${status} ${entry.durationMs}ms`, 'HTTP');
        return;
      }
      logger.request(entry);
    };

    response.on('finish', () => log(false));
    response.on('close', () => {
      // A price stream is meant to be closed by the person leaving the page; that is not a dropped request.
      const isStream = String(response.getHeader('content-type') ?? '').includes('text/event-stream');
      log(!response.writableFinished && !isStream);
    });

    requestContext.run(context, next);
  };
}

function truncate(value: string | undefined, max: number) {
  return value && value.length > max ? `${value.slice(0, max)}…` : value;
}
