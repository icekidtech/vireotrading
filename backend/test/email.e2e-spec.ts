// End-to-end tests for the email flows: verification, welcome, password reset and the change notice.
// The Resend client is a recording double, so these prove what the app asks Resend to send and which
// link it puts in the message. They cannot prove delivery to a real inbox.

import type { PGlite } from '@electric-sql/pglite';
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service.js';
import { EmailRateLimiter } from '../src/email/email-rate-limiter.js';
import { emailRequests, emailTokens, users } from '../src/db/schema.js';
import { ACCEPTED, createApp, tokenFromEmail, type SentEmail } from './create-app.js';

const PASSWORD = 'correct horse battery';
const NEW_PASSWORD = 'a brand new passphrase';

/** Background sends finish on the next ticks. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('email flows (e2e)', () => {
  let app: INestApplication;
  let db: Awaited<ReturnType<typeof createApp>>['db'];
  let client: PGlite;
  let sent: SentEmail[];

  beforeAll(async () => {
    ({ app, db, client, sent } = await createApp());
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });
  beforeEach(() => {
    sent.length = 0;
  });

  const http = () => request(app.getHttpServer());
  const register = (email: string) => app.get(AuthService).register(email, PASSWORD);

  it('sends a verification email at sign-up, to the new address, with a link to the app', async () => {
    await register('new@example.com');
    await settle();

    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe('new@example.com');
    expect(sent[0]!.subject).toBe('Confirm your email for Vireo Trading');
    expect(sent[0]!.html).toContain('http://localhost:3000/verify-email?token=');
    expect(sent[0]!.text).toContain('http://localhost:3000/verify-email?token=');
    expect(sent[0]!.from).toBe('Vireo Trading <no-reply@test.example>');
    // No attachments and no cid: references; the logo is an image in the page, and the name is live text.
    expect(sent[0]!.attachments).toBeUndefined();
    expect(sent[0]!.html).not.toContain('cid:');
    expect(sent[0]!.html).toContain('Vireo Trading</td>');
  });

  it('never stores the verification token itself, only a hash', async () => {
    await register('hash@example.com');
    await settle();
    const token = tokenFromEmail(sent[0]!);
    const rows = await db.select().from(emailTokens);
    expect(rows.some((row) => row.id === token)).toBe(false);
  });

  it('confirms the email once, sends the welcome email, and refuses a second use of the link', async () => {
    const { user, accessToken } = await register('verify@example.com');
    await settle();
    const token = tokenFromEmail(sent[0]!);
    sent.length = 0;

    expect(user.emailVerified).toBe(false);
    await http().post('/auth/verify-email').send({ token }).expect(200, { verified: true });
    await settle();

    const me = await http().get('/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(200);
    expect(me.body.emailVerified).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe('verify@example.com');
    expect(sent[0]!.subject).toBe('Welcome to Vireo Trading');
    expect(sent[0]!.html).toContain('http://localhost:3000/dashboard');

    await http().post('/auth/verify-email').send({ token }).expect(400);
    await settle();
    expect(sent).toHaveLength(1); // no second welcome
  });

  it('rejects a made-up verification token', async () => {
    await http().post('/auth/verify-email').send({ token: 'not-a-real-token' }).expect(400);
  });

  it('lets a signed-in user ask for a new verification link, but not once confirmed', async () => {
    const { accessToken } = await register('resend@example.com');
    await settle();
    sent.length = 0;

    await http().post('/auth/resend-verification').expect(401);
    await http().post('/auth/resend-verification').set('Authorization', `Bearer ${accessToken}`).expect(202);
    await settle();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe('Confirm your email for Vireo Trading');

    await http().post('/auth/verify-email').send({ token: tokenFromEmail(sent[0]!) }).expect(200);
    await http().post('/auth/resend-verification').set('Authorization', `Bearer ${accessToken}`).expect(409);
  });

  it('answers a password reset request the same for known and unknown addresses, and mails only the known one', async () => {
    await register('reset@example.com');
    await settle();
    sent.length = 0;

    const known = await http().post('/auth/forgot-password').send({ email: 'reset@example.com' }).expect(202);
    const unknown = await http().post('/auth/forgot-password').send({ email: 'nobody@example.com' }).expect(202);
    await settle();

    expect(known.body).toEqual(unknown.body);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe('reset@example.com');
    expect(sent[0]!.subject).toBe('Reset your Vireo Trading password');
    expect(sent[0]!.html).toContain('http://localhost:3000/reset-password?token=');
  });

  it('resets the password, signs every device out, confirms the email and sends a change notice', async () => {
    const { accessToken, refreshToken } = await register('flow@example.com');
    await settle();
    sent.length = 0;

    await http().post('/auth/forgot-password').send({ email: 'flow@example.com' }).expect(202);
    await settle();
    const token = tokenFromEmail(sent[0]!);
    sent.length = 0;

    await http().post('/auth/reset-password').send({ token, password: NEW_PASSWORD }).expect(204);
    await settle();

    // The old password is gone, the new one works.
    await http().post('/auth/login').send({ email: 'flow@example.com', password: PASSWORD }).expect(401);
    await http().post('/auth/login').send({ email: 'flow@example.com', password: NEW_PASSWORD }).expect(200);
    // Sessions from before the reset are over.
    await http().post('/auth/refresh').send({ refreshToken }).expect(401);
    // The link reached the address, so it counts as confirmed.
    const [row] = await db.select().from(users).where(eq(users.email, 'flow@example.com'));
    expect(row!.emailVerifiedAt).not.toBeNull();
    // The owner is told.
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe('Your Vireo Trading password was changed');
    expect(sent[0]!.to).toBe('flow@example.com');
    expect(accessToken).toBeTruthy();

    // A link works once.
    await http().post('/auth/reset-password').send({ token, password: 'yet another passphrase' }).expect(400);
  });

  it('refuses an invalid reset link and a weak new password', async () => {
    await http().post('/auth/reset-password').send({ token: 'nope', password: NEW_PASSWORD }).expect(400);
    await http().post('/auth/reset-password').send({ token: 'nope', password: 'short' }).expect(400);
  });
});

describe('confirmation email limits (e2e)', () => {
  let app: INestApplication;
  let db: Awaited<ReturnType<typeof createApp>>['db'];
  let client: PGlite;
  let sent: SentEmail[];

  beforeAll(async () => {
    ({ app, db, client, sent } = await createApp());
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });

  const limiter = () => app.get(EmailRateLimiter);

  it('allows 3 an hour, then says how long to wait', async () => {
    const { user } = await app.get(AuthService).register('limit-a@example.com', PASSWORD);
    for (let i = 0; i < 3; i++) expect(await limiter().consume(user.id, 'verify-email')).toEqual({ allowed: true });

    const blocked = await limiter().consume(user.id, 'verify-email');
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) {
      expect(blocked.retryAfterSeconds).toBeGreaterThan(3500);
      expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(3600);
    }
  });

  it('counts each user separately', async () => {
    const one = await app.get(AuthService).register('limit-b1@example.com', PASSWORD);
    const two = await app.get(AuthService).register('limit-b2@example.com', PASSWORD);
    for (let i = 0; i < 3; i++) await limiter().consume(one.user.id, 'verify-email');
    expect((await limiter().consume(one.user.id, 'verify-email')).allowed).toBe(false);
    expect((await limiter().consume(two.user.id, 'verify-email')).allowed).toBe(true);
  });

  it('lets requests through again once the hour has passed, and caps the day at 10', async () => {
    const { user } = await app.get(AuthService).register('limit-c@example.com', PASSWORD);
    const old = (hoursAgo: number) => ({ userId: user.id, kind: 'verify-email', createdAt: new Date(Date.now() - hoursAgo * 3_600_000) });

    // Three requests 2 hours ago: the hourly limit is clear again.
    await db.insert(emailRequests).values([old(2), old(2), old(2)]);
    expect((await limiter().consume(user.id, 'verify-email')).allowed).toBe(true);

    // Ten requests spread across the day (none in the last hour): the daily limit blocks the next one.
    const { user: busy } = await app.get(AuthService).register('limit-d@example.com', PASSWORD);
    await db.insert(emailRequests).values(Array.from({ length: 10 }, (_, i) => ({ userId: busy.id, kind: 'verify-email', createdAt: new Date(Date.now() - (2 + i * 2) * 3_600_000) })));
    const blocked = await limiter().consume(busy.id, 'verify-email');
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('does not let simultaneous requests slip past the limit', async () => {
    const { user } = await app.get(AuthService).register('limit-e@example.com', PASSWORD);
    const results = await Promise.all(Array.from({ length: 8 }, () => limiter().consume(user.id, 'verify-email')));
    expect(results.filter((r) => r.allowed)).toHaveLength(3);
  });

  it('answers the resend button with 429 and a plain message when the limit is reached', async () => {
    const { user, accessToken } = await app.get(AuthService).register('limit-f@example.com', PASSWORD);
    sent.length = 0;
    for (let i = 0; i < 3; i++) await limiter().consume(user.id, 'verify-email');

    const res = await request(app.getHttpServer()).post('/auth/resend-verification').set('Authorization', `Bearer ${accessToken}`).expect(429);
    expect(res.body.message).toMatch(/too many confirmation emails.*Try again in/i);
    expect(res.body.retryAfterSeconds).toBeGreaterThan(0);
    await settle();
    expect(sent.filter((m) => m.subject.startsWith('Confirm'))).toHaveLength(0); // nothing was sent
  });
});

describe('email flows when email is not configured (e2e)', () => {
  let app: INestApplication;
  let client: PGlite;
  let sent: SentEmail[];

  beforeAll(async () => {
    ({ app, client, sent } = await createApp({ mailConfigured: false }));
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });

  it('says so instead of pretending to send a reset link', async () => {
    const res = await request(app.getHttpServer()).post('/auth/forgot-password').send({ email: 'a@example.com' }).expect(503);
    expect(res.body.message).toMatch(/not available/i);
  });

  it('still lets people sign up, and sends nothing', async () => {
    await request(app.getHttpServer()).post('/auth/register').send({ ...ACCEPTED, email: 'quiet@example.com', password: PASSWORD }).expect(201);
    await settle();
    expect(sent).toHaveLength(0);
  });
});

describe('email rate limits (e2e)', () => {
  let app: INestApplication;
  let client: PGlite;
  let sent: SentEmail[];

  beforeAll(async () => {
    ({ app, client, sent } = await createApp());
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });

  it('stops anyone using the reset form to flood one inbox', async () => {
    await app.get(AuthService).register('victim@example.com', PASSWORD);
    await settle();
    sent.length = 0;

    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      const res = await request(app.getHttpServer()).post('/auth/forgot-password').send({ email: 'victim@example.com' });
      statuses.push(res.status);
    }
    await settle();
    expect(statuses).toEqual([202, 202, 202, 429]);
    expect(sent.length).toBeLessThanOrEqual(3);
  });
});
