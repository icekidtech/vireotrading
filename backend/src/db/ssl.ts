import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The certificate authority to trust for the database, from DATABASE_SSL_CA: the certificate's own text (a PEM; `\n` written out
 * in one line is fine, as some hosts require) or the path of a file holding it (relative to where the server is started).
 * Supabase signs its database certificates with its own authority, which is not in Node's built-in list.
 */
export function loadCa(value: string): string {
  const text = value.trim();
  if (text.startsWith('-----BEGIN')) return text.replace(/\\n/g, '\n');
  try {
    const pem = readFileSync(resolve(text), 'utf8');
    if (!pem.includes('-----BEGIN CERTIFICATE-----')) throw new Error('it holds no certificate');
    return pem;
  } catch (error) {
    throw new Error(`DATABASE_SSL_CA could not be read (${error instanceof Error ? error.message.replace(/^ENOENT: no such file or directory, open .*/, 'no such file') : 'unknown error'}). Give the path of the certificate file, or the certificate text itself.`);
  }
}

/** The `ssl` setting for the database connection: off, or on with the certificate always checked (never skipped). */
export function databaseSsl(enabled: boolean, ca?: string): { rejectUnauthorized: true; ca?: string } | undefined {
  if (!enabled) return undefined;
  return ca ? { rejectUnauthorized: true, ca: loadCa(ca) } : { rejectUnauthorized: true };
}
