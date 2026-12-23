import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AppLogger, sanitize, type AppLoggerOptions, type RequestLogEntry } from './app-logger.js';
import { hashEmail } from './identity.js';
import { requestContext } from './request-context.js';

function logger(overrides: Partial<AppLoggerOptions> = {}) {
  const lines: string[] = [];
  const instance = new AppLogger({ level: 'verbose', format: 'pretty', colors: true, writeLine: (l) => lines.push(l), ...overrides });
  return { instance, lines };
}

const entry = (overrides: Partial<RequestLogEntry> = {}): RequestLogEntry => ({
  method: 'POST',
  path: '/auth/login',
  status: 200,
  durationMs: 12,
  ip: '203.0.113.7',
  requestId: 'abcd1234-aaaa',
  ...overrides,
});

const GREEN = '\u001B[32m';
const CYAN = '\u001B[36m';
const YELLOW = '\u001B[33m';
const RED = '\u001B[31m';
const MAGENTA = '\u001B[35m';

describe('colours', () => {
  it('shows a successful request in green', () => {
    const { instance, lines } = logger();
    instance.request(entry({ status: 201 }));
    expect(lines[0]).toContain(`${GREEN}201`);
  });

  it('shows a redirect in cyan, a client error in yellow and a failure in red', () => {
    const { instance, lines } = logger();
    instance.request(entry({ status: 302 }));
    instance.request(entry({ status: 401 }));
    instance.request(entry({ status: 503 }));
    expect(lines[0]).toContain(`${CYAN}302`);
    expect(lines[1]).toContain(`${YELLOW}401`);
    expect(lines[2]).toContain(`${RED}`);
    expect(lines[2]).toContain('\u001B[1m503');
  });

  it('marks slow requests: yellow from 500 ms, red from 2 seconds', () => {
    const { instance, lines } = logger();
    instance.request(entry({ durationMs: 600 }));
    instance.request(entry({ durationMs: 2500 }));
    expect(lines[0]).toContain(`${YELLOW}600ms`);
    expect(lines[1]).toContain(`${RED}2500ms`);
  });

  it('colours the level tag: green info, yellow warn, red error, magenta debug', () => {
    const { instance, lines } = logger();
    instance.log('hello');
    instance.warn('careful');
    instance.error('broke');
    instance.debug('detail');
    expect(lines[0]).toContain(`${GREEN}INFO`);
    expect(lines[1]).toContain(`${YELLOW}\u001B[1mWARN`);
    expect(lines[2]).toContain(`${RED}\u001B[1mERROR`);
    expect(lines[3]).toContain(`${MAGENTA}DEBUG`);
  });

  it('gives security events a magenta tag, coloured by severity', () => {
    const { instance, lines } = logger();
    instance.security('log', 'sign_in', { userId: 'u1' });
    instance.security('warn', 'login_failed');
    instance.security('error', 'refresh_token_reused');
    for (const line of lines) expect(line).toContain(`${MAGENTA}[Security]`);
    expect(lines[0]).toContain(`${GREEN}sign_in`);
    expect(lines[1]).toContain(`${YELLOW}login_failed`);
    expect(lines[2]).toContain(`${RED}\u001B[1mrefresh_token_reused`);
  });

  it('writes no colour codes when colours are off, so files and pipes stay clean', () => {
    const { instance, lines } = logger({ colors: false });
    instance.request(entry({ status: 500 }));
    instance.error('broke');
    for (const line of lines) expect(line).not.toContain('\u001B');
  });
});

describe('request lines', () => {
  it('show method, path, status, time, caller and a short request id', () => {
    const { instance, lines } = logger({ colors: false });
    instance.request(entry({ userId: 'user-1' }));
    expect(lines[0]).toMatch(/INFO\s+POST\s+\/auth\/login 200 12ms ip=203\.0\.113\.7 user=user-1 req=abcd1234/);
  });

  it('say why a request failed', () => {
    const { instance, lines } = logger({ colors: false });
    instance.request(entry({ status: 401, reason: 'Invalid email or password' }));
    expect(lines[0]).toContain('“Invalid email or password”');
  });

  it('log client errors as warnings and failures as errors', () => {
    const { instance, lines } = logger({ colors: false, format: 'json' });
    instance.request(entry({ status: 200 }));
    instance.request(entry({ status: 404 }));
    instance.request(entry({ status: 500 }));
    expect(lines.map((l) => JSON.parse(l).level)).toEqual(['log', 'warn', 'error']);
  });

  it('flag a client that left early', () => {
    const { instance, lines } = logger({ colors: false });
    instance.request(entry({ aborted: true, status: 200 }));
    expect(lines[0]).toContain('aborted');
    expect(lines[0]).toContain('WARN');
  });
});

