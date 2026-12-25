import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryCacheStore } from '../../test/support/in-memory-cache.js';
import { FakeProvider } from '../../test/support/fake-provider.js';
import { MarketDataService, normalise, PROVIDER_CALLS_PER_MINUTE } from './market-data.service.js';
import { ProviderUnavailableError } from './market-data.types.js';

function setup() {
  const cache = new InMemoryCacheStore();
  const alpaca = new FakeProvider('alpaca');
  const twelve = new FakeProvider('twelvedata');
  const service = new MarketDataService(cache, [alpaca, twelve]);
  return { cache, alpaca, twelve, service };
}

describe('MarketDataService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('asks the right provider for the right instrument', async () => {
    const { service, alpaca, twelve } = setup();
    await service.getCandles('BTCUSD', '15m', 3);
    await service.getCandles('XAUUSD', '1d', 3);
    expect(alpaca.calls[0]).toMatchObject({ providerSymbol: 'BTC/USD', timeframe: '15m', limit: 3 });
    expect(twelve.calls[0]).toMatchObject({ providerSymbol: 'XAU/USD', timeframe: '1d', limit: 3 });
  });

  it('returns candles oldest first', async () => {
    const { service } = setup();
    const { candles, stale } = await service.getCandles('BTCUSD', '15m', 5);
    const times = candles.map((c) => c.time);
    expect(times).toEqual(times.toSorted((a, b) => a - b));
    expect(stale).toBe(false);
  });

  it('answers a repeat request from the cache, without calling the provider again', async () => {
    const { service, alpaca } = setup();
    await service.getCandles('BTCUSD', '15m', 5);
    await service.getCandles('BTCUSD', '15m', 5);
    expect(alpaca.calls).toHaveLength(1);
  });

  it('fetches again once the newest candle could have changed', async () => {
    const { service, alpaca } = setup();
    await service.getCandles('BTCUSD', '15m', 5);
    vi.advanceTimersByTime(31_000); // 15m candles are kept 30 s
    await service.getCandles('BTCUSD', '15m', 5);
    expect(alpaca.calls).toHaveLength(2);
  });

  it('fetches again as soon as a new candle period begins, even if the saved copy is only seconds old', async () => {
    const { service, alpaca } = setup();
    vi.setSystemTime(new Date('2026-12-23T12:00:50Z'));
    await service.getCandles('BTCUSD', '1m', 3);
    vi.advanceTimersByTime(5_000); // 12:00:55, same minute: saved copy is used
    await service.getCandles('BTCUSD', '1m', 3);
    expect(alpaca.calls).toHaveLength(1);

    vi.advanceTimersByTime(7_000); // 12:01:02: a new minute opened, though the copy is 12 s old (< 15 s)
    const result = await service.getCandles('BTCUSD', '1m', 3);
    expect(alpaca.calls).toHaveLength(2);
    expect(result.candles.at(-1)!.time).toBe(Date.parse('2026-12-23T12:01:00Z') / 1000);
  });

  it('does the same on every timeframe: 15 minutes, 4 hours and a day', async () => {
    const { service, alpaca } = setup();
    vi.setSystemTime(new Date('2026-12-23T11:59:50Z'));
    for (const tf of ['15m', '4h', '1d'] as const) await service.getCandles('BTCUSD', tf, 3);
    expect(alpaca.calls).toHaveLength(3);
    vi.advanceTimersByTime(12_000); // 12:00:02: a new 15m and a new 4h (12:00) have opened; the day has not
    for (const tf of ['15m', '4h', '1d'] as const) await service.getCandles('BTCUSD', tf, 3);
    expect(alpaca.calls.map((c) => c.timeframe)).toEqual(['15m', '4h', '1d', '15m', '4h']);
  });

  it('keeps checking for a due candle for a few seconds, then stops, so a quiet market is not hammered', async () => {
    const { service, alpaca } = setup();
    vi.setSystemTime(new Date('2026-12-23T12:01:03Z'));
    alpaca.lag = 1; // the 12:01 candle is not published yet; the newest is 12:00
    await service.getCandles('BTCUSD', '1m', 3);
    vi.advanceTimersByTime(2_000); // 12:01:05: copy is 2 s old: trusted
    await service.getCandles('BTCUSD', '1m', 3);
    expect(alpaca.calls).toHaveLength(1);

    alpaca.lag = 0; // the new candle is published
    vi.advanceTimersByTime(4_000); // 12:01:09: copy is 6 s old and a candle is due: check again
    const result = await service.getCandles('BTCUSD', '1m', 3);
    expect(alpaca.calls).toHaveLength(2);
    expect(result.candles.at(-1)!.time).toBe(Date.parse('2026-12-23T12:01:00Z') / 1000);

    // Quiet market: after 20 s into the period the missing candle is no longer chased.
    alpaca.lag = 1;
    vi.setSystemTime(new Date('2026-12-23T12:02:25Z'));
    await service.getCandles('BTCUSD', '1m', 3); // fetched at :25, past the 20 s window
    const calls = alpaca.calls.length;
    vi.advanceTimersByTime(6_000);
    await service.getCandles('BTCUSD', '1m', 3);
    expect(alpaca.calls).toHaveLength(calls); // no extra call: normal 15 s freshness applies
  });

  it('keeps older history for a day, since it never changes', async () => {
    const { service, alpaca } = setup();
    await service.getCandles('BTCUSD', '15m', 5, 1_700_000_000);
    vi.advanceTimersByTime(60 * 60 * 1000);
    await service.getCandles('BTCUSD', '15m', 5, 1_700_000_000);
    expect(alpaca.calls).toHaveLength(1);
    expect(alpaca.calls[0]!.before).toBe(1_700_000_000);
  });

  it('keeps each symbol, timeframe, size and page separate', async () => {
    const { service, alpaca } = setup();
    await service.getCandles('BTCUSD', '15m', 5);
    await service.getCandles('BTCUSD', '30m', 5);
    await service.getCandles('BTCUSD', '15m', 6);
    await service.getCandles('BTCUSD', '15m', 5, 1_700_000_000);
    expect(alpaca.calls).toHaveLength(4);
  });

  it('makes one provider call for many simultaneous requests', async () => {
    const { service, alpaca } = setup();
    alpaca.delayMs = 20;
    const pending = Promise.all(Array.from({ length: 10 }, () => service.getCandles('BTCUSD', '15m', 5)));
    await vi.advanceTimersByTimeAsync(50);
    await pending;
    expect(alpaca.calls).toHaveLength(1);
  });

  it('serves the last saved copy, marked stale, when the provider cannot be reached', async () => {
    const { service, alpaca } = setup();
    const first = await service.getCandles('BTCUSD', '15m', 5);
    vi.advanceTimersByTime(60_000);
    alpaca.failWith = new ProviderUnavailableError('alpaca', 'down');
    const second = await service.getCandles('BTCUSD', '15m', 5);
    expect(second.stale).toBe(true);
    expect(second.candles).toEqual(first.candles);
    expect(second.fetchedAt).toBe(first.fetchedAt);
  });

  it('answers 503 when the provider fails and nothing is saved', async () => {
    const { service, alpaca } = setup();
    alpaca.failWith = new ProviderUnavailableError('alpaca', 'down');
    await expect(service.getCandles('BTCUSD', '15m', 5)).rejects.toMatchObject({ status: 503 });
  });

  it('never tells the user what the provider said', async () => {
    const { service, alpaca } = setup();
    alpaca.failWith = new Error('key ABC123 is invalid');
    const error = await service.getCandles('BTCUSD', '15m', 5).catch((e) => e);
    expect(JSON.stringify(error.getResponse())).not.toContain('ABC123');
  });

  it('stops calling a provider once its budget for the minute is used, and serves saved copies', async () => {
    const { service, twelve } = setup();
    const budget = PROVIDER_CALLS_PER_MINUTE.twelvedata;
    for (let i = 0; i < budget; i++) await service.getCandles('XAUUSD', '1d', 10 + i);
    expect(twelve.calls).toHaveLength(budget);

    // One more different request: over budget, nothing saved for it.
    await expect(service.getCandles('XAUUSD', '1d', 400)).rejects.toMatchObject({ status: 503 });
    expect(twelve.calls).toHaveLength(budget);

    // Already-saved data still answers, and a new minute resets the budget.
    expect((await service.getCandles('XAUUSD', '1d', 10)).candles.length).toBe(10);
    vi.advanceTimersByTime(61_000);
    await service.getCandles('XAUUSD', '1d', 400);
    expect(twelve.calls).toHaveLength(budget + 1);
  });

  describe('a closed market', () => {
    it('is not asked about again once a copy taken since it closed is saved: nothing new can have happened', async () => {
      const { service, twelve } = setup();
      vi.setSystemTime(new Date('2026-12-25T22:10:00Z')); // Friday, ten minutes after the currencies closed
      await service.getCandles('EURUSD', '15m', 10);
      expect(twelve.calls).toHaveLength(1);
      vi.setSystemTime(new Date('2026-12-26T09:00:00Z')); // Saturday morning
      const again = await service.getCandles('EURUSD', '15m', 10);
      vi.setSystemTime(new Date('2026-12-27T20:00:00Z')); // Sunday evening, still closed
      await service.getCandles('EURUSD', '15m', 10);
      expect(twelve.calls).toHaveLength(1); // not a single call all weekend
      expect(again.market).toMatchObject({ open: false, reason: 'weekend' });
    });

    it('is asked once more if the copy was taken before it closed (the last candles are not in it)', async () => {
      const { service, twelve } = setup();
      vi.setSystemTime(new Date('2026-12-25T21:30:00Z')); // before the close
      await service.getCandles('EURUSD', '15m', 10);
      vi.setSystemTime(new Date('2026-12-26T09:00:00Z'));
      await service.getCandles('EURUSD', '15m', 10);
      expect(twelve.calls).toHaveLength(2);
      await service.getCandles('EURUSD', '15m', 10);
      expect(twelve.calls).toHaveLength(2); // and then it is settled
    });

    it('goes back to asking as soon as the market opens', async () => {
      const { service, twelve } = setup();
      vi.setSystemTime(new Date('2026-12-25T22:10:00Z'));
      await service.getCandles('EURUSD', '15m', 10);
      vi.setSystemTime(new Date('2026-12-27T22:05:00Z')); // Sunday, just opened
      const result = await service.getCandles('EURUSD', '15m', 10);
      expect(twelve.calls).toHaveLength(2);
      expect(result.market).toEqual({ open: true });
    });

    it('never stops crypto: it does not close', async () => {
      const { service, alpaca } = setup();
      vi.setSystemTime(new Date('2026-12-26T09:00:00Z'));
      const first = await service.getCandles('BTCUSD', '1m', 10);
      vi.advanceTimersByTime(30_000);
      await service.getCandles('BTCUSD', '1m', 10);
      expect(alpaca.calls.length).toBeGreaterThan(1);
      expect(first.market).toEqual({ open: true });
    });
  });

  it('shares the provider\'s calls between the markets in use, so one market cannot use them all', async () => {
    const { service, twelve, cache } = setup();
    // Six other Twelve Data markets are being looked at.
    for (const id of ['GBPJPY', 'EURUSD', 'GBPUSD', 'CHFJPY', 'AUDUSD', 'CADJPY']) await cache.set(`md:active:twelvedata:${id}`, '1', 120);

    // Gold asks for one timeframe after another. It gets its own call and the one spare (8 a minute, 7 markets), and no more.
    await service.getCandles('XAUUSD', '1d', 10);
    await service.getCandles('XAUUSD', '4h', 10);
    await expect(service.getCandles('XAUUSD', '1h', 10)).rejects.toThrow(/not available/);
    expect(twelve.calls).toHaveLength(2);

    // Every other market can still load.
    for (const id of ['GBPJPY', 'EURUSD', 'GBPUSD', 'CHFJPY', 'AUDUSD', 'CADJPY']) await service.getCandles(id, '1d', 10);
    expect(twelve.calls).toHaveLength(8);
  });

  it('lets a market have the whole budget when it is the only one in use', async () => {
    const { service, twelve } = setup();
    for (const timeframe of ['1m', '5m', '15m', '30m', '1h', '4h', '1d'] as const) await service.getCandles('XAUUSD', timeframe, 10);
    expect(twelve.calls).toHaveLength(7);
  });

  it('charges a load that needs many provider requests against the budget accordingly', async () => {
    const { service, alpaca } = setup();
    alpaca.cost = 100;
    await service.getCandles('BTCUSD', '4h', 500); // uses 100 of 150 for this minute
    await expect(service.getCandles('BTCUSD', '4h', 400)).rejects.toMatchObject({ status: 503 }); // would need 100 more
    expect(alpaca.calls).toHaveLength(1);
  });

  it('refuses an unknown symbol before calling anyone', async () => {
    const { service, alpaca, twelve } = setup();
    await expect(service.getCandles('FAKE', '15m', 5)).rejects.toMatchObject({ status: 404 });
    expect(alpaca.calls.length + twelve.calls.length).toBe(0);
  });

  it('says so when a provider is not configured', async () => {
    const service = new MarketDataService(new InMemoryCacheStore(), []);
    await expect(service.getCandles('BTCUSD', '15m', 5)).rejects.toMatchObject({ status: 503 });
  });

  it('treats a damaged cache entry as a miss', async () => {
    const { service, alpaca, cache } = setup();
    await cache.set('md:v1:BTCUSD:15m:5:latest', 'not json', 60);
    await service.getCandles('BTCUSD', '15m', 5);
    expect(alpaca.calls).toHaveLength(1);
  });
});

