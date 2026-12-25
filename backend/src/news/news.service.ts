import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import { currenciesOfMarket } from './currencies.js';
import type { CalendarEvent, FeedDefinition, NewsItem, SourceInfo } from './news.types.js';

export const NEWS_FEEDS = Symbol('NEWS_FEEDS');

/** Everything the news service reads from: the feeds of headlines, the economic calendar, and what to tell users about each source. */
export interface NewsFeeds {
  news: FeedDefinition<NewsItem>[];
  calendar: FeedDefinition<CalendarEvent> | null;
  sources: SourceInfo[];
}

const TICK_MS = 60_000;
/** The most headlines kept per source. */
const KEEP_PER_SOURCE = 100;
const MEMO_MS = 15_000;
/** The first wait before a failed feed is tried again. */
const RETRY_BASE_MS = 5 * 60_000;

interface Stored<T> {
  fetchedAt: number;
  items: T[];
}

export interface NewsQuery {
  currency?: string;
  market?: string;
  source?: string;
  q?: string;
  limit: number;
  /** Only headlines older than this (ms): how the page loads more. */
  before?: number;
}

/**
 * Headlines and the economic calendar. Each feed is fetched in the background on its own schedule and kept in Redis, so
 * people reading the news never cause a call to a provider: the pages read what was kept. Each feed has a budget, a lock
 * so two servers do not fetch at once, and a note of when it last ran, so restarting the server does not fetch again.
 */
