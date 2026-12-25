import { z } from 'zod';
import {
  ProviderError,
  ProviderLimitError,
  ProviderUnavailableError,
  type Candle,
  type ProviderQuote,
  type CandleQuery,
  type MarketDataProvider,
  type Timeframe,
} from '../market-data.types.js';

const INTERVALS: Record<Timeframe, string> = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '30m': '30min',
  '1h': '1h',
  '4h': '4h',
  '1d': '1day',
  '1w': '1week',
};

const BASE_URL = 'https://api.twelvedata.com/time_series';
const QUOTE_URL = 'https://api.twelvedata.com/quote';
const TIMEOUT_MS = 15_000;
/** Twelve Data returns at most this many candles per request. */
export const TWELVE_DATA_MAX_PER_REQUEST = 5000;

const valueSchema = z.object({
  datetime: z.string(),
  open: z.string(),
  high: z.string(),
  low: z.string(),
  close: z.string(),
  volume: z.string().optional(),
});
const responseSchema = z.object({
  status: z.string().optional(),
  code: z.number().optional(),
  message: z.string().optional(),
  values: z.array(valueSchema).optional(),
});

const quoteSchema = z.object({
  status: z.string().optional(),
  code: z.number().optional(),
  message: z.string().optional(),
  close: z.string().optional(),
  previous_close: z.string().optional(),
  last_quote_at: z.number().optional(),
  timestamp: z.number().optional(),
});

/** Twelve Data reports a candle's time as text, "2026-12-23 14:15:00" or "2026-12-23" for daily and weekly. It is UTC. */
export function parseTwelveDataTime(text: string): number {
  const iso = text.length > 10 ? `${text.replace(' ', 'T')}Z` : `${text}T00:00:00Z`;
  return Math.floor(Date.parse(iso) / 1000);
}

/** An API key and the slot (1, 2, 3) it was set in. The slot, never the key, is what counters and logs use. */
export interface KeySlot {
  slot: number;
  key: string;
}

/** Gold (and other metals and forex) candles from Twelve Data, using whichever of its keys the caller picks. */
export class TwelveDataProvider implements MarketDataProvider {
  readonly id = 'twelvedata' as const;
  readonly keySlots: readonly number[];
  private readonly keys: ReadonlyMap<number, string>;

  constructor(
    keys: string | readonly KeySlot[],
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    const list = typeof keys === 'string' ? [{ slot: 1, key: keys }] : keys;
    this.keys = new Map(list.map((entry) => [entry.slot, entry.key]));
    this.keySlots = list.map((entry) => entry.slot);
  }

  /** The latest price and the previous close of one instrument (costs one credit). */
  async fetchQuotes(providerSymbols: string[], slot: number = this.keySlots[0]!): Promise<Record<string, ProviderQuote>> {
    const apiKey = this.keys.get(slot);
    if (apiKey === undefined) throw new ProviderError(this.id, `No Twelve Data key in slot ${slot}`);
    const quotes: Record<string, ProviderQuote> = {};
    for (const providerSymbol of providerSymbols) {
      let response: Response;
      try {
        response = await this.fetchImpl(`${QUOTE_URL}?${new URLSearchParams({ symbol: providerSymbol, timezone: 'UTC' })}`, {
          headers: { Authorization: `apikey ${apiKey}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw new ProviderUnavailableError(this.id, 'Twelve Data did not answer');
      }
      if (response.status >= 500) throw new ProviderUnavailableError(this.id, `Twelve Data answered ${response.status}`);
      const parsed = quoteSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new ProviderError(this.id, 'Twelve Data sent an unexpected reply');
      if (parsed.data.status === 'error') {
        if (parsed.data.code === 429) {
          const resets = /\bday\b|daily/i.test(parsed.data.message ?? '') ? 'day' : 'minute';
          throw new ProviderLimitError(this.id, `Twelve Data rate limit reached (key slot ${slot}, ${resets})`, resets);
        }
        throw new ProviderError(this.id, `Twelve Data refused the request (code ${parsed.data.code ?? 'unknown'})`);
      }
      const last = Number(parsed.data.close);
      const previousClose = Number(parsed.data.previous_close);
      if (!(last > 0) || !(previousClose > 0)) continue;
      const seconds = parsed.data.last_quote_at ?? parsed.data.timestamp;
      quotes[providerSymbol] = { last, previousClose, at: seconds ? seconds * 1000 : Date.now() };
    }
    return quotes;
  }

  async fetchCandles(query: CandleQuery, slot: number = this.keySlots[0]!): Promise<Candle[]> {
    const apiKey = this.keys.get(slot);
    if (apiKey === undefined) throw new ProviderError(this.id, `No Twelve Data key in slot ${slot}`);
    const params = new URLSearchParams({
      symbol: query.providerSymbol,
      interval: INTERVALS[query.timeframe],
      outputsize: String(Math.min(query.limit, TWELVE_DATA_MAX_PER_REQUEST)),
      timezone: 'UTC',
      order: 'desc', // newest first, so `outputsize` keeps the most recent candles
    });
    if (query.before !== undefined) {
      // end_date is inclusive, so ask for everything up to one second before the oldest candle already held.
      params.set('end_date', new Date((query.before - 1) * 1000).toISOString().slice(0, 19).replace('T', ' '));
    }

    let response: Response;
    try {
      response = await this.fetchImpl(`${BASE_URL}?${params}`, {
        headers: { Authorization: `apikey ${apiKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ProviderUnavailableError(this.id, 'Twelve Data did not answer');
    }

    if (response.status >= 500) throw new ProviderUnavailableError(this.id, `Twelve Data answered ${response.status}`);
    const parsed = responseSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new ProviderError(this.id, 'Twelve Data sent an unexpected reply');

    // Twelve Data reports problems in the body, often with a 200 status.
    if (parsed.data.status === 'error') {
      if (parsed.data.code === 429) {
        // The message says which limit it was ("...for the day" or "...for the current minute").
        const resets = /\bday\b|daily/i.test(parsed.data.message ?? '') ? 'day' : 'minute';
        throw new ProviderLimitError(this.id, `Twelve Data rate limit reached (key slot ${slot}, ${resets})`, resets);
      }
      if (parsed.data.code === 404 || /no data/i.test(parsed.data.message ?? '')) return []; // nothing before that time
      throw new ProviderError(this.id, `Twelve Data refused the request (code ${parsed.data.code ?? 'unknown'})`);
    }
    if (!response.ok) throw new ProviderError(this.id, `Twelve Data answered ${response.status}`);

    return (parsed.data.values ?? [])
      .map((value): Candle => ({
        time: parseTwelveDataTime(value.datetime),
        open: Number(value.open),
        high: Number(value.high),
        low: Number(value.low),
        close: Number(value.close),
        ...(value.volume !== undefined && Number(value.volume) > 0 && { volume: Number(value.volume) }),
      }))
      .filter((candle) => [candle.open, candle.high, candle.low, candle.close, candle.time].every(Number.isFinite))
      .reverse(); // oldest first
  }
}
