import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCEPTED, createApp } from './create-app.js';

describe('playbooks (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  let auth: { Authorization: string };
  let other: { Authorization: string };
  const http = () => request(ctx.app.getHttpServer());

  async function signIn(label: string) {
    const email = `${label}-${Date.now()}@example.com`;
    const password = 'a-long-test-password-1';
    await http().post('/auth/register').send({ email, password, ...ACCEPTED }).expect(201);
    const login = await http().post('/auth/login').send({ email, password }).expect(200);
    return { Authorization: `Bearer ${login.body.accessToken}` };
  }

  beforeAll(async () => {
    ctx = await createApp();
    auth = await signIn('play-a');
    other = await signIn('play-b');
  });
  afterAll(async () => ctx.app.close());

  it('needs a signed-in user', async () => {
    await http().get('/playbooks').expect(401);
    await http().get('/playbooks/breakout-retest').expect(401);
  });

  it('lists the playbooks, filtered, with the disclaimer', async () => {
    const all = await http().get('/playbooks').set(auth).expect(200);
    expect(all.body.playbooks.length).toBeGreaterThanOrEqual(5);
    expect(all.body.disclaimer).toMatch(/not investment advice/i);
    expect(all.body.playbooks[0]).not.toHaveProperty('entry'); // the list carries summaries only

    const beginner = await http().get('/playbooks?level=beginner').set(auth).expect(200);
    expect(beginner.body.playbooks.every((p: { level: string }) => p.level === 'beginner')).toBe(true);
    expect((await http().get('/playbooks?q=fibonacci').set(auth).expect(200)).body.playbooks.map((p: { id: string }) => p.id)).toEqual(['fibonacci-retracement-pullback']);
  });

  it('gives one playbook in full, and answers an unknown or malformed one with an ordinary error', async () => {
    const res = await http().get('/playbooks/breakout-retest').set(auth).expect(200);
    expect(res.body.playbook).toMatchObject({ id: 'breakout-retest', level: 'intermediate' });
    expect(res.body.playbook.entry.length).toBeGreaterThan(0);
    await http().get('/playbooks/not-a-playbook').set(auth).expect(404);
    await http().get('/playbooks/Bad_ID!').set(auth).expect(400);
  });

  it('refuses a malformed search', async () => {
    for (const bad of ['level=expert', 'style=magic', 'market=stocks', 'timeframe=2m', `q=${'x'.repeat(100)}`, 'q=']) await http().get(`/playbooks?${bad}`).set(auth).expect(400);
  });

  describe('saved playbooks', () => {
    const save = (headers: { Authorization: string }, ids: unknown) => http().patch('/account/preferences').set(headers).send({ playbookBookmarks: ids });
    const me = (headers: { Authorization: string }) => http().get('/auth/me').set(headers).expect(200);

    it('start empty, and are saved to the account only, once each, dropping ones that do not exist', async () => {
      expect((await me(auth)).body.playbookBookmarks).toEqual([]);
      const saved = await save(auth, ['trend-pullback-ema', 'trend-pullback-ema', 'does-not-exist', 'breakout-retest']).expect(200);
      expect(saved.body.playbookBookmarks).toEqual(['trend-pullback-ema', 'breakout-retest']);
      expect((await me(auth)).body.playbookBookmarks).toEqual(['trend-pullback-ema', 'breakout-retest']);
      expect((await me(other)).body.playbookBookmarks).toEqual([]);
    });

    it('can be cleared, and refuse nonsense', async () => {
      expect((await save(auth, []).expect(200)).body.playbookBookmarks).toEqual([]);
      await save(auth, 'breakout-retest').expect(400);
      await save(auth, ['<script>']).expect(400);
      await save(auth, Array.from({ length: 51 }, () => 'breakout-retest')).expect(400);
    });
  });
});
