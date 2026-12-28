import { Catch, HttpException, type ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Response } from 'express';
import { describeCause } from './db-cause.js';
import { LOG_REASON } from './request-logger.middleware.js';

/**
 * Notes why a request failed, so the request log line can say so ("Invalid email or password") instead
 * of just "401". It changes nothing about the response: Nest's normal handling still sends it, and
 * still logs the stack of anything unexpected. The reason is the same text the client receives.
 */
@Catch()
export class LogReasonFilter extends BaseExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() === 'http') {
      const response = host.switchToHttp().getResponse<Response>();
      response.locals[LOG_REASON] = reasonOf(exception);
    }
    super.catch(exception, host);
  }
}

function reasonOf(exception: unknown): string {
  if (!(exception instanceof HttpException)) {
    // Only the server's own log gets this: the client is sent the plain "Internal server error".
    const cause = describeCause(exception);
    return cause ? `unhandled error (${cause})` : 'unhandled error';
  }
  const body = exception.getResponse();
  const message = typeof body === 'string' ? body : (body as { message?: string | string[] }).message;
  const text = Array.isArray(message) ? message.join('; ') : (message ?? exception.message);
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
}
