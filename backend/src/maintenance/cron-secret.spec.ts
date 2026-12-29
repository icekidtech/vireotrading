import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { requireCronSecret } from './cron-secret.js';

const secret = 'a'.repeat(32);

describe('requireCronSecret', () => {
  it('does not exist without a secret, whatever is sent', () => {
    expect(() => requireCronSecret(undefined, 'Bearer anything')).toThrow(NotFoundException);
    expect(() => requireCronSecret(undefined, undefined)).toThrow(NotFoundException);
  });

  it('refuses a missing or wrong token', () => {
    expect(() => requireCronSecret(secret, undefined)).toThrow(UnauthorizedException);
    expect(() => requireCronSecret(secret, 'Bearer nope')).toThrow(UnauthorizedException);
    expect(() => requireCronSecret(secret, secret)).toThrow(UnauthorizedException);
  });

  it('lets the right bearer token through', () => {
    expect(() => requireCronSecret(secret, `Bearer ${secret}`)).not.toThrow();
  });
});
