import { z } from 'zod';
import {
  TIMEFRAME_SECONDS,
  ProviderError,
  ProviderUnavailableError,
  type Candle,
  type ProviderQuote,
  type CandleQuery,
  type MarketDataProvider,
  type Timeframe,
} from '../market-data.types.js';

const INTERVALS: Record<Timeframe, string> = {
  '1m': '1Min',
  '5m': '5Min',
  '15m': '15Min',
  '30m': '30Min',
  '1h': '1Hour',
  '4h': '4Hour',
  '1d': '1Day',
  '1w': '1Week',
};

const BASE_URL = 'https://data.alpaca.markets/v1beta3/crypto/us/bars';
const SNAPSHOTS_URL = 'https://data.alpaca.markets/v1beta3/crypto/us/snapshots';
const TIMEOUT_MS = 8_000;

const barSchema = z.object({ t: z.string(), o: z.number(), h: z.number(), l: z.number(), c: z.number(), v: z.number().optional() });
const responseSchema = z.object({ bars: z.record(z.string(), z.array(barSchema)).nullish(), next_page_token: z.string().nullish() });

const snapshotsSchema = z.object({
  snapshots: z.record(
    z.string(),
    z.object({
      latestTrade: z.object({ p: z.number(), t: z.string() }).nullish(),
      dailyBar: z.object({ c: z.number() }).nullish(),
      prevDailyBar: z.object({ c: z.number() }).nullish(),
    }),
  ),
});

/** Alpaca often sends fewer bars than asked and a token for the rest, so we keep going, up to this many requests. */
const MAX_PAGES = 20;

/** For intraday candles Alpaca sends about 7 days per request, whatever the range asked for (measured: 4h gives 43, 30m gives 334). */
const DAYS_PER_PAGE = 6.5;

export interface AlpacaCredentials {
  keyId: string;
  secretKey: string;
}

/** Crypto candles from Alpaca's market data API. */
export class AlpacaProvider implements MarketDataProvider {
  readonly id = 'alpaca' as const;

  constructor(
    private readonly credentials: AlpacaCredentials,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  /** A 500-candle 4h load takes about 12 requests; daily and weekly fit in one. */
  estimateCost(query: CandleQuery): number {
    if (TIMEFRAME_SECONDS[query.timeframe] >= TIMEFRAME_SECONDS['1d']) return 1;
    return Math.min(Math.max(Math.ceil((query.limit * TIMEFRAME_SECONDS[query.timeframe]) / (DAYS_PER_PAGE * 86_400)), 1), MAX_PAGES);
  }

  /** Latest trade and yesterday's close for many coins in one request. */
  async fetchQuotes(providerSymbols: string[]): Promise<Record<string, ProviderQuote>> {
    if (providerSymbols.length === 0) return {};
    let response: Response;
    try {
      response = await this.fetchImpl(`${SNAPSHOTS_URL}?${new URLSearchParams({ symbols: providerSymbols.join(',') })}`, {
        headers: { 'APCA-API-KEY-ID': this.credentials.keyId, 'APCA-API-SECRET-KEY': this.credentials.secretKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ProviderUnavailableError(this.id, 'Alpaca did not answer');
    }
    if (response.status === 429 || response.status >= 500) throw new ProviderUnavailableError(this.id, `Alpaca answered ${response.status}`);
    if (!response.ok) throw new ProviderError(this.id, `Alpaca answered ${response.status}`);
    const parsed = snapshotsSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new ProviderError(this.id, 'Alpaca sent an unexpected reply');

    const quotes: Record<string, ProviderQuote> = {};
    for (const [symbol, snapshot] of Object.entries(parsed.data.snapshots)) {
      const last = snapshot.latestTrade?.p ?? snapshot.dailyBar?.c;
      const previousClose = snapshot.prevDailyBar?.c;
      if (last === undefined || previousClose === undefined || !(last > 0) || !(previousClose > 0)) continue;
      const at = snapshot.latestTrade ? Date.parse(snapshot.latestTrade.t) : Date.now();
      quotes[symbol] = { last, previousClose, at: Number.isFinite(at) ? at : Date.now() };
    }
    return quotes;
  }

  async fetchCandles(query: CandleQuery): Promise<Candle[]> {
    const bars: z.infer<typeof barSchema>[] = [];
    let pageToken: string | null | undefined;

    for (let page = 0; page < MAX_PAGES && bars.length < query.limit; page++) {
      const result = await this.fetchPage(query, query.limit - bars.length, pageToken);
      bars.push(...result.bars);
      pageToken = result.nextPageToken;
      if (!pageToken) break;
    }

    return bars
      .slice(0, query.limit) // newest first, so this keeps the newest
      .map((bar): Candle => ({ time: Math.floor(Date.parse(bar.t) / 1000), open: bar.o, high: bar.h, low: bar.l, close: bar.c, ...(bar.v !== undefined && { volume: bar.v }) }))
      .reverse(); // oldest first
  }

  private async fetchPage(query: CandleQuery, limit: number, pageToken?: string | null) {
    const params = new URLSearchParams({
      symbols: query.providerSymbol,
      timeframe: INTERVALS[query.timeframe],
      limit: String(limit),
      sort: 'desc', // newest first, so `limit` keeps the most recent candles
      start: '2015-01-01T00:00:00Z',
    });
    if (query.before !== undefined) params.set('end', new Date((query.before - 1) * 1000).toISOString());
    if (pageToken) params.set('page_token', pageToken);

    let response: Response;
    try {
      response = await this.fetchImpl(`${BASE_URL}?${params}`, {
        headers: { 'APCA-API-KEY-ID': this.credentials.keyId, 'APCA-API-SECRET-KEY': this.credentials.secretKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ProviderUnavailableError(this.id, 'Alpaca did not answer');
    }

    if (response.status === 429 || response.status >= 500) throw new ProviderUnavailableError(this.id, `Alpaca answered ${response.status}`);
    if (!response.ok) throw new ProviderError(this.id, `Alpaca answered ${response.status}`);

    const parsed = responseSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new ProviderError(this.id, 'Alpaca sent an unexpected reply');

    return { bars: parsed.data.bars?.[query.providerSymbol] ?? [], nextPageToken: parsed.data.next_page_token };
  }
}
