import { z } from 'zod';
import { getJson } from '../http.js';
import { NewsSourceError, type FeedDefinition, type NewsItem } from '../news.types.js';
import { tagCurrencies } from '../currencies.js';
import { cleanText, itemId, safeUrl } from '../text.js';

const BASE = 'https://api.currentsapi.services/v2/search';
/** Stories about money, rates and currencies: the free plan has no forex category, so this is a keyword search inside the finance category. */
const QUERY = '"forex" OR "currency" OR "central bank" OR "interest rate" OR "inflation" OR "Federal Reserve" OR "ECB" OR "Bank of England" OR "Bank of Japan" OR "exchange rate" OR "sterling" OR "yen" OR "euro"';

/** A publisher of automatic company notices that name a currency in passing ("...for 13 million Yen"). */
const NOISY_DOMAIN = 'tipranks.com';

const responseSchema = z.object({
  status: z.string(),
  news: z.array(
    z.object({
      id: z.string().optional(),
      title: z.string().nullable().optional(),
      description: z.string().nullable().optional(),
      url: z.string().nullable().optional(),
      domain: z.string().nullable().optional(),
      source: z.union([z.string(), z.object({ name: z.string().nullable().optional() })]).nullable().optional(),
      published: z.string().nullable().optional(),
    }),
  ),
});

/** "2026-12-24 23:57:12 +0000" as milliseconds. */
const parseTime = (text: string): number => Date.parse(text.replace(' ', 'T').replace(' +0000', 'Z').replace(/ ([+-]\d\d)(\d\d)$/, '$1:$2'));

/**
 * General finance news from Currents. Shown with the credit its terms ask for ("Powered by Currents News API"), as a headline,
 * a short summary and a link to the publisher. The free plan allows 250 requests a day, and we use at most 48.
 */
export function currentsFeed(apiKey: string, fetchImpl: typeof fetch = fetch): FeedDefinition<NewsItem> {
  return {
    id: 'currents',
    intervalSeconds: 30 * 60,
    keepSeconds: 24 * 3600, // the free plan allows only temporary copies
    budget: { per: 'day', calls: 200 },
    async fetch() {
      const params = new URLSearchParams({ query: QUERY, category: 'economy_business_finance', language: 'en', page_size: '20', domain_not: NOISY_DOMAIN });
      const body = await getJson('Currents', `${BASE}?${params}`, { Authorization: `Bearer ${apiKey}` }, fetchImpl);
      const parsed = responseSchema.safeParse(body);
      if (!parsed.success || parsed.data.status !== 'ok') throw new NewsSourceError('Currents sent an unexpected reply');

      const items: NewsItem[] = [];
      for (const story of parsed.data.news) {
        const title = cleanText(story.title, 200);
        const url = safeUrl(story.url);
        const at = parseTime(story.published ?? '');
        if (!title || !url || !Number.isFinite(at)) continue;
        const summary = cleanText(story.description, 280);
        // The search is by keyword, so some stories are only loosely about money: keep those that name a currency or asset we follow.
        const currencies = tagCurrencies(title, summary);
        if (currencies.length === 0) continue;
        const sourceName = typeof story.source === 'string' ? story.source : story.source?.name;
        items.push({
          id: itemId('currents', url),
          title,
          ...(summary && { summary }),
          url,
          source: 'currents',
          publisher: cleanText(story.domain, 60) || cleanText(sourceName, 60) || new URL(url).hostname.replace(/^www\./, ''),
          publishedAt: at,
          currencies,
        });
      }
      return items;
    },
  };
}
