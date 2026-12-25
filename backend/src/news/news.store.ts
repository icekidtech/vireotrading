import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, arrayOverlaps, desc, eq, gt, gte, ilike, isNull, lt, lte, or, sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { calendarEvents, newsItems } from '../db/schema.js';
import type { CalendarEvent, NewsItem, NewsSourceId } from './news.types.js';

export const NEWS_STORE = Symbol('NEWS_STORE');

export interface NewsSearch {
  /** Matches a story about any of these. Empty: any. */
  currencies: string[];
  source?: string;
  q?: string;
  /** Only older than this (ms). */
  before?: number;
  limit: number;
}

/** Where headlines and events are kept for good. The pages never read it directly: Redis, built from it, is what they read. */
export interface NewsStore {
  /** Each headline is kept `retentionMs` after it was published, and not at all if that time has already passed. */
  saveNews(items: NewsItem[], retentionMs: number): Promise<void>;
  saveEvents(events: CalendarEvent[]): Promise<void>;
  /** The newest of one source. */
  latestNews(source: string, limit: number, now?: number): Promise<NewsItem[]>;
  /** Events from this time on, soonest first. */
  upcomingEvents(from: number, limit: number): Promise<CalendarEvent[]>;
  searchNews(search: NewsSearch, now?: number): Promise<NewsItem[]>;
  /** Removes headlines past their `expiresAt` and events more than `eventAgeMs` in the past; says how many. */
  purgeExpired(eventAgeMs: number, now?: number): Promise<number>;
}

const CHUNK = 100;

function toItem(row: typeof newsItems.$inferSelect): NewsItem {
  return {
    id: row.id,
    title: row.title,
    ...(row.summary && { summary: row.summary }),
    url: row.url,
    source: row.source as NewsSourceId,
    publisher: row.publisher,
    publishedAt: row.publishedAt.getTime(),
    currencies: row.currencies,
  };
}

/** The text with the characters LIKE treats as wildcards made plain, so a search for "50%" finds "50%". */
export const escapeLike = (text: string): string => text.replace(/[\\%_]/g, '\\$&');

@Injectable()
export class DrizzleNewsStore implements NewsStore {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async saveNews(all: NewsItem[], retentionMs: number): Promise<void> {
    const now = Date.now();
    const items = all.filter((item) => item.publishedAt + retentionMs > now);
    for (let i = 0; i < items.length; i += CHUNK) {
      const rows = items.slice(i, i + CHUNK).map((item) => ({
        id: item.id,
        source: item.source,
        publisher: item.publisher,
        title: item.title,
        summary: item.summary ?? null,
        url: item.url,
        publishedAt: new Date(item.publishedAt),
        currencies: item.currencies,
        expiresAt: new Date(item.publishedAt + retentionMs),
      }));
      // A story seen again updates its text and tags.
      await this.db
        .insert(newsItems)
        .values(rows)
        .onConflictDoUpdate({ target: newsItems.id, set: { title: sql`excluded.title`, summary: sql`excluded.summary`, currencies: sql`excluded.currencies`, fetchedAt: sql`now()` } });
    }
  }

  async saveEvents(events: CalendarEvent[]): Promise<void> {
    for (let i = 0; i < events.length; i += CHUNK) {
      const rows = events.slice(i, i + CHUNK).map((event) => ({ ...event, at: new Date(event.at) }));
      await this.db
        .insert(calendarEvents)
        .values(rows)
        .onConflictDoUpdate({ target: calendarEvents.id, set: { title: sql`excluded.title`, country: sql`excluded.country`, currency: sql`excluded.currency`, at: sql`excluded.at`, importance: sql`excluded.importance`, fetchedAt: sql`now()` } });
    }
  }

  private notExpired(now: number) {
    return or(isNull(newsItems.expiresAt), gt(newsItems.expiresAt, new Date(now)));
  }

  async latestNews(source: string, limit: number, now: number = Date.now()): Promise<NewsItem[]> {
    const rows = await this.db
      .select()
      .from(newsItems)
      .where(and(eq(newsItems.source, source), this.notExpired(now)))
      .orderBy(desc(newsItems.publishedAt))
      .limit(limit);
    return rows.map(toItem);
  }

  async upcomingEvents(from: number, limit: number): Promise<CalendarEvent[]> {
    const rows = await this.db.select().from(calendarEvents).where(gte(calendarEvents.at, new Date(from))).orderBy(calendarEvents.at).limit(limit);
    return rows.map((row) => ({ id: row.id, title: row.title, country: row.country, currency: row.currency, at: row.at.getTime(), importance: row.importance }));
  }

  async searchNews(search: NewsSearch, now: number = Date.now()): Promise<NewsItem[]> {
    const needle = search.q?.trim();
    const rows = await this.db
      .select()
      .from(newsItems)
      .where(
        and(
          this.notExpired(now),
          search.before === undefined ? undefined : lt(newsItems.publishedAt, new Date(search.before)),
          search.source ? eq(newsItems.source, search.source) : undefined,
          search.currencies.length > 0 ? arrayOverlaps(newsItems.currencies, search.currencies) : undefined,
          needle ? or(ilike(newsItems.title, `%${escapeLike(needle)}%`), ilike(newsItems.summary, `%${escapeLike(needle)}%`)) : undefined,
          lte(newsItems.publishedAt, new Date(now + 5 * 60_000)), // nothing dated in the future
        ),
      )
      .orderBy(desc(newsItems.publishedAt))
      .limit(search.limit);
    return rows.map(toItem);
  }

  async purgeExpired(eventAgeMs: number, now: number = Date.now()): Promise<number> {
    const news = await this.db.delete(newsItems).where(and(sql`${newsItems.expiresAt} is not null`, lte(newsItems.expiresAt, new Date(now)))).returning({ id: newsItems.id });
    const events = await this.db.delete(calendarEvents).where(lt(calendarEvents.at, new Date(now - eventAgeMs))).returning({ id: calendarEvents.id });
    return news.length + events.length;
  }
}
