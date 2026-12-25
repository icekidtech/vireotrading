import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryCacheStore } from '../../test/support/in-memory-cache.js';
import { FakeLiveFeed } from '../../test/support/fake-live-feed.js';
import { FakeProvider } from '../../test/support/fake-provider.js';
import { LiveFeedService } from './live/live-feed.service.js';
import { MarketDataService } from './market-data.service.js';
import { QuotesService } from './quotes.service.js';
import { SYMBOLS } from './symbols.js';

const quote = (last: number, previousClose: number, at = Date.now()) => ({ last, previousClose, at });

function setup(options: { keys?: number[] } = {}) {
  const cache = new InMemoryCacheStore();
  const alpaca = new FakeProvider('alpaca');
  const twelve = new FakeProvider('twelvedata', options.keys);
  const alpacaLive = new FakeLiveFeed('alpaca');
  const twelveLive = new FakeLiveFeed('twelvedata');
  const live = new LiveFeedService([alpacaLive, twelveLive]);
  live.onApplicationBootstrap();
  const marketData = new MarketDataService(cache, [alpaca, twelve]);
  const service = new QuotesService(cache, marketData, live);
  return { cache, alpaca, twelve, alpacaLive, twelveLive, live, service };
}

describe('QuotesService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T12:00:00Z')); // a Wednesday: forex and gold are trading
  });
  afterEach(() => vi.useRealTimers());

  it('asks Alpaca for all the coins in one request, and works out the change from yesterday\'s close', async () => {
    const { service, alpaca } = setup();
    alpaca.quotes = { 'BTC/USD': quote(50_000, 49_000), 'ETH/USD': quote(1_500, 1_600) };
    const quotes = await service.getQuotes(['BTCUSD', 'ETHUSD']);
    expect(alpaca.quoteCalls).toEqual([['BTC/USD', 'ETH/USD']]);
    expect(quotes[0]).toMatchObject({ symbol: 'BTCUSD', last: 50_000, previousClose: 49_000, change: 1_000, live: false, open: true });
    expect(quotes[0]!.changePercent).toBeCloseTo(2.0408, 3);
    expect(quotes[1]!.change).toBe(-100);
    expect(quotes[1]!.changePercent).toBeCloseTo(-6.25, 3);
  });

  it('serves repeat requests from what it kept, and asks again only once a copy is out of date', async () => {
    const { service, alpaca, twelve } = setup();
    alpaca.quotes = { 'BTC/USD': quote(50_000, 49_000) };
    twelve.quotes = { 'GBP/JPY': quote(200.5, 200) };
    for (let i = 0; i < 10; i++) await service.getQuotes(['BTCUSD', 'GBPJPY']);
    expect(alpaca.quoteCalls).toHaveLength(1);
    expect(twelve.quoteCalls).toHaveLength(1);

    vi.advanceTimersByTime(5 * 60_000 + 1000); // crypto: five minutes
    await service.getQuotes(['BTCUSD', 'GBPJPY']);
    expect(alpaca.quoteCalls).toHaveLength(2);
    expect(twelve.quoteCalls).toHaveLength(1); // a market with no live price waits fifteen
    vi.advanceTimersByTime(10 * 60_000);
    await service.getQuotes(['GBPJPY']);
    expect(twelve.quoteCalls).toHaveLength(2);
  });

  it('uses the live price for the last price, with no provider call, and says it is live', async () => {
    const { service, twelve, twelveLive } = setup();
    twelve.quotes = { 'EUR/USD': quote(1.0704, 1.0707) };
    await service.getQuotes(['EURUSD']);
    twelveLive.push('EUR/USD', 1.0712);
    const [eur] = await service.getQuotes(['EURUSD']);
    expect(eur).toMatchObject({ last: 1.0712, previousClose: 1.0707, live: true });
    expect(eur!.change).toBeCloseTo(0.0005, 6);
    expect(twelve.quoteCalls).toHaveLength(1);

    vi.advanceTimersByTime(30_000);
    expect((await service.getQuotes(['EURUSD']))[0]).toMatchObject({ last: 1.0712, live: false }); // quiet for 30 s: not live, last price kept
  });

  it('asks a market that has a live price for its previous close only every six hours', async () => {
    const { service, twelve, twelveLive } = setup();
    twelve.quotes = { 'XAU/USD': quote(3600, 3590) };
    twelveLive.push('XAU/USD', 3601);
    await service.getQuotes(['XAUUSD']);
    vi.advanceTimersByTime(60 * 60_000);
    twelveLive.push('XAU/USD', 3602);
    await service.getQuotes(['XAUUSD']);
    expect(twelve.quoteCalls).toHaveLength(1);
    vi.advanceTimersByTime(5.5 * 3600_000);
    twelveLive.push('XAU/USD', 3603);
    await service.getQuotes(['XAUUSD']);
    expect(twelve.quoteCalls).toHaveLength(2);
  });

  it('does not ask again for a market that closed after its last copy was taken', async () => {
    const { service, twelve } = setup();
    twelve.quotes = { 'EUR/USD': quote(1.07, 1.071) };
    vi.setSystemTime(new Date('2026-12-25T23:00:00Z')); // Friday, after the 22:00 UTC close
    await service.getQuotes(['EURUSD']);
    vi.advanceTimersByTime(24 * 3600_000); // all of Saturday
    await service.getQuotes(['EURUSD']);
    expect(twelve.quoteCalls).toHaveLength(1);
    expect((await service.getQuotes(['EURUSD']))[0]!.open).toBe(false);
  });

  it('leaves a market that answered nothing alone for a minute, and shows empty fields meanwhile', async () => {
    const { service, alpaca } = setup();
    const [first] = await service.getQuotes(['SOLUSD']);
    expect(first).toMatchObject({ symbol: 'SOLUSD', last: null, change: null, changePercent: null });
    await service.getQuotes(['SOLUSD']);
    expect(alpaca.quoteCalls).toHaveLength(1);
    vi.advanceTimersByTime(61_000);
    alpaca.quotes = { 'SOL/USD': quote(60, 59) };
    expect((await service.getQuotes(['SOLUSD']))[0]!.last).toBe(60);
  });

  it('ignores markets it does not offer, keeps the order asked, and shows a failing provider as empty, not as an error', async () => {
    const { service, alpaca, twelve } = setup();
    alpaca.quotes = { 'BTC/USD': quote(50_000, 49_000) };
    twelve.failWith = new Error('down');
    const quotes = await service.getQuotes(['NOPE', 'GBPJPY', 'BTCUSD', 'BTCUSD']);
    expect(quotes.map((q) => q.symbol)).toEqual(['GBPJPY', 'BTCUSD']);
    expect(quotes[0]!.last).toBeNull();
    expect(quotes[1]!.last).toBe(50_000);
  });

  it('takes Twelve Data quotes one credit per market, from the shares of the minute, and moves to another key when one is used up', async () => {
    const { service, twelve } = setup({ keys: [1, 2] });
    twelve.quotes = Object.fromEntries(SYMBOLS.filter((s) => s.provider === 'twelvedata').map((s) => [s.providerSymbol, quote(1, 1)]));
    twelve.outOfCalls.set(1, 'day');
    const ids = SYMBOLS.filter((s) => s.provider === 'twelvedata').map((s) => s.id);
    const quotes = await service.getQuotes(ids);
    expect(quotes.every((q) => q.last === 1)).toBe(true);
    expect(twelve.quoteCalls.every((call) => call.length === 1)).toBe(true);
    expect(twelve.slotsUsed.filter((slot) => slot === 1).length).toBeLessThanOrEqual(1); // tried once, then set aside
  });

  it('shares one refresh between people asking at the same moment', async () => {
    const { service, alpaca } = setup();
    alpaca.quotes = { 'BTC/USD': quote(50_000, 49_000) };
    await Promise.all(Array.from({ length: 20 }, () => service.getQuotes(['BTCUSD'])));
    expect(alpaca.quoteCalls).toHaveLength(1);
  });
});
