import { describe, expect, it } from 'vitest';
import { registerSchema, resetPasswordSchema } from './auth.schemas.js';

describe('password rule', () => {
  const email = 'a@example.com';

  it('accepts exactly 8 characters and refuses 7, when signing up', () => {
    expect(registerSchema.safeParse({ email, password: 'abcdefgh' }).success).toBe(true);
    expect(registerSchema.safeParse({ email, password: 'abcdefg' }).success).toBe(false);
  });

  it('applies the same length to a password reset', () => {
    expect(resetPasswordSchema.safeParse({ token: 't', password: 'abcdefgh' }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ token: 't', password: 'abcdefg' }).success).toBe(false);
  });

  it('checks only the length: no capital letter, number or symbol is required', () => {
    expect(registerSchema.safeParse({ email, password: 'alllowercase' }).success).toBe(true);
  });

  it('still caps the length, so a huge value cannot be used to waste hashing time', () => {
    expect(registerSchema.safeParse({ email, password: 'a'.repeat(129) }).success).toBe(false);
  });
});
