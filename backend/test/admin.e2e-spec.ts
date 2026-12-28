import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { users } from '../src/db/schema.js';
import { ACCEPTED, createApp } from './create-app.js';

const password = 'a-long-test-password-1';

describe('admin (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  let admin: { Authorization: string };
  let trader: { Authorization: string };
  let traderId: string;
  let adminId: string;
  let traderRefresh: string;
  const http = () => request(ctx.app.getHttpServer());

  async function signIn(email: string) {
    const made = await http().post('/auth/register').send({ email, password, ...ACCEPTED }).expect(201);
    return { headers: { Authorization: `Bearer ${made.body.accessToken}` }, id: made.body.user.id as string, refresh: made.body.refreshToken as string };
  }

  beforeAll(async () => {
    ctx = await createApp();
    const a = await signIn('boss@example.com');
    const t = await signIn('trader@example.com');
    [admin, adminId, trader, traderId, traderRefresh] = [a.headers, a.id, t.headers, t.id, t.refresh];
    await ctx.db.update(users).set({ role: 'admin' }).where(eq(users.id, adminId));
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('refuses signed-out visitors and ordinary accounts on every route', async () => {
    const routes: [string, 'get' | 'post' | 'patch' | 'delete'][] = [
      ['/admin/me', 'get'], ['/admin/overview', 'get'], ['/admin/system', 'get'], ['/admin/activity', 'get'],
      ['/admin/users', 'get'], [`/admin/users/${adminId}`, 'get'], [`/admin/users/${adminId}/suspend`, 'post'], [`/admin/users/${adminId}/remove-admin`, 'post'],
      [`/admin/users/${adminId}`, 'delete'], ['/admin/conversations', 'get'], ['/admin/feedback', 'get'], ['/admin/contacts', 'get'], ['/admin/survey', 'get'],
    ];
    for (const [path, method] of routes) {
      expect((await http()[method](path)).status, `signed out ${method} ${path}`).toBe(401);
      expect((await http()[method](path).set(trader)).status, `trader ${method} ${path}`).toBe(403);
    }
  });

  it('counts what is there and finds accounts, without ever sending a password hash', async () => {
    const overview = (await http().get('/admin/overview').set(admin).expect(200)).body;
    expect(overview.accounts.total).toBe(2);
    expect(overview.signups).toHaveLength(30);
    expect(overview.signups.at(-1).n).toBe(2);
    const found = (await http().get('/admin/users?q=TRADER').set(admin).expect(200)).body;
    expect(found.users.map((u: { email: string }) => u.email)).toEqual(['trader@example.com']);
    expect((await http().get('/admin/users?q=%25').set(admin).expect(200)).body.total).toBe(0);
    const detail = await http().get(`/admin/users/${traderId}`).set(admin).expect(200);
    expect(JSON.stringify([found, detail.body])).not.toMatch(/password|hash/i);
    const system = (await http().get('/admin/system').set(admin).expect(200)).body;
    expect(system).toMatchObject({ database: true, cache: true });
  });

  it('answers the chat, and marks feedback and contact messages handled', async () => {
    await http().post(`/admin/conversations/${traderId}`).set(admin).send({ body: 'too early' }).expect(404);
    await http().post('/support/messages').set(trader).send({ body: 'Help with fib' }).expect(201);
    expect((await http().get('/admin/overview').set(admin)).body.waiting.chats).toBe(1);
    await http().post(`/admin/conversations/${traderId}`).set(admin).send({ body: 'On it' }).expect(201);
    expect((await http().get('/admin/overview').set(admin)).body.waiting.chats).toBe(0);
    expect((await http().get('/support/messages').set(trader).expect(200)).body.messages.at(-1)).toMatchObject({ body: 'On it', fromTeam: true });

    await http().post('/support/feedback').set(trader).send({ source: 'tool', tool: 'rectangle', rating: 'down' }).expect(204);
    await http().post('/support/contact').send({ name: 'Ada', email: 'ada@example.com', message: 'Hi' }).expect(204);
    for (const kind of ['feedback', 'contacts'] as const) {
      const [item] = (await http().get(`/admin/${kind}`).set(admin).expect(200)).body[kind];
      await http().patch(`/admin/${kind}/${item.id}`).set(admin).send({ handled: true }).expect(204);
      expect((await http().get(`/admin/${kind}`).set(admin)).body.total).toBe(0);
      expect((await http().get(`/admin/${kind}?show=all`).set(admin)).body.total).toBe(1);
    }
  });

  it('suspends an account at once, and lets it back', async () => {
    await http().post(`/admin/users/${traderId}/suspend`).set(admin).expect(204);
    await http().get('/auth/me').set(trader).expect(401);
    await http().post('/auth/refresh').send({ refreshToken: traderRefresh }).expect(401);
    await http().post('/auth/login').send({ email: 'trader@example.com', password }).expect(403);
    await http().post('/auth/login').send({ email: 'trader@example.com', password: 'wrong-password-123' }).expect(401);
    await http().post(`/admin/users/${traderId}/unsuspend`).set(admin).expect(204);
    await http().post('/auth/login').send({ email: 'trader@example.com', password }).expect(200);
  });

  it('protects admins from being locked out, never promotes, and takes the role away at once', async () => {
    await http().post(`/admin/users/${adminId}/suspend`).set(admin).expect(409);
    await http().delete(`/admin/users/${adminId}`).set(admin).expect(409);
    await http().post(`/admin/users/${adminId}/remove-admin`).set(admin).expect(409);

    const second = (await http().post('/auth/login').send({ email: 'trader@example.com', password })).body.accessToken as string;
    // No route gives the role to an existing account.
    await http().patch(`/admin/users/${traderId}/role`).set(admin).send({ role: 'admin' }).expect(404);
    await http().get('/admin/me').set({ Authorization: `Bearer ${second}` }).expect(403);
    await ctx.db.update(users).set({ role: 'admin' }).where(eq(users.id, traderId));
    await http().get('/admin/me').set({ Authorization: `Bearer ${second}` }).expect(200);
    await http().delete(`/admin/users/${traderId}`).set(admin).expect(409);
    await http().post(`/admin/users/${traderId}/remove-admin`).set(admin).expect(204);
    await http().get('/admin/me').set({ Authorization: `Bearer ${second}` }).expect(403);
  });

  it('deletes an account, and keeps a record of what admins did', async () => {
    await http().delete(`/admin/users/${traderId}`).set(admin).expect(204);
    await http().get(`/admin/users/${traderId}`).set(admin).expect(404);
    const { actions } = (await http().get('/admin/activity').set(admin).expect(200)).body;
    expect(actions[0]).toMatchObject({ adminEmail: 'boss@example.com', action: 'deleted account', target: 'trader@example.com' });
  });
});
