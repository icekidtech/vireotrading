import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NewsService } from '../src/news/news.service.js';
import { createApp } from './create-app.js';
import { ACCEPTED } from './create-app.js';

describe('news (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  let auth: { Authorization: string };

  beforeAll(async () => {
    ctx = await createApp();
    ctx.newsFeeds.sources.push({ id: 'ecb', label: 'European Central Bank' }, { id: 'currents', label: 'Currents', credit: { text: 'Powered by Currents News API', url: 'https://currentsapi.services/' } });
    ctx.newsFeeds.news.push({
      id: 'ecb',
      intervalSeconds: 600,
      keepSeconds: 3600,
      fetch: async () => [{ id: 'e1', title: 'ECB keeps rates unchanged', url: 'https://www.ecb.europa.eu/x', source: 'ecb', publisher: 'European Central Bank', publishedAt: Date.now() - 60_000, currencies: ['EUR'] }],
    });
    await ctx.app.get(NewsService).refresh(ctx.newsFeeds.news[0]!);

    const email = `news-${Date.now()}@example.com`;
    const password = 'a-long-test-password-1';
    await request(ctx.app.getHttpServer()).post('/auth/register').send({ email, password, ...ACCEPTED }).expect(201);
    const login = await request(ctx.app.getHttpServer()).post('/auth/login').send({ email, password }).expect(200);
    auth = { Authorization: `Bearer ${login.body.accessToken}` };
  });
  afterAll(async () => ctx.app.close());

  it('needs a signed-in user', async () => {
    await request(ctx.app.getHttpServer()).get('/news').expect(401);
    await request(ctx.app.getHttpServer()).get('/news/calendar').expect(401);
    await request(ctx.app.getHttpServer()).get('/news/sources').expect(401);
  });

  it('lists headlines, filtered by market, with the sources and their credits', async () => {
    const all = await request(ctx.app.getHttpServer()).get('/news').set(auth).expect(200);
    expect(all.body.items).toHaveLength(1);
    expect(all.body.items[0]).toMatchObject({ title: 'ECB keeps rates unchanged', publisher: 'European Central Bank' });
    expect(all.body.sources.find((s: { id: string }) => s.id === 'currents').credit.text).toBe('Powered by Currents News API');
    expect(JSON.stringify(all.body)).not.toMatch(/apikey|bearer|secret/i);

    expect((await request(ctx.app.getHttpServer()).get('/news?market=EURUSD').set(auth).expect(200)).body.items).toHaveLength(1);
    expect((await request(ctx.app.getHttpServer()).get('/news?market=BTCUSD').set(auth).expect(200)).body.items).toHaveLength(0);
    expect((await request(ctx.app.getHttpServer()).get('/news?q=rates').set(auth).expect(200)).body.items).toHaveLength(1);
  });

  it('refuses a malformed request with an ordinary error', async () => {
    for (const bad of ['limit=0', 'limit=500', 'source=nope', 'currency=<script>', 'q=', `q=${'x'.repeat(100)}`, 'before=abc']) {
      await request(ctx.app.getHttpServer()).get(`/news?${bad}`).set(auth).expect(400);
    }
    await request(ctx.app.getHttpServer()).get('/news/calendar?limit=0').set(auth).expect(400);
  });

  it('answers an empty calendar when there is no calendar feed', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/news/calendar').set(auth).expect(200);
    expect(res.body).toEqual({ events: [], updatedAt: null });
  });
});