describe('levels and formats', () => {
  it('drops messages below the chosen level', () => {
    const { instance, lines } = logger({ level: 'warn', colors: false });
    instance.verbose('a');
    instance.debug('b');
    instance.log('c');
    instance.warn('d');
    instance.error('e');
    expect(lines).toHaveLength(2);
  });

  it('writes one JSON object per line with time, level, context and message', () => {
    const { instance, lines } = logger({ format: 'json', colors: false });
    instance.log('Listening', 'Bootstrap', { port: 4000 });
    const record = JSON.parse(lines[0]!);
    expect(record).toMatchObject({ level: 'log', context: 'Bootstrap', message: 'Listening', port: 4000 });
    expect(new Date(record.time).toString()).not.toBe('Invalid Date');
  });

  it('reads the context and stack the way Nest passes them', () => {
    const { instance, lines } = logger({ format: 'json', colors: false });
    instance.error('boom', 'Error: boom\n    at somewhere', 'ExceptionsHandler');
    expect(JSON.parse(lines[0]!)).toMatchObject({ context: 'ExceptionsHandler', message: 'boom', stack: expect.stringContaining('at somewhere') });
  });

  it('adds the request id and caller to anything logged while a request is handled', () => {
    const { instance, lines } = logger({ format: 'json', colors: false });
    requestContext.run({ requestId: 'req-1', userId: 'u-9' }, () => instance.log('inside'));
    expect(JSON.parse(lines[0]!)).toMatchObject({ requestId: 'req-1', userId: 'u-9' });
  });
});

describe('secrets never reach a log', () => {
  it('redacts values under sensitive-looking keys, at any depth', () => {
    expect(sanitize({ password: 'x', nested: { refreshToken: 'y', ok: 'fine' }, authorization: 'Bearer z', apiKey: 'k' })).toEqual({
      password: '[redacted]',
      nested: { refreshToken: '[redacted]', ok: 'fine' },
      authorization: '[redacted]',
      apiKey: '[redacted]',
    });
  });

  it('keeps identifiers and fingerprints, even when their name mentions a token', () => {
    expect(sanitize({ tokenFamilyId: 'fam-1', userId: 'u-1', emailHash: 'abc', refreshToken: 'secret' })).toEqual({
      tokenFamilyId: 'fam-1',
      userId: 'u-1',
      emailHash: 'abc',
      refreshToken: '[redacted]',
    });
  });

  it('applies to structured fields passed by any caller', () => {
    const { instance, lines } = logger({ format: 'json', colors: false });
    instance.log('attempt', { password: 'hunter2', token: 'abc', user: 'u1' });
    expect(lines[0]).not.toContain('hunter2');
    expect(lines[0]).not.toContain('abc');
    expect(lines[0]).toContain('u1');
  });

  it('fingerprints email addresses instead of writing them', () => {
    expect(hashEmail('  Person@Example.com ')).toBe(hashEmail('person@example.com'));
    expect(hashEmail('person@example.com')).toMatch(/^[0-9a-f]{12}$/);
    expect(hashEmail('person@example.com')).not.toContain('person');
  });
});

describe('log file', () => {
  it('appends every line as JSON, without colour codes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vireo-log-'));
    const filePath = join(dir, 'nested', 'app.log');
    try {
      const { instance } = logger({ filePath, colors: true });
      instance.request(entry({ status: 500 }));
      instance.warn('careful');
      await instance.close();

      const rows = readFileSync(filePath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({ level: 'error', context: 'HTTP', status: 500 });
      expect(readFileSync(filePath, 'utf8')).not.toContain('\u001B');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
