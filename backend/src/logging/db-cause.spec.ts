import { describe, expect, it } from 'vitest';
import { describeCause } from './db-cause.js';

const wrapped = (cause: unknown) => Object.assign(new Error('Failed query: select "id" from "users" where "email" = $1'), { cause });
const withCode = (message: string, code: string) => Object.assign(new Error(message), { code });

describe('describeCause', () => {
  it('finds the real problem under a wrapper, for a certificate that is not trusted or a host that cannot be found', () => {
    expect(describeCause(wrapped(withCode('self-signed certificate in certificate chain', 'SELF_SIGNED_CERT_IN_CHAIN')))).toBe('SELF_SIGNED_CERT_IN_CHAIN: self-signed certificate in certificate chain');
    expect(describeCause(wrapped(withCode('getaddrinfo ENOTFOUND db.example.co', 'ENOTFOUND')))).toBe('ENOTFOUND: getaddrinfo ENOTFOUND db.example.co');
  });

  it('explains a missing table, a missing column and a wrong login', () => {
    expect(describeCause(wrapped(withCode('relation "users" does not exist', '42P01')))).toBe('42P01: relation "users" does not exist');
    expect(describeCause(wrapped(withCode('column "name" does not exist', '42703')))).toContain('42703');
    expect(describeCause(wrapped(withCode('password authentication failed for user "x"', '28P01')))).toContain('28P01');
  });

  it('gives only the code for an error whose message can hold someone\'s data', () => {
    const unique = withCode('duplicate key value violates unique constraint "users_email_key"', '23505');
    Object.assign(unique, { detail: 'Key (email)=(someone@example.com) already exists.' });
    expect(describeCause(wrapped(unique))).toBe('23505');
    expect(describeCause(wrapped(withCode('invalid input syntax for type uuid: "abc"', '22P02')))).toBe('22P02');
  });

  it('follows several wrappers, and says nothing when there is no code to find', () => {
    expect(describeCause(wrapped(wrapped(withCode('connect ECONNREFUSED 127.0.0.1:5432', 'ECONNREFUSED'))))).toContain('ECONNREFUSED');
    expect(describeCause(new Error('plain'))).toBeNull();
    expect(describeCause('not an error')).toBeNull();
    expect(describeCause(null)).toBeNull();
  });
});