@Injectable()
export class NewsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NewsService.name);
  private timer: ReturnType<typeof setInterval> | undefined;
  private memo: { at: number; items: NewsItem[] } | undefined;
  private running = false;

  constructor(
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    @Inject(NEWS_FEEDS) private readonly feeds: NewsFeeds,
  ) {}

  onApplicationBootstrap() {
    const all = this.all();
    if (all.length === 0) {
      this.logger.warn('No news feeds are set up');
      return;
    }
    this.logger.log(`News feeds: ${all.map((feed) => feed.id).join(', ')}`);
    void this.tick();
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private all(): FeedDefinition<NewsItem | CalendarEvent>[] {
    return [...this.feeds.news, ...(this.feeds.calendar ? [this.feeds.calendar] : [])];
  }

  /** Runs whatever feed is due. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (const feed of this.all()) await this.refresh(feed);
    } finally {
      this.running = false;
    }
  }

  /** Fetches one feed if it is due, within its budget, and nobody else is already doing it. Never throws. */
  async refresh(feed: FeedDefinition<NewsItem | CalendarEvent>): Promise<boolean> {
    try {
      const now = Date.now();
      const last = Number((await this.cache.get(`news:last:${feed.id}`)) ?? 0);
      if (now - last < feed.intervalSeconds * 1000) return false;

      // One server at a time.
      if ((await this.cache.increment(`news:lock:${feed.id}`, 60)) !== 1) return false;

      if (feed.budget) {
        const date = new Date(now).toISOString();
        const period = feed.budget.per === 'day' ? date.slice(0, 10) : date.slice(0, 7);
        const ttl = (feed.budget.per === 'day' ? 26 : 32 * 24) * 3600;
        const used = await this.cache.increment(`news:budget:${feed.id}:${period}`, ttl);
        if (used > feed.budget.calls) {
          await this.cache.increment(`news:budget:${feed.id}:${period}`, ttl, -1);
          this.logger.warn(`News feed ${feed.id} has used its ${feed.budget.calls} calls for this ${feed.budget.per}`);
          return false;
        }
      }

      // Noted before the fetch, so two servers do not both go and a crash does not retry at once.
      await this.cache.set(`news:last:${feed.id}`, String(now), 40 * 24 * 3600);
      try {
        const items = (await feed.fetch()).slice(0, KEEP_PER_SOURCE * 2);
        const merged = await this.merge(feed, items);
        await this.cache.set(`news:data:${feed.id}`, JSON.stringify({ fetchedAt: now, items: merged } satisfies Stored<unknown>), feed.keepSeconds);
        await this.cache.set(`news:fails:${feed.id}`, '0', 1);
        this.memo = undefined;
        this.logger.log(`News feed ${feed.id}: ${items.length} items`);
        return true;
      } catch (error) {
        // Try again sooner than the interval, with longer waits each time (5, 10, 20 minutes...), but never later than the interval.
        const fails = await this.cache.increment(`news:fails:${feed.id}`, 24 * 3600);
        const wait = Math.min(feed.intervalSeconds * 1000, RETRY_BASE_MS * 2 ** (fails - 1));
        await this.cache.set(`news:last:${feed.id}`, String(now - feed.intervalSeconds * 1000 + wait), 40 * 24 * 3600);
        this.logger.warn(`News feed ${feed.id} failed: ${error instanceof Error ? error.message : 'unknown error'}; trying again in ${Math.round(wait / 60_000)} min`);
        return false;
      }
    } catch (error) {
      this.logger.error(`News feed ${feed.id} could not be scheduled: ${error instanceof Error ? error.message : 'unknown error'}`);
      return false;
    }
  }

  /** What was kept earlier, plus what was just fetched (newer wins), newest first. Older headlines stay until they age out. */
  private async merge<T extends { id: string }>(feed: FeedDefinition<T>, fresh: T[]): Promise<T[]> {
    const before = await this.read<T>(feed.id);
    const byId = new Map<string, T>();
    for (const item of [...(before?.items ?? []), ...fresh]) byId.set(item.id, item);
    const sortKey = (item: T) => ('publishedAt' in item ? (item as unknown as NewsItem).publishedAt : (item as unknown as CalendarEvent).at);
    return [...byId.values()].sort((a, b) => sortKey(b) - sortKey(a)).slice(0, KEEP_PER_SOURCE);
  }

  private async read<T>(id: string): Promise<Stored<T> | null> {
    const raw = await this.cache.get(`news:data:${id}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Stored<T>;
      return Array.isArray(parsed.items) ? parsed : null;
    } catch {
      return null; // a damaged copy is just missing
    }
  }

  private async allNews(): Promise<NewsItem[]> {
    if (this.memo && Date.now() - this.memo.at < MEMO_MS) return this.memo.items;
    const seen = new Set<string>();
    const merged: NewsItem[] = [];
    const lists = await Promise.all(this.feeds.news.map((feed) => this.read<NewsItem>(feed.id)));
    const all = lists.flatMap((stored) => stored?.items ?? []).sort((a, b) => b.publishedAt - a.publishedAt);
    for (const item of all) {
      // The same story from two sources: keep the first (newest, or the official one when tied).
      const key = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    this.memo = { at: Date.now(), items: merged };
    return merged;
  }

  async getNews(query: NewsQuery) {
    const wanted = new Set<string>();
    if (query.currency) wanted.add(query.currency.toUpperCase());
    if (query.market) for (const code of currenciesOfMarket(query.market)) wanted.add(code);
    const needle = query.q?.trim().toLowerCase();

    const matches = (await this.allNews()).filter(
      (item) =>
        (query.before === undefined || item.publishedAt < query.before) &&
        (!query.source || item.source === query.source) &&
        (wanted.size === 0 || item.currencies.some((code) => wanted.has(code))) &&
        (!needle || item.title.toLowerCase().includes(needle) || (item.summary ?? '').toLowerCase().includes(needle)),
    );
    const items = matches.slice(0, query.limit);
    return { items, hasMore: matches.length > items.length, sources: await this.sourceStatus() };
  }

  /** Releases and decisions still to come, soonest first. */
  async getCalendar(query: { currency?: string; market?: string; limit: number }) {
    const calendar = this.feeds.calendar;
    const stored = calendar ? await this.read<CalendarEvent>(calendar.id) : null;
    const wanted = new Set<string>();
    if (query.currency) wanted.add(query.currency.toUpperCase());
    if (query.market) for (const code of currenciesOfMarket(query.market)) wanted.add(code);
    // A little before now, so an event that has just happened is still on the list.
    const from = Date.now() - 30 * 60_000;
    const events = (stored?.items ?? []).filter((event) => event.at >= from && (wanted.size === 0 || wanted.has(event.currency))).sort((a, b) => a.at - b.at);
    return { events: events.slice(0, query.limit), updatedAt: stored?.fetchedAt ?? null };
  }

  /** Each source with the credit its terms ask for, and when it was last updated. Never a key or an error message. */
  async sourceStatus() {
    return Promise.all(
      this.feeds.sources.map(async (source) => {
        const stored = await this.read<NewsItem>(source.id);
        return { ...source, updatedAt: stored?.fetchedAt ?? null };
      }),
    );
  }
}
