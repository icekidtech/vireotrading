import type { NewsSearch, NewsStore } from '../../src/news/news.store.js';
import type { CalendarEvent, NewsItem } from '../../src/news/news.types.js';

/** A news store that keeps everything in memory, with the same rules as the real one, for tests. */
export class InMemoryNewsStore implements NewsStore {
  news = new Map<string, { item: NewsItem; expiresAt: number | null }>();
  events = new Map<string, CalendarEvent>();
  searches = 0;

  async saveNews(items: NewsItem[], retentionMs: number) {
    for (const item of items) if (item.publishedAt + retentionMs > Date.now()) this.news.set(item.id, { item, expiresAt: item.publishedAt + retentionMs });
  }

  async saveEvents(events: CalendarEvent[]) {
    for (const event of events) this.events.set(event.id, event);
  }

  private live(now: number) {
    return [...this.news.values()].filter((row) => row.expiresAt === null || row.expiresAt > now).map((row) => row.item);
  }

  async latestNews(source: string, limit: number, now = Date.now()) {
    return this.live(now).filter((item) => item.source === source).sort((a, b) => b.publishedAt - a.publishedAt).slice(0, limit);
  }

  async upcomingEvents(from: number, limit: number) {
    return [...this.events.values()].filter((event) => event.at >= from).sort((a, b) => a.at - b.at).slice(0, limit);
  }

  async searchNews(search: NewsSearch, now = Date.now()) {
    this.searches++;
    const needle = search.q?.trim().toLowerCase();
    return this.live(now)
      .filter(
        (item) =>
          (search.before === undefined || item.publishedAt < search.before) &&
          (!search.source || item.source === search.source) &&
          (search.currencies.length === 0 || item.currencies.some((code) => search.currencies.includes(code))) &&
          (!needle || item.title.toLowerCase().includes(needle) || (item.summary ?? '').toLowerCase().includes(needle)),
      )
      .sort((a, b) => b.publishedAt - a.publishedAt)
      .slice(0, search.limit);
  }

  async purgeExpired(eventAgeMs: number, now = Date.now()) {
    let removed = 0;
    for (const [id, row] of this.news) {
      if (row.expiresAt === null || row.expiresAt > now) continue;
      this.news.delete(id);
      removed++;
    }
    for (const [id, event] of this.events) {
      if (event.at >= now - eventAgeMs) continue;
      this.events.delete(id);
      removed++;
    }
    return removed;
  }
}
