export type NewsSourceId = 'fed' | 'ecb' | 'currents' | 'tradingview';

/** One headline. Only the headline, a short summary and a link to the original: the article itself is never copied. */
export interface NewsItem {
  id: string;
  title: string;
  summary?: string;
  /** The original story. Always http or https. */
  url: string;
  source: NewsSourceId;
  /** Who published it: "European Central Bank", "Reuters". */
  publisher: string;
  /** Milliseconds since 1970. */
  publishedAt: number;
  /** Currencies and assets it is about (USD, EUR, XAU, BTC), worked out from the text and the publisher. */
  currencies: string[];
}

/** A scheduled economic release or decision. */
export interface CalendarEvent {
  id: string;
  title: string;
  /** Two-letter country or region code. */
  country: string;
  /** The currency it moves (USD, EUR...). */
  currency: string;
  /** Milliseconds since 1970. */
  at: number;
  importance: 'low' | 'medium' | 'high';
}

/** Where a feed's data comes from, and how often it may be asked. */
export interface FeedDefinition<T> {
  id: string;
  /** The least time between two asks, in seconds. */
  intervalSeconds: number;
  /** How long what was fetched is kept. */
  keepSeconds: number;
  /** A cap on asks, where the plan has one. */
  budget?: { per: 'day' | 'month'; calls: number };
  fetch(): Promise<T[]>;
}

/** What to tell users about a source: its name, and the credit its terms ask for. */
export interface SourceInfo {
  id: NewsSourceId;
  label: string;
  credit?: { text: string; url: string };
}

/** A source answered, but not usably, or could not be reached. The message never holds a key or a full address. */
export class NewsSourceError extends Error {}
