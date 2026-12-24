// End-to-end tests for logging: what the server writes for real requests, and what it must never write.

import type { PGlite } from '@electric-sql/pglite';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service.js';
import { ACCEPTED, createApp } from './create-app.js';

const PASSWORD = 'correct horse battery';
const SECRET_PASSWORD = 'zebra-unicorn-9981';

describe('logging (e2e)', () => {
  let app: INestApplication;
  let client: PGlite;
  let logLines: Record<string, unknown>[];

  beforeAll(async () => {
    ({ app, client, logLines } = await createApp());
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });
  beforeEach(() => {
    logLines.length = 0;
  });

  const http = () => request(app.getHttpServer());
  const requests = () => logLines.filter((l) => l.context === 'HTTP');
  const security = (event: string) => logLines.filter((l) => l.context === 'Security' && l.message === event);

  it('logs a request with method, path, status, time, caller and request id', async () => {
    const res = await http().post('/auth/register').send({ ...ACCEPTED, email: 'log1@example.com', password: PASSWORD }).expect(201);

    const line = requests().find((l) => l.path === '/auth/register')!;
    expect(line).toMatchObject({ level: 'log', method: 'POST', path: '/auth/register', status: 201 });
    expect(line.durationMs).toEqual(expect.any(Number));
    expect(line.ip).toEqual(expect.any(String));
    expect(res.headers['x-request-id']).toBe(line.requestId);
  });

  it('logs client errors as warnings with the reason the client was given', async () => {
    await http().post('/auth/login').send({ email: 'log1@example.com', password: 'wrong-password' }).expect(401);

    const line = requests().find((l) => l.path === '/auth/login')!;
    expect(line).toMatchObject({ level: 'warn', status: 401, reason: 'Invalid email or password' });
  });

  it('logs rejected requests that never reach a handler (no token, rate limit)', async () => {
    await http().get('/auth/me').expect(401);
    const unauthorized = requests().find((l) => l.path === '/auth/me')!;
    expect(unauthorized).toMatchObject({ level: 'warn', status: 401 });
  });

  it('records the signed-in user on requests they make', async () => {
    const { user, accessToken } = await app.get(AuthService).register('log2@example.com', PASSWORD);
    logLines.length = 0;
    await http().get('/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(200);
    expect(requests().find((l) => l.path === '/auth/me')).toMatchObject({ status: 200, userId: user.id });
  });

  it('keeps health checks quiet unless they fail', async () => {
    await http().get('/health').expect(200);
    const line = logLines.find((l) => l.message === 'GET /health 200 0ms' || String(l.message).startsWith('GET /health'))!;
    expect(line.level).toBe('verbose');
  });

  it('records security events: sign-in, failed login (with a fingerprint, not the address) and account creation', async () => {
    await app.get(AuthService).register('log3@example.com', PASSWORD);
    expect(security('account_created')).toHaveLength(1);

    logLines.length = 0;
    await http().post('/auth/login').send({ email: 'log3@example.com', password: 'not-the-password' }).expect(401);
    await http().post('/auth/login').send({ email: 'ghost@example.com', password: 'whatever-123' }).expect(401);
    const failures = security('login_failed');
    expect(failures.map((f) => f.reason)).toEqual(['wrong_password', 'unknown_account']);
    expect(failures[0]!.level).toBe('warn');
    expect(String(failures[0]!.emailHash)).toMatch(/^[0-9a-f]{12}$/);

    logLines.length = 0;
    await http().post('/auth/login').send({ email: 'log3@example.com', password: PASSWORD }).expect(200);
    expect(security('sign_in')).toHaveLength(1);
  });

  it('records a replayed refresh token as an error, because it may be theft', async () => {
    const { refreshToken } = await app.get(AuthService).register('log4@example.com', PASSWORD);
    await http().post('/auth/refresh').send({ refreshToken }).expect(200);
    logLines.length = 0;
    await http().post('/auth/refresh').send({ refreshToken }).expect(401);
    expect(security('refresh_token_reused')[0]).toMatchObject({ level: 'error' });
  });

  it('never writes passwords, tokens, email addresses or request bodies', async () => {
    const email = 'secret-person@example.com';
    const reg = await http().post('/auth/register').send({ ...ACCEPTED, email, password: SECRET_PASSWORD }).expect(201);
    await http().post('/auth/login').send({ email, password: 'wrong-' + SECRET_PASSWORD }).expect(401);
    await http().post('/auth/login').send({ email, password: SECRET_PASSWORD }).expect(200);
    await http().get('/auth/me').set('Authorization', `Bearer ${reg.body.accessToken}`).expect(200);
    await http().post('/auth/forgot-password').send({ email }).expect(202);
    await http().post('/auth/refresh').send({ refreshToken: reg.body.refreshToken }).expect(200);

    const everything = JSON.stringify(logLines);
    expect(everything).not.toContain(SECRET_PASSWORD);
    expect(everything).not.toContain(reg.body.accessToken);
    expect(everything).not.toContain(reg.body.refreshToken);
    expect(everything).not.toContain(email);
    expect(everything).not.toContain('secret-person');
  });

  it('never writes the query string of a request', async () => {
    await http().get('/auth/me?token=SUPER-SECRET-QUERY').expect(401);
    const line = requests().find((l) => String(l.path).startsWith('/auth/me'))!;
    expect(line.path).toBe('/auth/me');
    expect(JSON.stringify(logLines)).not.toContain('SUPER-SECRET-QUERY');
  });

  it('reuses a safe request id sent by the caller, and replaces an unsafe one', async () => {
    const good = await http().get('/health').set('X-Request-Id', 'trace-abc12345').expect(200);
    expect(good.headers['x-request-id']).toBe('trace-abc12345');
    const bad = await http().get('/health').set('X-Request-Id', 'bad id with spaces & <script>').expect(200);
    expect(bad.headers['x-request-id']).not.toContain('<script>');
    expect(bad.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
