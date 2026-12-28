import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * The certificate authority to trust for the database, from DATABASE_SSL_CA: the certificate's own text (a PEM; `\n` written out
 * in one line is fine, as some hosts require) or the path of a file holding it (relative to where the server is started, or to the compiled code).
 * Supabase signs its database certificates with its own authority, which is not in Node's built-in list.
 */
export function loadCa(value: string): string {
  const text = value.trim();
  if (text.startsWith('-----BEGIN')) return text.replace(/\\n/g, '\n');
  try {
    // Relative to where the server is started, or else next to the compiled code: on Vercel only dist/ is shipped, and the
    // build copies certs/ into it (scripts/bundle-serverless.mjs).
    const file = [resolve(text), join(import.meta.dirname, text)].find((candidate) => existsSync(candidate)) ?? resolve(text);
    const pem = readFileSync(file, 'utf8');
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
