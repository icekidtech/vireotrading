import type { Candle, CandleQuery, MarketDataProvider, ProviderId } from '../../src/market-data/market-data.types.js';

/** A provider that answers from memory and records how often it was asked, for tests. */
export class FakeProvider implements MarketDataProvider {
  calls: CandleQuery[] = [];
  failWith?: Error;
  delayMs = 0;
  cost = 1;

  constructor(readonly id: ProviderId) {}

  estimateCost() {
    return this.cost;
  }

  async fetchCandles(query: CandleQuery): Promise<Candle[]> {
    this.calls.push(query);
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.failWith) throw this.failWith;

    // Candles every `step` seconds, ending just before `before` (or at a fixed "now").
    const step = 900;
    const end = (query.before ?? 1_800_000_000) - step;
    return Array.from({ length: query.limit }, (_, i) => {
      const time = end - (query.limit - 1 - i) * step;
      const base = 100 + (time % 1000) / 10;
      return { time, open: base, high: base + 2, low: base - 2, close: base + 1 };
    });
  }
}
