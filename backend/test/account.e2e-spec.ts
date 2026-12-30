import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthService, MAX_PASSWORD_CHECKS_PER_15_MINUTES } from '../src/auth/auth.service.js';
import { feedback, supportMessages, supportTickets, users } from '../src/db/schema.js';
import { ACCEPTED, createApp } from './create-app.js';

const PASSWORD = 'a-long-test-password-1';
const NEW_PASSWORD = 'another-long-password-2';

describe('names and account management (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  const http = () => request(ctx.app.getHttpServer());
  const register = (email: string, extra: Record<string, unknown> = {}) => http().post('/auth/register').send({ email, password: PASSWORD, ...ACCEPTED, ...extra });
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  // Accounts for the tests are made through the service: the sign-up route is limited to a handful of requests a minute.
  async function signUp(email: string, name = 'Test Person') {
    const result = await ctx.app.get(AuthService).register(email, PASSWORD, name);
    return { token: result.accessToken, refresh: result.refreshToken, id: result.user.id };
  }
  const refused = (promise: Promise<unknown>) => promise.then(() => null, (error: { response?: { message?: string; field?: string } }) => error.response ?? null);

  beforeAll(async () => {
    ctx = await createApp();
  });
  afterAll(async () => ctx.app.close());

  describe('the name at sign-up', () => {
    it('is asked for, kept as given (tidied), and shown on the account', async () => {
      const res = await register('ada@example.com', { name: '  Ada   Lovelace ' }).expect(201);
      expect(res.body.user.name).toBe('Ada Lovelace');
      const me = await http().get('/auth/me').set(bearer(res.body.accessToken)).expect(200);
      expect(me.body.name).toBe('Ada Lovelace');
      expect(JSON.stringify(me.body)).not.toMatch(/passwordHash|password_hash/);
    });

    it('takes one name or several, and names in other alphabets', async () => {
      for (const [index, name] of ['Ngozi', 'Jean-Luc Picard', "Shaun O'Brien", '李雷', 'Zoë Müller'].entries()) {
        const result = await ctx.app.get(AuthService).register(`name-ok-${index}@example.com`, PASSWORD, name);
        expect(result.user.name).toBe(name);
      }
    });

    it('refuses a missing name, and says what is wrong with a bad one, beside the field', async () => {
      await register('no-name@example.com', { name: undefined }).expect(400);
      const bad = await register('bad-chars@example.com', { name: 'Ada2 <b>' }).expect(400);
      expect(bad.body).toMatchObject({ message: 'Use letters, spaces, hyphens and apostrophes only.', field: 'name' });
      const auth = ctx.app.get(AuthService);
      expect(await refused(auth.register('too-long@example.com', PASSWORD, 'x'.repeat(61)))).toMatchObject({ field: 'name', message: 'Use at most 60 characters.' });
      expect(await refused(auth.register('blank@example.com', PASSWORD, '   '))).toMatchObject({ field: 'name', message: 'Enter your name.' });
    });

    it('does not let a name pass for the team or the product, and does not say which rule it broke', async () => {
      const auth = ctx.app.get(AuthService);
      for (const [index, name] of ['Admin', 'a.d.m.i.n', 'Аdmin', 'Vireo Support', 'Support Team', 'Moderator Joe', 'Root', 'Test', 'www.evil.com'].entries()) {
        const problem = await refused(auth.register(`blocked-${index}@example.com`, PASSWORD, name));
        expect(problem?.field, name).toBe('name');
        expect(problem?.message, name).toMatch(/^(That name isn't available\. Please use your own name\.|Use letters, spaces, hyphens and apostrophes only\.)$/);
      }
      // Over HTTP too, and a refused name creates no account: the same address can still sign up with a good one.
      const res = await register('blocked-http@example.com', { name: 'Аdmin' }).expect(400);
      expect(res.body).toMatchObject({ field: 'name', message: "That name isn't available. Please use your own name." });
      await register('blocked-http@example.com', { name: 'Real Person' }).expect(201);
    });
  });

  describe('changing the name', () => {
    it('works for your own account, with the same rules, and needs a signed-in user', async () => {
      const a = await signUp('profile-a@example.com', 'Alice One');
      const b = await signUp('profile-b@example.com', 'Bob Two');
      await http().patch('/account/profile').send({ name: 'Nobody' }).expect(401);

      const changed = await http().patch('/account/profile').set(bearer(a.token)).send({ name: '  Alice   Two ' }).expect(200);
      expect(changed.body.name).toBe('Alice Two');
      expect((await http().get('/auth/me').set(bearer(b.token)).expect(200)).body.name).toBe('Bob Two'); // not touched

      const refused = await http().patch('/account/profile').set(bearer(a.token)).send({ name: 'Administrator' }).expect(400);
      expect(refused.body.field).toBe('name');
      expect((await http().get('/auth/me').set(bearer(a.token)).expect(200)).body.name).toBe('Alice Two');
      await http().patch('/account/profile').set(bearer(a.token)).send({}).expect(400);
    });
  });

  describe('changing the password', () => {
    it('needs the current password, then signs the other devices out and keeps this one signed in', async () => {
      const email = 'pw-change@example.com';
      const first = await signUp(email);
      const other = (await http().post('/auth/login').send({ email, password: PASSWORD }).expect(200)).body as { refreshToken: string };

      await http().post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }).expect(401);
      const wrong = await http().post('/auth/change-password').set(bearer(first.token)).send({ currentPassword: 'not-my-password', newPassword: NEW_PASSWORD }).expect(400);
      expect(wrong.body.message).toBe('Your current password is not right.');
      await http().post('/auth/change-password').set(bearer(first.token)).send({ currentPassword: PASSWORD, newPassword: PASSWORD }).expect(400);
      await http().post('/auth/change-password').set(bearer(first.token)).send({ currentPassword: PASSWORD, newPassword: 'short' }).expect(400);
      // Nothing changed so far: the old password still signs in.
      await http().post('/auth/login').send({ email, password: PASSWORD }).expect(200);

      const sentBefore = ctx.sent.length;
      const changed = await http().post('/auth/change-password').set(bearer(first.token)).send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }).expect(200);
      expect(changed.body.accessToken).toEqual(expect.any(String));
      expect(changed.body.refreshToken).toEqual(expect.any(String));

      await http().post('/auth/login').send({ email, password: PASSWORD }).expect(401);
      await http().post('/auth/login').send({ email, password: NEW_PASSWORD }).expect(200);
      await http().post('/auth/refresh').send({ refreshToken: other.refreshToken }).expect(401); // the other device is signed out
      await http().post('/auth/refresh').send({ refreshToken: first.refresh }).expect(401);
      await http().get('/auth/me').set(bearer(changed.body.accessToken)).expect(200); // this device carries on
      await http().post('/auth/refresh').send({ refreshToken: changed.body.refreshToken }).expect(200);

      await vi.waitFor(() => expect(ctx.sent.length).toBeGreaterThan(sentBefore), { timeout: 3000 });
      expect(ctx.sent.some((mail) => mail.to === email && /password was changed/i.test(mail.subject))).toBe(true);
    });

    it('stops guessing at the current password after too many tries', async () => {
      const { id } = await signUp('pw-limit@example.com');
      const auth = ctx.app.get(AuthService);
      const user = (await ctx.db.select().from(users).where(eq(users.id, id)))[0]!;
      const asUser = { id, email: user.email } as never;
      for (let i = 0; i < MAX_PASSWORD_CHECKS_PER_15_MINUTES; i++) await expect(auth.changePassword(asUser, 'wrong-wrong-wrong', NEW_PASSWORD)).rejects.toMatchObject({ status: 400 });
      await expect(auth.changePassword(asUser, PASSWORD, NEW_PASSWORD)).rejects.toMatchObject({ status: 429 }); // even the right one is held back
    });
  });

  describe('deleting the account', () => {
    it('needs the password, and then removes the account and everything in it', async () => {
      const email = 'to-delete@example.com';
      const gone = await signUp(email, 'Delete Me');
      const stays = await signUp('stays@example.com', 'Stay Here');
      await http().post('/support/tickets').set(bearer(gone.token)).send({ subject: 'Help with my chart', body: 'a message of mine' }).expect(201);
      await http().post('/support/feedback').set(bearer(gone.token)).send({ source: 'form', message: 'feedback of mine' }).expect(204);
      await http().post('/support/tickets').set(bearer(stays.token)).send({ subject: 'A question', body: 'someone else' }).expect(201);

      await http().post('/auth/delete-account').send({ password: PASSWORD }).expect(401);
      const wrong = await http().post('/auth/delete-account').set(bearer(gone.token)).send({ password: 'nope-nope-nope' }).expect(400);
      expect(wrong.body.message).toBe('Your current password is not right.');
      await http().post('/auth/login').send({ email, password: PASSWORD }).expect(200); // still there

      await http().post('/auth/delete-account').set(bearer(gone.token)).send({ password: PASSWORD }).expect(204);
      await http().post('/auth/login').send({ email, password: PASSWORD }).expect(401);
      await http().get('/auth/me').set(bearer(gone.token)).expect(401);
      await http().post('/auth/refresh').send({ refreshToken: gone.refresh }).expect(401);
      expect(await ctx.db.select().from(users).where(eq(users.id, gone.id))).toEqual([]);
      expect(await ctx.db.select().from(supportMessages).where(eq(supportMessages.userId, gone.id))).toEqual([]);
      expect(await ctx.db.select().from(supportTickets).where(eq(supportTickets.userId, gone.id))).toEqual([]);
      expect(await ctx.db.select().from(feedback).where(eq(feedback.userId, gone.id))).toEqual([]);

      // Nobody else lost anything, and the address can be used to sign up again.
      expect((await http().get('/support/tickets').set(bearer(stays.token)).expect(200)).body.tickets).toHaveLength(1);
      expect((await ctx.app.get(AuthService).register(email, PASSWORD, 'Back Again')).user.name).toBe('Back Again');
    });
  });
});
