import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newsItems, calendarEvents } from '../src/db/schema.js';
import { NewsService, RETENTION_MS } from '../src/news/news.service.js';
import { NEWS_STORE, type NewsStore } from '../src/news/news.store.js';
import type { NewsItem } from '../src/news/news.types.js';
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

  describe('the database', () => {
    const story = (id: string, title: string, minutesAgo: number, currencies: string[], source: NewsItem['source'] = 'ecb', summary?: string): NewsItem => ({
      id,
      title,
      ...(summary && { summary }),
      url: `https://example.com/${id}`,
      source,
      publisher: 'Someone',
      publishedAt: Date.now() - minutesAgo * 60_000,
      currencies,
    });

    it('keeps what the feeds brought, and serves filters, searches and older pages from it', async () => {
      const store = ctx.app.get<NewsStore>(NEWS_STORE);
      await store.saveNews(
        [
          story('db1', 'Yen slides after policy meeting', 600, ['JPY']),
          story('db2', 'Gold hits a record, 50% jump in demand', 700, ['XAU'], 'fed'),
          story('db3', 'Sterling steady ahead of data', 800, ['GBP', 'USD'], 'ecb', 'The pound is flat'),
        ],
        RETENTION_MS,
      );
      expect((await ctx.db.select().from(newsItems)).length).toBeGreaterThanOrEqual(3);

      const get = (query: string) => request(ctx.app.getHttpServer()).get(`/news?${query}`).set(auth).expect(200);
      const ids = (res: { body: { items: { id: string }[] } }) => res.body.items.map((i) => i.id);

      expect(ids(await get('currency=JPY'))).toEqual(['db1']);
      expect(ids(await get('market=GBPUSD'))).toEqual(['db3']); // sterling and dollar: either side of the pair
      expect(ids(await get('q=pound'))).toEqual(['db3']); // found in the summary
      expect(ids(await get('q=50%25'))).toEqual(['db2']); // a % in a search is just a %
      expect(ids(await get('q=%25'))).toEqual(['db2']);
      expect(ids(await get('q=_'))).toEqual([]); // and so is an underscore
      expect(ids(await get('source=fed'))).toEqual(['db2']);

      const older = await get(`limit=1&before=${Date.now() - 650 * 60_000}`);
      expect(ids(older)).toEqual(['db2']);
      expect(older.body.hasMore).toBe(true);
    });

    it('does not keep a headline that was published more than 30 days ago', async () => {
      const store = ctx.app.get<NewsStore>(NEWS_STORE);
      await store.saveNews([story('ancient', 'Very old central bank speech', 40 * 24 * 60, ['USD'], 'fed')], RETENTION_MS);
      expect((await ctx.db.select().from(newsItems)).map((r) => r.id)).not.toContain('ancient');
    });

    it('does not serve a record past its expiry, and deletes it when the clean-up runs', async () => {
      const store = ctx.app.get<NewsStore>(NEWS_STORE);
      await store.saveNews([story('gone', 'Expired headline about the euro', 5, ['EUR'])], RETENTION_MS);
      await ctx.db.update(newsItems).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(newsItems.id, 'gone'));
      const res = await request(ctx.app.getHttpServer()).get('/news?currency=EUR').set(auth).expect(200);
      expect(res.body.items.map((i: { id: string }) => i.id)).not.toContain('gone');
      expect(await store.purgeExpired(RETENTION_MS)).toBeGreaterThanOrEqual(1);
      expect((await ctx.db.select().from(newsItems)).map((r) => r.id)).not.toContain('gone');
    });

    it('deletes calendar events more than 30 days old', async () => {
      const store = ctx.app.get<NewsStore>(NEWS_STORE);
      await store.saveEvents([
        { id: 'old-e', title: 'Old release', country: 'US', currency: 'USD', at: Date.now() - RETENTION_MS - 86_400_000, importance: 'high' },
        { id: 'new-e', title: 'Coming release', country: 'US', currency: 'USD', at: Date.now() + 86_400_000, importance: 'high' },
      ]);
      await store.purgeExpired(RETENTION_MS);
      const ids = (await ctx.db.select().from(calendarEvents)).map((r) => r.id);
      expect(ids).toContain('new-e');
      expect(ids).not.toContain('old-e');
      expect((await store.upcomingEvents(Date.now(), 10)).map((e) => e.id)).toEqual(['new-e']);
    });
  });
});
