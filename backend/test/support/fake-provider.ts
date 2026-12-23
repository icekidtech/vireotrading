import { TIMEFRAME_SECONDS, type Candle, type CandleQuery, type MarketDataProvider, type ProviderId } from '../../src/market-data/market-data.types.js';

/** A provider that answers from memory and records how often it was asked, for tests. */
export class FakeProvider implements MarketDataProvider {
  calls: CandleQuery[] = [];
  failWith?: Error;
  delayMs = 0;
  cost = 1;
  /** 1 = the newest candle is the previous period's: the new one has not been published yet. */
  lag = 0;

  constructor(readonly id: ProviderId) {}

  estimateCost() {
    return this.cost;
  }

  async fetchCandles(query: CandleQuery): Promise<Candle[]> {
    this.calls.push(query);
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
