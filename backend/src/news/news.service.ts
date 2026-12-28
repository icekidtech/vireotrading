import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import { onFunctionHost } from '../runtime.js';
import { currenciesOfMarket } from './currencies.js';
import { NEWS_STORE, type NewsStore } from './news.store.js';
import type { CalendarEvent, FeedDefinition, NewsItem, SourceInfo } from './news.types.js';

export const NEWS_FEEDS = Symbol('NEWS_FEEDS');

/** Everything the news service reads from: the feeds of headlines, the economic calendar, and what to tell users about each source. */
export interface NewsFeeds {
  news: FeedDefinition<NewsItem>[];
  calendar: FeedDefinition<CalendarEvent> | null;
  sources: SourceInfo[];
}

/** How long headlines (from their publication) and events (from their time) are kept in the database. After that they are deleted. */
export const RETENTION_DAYS = 30;
export const RETENTION_MS = RETENTION_DAYS * 24 * 3600 * 1000;

const TICK_MS = 60_000;
/** The most headlines per source kept in Redis for the pages. Older ones are in the database. */
const KEEP_PER_SOURCE = 100;
const MEMO_MS = 15_000;
const MEMO_MAX = 200;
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

const titleKey = (item: NewsItem) => item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);

/** The same story told by two sources shows once: the first (newest) is kept. */
function withoutRepeats(items: NewsItem[]): NewsItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = titleKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Headlines and the economic calendar.
 *
 * Each feed is fetched in the background on its own schedule. What it brings is written to the database first (the
 * permanent record: each headline is kept {@link RETENTION_DAYS} days from when it was published), and the newest of each source is then copied to Redis, which is
 * what the pages read. So people reading the news never cause a call to a provider, and the common reads never touch the
 * database: only older headlines, searches and filters do, with a short memory in front. If Redis is emptied, it is
 * rebuilt from the database, not from the providers.
 *
 * Each feed has a budget, a lock so two servers do not fetch at once, and a note of when it last ran, so restarting the
 * server does not fetch again.
 */
