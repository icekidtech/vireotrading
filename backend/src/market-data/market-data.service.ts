import { Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import {
  ProviderLimitError,
  ProviderUnavailableError,
  TIMEFRAME_SECONDS,
  type Candle,
  type MarketDataProvider,
  type ProviderId,
  type ProviderQuote,
  type Timeframe,
} from './market-data.types.js';
import { marketSession, type MarketSession } from './market-hours.js';
import { ProviderBudget } from './provider-budget.js';
import { findSymbol, SYMBOLS } from './symbols.js';

export const MARKET_PROVIDERS = Symbol('MARKET_PROVIDERS');

/** The most calls we make to each provider per minute with ONE key, kept under their plans' limits. Raise when the plan is upgraded. Providers count each request they receive, so a load that needs several pages costs several. */
export const PROVIDER_CALLS_PER_MINUTE: Record<ProviderId, number> = { twelvedata: 8, alpaca: 150 };
/** Twelve Data's free plan allows 800 calls a day per key; a few are kept back for safety. Alpaca has no daily cap. */
export const PROVIDER_CALLS_PER_DAY: Partial<Record<ProviderId, number>> = { twelvedata: 780 };

export const MAX_CANDLES = 1000;
export const DEFAULT_CANDLES = 500;

/** How long a stored copy is kept for use when the provider cannot be reached. */
const STALE_KEEP_SECONDS = 7 * 24 * 60 * 60;
/** How long after a candle opens we keep checking for it, and how often, when the previous one was trading. */
const NEW_CANDLE_WAIT_SECONDS = 20;
const NEW_CANDLE_RECHECK_SECONDS = 5;
/** History older than the newest candle never changes, so it stays fresh for a day. */
const HISTORY_FRESH_SECONDS = 24 * 60 * 60;
/** A copy fetched this long after a market closed has the last candles in it (the provider settles them a moment late). */
const CLOSE_SETTLE_MS = 2 * 60_000;

export interface CandleResult {
  symbol: string;
  timeframe: Timeframe;
  candles: Candle[];
  /** True when the provider could not be reached and this is the last copy we have. */
  stale: boolean;
  /** When this copy was fetched from the provider, in seconds since 1970. */
  fetchedAt: number;
  /** Whether the market is trading now, and if not, until when. Worked out from the clock: it costs no provider call. */
  market: MarketSession;
}

interface Stored {
  fetchedAt: number;
  candles: Candle[];
}

@Injectable()
export class MarketDataService {
  private readonly logger = new Logger(MarketDataService.name);
  private readonly inFlight = new Map<string, Promise<Stored>>();

  /** Shares each provider's calls per minute fairly between the markets in use (see ProviderBudget). */
  private readonly budget: ProviderBudget;

  constructor(
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    @Inject(MARKET_PROVIDERS) private readonly providers: MarketDataProvider[],
  ) {
    this.budget = new ProviderBudget(cache, PROVIDER_CALLS_PER_MINUTE, (provider) => SYMBOLS.filter((symbol) => symbol.provider === provider).map((symbol) => symbol.id), PROVIDER_CALLS_PER_DAY, (provider) => this.providers.find((candidate) => candidate.id === provider)?.keySlots ?? [1]);
  }

  async getCandles(symbolId: string, timeframe: Timeframe, limit: number, before?: number): Promise<CandleResult> {
    const symbol = findSymbol(symbolId);
    if (!symbol) throw new NotFoundException('Unknown symbol');

    // Someone is looking at this market: it counts when the provider's calls are shared out, even if the cache answers.
    await this.budget.noteInUse(symbol.provider, symbol.id);

    const key = `md:v1:${symbol.id}:${timeframe}:${limit}:${before ?? 'latest'}`;
    const freshFor = before === undefined ? this.latestFreshSeconds(timeframe) : HISTORY_FRESH_SECONDS;
    const stored = await this.read(key);
    const now = Math.floor(Date.now() / 1000);
    const market = marketSession(symbol, now * 1000);

    // A closed market has nothing new to fetch: a copy taken since it closed is as fresh as it will get until it opens.
    if (stored && !market.open && before === undefined && market.closedAt !== undefined && stored.fetchedAt * 1000 >= market.closedAt + CLOSE_SETTLE_MS) {
      return this.result(symbol.id, timeframe, stored, false, market);
    }
    if (stored && this.isFresh(stored, timeframe, before === undefined, freshFor, now)) return this.result(symbol.id, timeframe, stored, false, market);

    try {
      const fresh = await this.refresh(key, () => this.fetchFromProvider(symbol.provider, symbol.id, symbol.providerSymbol, timeframe, limit, before));
      return this.result(symbol.id, timeframe, fresh, false, market);
    } catch (error) {
      // A copy we already have, even an old one, beats an error page when the provider has a hiccup.
      if (stored) {
        this.logger.warn(`Serving a saved copy of ${symbol.id} ${timeframe}: ${error instanceof Error ? error.message : 'provider error'}`);
        return this.result(symbol.id, timeframe, stored, true, market);
      }
      this.logger.warn(`Could not get ${symbol.id} ${timeframe}: ${error instanceof Error ? error.message : 'provider error'}`);
      throw new ServiceUnavailableException('Market data is not available right now. Please try again shortly.');
    }
  }

  /**
   * Whether a saved copy can be served. A copy is too old once its age passes `freshFor`, and also as soon as
   * a new candle period has begun since it was fetched: the chart must show each new candle when it opens, not
   * up to `freshFor` seconds later. Right after a period begins, if the market was trading in the previous one
   * but the new candle is not here yet, the copy is only trusted for a few seconds, so it is picked up quickly.
   */
  private isFresh(stored: Stored, timeframe: Timeframe, isLatest: boolean, freshFor: number, now: number): boolean {
    const age = now - stored.fetchedAt;
    if (age >= freshFor) return false;
    if (!isLatest || timeframe === '1w') return true; // history never changes; weekly periods do not line up with the epoch

    const period = TIMEFRAME_SECONDS[timeframe];
    if (Math.floor(stored.fetchedAt / period) !== Math.floor(now / period)) return false; // a new candle has opened since

    const periodStart = Math.floor(now / period) * period;
    const newest = stored.candles.at(-1)?.time;
    const newCandleDue = newest === periodStart - period && now - periodStart < NEW_CANDLE_WAIT_SECONDS;
    return newCandleDue ? age < NEW_CANDLE_RECHECK_SECONDS : true;
  }

  /** The newest candle changes constantly, so it is kept only briefly: a quarter of a candle, between 5 and 30 seconds. */
  private latestFreshSeconds(timeframe: Timeframe): number {
    return Math.min(30, Math.max(5, Math.floor(TIMEFRAME_SECONDS[timeframe] / 4)));
  }

  /** Many requests for the same data at once make one call to the provider. */
  private refresh(key: string, load: () => Promise<Candle[]>): Promise<Stored> {
    const existing = this.inFlight.get(key);
    if (existing) return existing;

    const promise = (async () => {
      const candles = await load();
      const stored: Stored = { fetchedAt: Math.floor(Date.now() / 1000), candles };
      await this.cache.set(key, JSON.stringify(stored), STALE_KEEP_SECONDS);
      return stored;
    })().finally(() => this.inFlight.delete(key));

    this.inFlight.set(key, promise);
    return promise;
  }

  /**
   * The latest price and the previous close of these markets, asked of their providers within the same call budgets as
   * candles. Alpaca answers for all its coins in one request; Twelve Data charges a credit for each market, so each is
   * taken from that market's own share of the minute. Markets that could not be asked or did not answer are left out.
   */
  async fetchQuotes(symbolIds: string[]): Promise<Record<string, ProviderQuote>> {
    const result: Record<string, ProviderQuote> = {};
    const byProvider = new Map<ProviderId, NonNullable<ReturnType<typeof findSymbol>>[]>();
    for (const id of symbolIds) {
      const symbol = findSymbol(id);
      if (symbol) byProvider.set(symbol.provider, [...(byProvider.get(symbol.provider) ?? []), symbol]);
    }

    for (const [providerId, symbols] of byProvider) {
      const provider = this.providers.find((candidate) => candidate.id === providerId);
      if (!provider?.fetchQuotes) continue;
      try {
        if (providerId === 'twelvedata') {
          for (const symbol of symbols) {
            const quotes = await this.quoteWithKeys(provider, providerId, symbol.id, [symbol.providerSymbol]);
            const quote = quotes?.[symbol.providerSymbol];
            if (quote) result[symbol.id] = quote;
          }
        } else {
          const quotes = await this.quoteWithKeys(provider, providerId, 'QUOTES', symbols.map((symbol) => symbol.providerSymbol));
          for (const symbol of symbols) {
            const quote = quotes?.[symbol.providerSymbol];
            if (quote) result[symbol.id] = quote;
          }
        }
      } catch (error) {
        this.logger.warn(`Quotes from ${providerId} failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      }
    }
    return result;
  }

  /** One quote request within the budget, moving to another key if one says it is used up. Null when the budget does not allow it. */
  private async quoteWithKeys(provider: MarketDataProvider, providerId: ProviderId, market: string, providerSymbols: string[]): Promise<Record<string, ProviderQuote> | null> {
    const keys = provider.keySlots?.length ?? 1;
    for (let attempt = 1; ; attempt++) {
      const slot = await this.budget.takeSlot(providerId, market, 1);
      if (slot === null) return null;
      try {
        return await provider.fetchQuotes!(providerSymbols, slot);
      } catch (error) {
        if (!(error instanceof ProviderLimitError)) throw error;
        await this.budget.markSlotOff(providerId, slot, error.resets);
        this.logger.warn(`${providerId} key ${slot} has reached its limit for the ${error.resets}${attempt < keys ? '; trying another key' : ''}`);
        if (attempt >= keys) return null;
      }
    }
  }

  private async fetchFromProvider(providerId: ProviderId, market: string, providerSymbol: string, timeframe: Timeframe, limit: number, before?: number): Promise<Candle[]> {
    const provider = this.providers.find((candidate) => candidate.id === providerId);
    if (!provider) throw new ProviderUnavailableError(providerId, `${providerId} is not configured`);

    // Stay inside the provider's plan, and leave each market its fair share: past that, do not call at all.
    const query = { providerSymbol, timeframe, limit, before };
    const cost = Math.min(provider.estimateCost?.(query) ?? 1, PROVIDER_CALLS_PER_MINUTE[providerId]);
    // With several keys, a key that says it is out of calls is set aside and the next one is tried.
    const keys = provider.keySlots?.length ?? 1;
    for (let attempt = 1; ; attempt++) {
      const slot = await this.budget.takeSlot(providerId, market, cost);
      if (slot === null) throw new ProviderUnavailableError(providerId, `${providerId} call budget is used (${market} has had its share)`);
      try {
        return normalise(await provider.fetchCandles(query, slot), limit);
      } catch (error) {
        if (!(error instanceof ProviderLimitError)) throw error;
        await this.budget.markSlotOff(providerId, slot, error.resets);
        this.logger.warn(`${providerId} key ${slot} has reached its limit for the ${error.resets}${attempt < keys ? '; trying another key' : ''}`);
        if (attempt >= keys) throw error;
      }
    }
  }

  private async read(key: string): Promise<Stored | null> {
    const raw = await this.cache.get(key);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Stored;
      return Array.isArray(parsed.candles) && typeof parsed.fetchedAt === 'number' ? parsed : null;
    } catch {
      return null; // a damaged entry is just a miss
    }
  }

  private result(symbol: string, timeframe: Timeframe, stored: Stored, stale: boolean, market: MarketSession): CandleResult {
    return { symbol, timeframe, candles: stored.candles, stale, fetchedAt: stored.fetchedAt, market };
  }
}

/** Oldest first, one candle per time, and never more than asked for. */
export function normalise(candles: Candle[], limit: number): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const candle of candles) byTime.set(candle.time, candle);
  return [...byTime.values()].sort((a, b) => a.time - b.time).slice(-limit);
}
