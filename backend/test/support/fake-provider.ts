import { ProviderLimitError, TIMEFRAME_SECONDS, type Candle, type CandleQuery, type MarketDataProvider, type ProviderId, type ProviderQuote } from '../../src/market-data/market-data.types.js';

/** A provider that answers from memory and records how often it was asked, for tests. */
export class FakeProvider implements MarketDataProvider {
  calls: CandleQuery[] = [];
  failWith?: Error;
  delayMs = 0;
  cost = 1;
  /** 1 = the newest candle is the previous period's: the new one has not been published yet. */
  lag = 0;

  /** What it says when asked for quotes, by the provider's name for the instrument. A name not in here gets no answer. */
  quotes: Record<string, ProviderQuote> = {};
  /** The instruments asked for, one entry per request. */
  quoteCalls: string[][] = [];

  async fetchQuotes(providerSymbols: string[], slot?: number): Promise<Record<string, ProviderQuote>> {
    this.quoteCalls.push(providerSymbols);
    this.slotsUsed.push(slot);
    const limit = slot === undefined ? undefined : this.outOfCalls.get(slot);
    if (limit) throw new ProviderLimitError(this.id, `key ${slot} is out of calls`, limit);
    if (this.failWith) throw this.failWith;
    return Object.fromEntries(providerSymbols.flatMap((name) => (this.quotes[name] ? [[name, this.quotes[name]!]] : [])));
  }

  /** Which key slot each call used. */
  slotsUsed: Array<number | undefined> = [];
  /** Slots that answer "out of calls" (for the minute or for the day), as a provider does when a key is used up. */
  outOfCalls = new Map<number, 'minute' | 'day'>();

  constructor(
    readonly id: ProviderId,
    readonly keySlots?: readonly number[],
  ) {}

  estimateCost() {
    return this.cost;
  }

  async fetchCandles(query: CandleQuery, slot?: number): Promise<Candle[]> {
    this.calls.push(query);
    this.slotsUsed.push(slot);
    const limit = slot === undefined ? undefined : this.outOfCalls.get(slot);
    if (limit) throw new ProviderLimitError(this.id, `key ${slot} is out of calls`, limit);
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.failWith) throw this.failWith;

    // Candles line up with the timeframe, ending at the current period (or earlier, when lagging or paging back).
    const step = TIMEFRAME_SECONDS[query.timeframe];
    const current = Math.floor(Date.now() / 1000 / step) * step;
    const end = query.before === undefined ? current - this.lag * step : Math.floor((query.before - 1) / step) * step;
    return Array.from({ length: query.limit }, (_, i) => {
      const time = end - (query.limit - 1 - i) * step;
      const base = 100 + (time % 1000) / 10;
      return { time, open: base, high: base + 2, low: base - 2, close: base + 1 };
    });
  }
}
