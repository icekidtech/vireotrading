import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { contactMessages, users } from '../src/db/schema.js';
import { ACCEPTED, createApp } from './create-app.js';

// Settings are read as the app is imported, so the team has to be named before that.
vi.hoisted(() => {
  process.env.SUPPORT_TEAM_EMAILS = ' Team@Example.com ';
});

describe('support (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  let trader: { Authorization: string };
  let other: { Authorization: string };
  let team: { Authorization: string };
  const http = () => request(ctx.app.getHttpServer());
  const teamEmail = 'team@example.com';

  async function signIn(email: string) {
    const password = 'a-long-test-password-1';
    await http().post('/auth/register').send({ email, password, ...ACCEPTED }).expect(201);
    const login = await http().post('/auth/login').send({ email, password }).expect(200);
    return { Authorization: `Bearer ${login.body.accessToken}` };
  }

  beforeAll(async () => {
    ctx = await createApp();
    trader = await signIn('trader@example.com');
    other = await signIn('other@example.com');
    team = await signIn(teamEmail);
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('needs a signed-in user', async () => {
    await http().post('/support/feedback').send({ source: 'form', message: 'hi' }).expect(401);
    await http().get('/support/inbox').expect(401);
  });

  it('takes feedback from the form and from the helper, and refuses empty ones', async () => {
    await http().post('/support/feedback').set(trader).send({ source: 'form', category: 'idea', message: ' Add alerts ' }).expect(204);
    await http().post('/support/feedback').set(trader).send({ source: 'tool', tool: 'fib-retracement', rating: 'down' }).expect(204);
    await http().post('/support/feedback').set(trader).send({ source: 'form', message: '   ' }).expect(400);
    await http().post('/support/feedback').set(trader).send({ source: 'tool', tool: 'rectangle' }).expect(400);
    await http().post('/support/feedback').set(trader).send({ source: 'form', message: 'x'.repeat(2001) }).expect(400);
  });

  it('takes a contact message from anyone, and drops what a bot sends', async () => {
    const message = { name: 'Ada', email: 'ada@example.com', message: 'How do I join?' };
    await http().post('/support/contact').send(message).expect(204);
    await http().post('/support/contact').send({ ...message, message: 'buy now', website: 'https://spam.example' }).expect(204);
    await http().post('/support/contact').send({ ...message, email: 'not-an-address' }).expect(400);
    const stored = await ctx.db.select().from(contactMessages);
    expect(stored.map((m) => m.message)).toEqual(['How do I join?']);
  });

  it('takes a survey from anyone and shows the answers to the team only', async () => {
    await http().post('/support/survey').send({ answers: { markets: ['gold'], 'price-gap': 4 } }).expect(204);
    await http().post('/support/survey').send({ answers: {} }).expect(400);
    await http().post('/support/survey').send({ answers: { wish: 'x'.repeat(1001) } }).expect(400);
    await http().post('/support/survey').send({ answers: { 'Not An Id': 'x' } }).expect(400);
    await http().get('/support/survey').expect(401);
    await http().get('/support/survey').set(other).expect(403);
  });

  it('keeps each conversation to its owner', async () => {
    await http().post('/support/messages').set(trader).send({ body: 'The fib levels look off' }).expect(201);
    expect((await http().get('/support/messages').set(trader).expect(200)).body.messages).toHaveLength(1);
    expect((await http().get('/support/messages').set(other).expect(200)).body.messages).toEqual([]);
  });

  it('shows the inbox only to a team address that has been confirmed', async () => {
    await http().get('/support/inbox').set(team).expect(403); // the right address, not yet confirmed
    await ctx.db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.email, teamEmail));
    await ctx.db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.email, 'trader@example.com'));
    await http().get('/support/inbox').set(trader).expect(403);
    expect((await http().get('/support/me').set(team).expect(200)).body).toEqual({ team: true });

    const inbox = (await http().get('/support/inbox').set(team).expect(200)).body;
    expect(inbox.feedback.map((f: { message: string | null }) => f.message)).toContain('Add alerts');
    expect(inbox.threads).toMatchObject([{ email: 'trader@example.com', body: 'The fib levels look off', fromTeam: false }]);

    expect((await http().get('/support/survey').set(team).expect(200)).body.responses).toMatchObject([{ answers: { markets: ['gold'], 'price-gap': 4 } }]);
    expect(inbox.contacts).toMatchObject([{ email: 'ada@example.com' }]);

    const userId = inbox.threads[0].userId as string;
    await http().post(`/support/inbox/${userId}`).set(trader).send({ body: 'me again' }).expect(403);
    await http().post(`/support/inbox/${userId}`).set(team).send({ body: 'Thanks, looking now' }).expect(201);
    const mine = (await http().get('/support/messages').set(trader).expect(200)).body.messages;
    expect(mine.map((m: { body: string; fromTeam: boolean }) => [m.body, m.fromTeam])).toEqual([['The fib levels look off', false], ['Thanks, looking now', true]]);
    await http().post('/support/inbox/0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01').set(team).send({ body: 'hello' }).expect(404);
  });
});
