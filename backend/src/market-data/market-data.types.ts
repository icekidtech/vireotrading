/** One candle. `time` is when it opened, in seconds since 1970, UTC, as the provider reports it. */
export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Not every market reports volume (spot gold does not), so it is optional. */
  volume?: number;
}

export const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

/** Seconds in one candle of each timeframe. Used to size cache lifetimes. */
export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14_400,
  '1d': 86_400,
  '1w': 604_800,
};

export interface CandleQuery {
  /** The provider's own name for the instrument, for example `BTC/USD`. */
  providerSymbol: string;
  timeframe: Timeframe;
  /** How many candles at most. */
  limit: number;
  /** Only candles that opened before this time (seconds, UTC): how older history is paged in. */
  before?: number;
}

/** A source of candles. Each provider turns the same question into its own API call and back. */
export interface MarketDataProvider {
  readonly id: ProviderId;
  /** The numbers of the API keys this provider holds (1, 2, 3), when it has more than one to share the load. Default: one. */
  readonly keySlots?: readonly number[];
  /** Latest price and previous day's close for these instruments (the provider's names), where it can say. Missing ones are left out. */
  fetchQuotes?(providerSymbols: string[], slot?: number): Promise<Record<string, ProviderQuote>>;
  /** Candles in ascending time order, as the provider reports them. `slot` says which of its keys to use. */
  fetchCandles(query: CandleQuery, slot?: number): Promise<Candle[]>;
  /** How many of the provider's requests (against its rate limit) this query is expected to use. Default 1. */
  estimateCost?(query: CandleQuery): number;
}

export type ProviderId = 'alpaca' | 'twelvedata';

/** A provider's latest price for an instrument, and where the day started: what the watchlist's change is measured from. */
export interface ProviderQuote {
  last: number;
  previousClose: number;
  /** Milliseconds since 1970: when the price was struck. */
  at: number;
}

/** The provider answered, but not with candles we can use (bad key, unknown symbol, bad reply). */
export class ProviderError extends Error {
  constructor(
    readonly provider: ProviderId,
    message: string,
  ) {
    super(message);
  }
}

/** The provider is asking us to slow down, or is not reachable right now. Worth retrying later. */
export class ProviderUnavailableError extends ProviderError {}

/** One API key has used up its calls, for the minute or for the day. Another key may still have some. */
export class ProviderLimitError extends ProviderUnavailableError {
  constructor(
    provider: ProviderId,
    message: string,
    readonly resets: 'minute' | 'day',
  ) {
    super(provider, message);
  }
}
