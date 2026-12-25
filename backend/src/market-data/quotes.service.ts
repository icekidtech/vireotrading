import { Inject, Injectable, Logger } from '@nestjs/common';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import { LiveFeedService } from './live/live-feed.service.js';
import { MarketDataService } from './market-data.service.js';
import { marketSession } from './market-hours.js';
import type { ProviderQuote } from './market-data.types.js';
import { findSymbol } from './symbols.js';

/** One market's line on the watchlist. Fields are null while nothing is known yet. */
export interface Quote {
  symbol: string;
  last: number | null;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  /** A price arrived from the live feed in the last few seconds. */
  live: boolean;
  /** Milliseconds since 1970: when `last` was struck. */
  at: number | null;
  /** The market is trading now. */
  open: boolean;
}

interface Stored extends ProviderQuote {
  fetchedAt: number;
}

const KEEP_SECONDS = 7 * 24 * 3600;
/** A price from the live feed this recent counts as live. */
const LIVE_WITHIN_MS = 20_000;
/** How old a copy may get before the provider is asked again. */
const CRYPTO_REFRESH_MS = 5 * 60_000;
/** Markets with a live price only need their previous close now and then; the others have only this to go on. */
const STREAMED_REFRESH_MS = 6 * 3600_000;
const DELAYED_REFRESH_MS = 15 * 60_000;
/** A market that was just asked about and gave nothing is left alone for this long. */
const MISS_SECONDS = 60;
/** A copy fetched this long after a market closed has its final price. */
const CLOSE_SETTLE_MS = 2 * 60_000;

/**
 * Watchlist prices. The last price comes from the live feed when there is one (no provider call at all), otherwise from
 * the provider's own latest quote; the change is measured from the previous day's close. The provider is asked only
 * while someone is looking, only for what is out of date, and never for a market that closed after its last copy.
 */
@Injectable()
export class QuotesService {
  private readonly logger = new Logger(QuotesService.name);
  private inFlight: Promise<void> | null = null;

  constructor(
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    private readonly marketData: MarketDataService,
    private readonly live: LiveFeedService,
  ) {}

  async getQuotes(ids: string[]): Promise<Quote[]> {
    const symbols = [...new Set(ids)].flatMap((id) => {
      const symbol = findSymbol(id);
      return symbol ? [symbol] : [];
    });
    const now = Date.now();
    const stored = new Map<string, Stored | null>();
    for (const symbol of symbols) stored.set(symbol.id, await this.read(symbol.id));

    const due: string[] = [];
    for (const symbol of symbols) {
      if (!(await this.isDue(symbol.id, stored.get(symbol.id) ?? null, now))) continue;
      due.push(symbol.id);
    }
    if (due.length > 0) {
      await this.refresh(due);
      for (const id of due) stored.set(id, await this.read(id));
    }

    return symbols.map((symbol) => {
      const base = stored.get(symbol.id) ?? null;
      const tick = this.live.latest(symbol.id);
      const useTick = tick !== undefined && (base === null || tick.time >= base.at);
      const last = useTick ? tick.price : (base?.last ?? null);
      const previousClose = base?.previousClose ?? null;
      const change = last !== null && previousClose !== null ? last - previousClose : null;
      return {
        symbol: symbol.id,
        last,
        previousClose,
        change,
        changePercent: change !== null && previousClose ? (change / previousClose) * 100 : null,
        live: tick !== undefined && now - tick.receivedAt < LIVE_WITHIN_MS,
        at: useTick ? tick.time : (base?.at ?? null),
        open: marketSession(symbol, now).open,
      };
    });
  }

  private async isDue(id: string, stored: Stored | null, now: number): Promise<boolean> {
    if ((await this.cache.get(`md:quote-miss:${id}`)) !== null) return false;
    if (!stored) return true;
    const symbol = findSymbol(id)!;
    const session = marketSession(symbol, now);
    // Closed since before the last copy was taken: nothing can have changed.
    if (!session.open && session.closedAt !== undefined && stored.fetchedAt >= session.closedAt + CLOSE_SETTLE_MS) return false;
    const tick = this.live.latest(id);
    const streamed = tick !== undefined && now - tick.receivedAt < 120_000;
    const interval = symbol.provider === 'alpaca' ? CRYPTO_REFRESH_MS : streamed ? STREAMED_REFRESH_MS : DELAYED_REFRESH_MS;
    return now - stored.fetchedAt >= interval;
  }

  /** Asks the providers for what is out of date. If another request is already doing so, waits for it instead. */
  private async refresh(ids: string[]): Promise<void> {
    if (this.inFlight) {
      await this.inFlight;
      return;
    }
    this.inFlight = (async () => {
      try {
        const quotes = await this.marketData.fetchQuotes(ids);
        const fetchedAt = Date.now();
        for (const id of ids) {
          const quote = quotes[id];
          if (quote) await this.cache.set(`md:quote:${id}`, JSON.stringify({ ...quote, fetchedAt } satisfies Stored), KEEP_SECONDS);
          else await this.cache.set(`md:quote-miss:${id}`, '1', MISS_SECONDS);
        }
      } catch (error) {
        this.logger.warn(`Quotes could not be refreshed: ${error instanceof Error ? error.message : 'unknown error'}`);
      }
    })().finally(() => {
      this.inFlight = null;
    });
    await this.inFlight;
  }

  private async read(id: string): Promise<Stored | null> {
    const raw = await this.cache.get(`md:quote:${id}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Stored;
      return Number.isFinite(parsed.last) && Number.isFinite(parsed.previousClose) ? parsed : null;
    } catch {
      return null; // a damaged copy is just missing
    }
  }
}
