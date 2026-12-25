import { getText } from '../http.js';
import type { FeedDefinition, NewsItem, NewsSourceId } from '../news.types.js';
import { tagCurrencies } from '../currencies.js';
import { itemId } from '../text.js';
import { parseRss } from './rss.js';

interface CentralBank {
  id: NewsSourceId;
  publisher: string;
  /** What the publisher is always about, whatever the words say. */
  currency: string;
  feeds: string[];
}

const BANKS: Record<'fed' | 'ecb', CentralBank> = {
  fed: {
    id: 'fed',
    publisher: 'Federal Reserve',
    currency: 'USD',
    feeds: ['https://www.federalreserve.gov/feeds/press_monetary.xml', 'https://www.federalreserve.gov/feeds/speeches.xml'],
  },
  ecb: { id: 'ecb', publisher: 'European Central Bank', currency: 'EUR', feeds: ['https://www.ecb.europa.eu/rss/press.html'] },
};

/** Press releases and speeches from a central bank's own public feeds. Free, no key, and credited to the bank. */
export function centralBankFeed(which: 'fed' | 'ecb', fetchImpl: typeof fetch = fetch): FeedDefinition<NewsItem> {
  const bank = BANKS[which];
  return {
    id: bank.id,
    intervalSeconds: 10 * 60,
    keepSeconds: 14 * 24 * 3600,
    async fetch() {
      const items: NewsItem[] = [];
      for (const feed of bank.feeds) {
        const xml = await getText(bank.publisher, feed, {}, fetchImpl);
        for (const entry of parseRss(xml, feed)) {
          items.push({
            id: itemId(bank.id, entry.url),
            title: entry.title,
            ...(entry.summary && { summary: entry.summary }),
            url: entry.url,
            source: bank.id,
            publisher: bank.publisher,
            publishedAt: entry.publishedAt,
            currencies: [...new Set([bank.currency, ...tagCurrencies(entry.title, entry.summary)])],
          });
        }
      }
      return items;
    },
  };
}
