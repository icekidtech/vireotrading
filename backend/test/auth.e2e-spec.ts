// End-to-end tests for sign-up, sign-in and token refresh against a real PostgreSQL
// engine (PGlite, in memory) with the project's real migrations applied.
// PGlite stands in for the database server only; all application code is the real code.

import type { PGlite } from '@electric-sql/pglite';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service.js';
import { DrizzleSessionStore } from '../src/auth/session.store.js';
import { legalAcceptances, refreshTokens, users } from '../src/db/schema.js';
import { eq } from 'drizzle-orm';
import { ACCEPTED, createApp } from './create-app.js';

const PASSWORD = 'correct horse battery';

describe('auth (e2e)', () => {
  let app: INestApplication;
  let db: Awaited<ReturnType<typeof createApp>>['db'];
  let client: PGlite;

  beforeAll(async () => {
    ({ app, db, client } = await createApp());
  });

  afterAll(async () => {
    await app.close();
    await client.close();
  });

  const http = () => request(app.getHttpServer());

  it('protects routes by default and leaves health open', async () => {
    await http().get('/auth/me').expect(401);
    await http().get('/health').expect(200, { status: 'ok' });
    await http().get('/ready').expect(200, { status: 'ok' });
  });

  // Through the service, not the route, so it doesn't use up the sign-up rate limit the other tests share.
  it('records which documents a new account accepted', async () => {
    const { user } = await app.get(AuthService).register('consent@example.com', PASSWORD);
    const rows = await db.select().from(legalAcceptances).where(eq(legalAcceptances.userId, user.id));
    expect(rows.map((row) => `${row.document} ${row.version}`).toSorted((a, b) => a.localeCompare(b))).toEqual(['privacy 1.0', 'terms 1.0']);
    expect(rows.every((row) => row.acceptedAt instanceof Date)).toBe(true);
  });

  it('registers a user, hashes the password and returns tokens without the hash', async () => {
    const res = await http()
      .post('/auth/register')
      .send({ ...ACCEPTED, email: '  Trader@Example.com ', password: PASSWORD })
      .expect(201);

    expect(res.body.user.email).toBe('trader@example.com');
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    expect(res.body.expiresIn).toBe(900);

    const [row] = await db.select().from(users).where(eq(users.email, 'trader@example.com'));
    expect(row.passwordHash).not.toContain(PASSWORD);

    // Only a hash of the refresh token is stored, never the token.
    const stored = await db.select().from(refreshTokens);
    expect(stored.some((t) => t.id === res.body.refreshToken)).toBe(false);
  });

  it('rejects a duplicate email with 409, ignoring case', async () => {
    await http().post('/auth/register').send({ ...ACCEPTED, email: 'TRADER@example.com', password: PASSWORD }).expect(409);
  });

  it('rejects bad sign-up input with 400', async () => {
    await http().post('/auth/register').send({ ...ACCEPTED, email: 'not-an-email', password: PASSWORD }).expect(400);
    await http().post('/auth/register').send({ ...ACCEPTED, email: 'a@example.com', password: 'short' }).expect(400);
    await http().post('/auth/register').send({ ...ACCEPTED, email: 'a@example.com' }).expect(400);
  });

  it('signs in and reads the current user with the access token', async () => {
    const login = await http().post('/auth/login').send({ email: 'trader@example.com', password: PASSWORD }).expect(200);
    const me = await http().get('/auth/me').set('Authorization', `Bearer ${login.body.accessToken}`).expect(200);
    expect(me.body.email).toBe('trader@example.com');
    expect(me.body.passwordHash).toBeUndefined();
  });

  it('answers a wrong password and an unknown email identically', async () => {
    const wrong = await http().post('/auth/login').send({ email: 'trader@example.com', password: 'wrong-password-1' }).expect(401);
    const unknown = await http().post('/auth/login').send({ email: 'nobody@example.com', password: 'wrong-password-1' }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('rejects a tampered or missing access token', async () => {
    const login = await http().post('/auth/login').send({ email: 'trader@example.com', password: PASSWORD }).expect(200);
    await http().get('/auth/me').set('Authorization', `Bearer ${login.body.accessToken}x`).expect(401);
    await http().get('/auth/me').set('Authorization', 'Bearer not-a-token').expect(401);
  });

  it('rotates refresh tokens, and reuse revokes the whole sign-in', async () => {
    const login = await http().post('/auth/login').send({ email: 'trader@example.com', password: PASSWORD }).expect(200);
    const first = login.body.refreshToken as string;

    const refreshed = await http().post('/auth/refresh').send({ refreshToken: first }).expect(200);
    const second = refreshed.body.refreshToken as string;
    expect(second).not.toBe(first);
    await http().get('/auth/me').set('Authorization', `Bearer ${refreshed.body.accessToken}`).expect(200);

    // Presenting the spent token again means two parties hold it: 401, and the family is revoked.
    await http().post('/auth/refresh').send({ refreshToken: first }).expect(401);
    await http().post('/auth/refresh').send({ refreshToken: second }).expect(401);
  });

  it('rejects an unknown refresh token', async () => {
    await http().post('/auth/refresh').send({ refreshToken: 'not-a-real-token' }).expect(401);
  });

  it('logout revokes that refresh token and tells nothing about unknown ones', async () => {
    const login = await http().post('/auth/login').send({ email: 'trader@example.com', password: PASSWORD }).expect(200);
    await http().post('/auth/logout').send({ refreshToken: login.body.refreshToken }).expect(204);
    await http().post('/auth/refresh').send({ refreshToken: login.body.refreshToken }).expect(401);
    await http().post('/auth/logout').send({ refreshToken: 'unknown-token' }).expect(204);
  });

  it('logout-all revokes every refresh token of the user', async () => {
    const a = await http().post('/auth/login').send({ email: 'trader@example.com', password: PASSWORD }).expect(200);
    const b = await http().post('/auth/login').send({ email: 'trader@example.com', password: PASSWORD }).expect(200);
    await http().post('/auth/logout-all').expect(401);
    await http().post('/auth/logout-all').set('Authorization', `Bearer ${a.body.accessToken}`).expect(204);
    await http().post('/auth/refresh').send({ refreshToken: a.body.refreshToken }).expect(401);
    await http().post('/auth/refresh').send({ refreshToken: b.body.refreshToken }).expect(401);
  });

  it('stops honouring an access token once its user is deleted', async () => {
    // Created through the service: the sign-up route is rate limited, and this test is about deletion.
    const reg = await app.get(AuthService).register('gone@example.com', PASSWORD);
    await http().get('/auth/me').set('Authorization', `Bearer ${reg.accessToken}`).expect(200);
    await db.delete(users).where(eq(users.email, 'gone@example.com'));
    await http().get('/auth/me').set('Authorization', `Bearer ${reg.accessToken}`).expect(401);
  });
});

describe('session store (e2e)', () => {
  let app: INestApplication;
  let client: PGlite;

  beforeAll(async () => {
    ({ app, client } = await createApp());
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });

  it('keeps sessions in the database: create, read, touch, list, delete', async () => {
    const { user } = await app.get(AuthService).register('sessions@example.com', PASSWORD);
    const store = app.get(DrizzleSessionStore);
    const now = new Date();
    const record = { id: 'sess-1', userId: user.id, createdAt: now, expiresAt: new Date(now.getTime() + 3_600_000), lastActiveAt: now, metadata: { method: 'password' } };

    await store.createSession(record);
    expect(await store.getSession('sess-1')).toMatchObject({ id: 'sess-1', userId: user.id, metadata: { method: 'password' } });
    expect(await store.getSession('nope')).toBeUndefined();

    const later = new Date(now.getTime() + 60_000);
    await store.touchSession('sess-1', later);
    expect((await store.getSession('sess-1'))!.lastActiveAt.getTime()).toBe(later.getTime());

    await store.createSession({ ...record, id: 'sess-2' });
    expect((await store.listUserSessions(user.id)).map((s) => s.id).sort()).toEqual(['sess-1', 'sess-2']);

    expect(await store.deleteSession('sess-1')).toBe(true);
    expect(await store.deleteSession('sess-1')).toBe(false);
    await store.deleteUserSessions(user.id);
    expect(await store.listUserSessions(user.id)).toEqual([]);
  });
});

describe('account preferences (e2e)', () => {
  let app: INestApplication;
  let client: PGlite;

  beforeAll(async () => {
    ({ app, client } = await createApp());
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });

  const http = () => request(app.getHttpServer());

  it('starts on the default theme, saves a new one to the account, and keeps it per user', async () => {
    const a = await app.get(AuthService).register('theme-a@example.com', PASSWORD);
    const b = await app.get(AuthService).register('theme-b@example.com', PASSWORD);
    expect(a.user.theme).toBe('teal');

    const saved = await http().patch('/account/preferences').set('Authorization', `Bearer ${a.accessToken}`).send({ theme: 'light' }).expect(200);
    expect(saved.body.theme).toBe('light');

    // It is on the account, so signing in again (from another device) brings it back.
    const login = await http().post('/auth/login').send({ email: 'theme-a@example.com', password: PASSWORD }).expect(200);
    expect(login.body.user.theme).toBe('light');
    const me = await http().get('/auth/me').set('Authorization', `Bearer ${a.accessToken}`).expect(200);
    expect(me.body.theme).toBe('light');

    // Another user is untouched.
    const other = await http().get('/auth/me').set('Authorization', `Bearer ${b.accessToken}`).expect(200);
    expect(other.body.theme).toBe('teal');
  });

  it('offers all four themes and refuses anything else', async () => {
    const { accessToken } = await app.get(AuthService).register('theme-c@example.com', PASSWORD);
    for (const theme of ['teal', 'navy', 'light', 'dark']) {
      await http().patch('/account/preferences').set('Authorization', `Bearer ${accessToken}`).send({ theme }).expect(200);
    }
    await http().patch('/account/preferences').set('Authorization', `Bearer ${accessToken}`).send({ theme: 'neon' }).expect(400);
    await http().patch('/account/preferences').set('Authorization', `Bearer ${accessToken}`).send({}).expect(400);
  });

  it('requires sign-in', async () => {
    await http().patch('/account/preferences').send({ theme: 'dark' }).expect(401);
  });

  it('remembers that the user closed the email bar, for that user only, and it stays closed', async () => {
    const a = await app.get(AuthService).register('bar-a@example.com', PASSWORD);
    const b = await app.get(AuthService).register('bar-b@example.com', PASSWORD);
    expect(a.user.verifyBannerDismissed).toBe(false);

    const res = await http().patch('/account/preferences').set('Authorization', `Bearer ${a.accessToken}`).send({ verifyBannerDismissed: true }).expect(200);
    expect(res.body.verifyBannerDismissed).toBe(true);
    expect(res.body.theme).toBe('teal'); // other settings untouched

    // It is on the account: signing in again still shows it closed. Another user is unaffected.
    const login = await http().post('/auth/login').send({ email: 'bar-a@example.com', password: PASSWORD }).expect(200);
    expect(login.body.user.verifyBannerDismissed).toBe(true);
    const other = await http().get('/auth/me').set('Authorization', `Bearer ${b.accessToken}`).expect(200);
    expect(other.body.verifyBannerDismissed).toBe(false);
  });

  it('saves the look the user wants for new drawings, on their account only, and returns it everywhere', async () => {
    const a = await app.get(AuthService).register('style-a@example.com', PASSWORD);
    const b = await app.get(AuthService).register('style-b@example.com', PASSWORD);
    expect(a.user.drawingDefaults).toBeNull();

    const look = { color: '#a56bff', width: 3, line: 'dashed' };
    const saved = await http().patch('/account/preferences').set('Authorization', `Bearer ${a.accessToken}`).send({ drawingDefaults: look }).expect(200);
    expect(saved.body.drawingDefaults).toEqual(look);
    expect(saved.body.theme).toBe('teal'); // other settings untouched

    const login = await http().post('/auth/login').send({ email: 'style-a@example.com', password: PASSWORD }).expect(200);
    expect(login.body.user.drawingDefaults).toEqual(look);
    const me = await http().get('/auth/me').set('Authorization', `Bearer ${a.accessToken}`).expect(200);
    expect(me.body.drawingDefaults).toEqual(look);
    expect((await http().get('/auth/me').set('Authorization', `Bearer ${b.accessToken}`).expect(200)).body.drawingDefaults).toBeNull();

    // It can be changed again.
    const newer = { color: '#f5c542', width: 1, line: 'solid' };
    await http().patch('/account/preferences').set('Authorization', `Bearer ${a.accessToken}`).send({ drawingDefaults: newer }).expect(200);
    expect((await http().get('/auth/me').set('Authorization', `Bearer ${a.accessToken}`)).body.drawingDefaults).toEqual(newer);
  });

  it('saves the colours a user picked themselves, tidied, on their account only', async () => {
    const a = await app.get(AuthService).register('colour-a@example.com', PASSWORD);
    const b = await app.get(AuthService).register('colour-b@example.com', PASSWORD);
    expect(a.user.drawingColors).toEqual([]);

    const patch = (token: string, drawingColors: unknown) => http().patch('/account/preferences').set('Authorization', `Bearer ${token}`).send({ drawingColors });
    const saved = await patch(a.accessToken, ['#FF3377', '#ff3377', '#12AB34']).expect(200);
    expect(saved.body.drawingColors).toEqual(['#ff3377', '#12ab34']); // lower-case, no repeats, order kept
    expect((await http().get('/auth/me').set('Authorization', `Bearer ${a.accessToken}`).expect(200)).body.drawingColors).toEqual(['#ff3377', '#12ab34']);
    expect((await http().get('/auth/me').set('Authorization', `Bearer ${b.accessToken}`).expect(200)).body.drawingColors).toEqual([]);

    expect((await patch(a.accessToken, []).expect(200)).body.drawingColors).toEqual([]); // can be cleared
    for (const bad of [['red'], ['#fff'], Array.from({ length: 13 }, (_, i) => `#0000${String(i).padStart(2, '0')}`), 'text', [5]]) {
      await patch(a.accessToken, bad).expect(400);
    }
  });

  it('saves the tools a user pinned to their rail, tidied, on their account only', async () => {
    const a = await app.get(AuthService).register('tools-a@example.com', PASSWORD);
    const b = await app.get(AuthService).register('tools-b@example.com', PASSWORD);
    expect(a.user.toolPrefs).toEqual({ pinned: [], last: {} });

    const patch = (token: string, toolPrefs: unknown) => http().patch('/account/preferences').set('Authorization', `Bearer ${token}`).send({ toolPrefs });
    const saved = await patch(a.accessToken, { pinned: ['trend-line', 'fib-spiral', 'trend-line'], last: { lines: 'ray', fibonacci: 'fib-spiral' } }).expect(200);
    expect(saved.body.toolPrefs).toEqual({ pinned: ['trend-line', 'fib-spiral'], last: { lines: 'ray', fibonacci: 'fib-spiral' } }); // no repeats
    expect((await http().get('/auth/me').set('Authorization', `Bearer ${a.accessToken}`).expect(200)).body.toolPrefs.pinned).toEqual(['trend-line', 'fib-spiral']);
    expect((await http().get('/auth/me').set('Authorization', `Bearer ${b.accessToken}`).expect(200)).body.toolPrefs).toEqual({ pinned: [], last: {} });
    expect((await patch(a.accessToken, { pinned: [], last: {} }).expect(200)).body.toolPrefs).toEqual({ pinned: [], last: {} }); // can be cleared

    const tooMany = Array.from({ length: 9 }, (_, i) => (['trend-line', 'ray', 'curve', 'rectangle', 'fvg', 'zoom', 'eraser', 'fib-fan', 'fib-circles'] as const)[i]);
    for (const bad of [{ pinned: ['nope'], last: {} }, { pinned: tooMany, last: {} }, { pinned: [], last: { lines: 'nope' } }, { pinned: [], last: { sideways: 'ray' } }, { pinned: 'ray', last: {} }, { last: {} }, 'text']) {
      await patch(a.accessToken, bad).expect(400);
    }
  });

  it('refuses a look that is not valid', async () => {
    const { accessToken } = await app.get(AuthService).register('style-c@example.com', PASSWORD);
    const patch = (drawingDefaults: unknown) => http().patch('/account/preferences').set('Authorization', `Bearer ${accessToken}`).send({ drawingDefaults });
    for (const bad of [{ color: 'red', width: 2, line: 'solid' }, { color: '#f5c542', width: 9, line: 'solid' }, { color: '#f5c542', width: 2, line: 'wavy' }, { color: '#f5c542', width: 2 }, {}, 'text', null]) {
      await patch(bad).expect(400);
    }
  });

  it('only allows closing the bar, never re-opening it by this route, and needs something to change', async () => {
    const { accessToken } = await app.get(AuthService).register('bar-c@example.com', PASSWORD);
    const patch = (body: object) => http().patch('/account/preferences').set('Authorization', `Bearer ${accessToken}`).send(body);
    await patch({ verifyBannerDismissed: false }).expect(400);
    await patch({ verifyBannerDismissed: 'yes' }).expect(400);
    await patch({}).expect(400);
    await patch({ theme: 'dark', verifyBannerDismissed: true }).expect(200);
  });
});

describe('auth rate limits (e2e)', () => {
  let app: INestApplication;
  let client: PGlite;

  beforeAll(async () => {
    ({ app, client } = await createApp());
  });

  afterAll(async () => {
    await app.close();
    await client.close();
  });

  it('answers 429 once sign-in is attempted too often', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'victim@example.com', password: 'wrong-password-1' });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });
});