describe('normalise', () => {
  it('sorts, removes repeated times and keeps only the newest candles', () => {
    const c = (time: number) => ({ time, open: 1, high: 2, low: 0, close: 1 });
    expect(normalise([c(3), c(1), c(2), c(2)], 2).map((x) => x.time)).toEqual([2, 3]);
  });

  describe('with several keys', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
    });
    afterEach(() => vi.useRealTimers());

    const withKeys = (slots: number[]) => {
      const cache = new InMemoryCacheStore();
      const twelve = new FakeProvider('twelvedata', slots);
      return { cache, twelve, service: new MarketDataService(cache, [twelve]) };
    };

    it('adds the keys\' calls together: three keys allow three times the calls in a minute', async () => {
      const { service, twelve } = withKeys([1, 2, 3]);
      for (let i = 0; i < 24; i++) await service.getCandles('XAUUSD', '1d', 10 + i);
      expect(twelve.calls).toHaveLength(24);
      await expect(service.getCandles('XAUUSD', '1d', 99)).rejects.toThrow(/not available/);
      for (const slot of [1, 2, 3]) expect(twelve.slotsUsed.filter((used) => used === slot)).toHaveLength(8);
    });

    it('moves to the next key when one says it is out of calls, and the person never notices', async () => {
      const { service, twelve } = withKeys([1, 2]);
      twelve.outOfCalls.set(1, 'day');
      const result = await service.getCandles('XAUUSD', '1d', 10);
      expect(result.candles).toHaveLength(10);
      // Key 1 may have been tried once; after it said so it is not tried again today.
      for (let i = 0; i < 4; i++) await service.getCandles('XAUUSD', '1d', 20 + i);
      expect(twelve.slotsUsed.filter((slot) => slot === 1).length).toBeLessThanOrEqual(1);
      expect(twelve.slotsUsed.filter((slot) => slot === 2).length).toBeGreaterThanOrEqual(5);
    });

    it('serves what it has when every key is out of calls, and tries again when they reset', async () => {
      const { service, twelve } = withKeys([1, 2]);
      await service.getCandles('XAUUSD', '1d', 10);
      twelve.outOfCalls.set(1, 'minute');
      twelve.outOfCalls.set(2, 'minute');
      vi.advanceTimersByTime(25 * 60 * 60_000); // the saved copy is old now
      await expect(service.getCandles('XAUUSD', '1d', 11)).rejects.toThrow(/not available|rate limit/);
      const before = twelve.calls.length;
      await expect(service.getCandles('XAUUSD', '1d', 11)).rejects.toThrow();
      expect(twelve.calls.length).toBe(before); // both keys set aside: no more calls this minute
      twelve.outOfCalls.clear();
      vi.advanceTimersByTime(61_000);
      await expect(service.getCandles('XAUUSD', '1d', 11)).resolves.toBeDefined();
    });
  });
});
