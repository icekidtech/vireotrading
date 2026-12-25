import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryCacheStore } from '../../test/support/in-memory-cache.js';
import { InMemoryNewsStore } from '../../test/support/in-memory-news-store.js';
import type { CalendarEvent, FeedDefinition, NewsItem } from './news.types.js';
import { NewsService, RETENTION_MS, type NewsFeeds } from './news.service.js';

const item = (id: string, source: NewsItem['source'], title: string, minutesAgo: number, currencies: string[] = []): NewsItem => ({
  id,
  title,
  url: `https://example.com/${id}`,
  source,
  publisher: source,
  publishedAt: Date.now() - minutesAgo * 60_000,
  currencies,
});

function feed(id: string, items: NewsItem[], extra: Partial<FeedDefinition<NewsItem>> = {}) {
  const fetch = vi.fn(async () => items);
  return { definition: { id, intervalSeconds: 600, keepSeconds: 3600, fetch, ...extra } satisfies FeedDefinition<NewsItem>, fetch };
}

function setup(news: FeedDefinition<NewsItem>[], calendar: FeedDefinition<CalendarEvent> | null = null) {
  const cache = new InMemoryCacheStore();
  const store = new InMemoryNewsStore();
  const feeds: NewsFeeds = { news, calendar, sources: [] };
  return { cache, store, service: new NewsService(cache, feeds, store), feeds };
}

