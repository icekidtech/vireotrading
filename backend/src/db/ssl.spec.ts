import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { databaseSsl, loadCa } from './ssl.js';

const PEM = '-----BEGIN CERTIFICATE-----\nMIIBsample\n-----END CERTIFICATE-----';

describe('loadCa', () => {
  it('takes the certificate text, including one written on a single line with \\n', () => {
    expect(loadCa(PEM)).toBe(PEM);
    expect(loadCa(`  ${PEM}\n`)).toBe(PEM);
    expect(loadCa(PEM.replace(/\n/g, '\\n'))).toBe(PEM);
  });

  it('takes the path of a file that holds it', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'ca-')), 'ca.crt');
    writeFileSync(file, PEM);
    expect(loadCa(file)).toBe(PEM);
  });

  it('refuses, saying plainly what is wrong, for a missing file or a file with no certificate', () => {
    expect(() => loadCa('/no/such/dir/ca.crt')).toThrow(/DATABASE_SSL_CA could not be read \(no such file\)/);
    const file = join(mkdtempSync(join(tmpdir(), 'ca-')), 'empty.crt');
    writeFileSync(file, 'not a certificate');
    expect(() => loadCa(file)).toThrow(/holds no certificate/);
  });

  it('can read the Supabase certificate kept in the repo', () => {
    expect(loadCa('certs/supabase-prod-ca-2021.crt')).toContain('-----BEGIN CERTIFICATE-----');
  });
});

describe('databaseSsl', () => {
  it('is off when SSL is off', () => {
    expect(databaseSsl(false)).toBeUndefined();
    expect(databaseSsl(false, PEM)).toBeUndefined();
  });

  it('always checks the certificate when SSL is on, with or without an extra authority', () => {
    expect(databaseSsl(true)).toEqual({ rejectUnauthorized: true });
    expect(databaseSsl(true, PEM)).toEqual({ rejectUnauthorized: true, ca: PEM });
  });
});
