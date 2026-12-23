// End-to-end tests for sign-up, sign-in and token refresh against a real PostgreSQL
// engine (PGlite, in memory) with the project's real migrations applied.
// PGlite stands in for the database server only; all application code is the real code.

import { PGlite } from '@electric-sql/pglite';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AuthService } from '../src/auth/auth.service.js';
import { DatabaseShutdown } from '../src/db/database.module.js';
import { relations } from '../src/db/relations.js';
import { refreshTokens, users } from '../src/db/schema.js';
import { eq } from 'drizzle-orm';

const PASSWORD = 'correct horse battery';

async function createApp() {
  const client = new PGlite();
  const db = drizzle({ client, relations });
  await migrate(db, { migrationsFolder: './drizzle' });

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(getDrizzleToken())
    .useValue(db)
    .overrideProvider(DatabaseShutdown)
    .useValue({})
    // The real hash costs ~0.3 s and 128 MiB each; the algorithm is the same, only cheaper.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .compile();

  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  await app.init();
  return { app, db, client };
}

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

  it('registers a user, hashes the password and returns tokens without the hash', async () => {
    const res = await http()
      .post('/auth/register')
      .send({ email: '  Trader@Example.com ', password: PASSWORD })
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
    await http().post('/auth/register').send({ email: 'TRADER@example.com', password: PASSWORD }).expect(409);
  });

  it('rejects bad sign-up input with 400', async () => {
    await http().post('/auth/register').send({ email: 'not-an-email', password: PASSWORD }).expect(400);
    await http().post('/auth/register').send({ email: 'a@example.com', password: 'short' }).expect(400);
    await http().post('/auth/register').send({ email: 'a@example.com' }).expect(400);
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
