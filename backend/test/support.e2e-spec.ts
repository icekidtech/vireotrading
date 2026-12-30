import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { contactMessages, feedback, supportMessages, surveyResponses } from '../src/db/schema.js';
import { MAX_CHAT_EMAILS_PER_PERSON_PER_HOUR } from '../src/support/support-notifier.js';
import { ACCEPTED, createApp } from './create-app.js';

// Settings are read as the app is imported, so the team has to be named before that.
vi.hoisted(() => {
  process.env.SUPPORT_TEAM_EMAILS = ' Boss@Example.com, ops@example.com ,boss@example.com ';
});

const TEAM = ['boss@example.com', 'ops@example.com'];

describe('support (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  let trader: { Authorization: string };
  let other: { Authorization: string };
  const http = () => request(ctx.app.getHttpServer());

  async function signIn(email: string) {
    const password = 'a-long-test-password-1';
    await http().post('/auth/register').send({ email, password, ...ACCEPTED }).expect(201);
    const login = await http().post('/auth/login').send({ email, password }).expect(200);
    return { Authorization: `Bearer ${login.body.accessToken}` };
  }

  /** The emails to the team so far (the sign-up emails of the test users are not counted). */
  const teamEmails = () => ctx.sent.filter((mail) => Array.isArray(mail.to));
  /** Notifications are sent in the background, so wait for them to arrive. */
  const waitForTeamEmails = (count: number) => vi.waitFor(() => expect(teamEmails()).toHaveLength(count), { timeout: 3000 });

  beforeAll(async () => {
    ctx = await createApp();
    trader = await signIn('trader@example.com');
    other = await signIn('other@example.com');
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('needs a signed-in user, except for the contact form and the survey', async () => {
    await http().post('/support/feedback').send({ source: 'form', message: 'hi' }).expect(401);
    await http().get('/support/tickets').expect(401);
    await http().post('/support/tickets').send({ subject: 'Hello', body: 'hi' }).expect(401);
    await http().get('/support/tickets/00000000-0000-4000-8000-000000000000').expect(401);
  });

  it('has no way for anyone to read other people\'s messages: the inbox, replies and survey results are gone', async () => {
    for (const path of ['/support/inbox', '/support/me', '/support/survey', '/support/inbox/0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01']) {
      expect((await http().get(path).set(trader)).status, path).toBe(404);
    }
    expect((await http().post('/support/inbox/0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01').set(trader).send({ body: 'x' })).status).toBe(404);
  });

  it('takes feedback from the form and from the helper, and refuses empty ones', async () => {
    await http().post('/support/feedback').set(trader).send({ source: 'form', category: 'idea', message: ' Add alerts ' }).expect(204);
    await http().post('/support/feedback').set(trader).send({ source: 'tool', tool: 'fib-retracement', rating: 'down' }).expect(204);
    await http().post('/support/feedback').set(trader).send({ source: 'form', message: '   ' }).expect(400);
    await http().post('/support/feedback').set(trader).send({ source: 'tool', tool: 'rectangle' }).expect(400);
    await http().post('/support/feedback').set(trader).send({ source: 'form', message: 'x'.repeat(2001) }).expect(400);
    expect((await ctx.db.select().from(feedback)).map((f) => f.message)).toEqual(expect.arrayContaining(['Add alerts']));
  });

  it('emails the whole team about feedback, with who sent it, and keeps what was written safe to read', async () => {
    const before = teamEmails().length;
    await http().post('/support/feedback').set(other).send({ source: 'form', category: 'problem', tool: 'fib-spiral', rating: 'down', message: 'The spiral is <b>off</b> & "wrong"' }).expect(204);
    await waitForTeamEmails(before + 1);
    const mail = teamEmails().at(-1)!;
    expect(mail.to).toEqual(TEAM); // each address once, lower case, whatever was typed
    expect(mail.subject).toBe('New feedback from a trader');
    expect(mail.html).toContain('other@example.com');
    expect(mail.html).toContain('Something is wrong');
    expect(mail.html).toContain('fib-spiral');
    expect(mail.html).toContain('The spiral is &lt;b&gt;off&lt;/b&gt; &amp; &quot;wrong&quot;'); // markup in a message is shown as text, never run
    expect(mail.html).not.toContain('<b>off</b>');
    expect(mail).not.toHaveProperty('reply_to'); // answers are given in the app, not by email
    expect(mail).not.toHaveProperty('replyTo');
  });

  it('opens a ticket, emails the team with its number and subject, and keeps each ticket to its owner', async () => {
    const before = teamEmails().length;
    const opened = await http().post('/support/tickets').set(trader).send({ subject: 'Fib levels look off', body: 'The fib levels look off\nsecond line' }).expect(201);
    expect(opened.body.number).toBeGreaterThan(0);
    await waitForTeamEmails(before + 1);
    const mail = teamEmails().at(-1)!;
    expect(mail.subject).toBe('New message from a trader');
    expect(mail.to).toEqual(TEAM);
    expect(mail.html).toContain('trader@example.com');
    expect(mail.html).toContain(`Ticket #${opened.body.number}: Fib levels look off`);
    expect(mail.html).toContain('The fib levels look off\nsecond line');

    const mine = (await http().get('/support/tickets').set(trader).expect(200)).body.tickets as { id: string; subject: string; status: string }[];
    expect(mine).toEqual([expect.objectContaining({ id: opened.body.id, subject: 'Fib levels look off', status: 'open' })]);
    expect((await http().get('/support/tickets').set(other).expect(200)).body.tickets).toEqual([]);
    // Someone else's ticket is simply not there for you: to read, write in, close or report typing in.
    await http().get(`/support/tickets/${opened.body.id}`).set(other).expect(404);
    await http().post(`/support/tickets/${opened.body.id}/messages`).set(other).send({ body: 'sneaky' }).expect(404);
    await http().post(`/support/tickets/${opened.body.id}/close`).set(other).expect(404);
    await http().post(`/support/tickets/${opened.body.id}/typing`).set(other).send({}).expect(404);
  });

  it('follows a ticket from open to solved: the person can write in it while it is open, close it, and still read it afterwards, but not write in it', async () => {
    const opened = (await http().post('/support/tickets').set(trader).send({ subject: 'Chart will not load', body: 'It shows a spinner' }).expect(201)).body as { id: string; number: number };
    await http().post(`/support/tickets/${opened.id}/messages`).set(trader).send({ body: 'Still the same after a refresh' }).expect(201);
    const open = (await http().get(`/support/tickets/${opened.id}`).set(trader).expect(200)).body;
    expect(open.ticket).toMatchObject({ number: opened.number, subject: 'Chart will not load', status: 'open' });
    expect(open.messages.map((m: { body: string }) => m.body)).toEqual(['It shows a spinner', 'Still the same after a refresh']);

    await http().post(`/support/tickets/${opened.id}/close`).set(trader).expect(204);
    await http().post(`/support/tickets/${opened.id}/close`).set(trader).expect(204); // already closed: nothing changes
    const solved = (await http().get(`/support/tickets/${opened.id}`).set(trader).expect(200)).body;
    expect(solved.ticket).toMatchObject({ status: 'resolved', resolvedBy: 'person' });
    expect(solved.messages).toHaveLength(2); // still readable, as a past ticket
    const refused = await http().post(`/support/tickets/${opened.id}/messages`).set(trader).send({ body: 'one more thing' }).expect(409);
    expect(refused.body.message).toMatch(/open a new ticket/i);

    // The list puts open tickets first and solved ones after (the past tickets).
    const second = (await http().post('/support/tickets').set(trader).send({ subject: 'A new problem', body: 'Something else' }).expect(201)).body as { id: string };
    const list = (await http().get('/support/tickets').set(trader).expect(200)).body.tickets as { id: string; status: string }[];
    const mineNow = list.filter((t) => [opened.id, second.id].includes(t.id));
    expect(mineNow.map((t) => t.status)).toEqual(['open', 'resolved']);
    expect(mineNow[0]!.id).toBe(second.id);
  });

  it('asks for a short title, and limits how many tickets one person can have open', async () => {
    const person = await signIn('many-tickets@example.com');
    await http().post('/support/tickets').set(person).send({ subject: 'Hi', body: 'too short a title' }).expect(400);
    await http().post('/support/tickets').set(person).send({ subject: 'No message', body: '   ' }).expect(400);
    for (let i = 1; i <= 5; i++) await http().post('/support/tickets').set(person).send({ subject: `Problem number ${i}`, body: `Details ${i}` }).expect(201);
    const sixth = await http().post('/support/tickets').set(person).send({ subject: 'One too many', body: 'Details' }).expect(409);
    expect(sixth.body.message).toMatch(/5 open tickets/);
    // Solving one makes room for another.
    const first = (await http().get('/support/tickets').set(person).expect(200)).body.tickets[0] as { id: string };
    await http().post(`/support/tickets/${first.id}/close`).set(person).expect(204);
    await http().post('/support/tickets').set(person).send({ subject: 'Now there is room', body: 'Details' }).expect(201);
  });

  it('takes a survey from anyone, and emails the team the answers without a name', async () => {
    const before = teamEmails().length;
    await http().post('/support/survey').send({ answers: { markets: ['gold', 'btc'], 'price-gap': 4, wish: 'More <tools>' } }).expect(204);
    await waitForTeamEmails(before + 1);
    const mail = teamEmails().at(-1)!;
    expect(mail.subject).toBe('A trader finished the survey');
    expect(mail.html).toContain('markets: gold, btc');
    expect(mail.html).toContain('price-gap: 4');
    expect(mail.html).toContain('wish: More &lt;tools&gt;');
    expect(await ctx.db.select().from(surveyResponses)).toHaveLength(1);
  });

  it('refuses a bad survey, and tells nobody about what a bot sends', async () => {
    const before = teamEmails().length;
    await http().post('/support/survey').send({ answers: {} }).expect(400);
    await http().post('/support/survey').send({ answers: { wish: 'x'.repeat(1001) } }).expect(400);
    await http().post('/support/survey').send({ answers: { 'Not An Id': 'x' } }).expect(400);
    await http().post('/support/survey').send({ answers: { wish: 'buy now' }, website: 'https://spam.example' }).expect(204);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(teamEmails()).toHaveLength(before);
    expect(await ctx.db.select().from(surveyResponses)).toHaveLength(1);
  });

  it('takes a contact message from anyone, and drops what a bot sends', async () => {
    const message = { name: 'Ada', email: 'ada@example.com', message: 'How do I join?' };
    await http().post('/support/contact').send(message).expect(204);
    await http().post('/support/contact').send({ ...message, message: 'buy now', website: 'https://spam.example' }).expect(204);
    await http().post('/support/contact').send({ ...message, email: 'not-an-address' }).expect(400);
    expect((await ctx.db.select().from(contactMessages)).map((m) => m.message)).toEqual(['How do I join?']);
  });

  it('keeps every ticket message, but emails the team about only so many from one person in an hour', async () => {
    const ticket = (await http().post('/support/tickets').set(other).send({ subject: 'Many messages', body: 'first' }).expect(201)).body as { id: string };
    const stored = async () => (await ctx.db.select().from(supportMessages)).length;
    const startedWith = await stored();
    const emailsBefore = teamEmails().length;
    for (let i = 0; i < MAX_CHAT_EMAILS_PER_PERSON_PER_HOUR + 3; i++) await http().post(`/support/tickets/${ticket.id}/messages`).set(other).send({ body: `message ${i}` }).expect(201);
    expect(await stored()).toBe(startedWith + MAX_CHAT_EMAILS_PER_PERSON_PER_HOUR + 3);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(teamEmails().length - emailsBefore).toBeLessThanOrEqual(MAX_CHAT_EMAILS_PER_PERSON_PER_HOUR);
  });
});
