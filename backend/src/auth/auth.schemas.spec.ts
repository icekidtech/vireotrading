import { describe, expect, it } from 'vitest';
import { registerSchema, resetPasswordSchema } from './auth.schemas.js';

const accepted = { termsVersion: '1.0', privacyVersion: '1.0', name: 'Ada Lovelace' };

describe('password rule', () => {
  const email = 'a@example.com';

  it('accepts exactly 8 characters and refuses 7, when signing up', () => {
    expect(registerSchema.safeParse({ ...accepted, email, password: 'abcdefgh' }).success).toBe(true);
    expect(registerSchema.safeParse({ ...accepted, email, password: 'abcdefg' }).success).toBe(false);
  });

  it('applies the same length to a password reset', () => {
    expect(resetPasswordSchema.safeParse({ token: 't', password: 'abcdefgh' }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ token: 't', password: 'abcdefg' }).success).toBe(false);
  });

  it('checks only the length: no capital letter, number or symbol is required', () => {
    expect(registerSchema.safeParse({ ...accepted, email, password: 'alllowercase' }).success).toBe(true);
  });

  it('still caps the length, so a huge value cannot be used to waste hashing time', () => {
    expect(registerSchema.safeParse({ ...accepted, email, password: 'a'.repeat(129) }).success).toBe(false);
  });
});

describe('accepting the legal documents', () => {
  const account = { email: 'a@example.com', password: 'abcdefgh', name: 'Ada Lovelace' };

  it('requires the current version of both', () => {
    expect(registerSchema.safeParse(account).success).toBe(false);
    expect(registerSchema.safeParse({ ...account, ...accepted, termsVersion: '0.9' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...account, termsVersion: '1.0' }).success).toBe(false);
  });
});

describe('the name when signing up', () => {
  const base = { termsVersion: '1.0', privacyVersion: '1.0', email: 'a@example.com', password: 'abcdefgh' };

  it('is required, and kept short before it is checked against the name rules', () => {
    expect(registerSchema.safeParse({ ...base, name: 'Ada Lovelace' }).success).toBe(true);
    expect(registerSchema.safeParse(base).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, name: 'x'.repeat(201) }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, name: 5 }).success).toBe(false);
  });
});
