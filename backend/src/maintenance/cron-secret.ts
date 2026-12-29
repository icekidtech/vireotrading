import { createHash, timingSafeEqual } from 'node:crypto';
import { NotFoundException, UnauthorizedException } from '@nestjs/common';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * For the routes a scheduler calls (not people). Without CRON_SECRET set the route does not exist (404); with it, the call must carry it
 * as a bearer token, which is compared in constant time.
 */
export function requireCronSecret(secret: string | undefined, authorization: string | undefined): void {
  if (!secret) throw new NotFoundException();
  if (!authorization || !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) throw new UnauthorizedException();
}
