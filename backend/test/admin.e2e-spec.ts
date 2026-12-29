import { PasswordHasher } from '@nestjs/authentication';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AdminStatsService } from '../src/admin/admin-stats.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AccountDeletionService } from '../src/users/account-deletion.service.js';
import { AdminSessionsService } from '../src/admin/admin-sessions.service.js';
import { adminSessions, admins, users } from '../src/db/schema.js';
import { ACCEPTED, createApp, tokenFromEmail } from './create-app.js';

const password = 'a-long-test-password-1';
const adminPassword = 'a-long-admin-password-1';

describe('admin (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  let trader: { Authorization: string };
  let traderId: string;
  let traderRefresh: string;
  let boss: { Authorization: string }; // the super admin
  const http = () => request(ctx.app.getHttpServer());
  const stats = () => ctx.app.get(AdminStatsService);
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  /**
   * A new trader account, made through the service. (Sign-up over HTTP is limited to 5 a minute per address, which this file would
   * soon pass; the sign-up route itself is tested in auth.e2e-spec.)
   */
  async function signInTrader(email: string) {
    const made = await ctx.app.get(AuthService).register(email, password, ACCEPTED.name);
    return { headers: bearer(made.accessToken), id: made.user.id, refresh: made.refreshToken, token: made.accessToken };
  }

  /** The super admin is made the way it is in real life: outside the app (here, straight into the table, as the script does). */
  async function makeSuper(email: string) {
    const passwordHash = await ctx.app.get(PasswordHasher).hash(adminPassword);
    await ctx.db.insert(admins).values({ email, name: 'The Boss', passwordHash, isSuper: true });
  }

  function adminLogin(email: string, pass = adminPassword) {
    return http().post('/admin/auth/login').send({ email, password: pass });
  }

  /**
   * A session for an admin, made directly. Signing in over HTTP is limited to 8 tries in 15 minutes per person (as it should be),
   * so only the tests about signing in do that; the rest start from a session.
   */
  async function signInAdmin(email: string) {
    const [admin] = await ctx.db.select({ id: admins.id }).from(admins).where(eq(admins.email, email));
    return bearer((await ctx.app.get(AdminSessionsService).create(admin!.id)).token);
  }

  /** Invites an admin as the super admin, follows the emailed link, and returns their session. */
  async function newAdmin(email: string, body: { roleId?: string | null; permissions?: string[] }) {
    const before = ctx.sent.length;
    await http().post('/admin/team').set(boss).send({ email, name: 'New Admin', roleId: null, permissions: [], ...body }).expect(201);
    const token = tokenFromEmail(ctx.sent[before]!);
    await http().post('/admin/auth/accept-invite').send({ token, password: adminPassword }).expect(204);
    return signInAdmin(email);
  }

  beforeAll(async () => {
    ctx = await createApp();
    const t = await signInTrader('trader@example.com');
    [trader, traderId, traderRefresh] = [t.headers, t.id, t.refresh];
    await makeSuper('boss@example.com');
    boss = await signInAdmin('boss@example.com');
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const routes: [string, 'get' | 'post' | 'patch' | 'delete'][] = [
    ['/admin/me', 'get'], ['/admin/overview', 'get'], ['/admin/system', 'get'], ['/admin/activity', 'get'],
    ['/admin/users', 'get'], ['/admin/users/00000000-0000-4000-8000-000000000000', 'get'], ['/admin/users/00000000-0000-4000-8000-000000000000/suspend', 'post'],
    ['/admin/users/00000000-0000-4000-8000-000000000000', 'delete'], ['/admin/conversations', 'get'], ['/admin/feedback', 'get'], ['/admin/contacts', 'get'],
    ['/admin/survey', 'get'], ['/admin/live', 'get'], ['/admin/team', 'get'], ['/admin/team', 'post'], ['/admin/roles', 'get'], ['/admin/roles', 'post'],
  ];

  it('keeps the two kinds of sign-in apart, whatever the credentials', async () => {
    const t = await signInTrader('second-trader@example.com');
    // A trader's token opens nothing in the admin, and neither does having no token at all.
    for (const [path, method] of routes) {
      expect((await http()[method](path)).status, `signed out ${method} ${path}`).toBe(401);
      expect((await http()[method](path).set(t.headers)).status, `trader ${method} ${path}`).toBe(401);
    }
    // An admin's session is not a product token either.
    const adminToken = boss.Authorization.slice(7);
    await http().get('/auth/me').set(boss).expect(401);
    await http().get('/market/quotes').set(boss);
    expect((await http().get('/drawings?symbol=XAUUSD').set(boss)).status).toBe(401);
    // The same email and password do not cross over: an admin is not a trader, and a trader is not an admin.
    await http().post('/auth/login').send({ email: 'boss@example.com', password: adminPassword }).expect(401);
    await adminLogin('trader@example.com', password).expect(401);
    expect(adminToken.length).toBeGreaterThan(20);
  });

  it('signs an admin in, names who they are, and signs them out', async () => {
    const response = await adminLogin('boss@example.com').expect(200);
    expect(response.body.admin).toMatchObject({ email: 'boss@example.com', isSuper: true });
    expect(response.body.admin.permissions.length).toBeGreaterThan(5);
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|password_hash/i);
    const session = bearer(response.body.token);
    await http().get('/admin/me').set(session).expect(200);
    await http().post('/admin/auth/logout').set(session).expect(204);
    await http().get('/admin/me').set(session).expect(401);
  });

  it('answers a wrong password and an unknown email the same way, and locks an account after repeated failures', async () => {
    await makeSuper('target@example.com');
    const unknown = await adminLogin('nobody@example.com', 'whatever-password-1').expect(401);
    const wrong = await adminLogin('target@example.com', 'wrong-password-123').expect(401);
    expect(wrong.body.message).toBe(unknown.body.message);
    for (let i = 0; i < 5; i++) await adminLogin('target@example.com', 'wrong-password-123').expect(401);
    // Locked: even the right password is refused for a while, with the same answer.
    const locked = await adminLogin('target@example.com').expect(401);
    expect(locked.body.message).toBe(unknown.body.message);
    await ctx.db.update(admins).set({ lockedUntil: new Date(Date.now() - 1000) }).where(eq(admins.email, 'target@example.com'));
    await adminLogin('target@example.com').expect(200);
  });

  it('limits admin sign-in attempts per person', async () => {
    await makeSuper('limited@example.com');
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) statuses.push((await adminLogin('limited@example.com', 'wrong-password-123')).status);
    expect(statuses.slice(0, 8)).toEqual(Array(8).fill(401));
    expect(statuses.slice(8)).toEqual([429, 429]);
  });

  it('only lets the super admin invite, and the invited admin chooses their own password from a single-use link', async () => {
    const before = ctx.sent.length;
    await http().post('/admin/team').set(boss).send({ email: 'Ada@Example.com', name: 'Ada', roleId: null, permissions: ['support:write'] }).expect(201);
    const mail = ctx.sent[before]!;
    expect(mail.to).toBe('ada@example.com');
    expect(mail.html).toContain('http://localhost:3100/accept-invite?token=');
    // Until the link is used there is no password, so there is nothing to sign in with.
    await adminLogin('ada@example.com').expect(401);
    const token = tokenFromEmail(mail);
    await http().post('/admin/auth/accept-invite').send({ token, password: 'short' }).expect(400);
    await http().post('/admin/auth/accept-invite').send({ token: 'x'.repeat(40), password: adminPassword }).expect(400);
    await http().post('/admin/auth/accept-invite').send({ token, password: adminPassword }).expect(204);
    await http().post('/admin/auth/accept-invite').send({ token, password: 'another-long-password-1' }).expect(400);
    await adminLogin('ada@example.com').expect(200);
    await http().post('/admin/team').set(boss).send({ email: 'ada@example.com', name: 'Ada', roleId: null, permissions: [] }).expect(409);
  });

  it('shows and allows only what an admin was given, and a write includes its read', async () => {
    const support = await newAdmin('agent@example.com', { permissions: ['support:write'] });
    expect((await http().get('/admin/me').set(support).expect(200)).body.permissions).toEqual(['support:read', 'support:write']);
    await http().get('/admin/conversations').set(support).expect(200);
    await http().get('/admin/users').set(support).expect(403);
    await http().get('/admin/overview').set(support).expect(403);
    await http().get('/admin/activity').set(support).expect(403);
    await http().get('/admin/team').set(support).expect(403);
    await http().post('/admin/team').set(support).send({ email: 'x@example.com', name: 'X Y', roleId: null, permissions: [] }).expect(403);
    await http().delete(`/admin/users/${traderId}`).set(support).expect(403);
    // The menu badges only count what this admin may read.
    expect((await http().get('/admin/me').set(support).expect(200)).body.waiting).toEqual({ chats: 0, feedback: 0, contacts: 0 });
  });

  it('applies read and write separately, and changes take effect on the next request', async () => {
    const viewer = await newAdmin('viewer@example.com', { permissions: ['users:read'] });
    await http().get('/admin/users').set(viewer).expect(200);
    await http().post(`/admin/users/${traderId}/suspend`).set(viewer).expect(403);
    await http().delete(`/admin/users/${traderId}`).set(viewer).expect(403);
    const { id } = (await http().get('/admin/team').set(boss)).body.admins.find((a: { email: string }) => a.email === 'viewer@example.com');
    await http().patch(`/admin/team/${id}`).set(boss).send({ permissions: ['users:write'] }).expect(204);
    await http().post(`/admin/users/${traderId}/suspend`).set(viewer).expect(204);
    await http().post(`/admin/users/${traderId}/unsuspend`).set(viewer).expect(204);
    await http().patch(`/admin/team/${id}`).set(boss).send({ permissions: [] }).expect(204);
    await http().get('/admin/users').set(viewer).expect(403);
  });

  it('gives permissions through reusable roles, and refuses unknown permissions', async () => {
    const roleId = (await http().post('/admin/roles').set(boss).send({ name: 'Moderator', permissions: ['feedback:write', 'contacts:read'] }).expect(201)).body.id as string;
    await http().post('/admin/roles').set(boss).send({ name: 'moderator', permissions: [] }).expect(409);
    await http().post('/admin/roles').set(boss).send({ name: 'Bad', permissions: ['everything:all'] }).expect(400);
    const moderator = await newAdmin('mod@example.com', { roleId, permissions: ['survey:read'] });
    expect((await http().get('/admin/me').set(moderator).expect(200)).body).toMatchObject({ roleName: 'Moderator', permissions: ['feedback:read', 'feedback:write', 'contacts:read', 'survey:read'] });
    await http().get('/admin/feedback').set(moderator).expect(200);
    await http().get('/admin/support').set(moderator).expect(404);
    await http().get('/admin/conversations').set(moderator).expect(403);
    // Changing the role changes everyone who has it, at once.
    await http().patch(`/admin/roles/${roleId}`).set(boss).send({ name: 'Moderator', permissions: ['contacts:read'] }).expect(204);
    await http().get('/admin/feedback').set(moderator).expect(403);
    await http().delete(`/admin/roles/${roleId}`).set(boss).expect(409);
  });

  it('keeps the super admin out of reach of the dashboard, and takes access away at once', async () => {
    const colleague = await newAdmin('colleague@example.com', { permissions: ['overview:read'] });
    const list = (await http().get('/admin/team').set(boss).expect(200)).body.admins as { id: string; email: string; isSuper: boolean; status: string }[];
    const superId = list.find((a) => a.email === 'boss@example.com')!.id;
    const colleagueId = list.find((a) => a.email === 'colleague@example.com')!.id;
    expect(list.find((a) => a.email === 'colleague@example.com')).toMatchObject({ isSuper: false, status: 'active' });
    expect(JSON.stringify(list)).not.toMatch(/password|hash/i);
    // Nobody can suspend, change or delete a super admin through the API, not even another super admin or themselves.
    for (const call of [http().post(`/admin/team/${superId}/suspend`), http().delete(`/admin/team/${superId}`), http().patch(`/admin/team/${superId}`).send({ permissions: [] })]) {
      expect((await call.set(boss)).status).toBe(409);
    }
    // The API cannot make a super admin: the field is simply not read.
    await http().post('/admin/team').set(boss).send({ email: 'sneaky@example.com', name: 'Sneaky', roleId: null, permissions: [], isSuper: true }).expect(201);
    expect((await ctx.db.select().from(admins).where(eq(admins.email, 'sneaky@example.com')))[0]!.isSuper).toBe(false);

    await http().get('/admin/overview').set(colleague).expect(200);
    await http().post(`/admin/team/${colleagueId}/suspend`).set(boss).expect(204);
    await http().get('/admin/overview').set(colleague).expect(401);
    await adminLogin('colleague@example.com').expect(403);
    await http().post(`/admin/team/${colleagueId}/unsuspend`).set(boss).expect(204);
    await adminLogin('colleague@example.com').expect(200);
    await http().delete(`/admin/team/${colleagueId}`).set(boss).expect(204);
    expect(await ctx.db.select().from(adminSessions).where(eq(adminSessions.adminId, colleagueId))).toHaveLength(0);
  });

  it('ends a session that has been idle too long, and one that is past its limit', async () => {
    const session = await signInAdmin('boss@example.com');
    const hash = (await ctx.db.select().from(adminSessions).orderBy(adminSessions.createdAt)).at(-1)!;
    await ctx.db.update(adminSessions).set({ lastUsedAt: new Date(Date.now() - 2 * 60 * 60_000) }).where(eq(adminSessions.id, hash.id));
    await http().get('/admin/me').set(session).expect(401);
    const another = await signInAdmin('boss@example.com');
    const row = (await ctx.db.select().from(adminSessions).orderBy(adminSessions.createdAt)).at(-1)!;
    await ctx.db.update(adminSessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(adminSessions.id, row.id));
    await http().get('/admin/me').set(another).expect(401);
  });

  it('lets an admin change their own password, and signs their other browsers out', async () => {
    const first = await signInAdmin('boss@example.com');
    const second = await signInAdmin('boss@example.com');
    await http().post('/admin/auth/change-password').set(second).send({ currentPassword: 'not-the-password-1', newPassword: 'a-new-long-password-1' }).expect(400);
    await http().post('/admin/auth/change-password').set(second).send({ currentPassword: adminPassword, newPassword: 'short' }).expect(400);
    await http().post('/admin/auth/change-password').set(second).send({ currentPassword: adminPassword, newPassword: 'a-new-long-password-1' }).expect(204);
    await http().get('/admin/me').set(first).expect(401);
    await http().get('/admin/me').set(second).expect(200);
    await adminLogin('boss@example.com').expect(401);
    await adminLogin('boss@example.com', 'a-new-long-password-1').expect(200);
    boss = await signInAdmin('boss@example.com');
  });

  it('counts what is there and finds accounts, without ever sending a password hash', async () => {
    stats().forget();
    const overview = (await http().get('/admin/overview').set(boss).expect(200)).body;
    expect(overview.accounts.total).toBe(2);
    expect(overview.signups).toHaveLength(30);
    const found = (await http().get('/admin/users?q=TRADER').set(boss).expect(200)).body;
    expect(found.users.map((u: { email: string }) => u.email).sort()).toEqual(['second-trader@example.com', 'trader@example.com']);
    expect((await http().get('/admin/users?q=%25').set(boss).expect(200)).body.total).toBe(0);
    const detail = await http().get(`/admin/users/${traderId}`).set(boss).expect(200);
    expect(JSON.stringify([found, detail.body])).not.toMatch(/password|hash/i);
    expect((await http().get('/admin/system').set(boss).expect(200)).body).toMatchObject({ database: true, cache: true });
  });

  it('answers the chat, and marks feedback and contact messages handled', async () => {
    await http().post(`/admin/conversations/${traderId}`).set(boss).send({ body: 'too early' }).expect(404);
    await http().post('/support/messages').set(trader).send({ body: 'Help with fib' }).expect(201);
    stats().forget(); // the numbers are kept for a few seconds; the trader's message came from outside the dashboard
    expect((await http().get('/admin/me').set(boss)).body.waiting.chats).toBe(1);
    await http().post(`/admin/conversations/${traderId}`).set(boss).send({ body: 'On it' }).expect(201);
    // A reply made here shows at once.
    expect((await http().get('/admin/me').set(boss)).body.waiting.chats).toBe(0);
    expect((await http().get('/support/messages').set(trader).expect(200)).body.messages.at(-1)).toMatchObject({ body: 'On it', fromTeam: true });

    await http().post('/support/feedback').set(trader).send({ source: 'tool', tool: 'rectangle', rating: 'down' }).expect(204);
    await http().post('/support/contact').send({ name: 'Ada', email: 'ada@example.com', message: 'Hi' }).expect(204);
    for (const kind of ['feedback', 'contacts'] as const) {
      const [item] = (await http().get(`/admin/${kind}`).set(boss).expect(200)).body[kind];
      await http().patch(`/admin/${kind}/${item.id}`).set(boss).send({ handled: true }).expect(204);
      expect((await http().get(`/admin/${kind}`).set(boss)).body.total).toBe(0);
      expect((await http().get(`/admin/${kind}?show=all`).set(boss)).body.total).toBe(1);
    }
  });

  it('suspends an account at once, and lets it back', async () => {
    await http().post(`/admin/users/${traderId}/suspend`).set(boss).expect(204);
    await http().get('/auth/me').set(trader).expect(401);
    await http().post('/auth/refresh').send({ refreshToken: traderRefresh }).expect(401);
    await http().post('/auth/login').send({ email: 'trader@example.com', password }).expect(403);
    await http().post('/auth/login').send({ email: 'trader@example.com', password: 'wrong-password-123' }).expect(401);
    await http().post(`/admin/users/${traderId}/unsuspend`).set(boss).expect(204);
    await http().post('/auth/login').send({ email: 'trader@example.com', password }).expect(200);
  });

  it('schedules an account for deletion in 30 days instead of deleting it, lets an admin cancel, and deletes it when the time is up', async () => {
    const doomed = await signInTrader('doomed@example.com');
    const detail = async () => (await http().get(`/admin/users/${doomed.id}`).set(boss)).body;
    const days = (iso: string) => (new Date(iso).getTime() - Date.now()) / 86_400_000;

    await http().delete(`/admin/users/${doomed.id}`).set(boss).expect(204);
    // Not deleted: there, with a date 30 days away, and already closed.
    const scheduled = (await detail()).user.deleteAfter as string;
    expect(days(scheduled)).toBeGreaterThan(29.9);
    expect(days(scheduled)).toBeLessThan(30.1);
    await http().get('/auth/me').set(doomed.headers).expect(401);
    await http().post('/auth/refresh').send({ refreshToken: doomed.refresh }).expect(401);
    const refused = await http().post('/auth/login').send({ email: 'doomed@example.com', password }).expect(403);
    expect(refused.body.message).toMatch(/closed/i);
    // Asking again does not push the date.
    await http().delete(`/admin/users/${doomed.id}`).set(boss).expect(204);
    expect((await detail()).user.deleteAfter).toBe(scheduled);

    // Cancelled: back to normal.
    await http().post(`/admin/users/${doomed.id}/cancel-deletion`).set(boss).expect(204);
    expect((await detail()).user.deleteAfter).toBeNull();
    await http().post('/auth/login').send({ email: 'doomed@example.com', password }).expect(200);

    // Scheduled again, and the 30 days run out.
    await http().delete(`/admin/users/${doomed.id}`).set(boss).expect(204);
    expect(await ctx.app.get(AccountDeletionService).purgeDue()).toBe(0); // not due yet
    await ctx.db.update(users).set({ deleteAfter: new Date(Date.now() - 1000) }).where(eq(users.id, doomed.id));
    expect(await ctx.app.get(AccountDeletionService).purgeDue()).toBe(1);
    await http().get(`/admin/users/${doomed.id}`).set(boss).expect(404);

    const { actions } = (await http().get('/admin/activity').set(boss).expect(200)).body as { actions: { adminEmail: string; action: string; target: string }[] };
    expect(actions.map((a) => `${a.adminEmail}: ${a.action}`)).toEqual(expect.arrayContaining(['boss@example.com: scheduled account for deletion in 30 days', 'boss@example.com: cancelled the scheduled deletion', expect.stringMatching(/^system: deleted account after the 30-day wait/)]));
  });

  it('lets an admin confirm an email by hand, or send the person a confirmation link', async () => {
    const waitQuiet = () => new Promise((done) => setTimeout(done, 150));
    const person = await signInTrader('confirm-me@example.com');
    await waitQuiet(); // the sign-up's own confirmation email goes out in the background
    const before = ctx.sent.length;

    await http().post(`/admin/users/${person.id}/send-confirmation`).set(boss).expect(204);
    expect(ctx.sent.length).toBe(before + 1);
    expect(ctx.sent[before]!.to).toBe('confirm-me@example.com');
    await http().post('/auth/verify-email').send({ token: tokenFromEmail(ctx.sent[before]!) }).expect(200);
    expect((await http().get(`/admin/users/${person.id}`).set(boss)).body.user.emailVerifiedAt).not.toBeNull();
    // Already confirmed: nothing to send.
    await http().post(`/admin/users/${person.id}/send-confirmation`).set(boss).expect(409);

    const other = await signInTrader('confirm-by-hand@example.com');
    await http().post(`/admin/users/${other.id}/confirm-email`).set(boss).expect(204);
    expect((await http().get(`/admin/users/${other.id}`).set(boss)).body.user.emailVerifiedAt).not.toBeNull();

    // Only admins allowed to change accounts can do either.
    const reader = await newAdmin('reader-confirm@example.com', { permissions: ['users:read'] });
    const third = await signInTrader('confirm-third@example.com');
    await http().post(`/admin/users/${third.id}/send-confirmation`).set(reader).expect(403);
    await http().post(`/admin/users/${third.id}/confirm-email`).set(reader).expect(403);
  });

  it('shows more about one account: how much it is used, what it did lately, what it agreed to', async () => {
    const person = await signInTrader('profile-person@example.com');
    await http().post('/auth/login').send({ email: 'profile-person@example.com', password }).expect(200);
    await http().post('/support/messages').set(person.headers).send({ body: 'Hello team' }).expect(201);
    await new Promise((done) => setTimeout(done, 200));
    const d = (await http().get(`/admin/users/${person.id}`).set(boss).expect(200)).body;
    expect(d).toMatchObject({ messages: 1, feedbackSent: 0, indicators: 0, watchlist: 0, playbooks: 0, theme: 'teal' });
    expect(d.sessions).toBeGreaterThanOrEqual(2);
    expect(d.accepted.map((a: { document: string }) => a.document).sort()).toEqual(['privacy', 'terms']);
    expect(d.activity.map((e: { kind: string }) => e.kind).sort()).toEqual(['sent_chat', 'signed_in', 'signed_up']);
    expect(JSON.stringify(d)).not.toMatch(/password|hash|Hello team/i);
  });

  it('keeps the figures for a few seconds, and shows a change made in the dashboard at once', async () => {
    stats().forget();
    const first = (await http().get('/admin/overview').set(boss).expect(200)).body;
    await http().post('/support/contact').send({ name: 'Grace', email: 'grace@example.com', message: 'Hello' }).expect(204);
    // Not asked again within the window: the same answer.
    expect((await http().get('/admin/overview').set(boss).expect(200)).body.waiting.contacts).toBe(first.waiting.contacts);
    stats().forget();
    expect((await http().get('/admin/overview').set(boss).expect(200)).body.waiting.contacts).toBe(first.waiting.contacts + 1);
    const [{ id }] = (await http().get('/admin/contacts').set(boss)).body.contacts.filter((c: { email: string }) => c.email === 'grace@example.com');
    await http().patch(`/admin/contacts/${id}`).set(boss).send({ handled: true }).expect(204);
    expect((await http().get('/admin/overview').set(boss).expect(200)).body.waiting.contacts).toBe(first.waiting.contacts);
  });

  it('lets an admin reset a forgotten password by email, and tells nobody which emails are admins', async () => {
    const waitForMail = async (count: number) => {
      for (let i = 0; i < 50 && ctx.sent.length < count; i++) await new Promise((done) => setTimeout(done, 20));
    };
    await makeSuper('forgetful@example.com');
    const session = await signInAdmin('forgetful@example.com');
    const before = ctx.sent.length;

    // An unknown address gets the same answer, and no email.
    const unknown = await http().post('/admin/auth/forgot-password').send({ email: 'not-an-admin@example.com' }).expect(204);
    const known = await http().post('/admin/auth/forgot-password').send({ email: 'forgetful@example.com' }).expect(204);
    expect(known.text).toBe(unknown.text);
    await waitForMail(before + 1);
    expect(ctx.sent.length).toBe(before + 1);
    expect(ctx.sent[before]!.to).toBe('forgetful@example.com');
    expect(ctx.sent[before]!.html).toContain('http://localhost:3100/reset-password?token=');

    // Asking again straight away does not send another.
    await http().post('/admin/auth/forgot-password').send({ email: 'forgetful@example.com' }).expect(204);
    await new Promise((done) => setTimeout(done, 100));
    expect(ctx.sent.length).toBe(before + 1);

    const token = tokenFromEmail(ctx.sent[before]!);
    await http().post('/admin/auth/reset-password').send({ token, password: 'short' }).expect(400);
    await http().post('/admin/auth/reset-password').send({ token, password: 'a-brand-new-password-1' }).expect(204);
    await http().post('/admin/auth/reset-password').send({ token, password: 'another-password-123' }).expect(400);
    // The old password and every old session stop working; the new password works.
    await http().get('/admin/me').set(session).expect(401);
    await adminLogin('forgetful@example.com').expect(401);
    await adminLogin('forgetful@example.com', 'a-brand-new-password-1').expect(200);
  });

  it('sends no reset email to a suspended admin or one who has not chosen a password yet', async () => {
    const before = ctx.sent.length;
    await http().post('/admin/team').set(boss).send({ email: 'waiting@example.com', name: 'Waiting Person', roleId: null, permissions: [] }).expect(201);
    expect(ctx.sent.length).toBe(before + 1); // the invitation itself
    await http().post('/admin/auth/forgot-password').send({ email: 'waiting@example.com' }).expect(204);
    await makeSuper('frozen@example.com');
    await ctx.db.update(admins).set({ suspendedAt: new Date() }).where(eq(admins.email, 'frozen@example.com'));
    await http().post('/admin/auth/forgot-password').send({ email: 'frozen@example.com' }).expect(204);
    await new Promise((done) => setTimeout(done, 150));
    expect(ctx.sent.length).toBe(before + 1);
  });

  it('limits how often a reset email can be asked for', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await http().post('/admin/auth/forgot-password').send({ email: 'spam-target@example.com' })).status);
    expect(statuses).toEqual([204, 204, 204, 429, 429]);
  });

  it('shows what accounts just did in a live feed, to the admins allowed to see it, and counts who is online', async () => {
    const waitFor = async (check: () => Promise<boolean>) => {
      for (let i = 0; i < 60 && !(await check()); i++) await new Promise((done) => setTimeout(done, 25));
    };
    const feedOf = async (session: { Authorization: string }, query = '') => (await http().get(`/admin/live${query}`).set(session).expect(200)).body.events as { id: string; kind: string; createdAt: string; email: string | null }[];

    const person = await signInTrader('feed-person@example.com'); // signed up
    await http().post('/auth/login').send({ email: 'feed-person@example.com', password }).expect(200); // signed in
    await http().post('/support/messages').set(person.headers).send({ body: 'a private question about my account' }).expect(201); // wrote in the chat
    await waitFor(async () => (await feedOf(boss)).filter((e) => e.email === 'feed-person@example.com').length >= 3);

    const mine = (await feedOf(boss)).filter((e) => e.email === 'feed-person@example.com');
    expect(mine.map((e) => e.kind).sort()).toEqual(['sent_chat', 'signed_in', 'signed_up']);
    // Newest first, and nothing anyone typed is in it.
    const all = await feedOf(boss);
    expect(all.map((e) => e.createdAt)).toEqual(all.map((e) => e.createdAt).toSorted().reverse());
    expect(JSON.stringify(all)).not.toMatch(/private question|password/i);

    // Only what is new since a moment.
    const newest = all[0]!.createdAt;
    expect((await feedOf(boss, `?after=${encodeURIComponent(newest)}`)).every((e) => e.createdAt >= newest)).toBe(true);
    await http().get('/admin/live?after=yesterday').set(boss).expect(400);

    // Who may see it.
    const reader = await newAdmin('feed-reader@example.com', { permissions: ['users:read'] });
    await http().get('/admin/live').set(reader).expect(403);
    const { id } = (await http().get('/admin/team').set(boss)).body.admins.find((a: { email: string }) => a.email === 'feed-reader@example.com');
    await http().patch(`/admin/team/${id}`).set(boss).send({ permissions: ['users:read', 'activity:read'] }).expect(204);
    await http().get('/admin/live').set(reader).expect(200);

    // The account that just made requests counts as online.
    await waitFor(async () => {
      stats().forget();
      return (await http().get('/admin/overview').set(boss)).body.accounts.onlineNow >= 1;
    });
    expect((await http().get('/admin/overview').set(boss)).body.accounts.onlineNow).toBeGreaterThanOrEqual(1);
  });

  it('keeps the note of a deleted account without the person', async () => {
    const gone = await signInTrader('soon-gone@example.com');
    await http().post('/auth/delete-account').set(gone.headers).send({ password }).expect(204);
    await new Promise((done) => setTimeout(done, 100));
    const feed = (await http().get('/admin/live').set(boss).expect(200)).body.events as { kind: string; email: string | null }[];
    expect(feed.find((e) => e.kind === 'deleted_account')).toMatchObject({ email: null });
    expect(JSON.stringify(feed)).not.toContain('soon-gone@example.com');
  });

  it('lets an admin change their own name, and sign their other browsers out', async () => {
    await makeSuper('settings-person@example.com');
    const here = await signInAdmin('settings-person@example.com');
    const elsewhere = await signInAdmin('settings-person@example.com');

    await http().patch('/admin/auth/profile').set(here).send({ name: 'A' }).expect(400);
    await http().patch('/admin/auth/profile').set(here).send({ name: 'Bad\nName' }).expect(400);
    await http().patch('/admin/auth/profile').set(here).send({ name: '<b>x</b>' }).expect(400);
    await http().patch('/admin/auth/profile').send({ name: 'No Session' }).expect(401);
    await http().patch('/admin/auth/profile').set(here).send({ name: '  Grace Hopper  ' }).expect(204);
    expect((await http().get('/admin/me').set(here).expect(200)).body.name).toBe('Grace Hopper');

    await http().post('/admin/auth/sign-out-others').set(here).expect(204);
    await http().get('/admin/me').set(here).expect(200);
    await http().get('/admin/me').set(elsewhere).expect(401);
    const { actions } = (await http().get('/admin/activity').set(boss).expect(200)).body;
    expect(actions.map((a: { action: string }) => a.action)).toEqual(expect.arrayContaining(['changed their name', 'signed out their other browsers']));
  });

  it('lists accounts a page at a time (25, 50 or 100), with the figures for the cards and the filters behind them', async () => {
    const list = async (query = '') => (await http().get(`/admin/users${query}`).set(boss).expect(200)).body;
    const base = (await list()).stats as Record<string, number>;
    const before = base.total!;
    // 30 more accounts, straight into the table (sign-up is limited to a few a minute): half confirmed, one suspended, one online, one older.
    const now = new Date();
    await ctx.db.insert(users).values(
      Array.from({ length: 30 }, (_, i) => ({
        email: `bulk-${i}@example.com`,
        name: `Bulk ${i}`,
        passwordHash: 'not-a-real-hash',
        emailVerifiedAt: i % 2 === 0 ? now : null,
        suspendedAt: i === 0 ? now : null,
        lastSeenAt: i === 1 ? now : null,
        createdAt: new Date(now.getTime() - (i === 2 ? 30 * 86_400_000 : 1000 * (i + 1))),
      })),
    );

    const first = await list();
    expect(first.pageSize).toBe(25);
    expect(first.users).toHaveLength(25);
    expect(first.total).toBe(before + 30);
    expect((await list('?page=2')).users).toHaveLength(before + 30 - 25 > 25 ? 25 : before + 30 - 25);
    expect((await list('?pageSize=50')).users).toHaveLength(Math.min(50, before + 30));
    expect((await list('?pageSize=100')).pageSize).toBe(100);
    for (const bad of ['?pageSize=10', '?pageSize=500', '?pageSize=abc', '?filter=nope', '?page=0']) await http().get(`/admin/users${bad}`).set(boss).expect(400);

    // The cards count everyone, whatever is searched or filtered; each card's filter lists exactly what it counts.
    const filtered = await list('?filter=suspended&q=bulk');
    expect(filtered.stats.total).toBe(before + 30);
    expect(filtered.stats.confirmed + filtered.stats.unconfirmed).toBe(filtered.stats.total);
    // Of the 30: 15 confirmed and 15 not, 1 suspended, 1 online, 29 new this week.
    expect(filtered.stats).toMatchObject({ confirmed: base.confirmed! + 15, unconfirmed: base.unconfirmed! + 15, suspended: base.suspended! + 1, online: base.online! + 1, newThisWeek: base.newThisWeek! + 29 });
    for (const [filter, key] of [['confirmed', 'confirmed'], ['unconfirmed', 'unconfirmed'], ['suspended', 'suspended'], ['online', 'online'], ['new', 'newThisWeek']] as const) {
      expect((await list(`?filter=${filter}&pageSize=100`)).total, filter).toBe(first.stats[key]);
    }
    expect(JSON.stringify(first)).not.toMatch(/password|hash/i);
  });

  it('shows each support chat as Waiting, Answered or Resolved, lets the team resolve and write notes, and reopens by itself when the person writes', async () => {
    const waitingCount = async () => {
      stats().forget();
      return (await http().get('/admin/me').set(boss).expect(200)).body.waiting.chats as number;
    };
    const status = async (id: string) => (await http().get(`/admin/conversations/${id}`).set(boss).expect(200)).body.status as string;
    const person = await signInTrader('chat-person@example.com');
    const baseline = await waitingCount();

    await http().post('/support/messages').set(person.headers).send({ body: 'My chart will not load' }).expect(201);
    expect(await status(person.id)).toBe('waiting');
    expect(await waitingCount()).toBe(baseline + 1);
    const list = (await http().get('/admin/conversations').set(boss).expect(200)).body;
    expect(list.conversations.find((c: { userId: string }) => c.userId === person.id)).toMatchObject({ status: 'waiting', email: 'chat-person@example.com' });
    expect(list.counts.all).toBe(list.counts.waiting + list.counts.answered + list.counts.resolved);

    // Replying makes it Answered; resolving makes it Resolved and takes it out of the waiting count.
    await http().post(`/admin/conversations/${person.id}`).set(boss).send({ body: 'Try a hard refresh' }).expect(201);
    expect(await status(person.id)).toBe('answered');
    await http().post(`/admin/conversations/${person.id}/resolve`).set(boss).send({ resolved: true }).expect(204);
    expect(await status(person.id)).toBe('resolved');
    expect(await waitingCount()).toBe(baseline);
    // Reopened by hand, or by the person writing again.
    await http().post(`/admin/conversations/${person.id}/resolve`).set(boss).send({ resolved: false }).expect(204);
    expect(await status(person.id)).toBe('answered');
    await http().post(`/admin/conversations/${person.id}/resolve`).set(boss).send({ resolved: true }).expect(204);
    await http().post('/support/messages').set(person.headers).send({ body: 'Still broken' }).expect(201);
    expect(await status(person.id)).toBe('waiting');
    expect(await waitingCount()).toBe(baseline + 1);

    // Who they are, and the team's notes (which the person never gets).
    const detail = (await http().get(`/admin/conversations/${person.id}`).set(boss).expect(200)).body;
    expect(detail.person).toMatchObject({ email: 'chat-person@example.com', name: ACCEPTED.name });
    expect(detail.messageCount).toBe(3);
    expect(detail.startedAt).toBeTruthy();
    await http().post(`/admin/conversations/${person.id}/notes`).set(boss).send({ body: 'Asked about chart loading twice' }).expect(201);
    await http().post(`/admin/conversations/${person.id}/notes`).set(boss).send({ body: '   ' }).expect(400);
    const notes = (await http().get(`/admin/conversations/${person.id}`).set(boss)).body.notes;
    expect(notes).toEqual([expect.objectContaining({ body: 'Asked about chart loading twice', adminEmail: 'boss@example.com' })]);
    expect(JSON.stringify((await http().get('/support/messages').set(person.headers).expect(200)).body)).not.toContain('Asked about chart loading');

    // Reading is one permission, changing is another.
    const reader = await newAdmin('chat-reader@example.com', { permissions: ['support:read'] });
    await http().get(`/admin/conversations/${person.id}`).set(reader).expect(200);
    await http().post(`/admin/conversations/${person.id}/resolve`).set(reader).send({ resolved: true }).expect(403);
    await http().post(`/admin/conversations/${person.id}/notes`).set(reader).send({ body: 'x' }).expect(403);
    await http().post(`/admin/conversations/${person.id}/resolve`).set(boss).send({ resolved: true }).expect(204);
    await http().post('/admin/conversations/00000000-0000-4000-8000-000000000000/resolve').set(boss).send({ resolved: true }).expect(404);
  });

  it('tells the team when the person is typing in their chat, until they stop or send', async () => {
    const person = await signInTrader('typist@example.com');
    const pulse = async (session = boss) => (await http().get(`/admin/conversations/${person.id}/pulse`).set(session).expect(200)).body as { typing: boolean; messages: number };

    expect(await pulse()).toMatchObject({ typing: false, messages: 0 });
    await http().post('/support/typing').expect(401);
    await http().post('/support/typing').set(person.headers).send({}).expect(204);
    expect((await pulse()).typing).toBe(true);

    // Sending ends it at once, and the new message shows in the count (which is what tells the page to read the conversation again).
    await http().post('/support/messages').set(person.headers).send({ body: 'Hello there' }).expect(201);
    expect(await pulse()).toMatchObject({ typing: false, messages: 1 });

    // Only admins who may read the chat can look, and what the person is told is nothing.
    const nobody = await newAdmin('no-support@example.com', { permissions: ['users:read'] });
    await http().get(`/admin/conversations/${person.id}/pulse`).set(nobody).expect(403);
    await http().get(`/admin/conversations/${person.id}/pulse`).expect(401);
    await http().get(`/admin/conversations/${person.id}/pulse`).set(person.headers).expect(401);
  });

  it('lists feedback by tab (open, handled, all) a page at a time, with the figures for the cards', async () => {
    const person = await signInTrader('feedback-giver@example.com');
    const list = async (query = '') => (await http().get(`/admin/feedback${query}`).set(boss).expect(200)).body;
    const base = (await list('?show=all')).stats as { total: number; open: number; handled: number; up: number; down: number };

    for (const body of [{ source: 'tool', tool: 'rectangle', rating: 'up' }, { source: 'tool', tool: 'trendline', rating: 'down' }, { source: 'form', category: 'idea', message: 'Please add alerts' }]) {
      await http().post('/support/feedback').set(person.headers).send(body).expect(204);
    }
    const all = await list('?show=all&pageSize=100');
    expect(all.stats).toMatchObject({ total: base.total + 3, open: base.open + 3, handled: base.handled, up: base.up + 1, down: base.down + 1 });
    expect(all.stats.open + all.stats.handled).toBe(all.stats.total);
    const mine = (all.feedback as { id: string; email: string; name: string | null }[]).filter((f) => f.email === 'feedback-giver@example.com');
    expect(mine).toHaveLength(3);
    expect(mine[0]!.name).toBe(ACCEPTED.name);

    // Handling one moves it between the tabs, and the open count follows.
    await http().patch(`/admin/feedback/${mine[0]!.id}`).set(boss).send({ handled: true }).expect(204);
    const open = await list('?show=open&pageSize=100');
    const handled = await list('?show=handled&pageSize=100');
    expect(open.feedback.map((f: { id: string }) => f.id)).not.toContain(mine[0]!.id);
    expect(handled.feedback.map((f: { id: string }) => f.id)).toContain(mine[0]!.id);
    expect(open.total + handled.total).toBe(all.total);
    expect((await list()).stats.open).toBe(base.open + 2);
    stats().forget();
    expect((await http().get('/admin/me').set(boss).expect(200)).body.waiting.feedback).toBe(base.open + 2); // the menu's number is the same figure

    // Pages and sizes.
    expect((await list('?show=all&pageSize=25')).pageSize).toBe(25);
    for (const bad of ['?pageSize=10', '?show=nope', '?page=0']) await http().get(`/admin/feedback${bad}`).set(boss).expect(400);
  });
});