@Injectable()
export class NewsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NewsService.name);
  private timer: ReturnType<typeof setInterval> | undefined;
  private memo: { at: number; items: NewsItem[] } | undefined;
  private statusMemo: { at: number; value: Awaited<ReturnType<NewsService['loadSourceStatus']>> } | undefined;
  private calendarMemo: { at: number; stored: Stored<CalendarEvent> | null } | undefined;
  private readonly searchMemo = new Map<string, { at: number; value: { items: NewsItem[]; hasMore: boolean } }>();
  private running = false;

  constructor(
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    @Inject(NEWS_FEEDS) private readonly feeds: NewsFeeds,
    @Inject(NEWS_STORE) private readonly store: NewsStore,
  ) {}

  onApplicationBootstrap() {
    // On Vercel there is no process to hold a timer: the scheduled job calls GET /news/refresh instead.
    if (onFunctionHost()) return;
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

  private isCalendar(feed: FeedDefinition<NewsItem | CalendarEvent>): feed is FeedDefinition<CalendarEvent> {
    return feed === this.feeds.calendar;
  }

  /** Runs whatever feed is due, and once an hour deletes what is past its retention. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (const feed of this.all()) await this.refresh(feed);
      await this.purge();
    } finally {
      this.running = false;
    }
  }

  private async purge(): Promise<void> {
    try {
      if ((await this.cache.increment('news:purge', 3600)) !== 1) return; // once an hour, on one server
      const removed = await this.store.purgeExpired(RETENTION_MS);
      if (removed > 0) this.logger.log(`News: removed ${removed} records older than ${RETENTION_DAYS} days`);
    } catch (error) {
      this.logger.warn(`News: clearing old records failed: ${error instanceof Error ? error.message : 'unknown error'}`);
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
        const fetched = (await feed.fetch()).slice(0, KEEP_PER_SOURCE * 2);
        // The database first: it is the record. Redis is then rebuilt from it.
        if (this.isCalendar(feed)) await this.store.saveEvents(fetched as CalendarEvent[]);
        else await this.store.saveNews(fetched as NewsItem[], RETENTION_MS);
        await this.publish(feed, now);
        await this.cache.set(`news:fails:${feed.id}`, '0', 1);
        this.forgetMemos();
        this.logger.log(`News feed ${feed.id}: ${fetched.length} items`);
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

  private forgetMemos() {
    this.memo = undefined;
    this.statusMemo = undefined;
    this.calendarMemo = undefined;
    this.searchMemo.clear();
  }

  /** Copies the newest of a feed from the database into Redis, where the pages read it. */
  private async publish(feed: FeedDefinition<NewsItem | CalendarEvent>, fetchedAt: number): Promise<Stored<NewsItem | CalendarEvent>> {
    const items = this.isCalendar(feed) ? await this.store.upcomingEvents(fetchedAt - 24 * 3600_000, 200) : await this.store.latestNews(feed.id, KEEP_PER_SOURCE);
    const stored = { fetchedAt, items };
    await this.cache.set(`news:data:${feed.id}`, JSON.stringify(stored), feed.keepSeconds);
    return stored;
  }

  /** What Redis holds for a feed; if it holds nothing (it was emptied, or restarted), rebuilt from the database. */
  private async readFeed<T extends NewsItem | CalendarEvent>(feed: FeedDefinition<T>): Promise<Stored<T> | null> {
    const raw = await this.cache.get(`news:data:${feed.id}`);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Stored<T>;
        if (Array.isArray(parsed.items)) return parsed;
      } catch {
        // a damaged copy is rebuilt below
      }
    }
    try {
      const lastRun = Number((await this.cache.get(`news:last:${feed.id}`)) ?? 0);
      const rebuilt = await this.publish(feed as FeedDefinition<NewsItem | CalendarEvent>, lastRun || Date.now());
      return rebuilt.items.length > 0 ? (rebuilt as Stored<T>) : null;
    } catch (error) {
      this.logger.warn(`News feed ${feed.id} could not be read from the database: ${error instanceof Error ? error.message : 'unknown error'}`);
      return null;
    }
  }

  /** The newest headlines of every source, together, without repeats. Used for the plain first page. */
  private async allNews(): Promise<NewsItem[]> {
    if (this.memo && Date.now() - this.memo.at < MEMO_MS) return this.memo.items;
    const lists = await Promise.all(this.feeds.news.map((feed) => this.readFeed(feed)));
    const all = lists.flatMap((stored) => stored?.items ?? []).sort((a, b) => b.publishedAt - a.publishedAt);
    const merged = withoutRepeats(all);
    this.memo = { at: Date.now(), items: merged };
    return merged;
  }

  /**
   * Headlines, newest first. The plain first page comes from Redis. Anything that needs more than Redis holds (older
   * headlines, a currency, a source, a search) comes from the database, with a short memory of recent answers in front,
   * so the same question from many people is asked of it once.
   */
  async getNews(query: NewsQuery) {
    const wanted = new Set<string>();
    if (query.currency) wanted.add(query.currency.toUpperCase());
    if (query.market) for (const code of currenciesOfMarket(query.market)) wanted.add(code);
    const needle = query.q?.trim();
    const sources = await this.sourceStatus();

    if (wanted.size === 0 && !query.source && !needle && query.before === undefined) {
      const matches = await this.allNews();
      const items = matches.slice(0, query.limit);
      return { items, hasMore: matches.length > items.length, sources };
    }

    const key = JSON.stringify([[...wanted].sort(), query.source ?? null, needle?.toLowerCase() ?? null, query.before ?? null, query.limit]);
    const memoised = this.searchMemo.get(key);
    if (memoised && Date.now() - memoised.at < MEMO_MS) return { ...memoised.value, sources };

    const rows = await this.store.searchNews({ currencies: [...wanted], source: query.source, q: needle, before: query.before, limit: query.limit + 1 });
    const unique = withoutRepeats(rows);
    const value = { items: unique.slice(0, query.limit), hasMore: unique.length > query.limit };
    if (this.searchMemo.size >= MEMO_MAX) this.searchMemo.clear();
    this.searchMemo.set(key, { at: Date.now(), value });
    return { ...value, sources };
  }

  /** Releases and decisions still to come, soonest first. */
  async getCalendar(query: { currency?: string; market?: string; limit: number }) {
    const calendar = this.feeds.calendar;
    if (!this.calendarMemo || Date.now() - this.calendarMemo.at >= MEMO_MS) {
      this.calendarMemo = { at: Date.now(), stored: calendar ? await this.readFeed(calendar) : null };
    }
    const stored = this.calendarMemo.stored;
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
    if (!this.statusMemo || Date.now() - this.statusMemo.at >= MEMO_MS) this.statusMemo = { at: Date.now(), value: await this.loadSourceStatus() };
    return this.statusMemo.value;
  }

  private async loadSourceStatus() {
    return Promise.all(
      this.feeds.sources.map(async (source) => {
        const feed = this.feeds.news.find((candidate) => candidate.id === source.id);
        const stored = feed ? await this.readFeed(feed) : null;
        return { ...source, updatedAt: stored?.fetchedAt ?? null };
      }),
    );
  }
}
