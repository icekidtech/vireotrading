import { z } from 'zod';
import { getJson } from '../http.js';
import { NewsSourceError, type CalendarEvent, type FeedDefinition, type NewsItem } from '../news.types.js';
import { tagCurrencies } from '../currencies.js';
import { cleanText, itemId, safeUrl } from '../text.js';

const BASE = 'https://api.tradingviewapi.com';
/** Stories on tradingview.com's own news pages (the path the API gives is relative to this). */
const STORY_BASE = 'https://www.tradingview.com';

const newsSchema = z.object({
  success: z.boolean(),
  data: z.object({
    items: z.array(
      z.object({
        id: z.string(),
        title: z.string().nullable().optional(),
        published: z.number(),
        storyPath: z.string().nullable().optional(),
        link: z.string().nullable().optional(),
        provider: z.object({ name: z.string().nullable().optional() }).nullable().optional(),
      }),
    ),
  }),
});

const calendarSchema = z.object({
  success: z.boolean(),
  data: z.object({
    result: z.array(
      z.object({
        id: z.union([z.string(), z.number()]),
        title: z.string().nullable().optional(),
        country: z.string().nullable().optional(),
        date: z.string(),
        currency: z.string().nullable().optional(),
        importance: z.number().nullable().optional(),
      }),
    ),
  }),
});

/**
 * Forex headlines from the TradingView Data API, an independent service (it says it is not TradingView). Its free plan allows 200
 * requests in the first month, and the paid ones 40,000 a month: we ask four times a day for news and once for the calendar, and
 * never more than the budget below, so it fits either.
 */
export function tradingViewNewsFeed(apiKey: string, fetchImpl: typeof fetch = fetch): FeedDefinition<NewsItem> {
  return {
    id: 'tradingview',
    intervalSeconds: 6 * 3600,
    keepSeconds: 3 * 24 * 3600,
    budget: { per: 'month', calls: 120 },
    async fetch() {
      const params = new URLSearchParams({ market: 'forex', lang: 'en', paginate: 'true', limit: '40' });
      const body = await getJson('TradingView Data API', `${BASE}/api/news?${params}`, { Authorization: `Bearer ${apiKey}` }, fetchImpl);
      const parsed = newsSchema.safeParse(body);
      if (!parsed.success || !parsed.data.success) throw new NewsSourceError('TradingView Data API sent an unexpected reply');

      const items: NewsItem[] = [];
      for (const story of parsed.data.data.items) {
        const title = cleanText(story.title, 200);
        const url = safeUrl(story.link) ?? (story.storyPath ? safeUrl(story.storyPath, STORY_BASE) : null);
        if (!title || !url || !Number.isFinite(story.published)) continue;
        items.push({
          id: itemId('tradingview', story.id),
          title,
          url,
          source: 'tradingview',
          publisher: cleanText(story.provider?.name, 60) || 'Market news',
          publishedAt: story.published * 1000,
          currencies: tagCurrencies(title),
        });
      }
      return items;
    },
  };
}

/** The currencies our markets are made of: the calendar only asks for events that move them. */
const CALENDAR_CURRENCIES = 'USD,EUR,GBP,JPY,CHF,AUD,CAD';
const CALENDAR_CODES = new Set(CALENDAR_CURRENCIES.split(','));
const DAYS_AHEAD = 7;

const importanceOf = (value: number | null | undefined): CalendarEvent['importance'] => (value !== undefined && value !== null && value >= 1 ? 'high' : value === 0 ? 'medium' : 'low');

/** Economic releases and decisions for the next week, medium and high impact, from the same service. One request a day. */
export function tradingViewCalendarFeed(apiKey: string, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): FeedDefinition<CalendarEvent> {
  return {
    id: 'calendar',
    intervalSeconds: 24 * 3600,
    keepSeconds: 3 * 24 * 3600,
    budget: { per: 'month', calls: 40 },
    async fetch() {
      const from = Math.floor(now() / 1000);
      const params = new URLSearchParams({ from: String(from), to: String(from + DAYS_AHEAD * 86_400), currencies: CALENDAR_CURRENCIES, min_importance: '0' });
      const body = await getJson('TradingView Data API', `${BASE}/api/calendar/economic?${params}`, { Authorization: `Bearer ${apiKey}` }, fetchImpl);
      const parsed = calendarSchema.safeParse(body);
      if (!parsed.success || !parsed.data.success) throw new NewsSourceError('TradingView Data API sent an unexpected calendar');

      const events: CalendarEvent[] = [];
      for (const event of parsed.data.data.result) {
        const title = cleanText(event.title, 120);
        const at = Date.parse(event.date);
        const currency = (event.currency ?? '').toUpperCase();
        if (!title || !Number.isFinite(at) || !CALENDAR_CODES.has(currency)) continue;
        events.push({ id: String(event.id), title, country: (event.country ?? '').toUpperCase().slice(0, 2), currency, at, importance: importanceOf(event.importance) });
      }
      return events;
    },
  };
}