describe('NewsService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('fetches a feed once and then waits for its interval, even if the server restarts', async () => {
    const { definition, fetch } = feed('ecb', [item('a', 'ecb', 'ECB holds rates', 5, ['EUR'])]);
    const { cache, store, service } = setup([definition]);
    expect(await service.refresh(definition)).toBe(true);
    expect(await service.refresh(definition)).toBe(false);
    // A new server instance on the same Redis does not fetch again either.
    expect(await new NewsService(cache, { news: [definition], calendar: null, sources: [] }, store).refresh(definition)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(601_000);
    expect(await service.refresh(definition)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('only one of two servers fetches when both are due at once', async () => {
    const { definition, fetch } = feed('ecb', [item('a', 'ecb', 'x', 1)]);
    const cache = new InMemoryCacheStore();
    const store = new InMemoryNewsStore();
    const one = new NewsService(cache, { news: [definition], calendar: null, sources: [] }, store);
    const two = new NewsService(cache, { news: [definition], calendar: null, sources: [] }, store);
    const results = await Promise.all([one.refresh(definition), two.refresh(definition)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('stops at the budget of a feed, per day and per month, and starts again when the period turns', async () => {
    const { definition, fetch } = feed('currents', [item('a', 'currents', 'x', 1)], { intervalSeconds: 60, budget: { per: 'day', calls: 2 } });
    const { service } = setup([definition]);
    for (let i = 0; i < 5; i++) {
      await service.refresh(definition);
      vi.advanceTimersByTime(61_000);
    }
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date('2026-12-26T00:05:00Z'));
    expect(await service.refresh(definition)).toBe(true);

    const monthly = feed('tv', [item('b', 'tradingview', 'y', 1)], { intervalSeconds: 60, budget: { per: 'month', calls: 1 } });
    const other = setup([monthly.definition]);
    await other.service.refresh(monthly.definition);
    vi.advanceTimersByTime(61_000);
    expect(await other.service.refresh(monthly.definition)).toBe(false);
    vi.setSystemTime(new Date('2027-01-02T00:00:00Z'));
    expect(await other.service.refresh(monthly.definition)).toBe(true);
  });

  it('keeps what it had when a feed fails, and does not retry before the interval', async () => {
    const good = feed('ecb', [item('a', 'ecb', 'First story', 5)]);
    const { service } = setup([good.definition]);
    await service.refresh(good.definition);

    vi.advanceTimersByTime(601_000);
    good.fetch.mockRejectedValueOnce(new Error('down'));
    expect(await service.refresh(good.definition)).toBe(false);
    expect((await service.getNews({ limit: 10 })).items.map((i) => i.id)).toEqual(['a']);

    vi.advanceTimersByTime(60_000);
    expect(await service.refresh(good.definition)).toBe(false); // too soon after the failure
    expect(good.fetch).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(5 * 60_000); // the first retry comes after 5 minutes, not after the feed's whole interval
    good.fetch.mockRejectedValueOnce(new Error('down'));
    expect(await service.refresh(good.definition)).toBe(false);
    expect(good.fetch).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(5 * 60_000);
    expect(await service.refresh(good.definition)).toBe(false); // the second retry waits 10 minutes
    expect(good.fetch).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(5 * 60_000);
    expect(await service.refresh(good.definition)).toBe(true); // and a success starts the normal interval again
    expect(good.fetch).toHaveBeenCalledTimes(4);
  });

  it('adds new headlines to the older ones it kept, newest first', async () => {
    const f = feed('ecb', [item('a', 'ecb', 'Older', 30)]);
    const { service } = setup([f.definition]);
    await service.refresh(f.definition);
    vi.advanceTimersByTime(601_000);
    f.fetch.mockResolvedValueOnce([item('b', 'ecb', 'Newer', 1)]);
    await service.refresh(f.definition);
    expect((await service.getNews({ limit: 10 })).items.map((i) => i.id)).toEqual(['b', 'a']);
  });

  describe('reading', () => {
    async function loaded() {
      const ecb = feed('ecb', [item('e1', 'ecb', 'ECB keeps rates unchanged', 10, ['EUR']), item('e2', 'ecb', 'ECB speech on inflation', 90, ['EUR'])]);
      const fed = feed('fed', [item('f1', 'fed', 'Fed statement', 20, ['USD'])]);
      const cur = feed('currents', [item('c1', 'currents', 'Gold climbs as yen slides', 5, ['XAU', 'JPY']), item('c2', 'currents', 'ecb keeps rates unchanged!', 4, ['EUR'])]);
      const ctx = setup([ecb.definition, fed.definition, cur.definition]);
      for (const f of [ecb, fed, cur]) await ctx.service.refresh(f.definition);
      return ctx.service;
    }

    it('lists newest first, and shows a story told by two sources once', async () => {
      const service = await loaded();
      const { items } = await service.getNews({ limit: 10 });
      expect(items.map((i) => i.id)).toEqual(['c2', 'c1', 'f1', 'e2']); // e1 is the same story as c2, which is newer
      expect(items.filter((i) => /keeps rates unchanged/i.test(i.title))).toHaveLength(1);
    });

    it('filters by currency, by market (both sides of a pair) and by source', async () => {
      const service = await loaded();
      expect((await service.getNews({ currency: 'jpy', limit: 10 })).items.map((i) => i.id)).toEqual(['c1']);
      expect((await service.getNews({ market: 'EURUSD', limit: 10 })).items.map((i) => i.id)).toEqual(['c2', 'f1', 'e2']);
      expect((await service.getNews({ market: 'BTCUSD', limit: 10 })).items).toEqual([]);
      expect((await service.getNews({ source: 'fed', limit: 10 })).items.map((i) => i.id)).toEqual(['f1']);
    });

    it('searches the headline, pages by time, and says when there is more', async () => {
      const service = await loaded();
      expect((await service.getNews({ q: 'INFLATION', limit: 10 })).items.map((i) => i.id)).toEqual(['e2']);
      const first = await service.getNews({ limit: 2 });
      expect(first.items.map((i) => i.id)).toEqual(['c2', 'c1']);
      expect(first.hasMore).toBe(true);
      const next = await service.getNews({ limit: 10, before: first.items.at(-1)!.publishedAt });
      // Older pages come from the database and are cleaned of repeats within themselves, so e1, which repeats c2 from the
      // first page, can show again here.
      expect(next.items.map((i) => i.id)).toEqual(['e1', 'f1', 'e2']);
      expect(next.hasMore).toBe(false);
    });
  });

  describe('calendar', () => {
    const event = (id: string, title: string, currency: string, hours: number): CalendarEvent => ({ id, title, country: 'US', currency, at: Date.now() + hours * 3_600_000, importance: 'high' });

    it('lists what is still to come, soonest first, for a currency or a market', async () => {
      const calendar: FeedDefinition<CalendarEvent> = { id: 'calendar', intervalSeconds: 86_400, keepSeconds: 86_400, fetch: async () => [event('3', 'CPI', 'EUR', 30), event('1', 'Past', 'USD', -5), event('2', 'Payrolls', 'USD', 2)] };
      const { service } = setup([], calendar);
      await service.refresh(calendar);
      expect((await service.getCalendar({ limit: 10 })).events.map((e) => e.id)).toEqual(['2', '3']);
      expect((await service.getCalendar({ currency: 'usd', limit: 10 })).events.map((e) => e.id)).toEqual(['2']);
      expect((await service.getCalendar({ market: 'EURUSD', limit: 10 })).events.map((e) => e.id)).toEqual(['2', '3']);
      expect((await service.getCalendar({ market: 'GBPJPY', limit: 10 })).events).toEqual([]);
    });

    it('is empty, not an error, when there is no calendar feed', async () => {
      expect(await setup([]).service.getCalendar({ limit: 10 })).toEqual({ events: [], updatedAt: null });
    });
  });

  it('answers repeated reads from memory, so many readers cost Redis next to nothing, and sees new data after a refresh', async () => {
    const f = feed('ecb', [item('a', 'ecb', 'First', 5)]);
    const cal: FeedDefinition<CalendarEvent> = { id: 'calendar', intervalSeconds: 86_400, keepSeconds: 86_400, fetch: async () => [{ id: '1', title: 'CPI', country: 'US', currency: 'USD', at: Date.now() + 3_600_000, importance: 'high' }] };
    const cache = new InMemoryCacheStore();
    const service = new NewsService(cache, { news: [f.definition], calendar: cal, sources: [{ id: 'ecb', label: 'ECB' }] }, new InMemoryNewsStore());
    await service.refresh(f.definition);
    await service.refresh(cal);

    const get = vi.spyOn(cache, 'get');
    for (let i = 0; i < 50; i++) {
      await service.getNews({ limit: 10 });
      await service.getCalendar({ limit: 10 });
    }
    expect(get.mock.calls.length).toBeLessThanOrEqual(3); // each of the three kinds of data read once, not fifty times

    vi.advanceTimersByTime(601_000);
    f.fetch.mockResolvedValueOnce([item('b', 'ecb', 'Second', 1)]);
    await service.refresh(f.definition);
    expect((await service.getNews({ limit: 10 })).items.map((i) => i.id)).toEqual(['b', 'a']);
  });

  describe('the database', () => {
    it('is written first, and Redis is built from it', async () => {
      const f = feed('ecb', [item('a', 'ecb', 'Rates held', 5, ['EUR'])]);
      const { cache, store, service } = setup([f.definition]);
      await service.refresh(f.definition);
      expect([...store.news.keys()]).toEqual(['a']);
      expect(JSON.parse((await cache.get('news:data:ecb'))!).items.map((i: NewsItem) => i.id)).toEqual(['a']);
    });

    it('rebuilds Redis from the database, not from the provider, when Redis is empty', async () => {
      const f = feed('ecb', [item('a', 'ecb', 'Rates held', 5, ['EUR'])]);
      const { store } = setup([f.definition]);
      const first = new NewsService(new InMemoryCacheStore(), { news: [f.definition], calendar: null, sources: [] }, store);
      await first.refresh(f.definition);
      expect(f.fetch).toHaveBeenCalledTimes(1);

      const emptyRedis = new InMemoryCacheStore(); // as after a Redis restart
      const second = new NewsService(emptyRedis, { news: [f.definition], calendar: null, sources: [] }, store);
      expect((await second.getNews({ limit: 10 })).items.map((i) => i.id)).toEqual(['a']);
      expect(f.fetch).toHaveBeenCalledTimes(1); // nobody went back to the provider to answer
      expect(await emptyRedis.get('news:data:ecb')).not.toBeNull(); // and Redis is filled again
    });

    it('keeps older headlines than Redis holds, and serves them to "load more"', async () => {
      const many = Array.from({ length: 130 }, (_, i) => item(`n${i}`, 'ecb', `Story number ${i} about rates`, i + 1, ['EUR']));
      const f = feed('ecb', many);
      const { store, service } = setup([f.definition]);
      await service.refresh(f.definition);
      expect(store.news.size).toBe(130);
      const page = await service.getNews({ limit: 20 });
      expect(page.items).toHaveLength(20);
      const older = await service.getNews({ limit: 20, before: page.items.at(-1)!.publishedAt });
      expect(older.items[0]!.id).toBe('n20');
      const oldest = await service.getNews({ limit: 50, before: Date.now() - 120 * 60_000 });
      expect(oldest.items.map((i) => i.id)).toContain('n125'); // beyond the 100 Redis keeps
    });

    it('answers filters and searches from the database, and asks it once for the same question', async () => {
      const f = feed('ecb', [item('a', 'ecb', 'Gold climbs', 5, ['XAU']), item('b', 'ecb', 'Yen slides', 6, ['JPY'])]);
      const { store, service } = setup([f.definition]);
      await service.refresh(f.definition);
      for (let i = 0; i < 20; i++) expect((await service.getNews({ currency: 'jpy', limit: 10 })).items.map((x) => x.id)).toEqual(['b']);
      expect(store.searches).toBe(1);
      expect((await service.getNews({ q: 'GOLD', limit: 10 })).items.map((x) => x.id)).toEqual(['a']);
      expect((await service.getNews({ market: 'XAUUSD', limit: 10 })).items.map((x) => x.id)).toEqual(['a']);
      expect((await service.getNews({ currency: 'EUR', limit: 10 })).items).toEqual([]);
    });

    it('deletes headlines and events after 30 days, but not before', async () => {
      const f = feed('ecb', [item('a', 'ecb', 'Old story', 0)]); // published now, so it expires in 30 days
      const event: CalendarEvent = { id: 'e', title: 'CPI', country: 'US', currency: 'USD', at: Date.now() + 3_600_000, importance: 'high' };
      const cal: FeedDefinition<CalendarEvent> = { id: 'calendar', intervalSeconds: 86_400, keepSeconds: 86_400, fetch: async () => [event] };
      const { store, service } = setup([f.definition], cal);
      await service.refresh(f.definition);
      await service.refresh(cal);

      vi.advanceTimersByTime(RETENTION_MS - 3 * 3_600_000);
      expect(await store.purgeExpired(RETENTION_MS)).toBe(0);
      expect(store.news.size + store.events.size).toBe(2);

      vi.advanceTimersByTime(6 * 3_600_000);
      await service.tick(); // the hourly clean-up runs with it
      expect(store.news.size).toBe(0);
      expect(store.events.size).toBe(0);
    });

    it('does not keep what was published more than 30 days ago', async () => {
      const f = feed('ecb', [item('old', 'ecb', 'Ancient speech', 31 * 24 * 60, ['EUR']), item('new', 'ecb', 'Recent speech', 60, ['EUR'])]);
      const { store, service } = setup([f.definition]);
      await service.refresh(f.definition);
      expect([...store.news.keys()]).toEqual(['new']);
      expect((await service.getNews({ limit: 10 })).items.map((i) => i.id)).toEqual(['new']);
    });

    it('does not show an expired headline even before the clean-up has run', async () => {
      const f = feed('ecb', [item('a', 'ecb', 'Old story', 5, ['EUR'])]);
      const { service } = setup([f.definition]);
      await service.refresh(f.definition);
      vi.advanceTimersByTime(RETENTION_MS + 60_000);
      expect((await service.getNews({ currency: 'EUR', limit: 10 })).items).toEqual([]);
    });
  });
});
