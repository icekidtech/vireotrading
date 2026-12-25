import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeLiveFeed } from '../../../test/support/fake-live-feed.js';
import { LiveFeedService } from './live-feed.service.js';
import { SYMBOLS } from '../symbols.js';

const ALPACA_ALL = SYMBOLS.filter((symbol) => symbol.provider === 'alpaca').map((symbol) => symbol.providerSymbol);
import type { LiveEvent } from './live.types.js';

function setup() {
  const alpaca = new FakeLiveFeed('alpaca');
  const twelve = new FakeLiveFeed('twelvedata');
  return { alpaca, twelve, service: new LiveFeedService([alpaca, twelve]) };
}
const listen = (service: LiveFeedService, symbol: string) => {
  const events: LiveEvent[] = [];
  const subscription = service.watch(symbol).subscribe((e) => events.push(e));
  return { events, stop: () => subscription.unsubscribe() };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('LiveFeedService', () => {
  it('subscribes the right provider to the right instrument, once, however many people watch', () => {
    const { service, alpaca, twelve } = setup();
    listen(service, 'BTCUSD');
    listen(service, 'BTCUSD');
    listen(service, 'XAUUSD');
    expect(alpaca.watched).toEqual(['BTC/USD']);
    expect(twelve.watched).toEqual(['XAU/USD']);
  });

  it('tells a new watcher it is not live yet, and sends prices only to those watching that symbol', () => {
    const { service, alpaca, twelve } = setup();
    const btc = listen(service, 'BTCUSD');
    const gold = listen(service, 'XAUUSD');
    expect(btc.events).toEqual([{ type: 'status', live: false }]);

    alpaca.push('BTC/USD', 46_800);
    expect(btc.events.at(-1)).toEqual({ type: 'status', live: true });
    expect(btc.events.filter((e) => e.type === 'tick')).toEqual([{ type: 'tick', price: 46_800, time: expect.any(Number) }]);
    expect(gold.events.filter((e) => e.type === 'tick')).toHaveLength(0);

    twelve.push('XAU/USD', 3600);
    expect(gold.events.filter((e) => e.type === 'tick')).toHaveLength(1);
    expect(btc.events.filter((e) => e.type === 'tick')).toHaveLength(1);
  });

  it('gives a latecomer the last known price at once', () => {
    const { service, alpaca } = setup();
    listen(service, 'BTCUSD');
    alpaca.push('BTC/USD', 46_800, 123);
    const late = listen(service, 'BTCUSD');
    expect(late.events).toEqual([
      { type: 'status', live: false },
      { type: 'tick', price: 46_800, time: 123 },
      { type: 'status', live: true },
    ]);
  });

  it('stops being live when prices stop coming (a closed market), and is live again when they resume', () => {
    const { service, alpaca } = setup();
    const btc = listen(service, 'BTCUSD');
    alpaca.push('BTC/USD', 1);
    vi.advanceTimersByTime(30_000);
    expect(btc.events.at(-1)).toEqual({ type: 'status', live: false });
    alpaca.push('BTC/USD', 2);
    expect(btc.events.at(-1)).toEqual({ type: 'status', live: true });
  });

  it('keeps the subscription a while after the last watcher leaves, then drops it', () => {
    const { service, alpaca } = setup();
    const a = listen(service, 'BTCUSD');
    a.stop();
    vi.advanceTimersByTime(29_000);
    expect(alpaca.unwatched).toEqual([]);
    vi.advanceTimersByTime(2_000);
    expect(alpaca.unwatched).toEqual(['BTC/USD']);
  });

  it('does not drop it when someone returns in time, such as on a page reload', () => {
    const { service, alpaca } = setup();
    listen(service, 'BTCUSD').stop();
    vi.advanceTimersByTime(10_000);
    const again = listen(service, 'BTCUSD');
    vi.advanceTimersByTime(60_000);
    expect(alpaca.unwatched).toEqual([]);
    expect(alpaca.watched).toEqual(['BTC/USD']); // not subscribed twice
    again.stop();
  });

  it('drops it only when everyone has left', () => {
    const { service, alpaca } = setup();
    const a = listen(service, 'BTCUSD');
    const b = listen(service, 'BTCUSD');
    a.stop();
    vi.advanceTimersByTime(60_000);
    expect(alpaca.unwatched).toEqual([]);
    b.stop();
    vi.advanceTimersByTime(31_000);
    expect(alpaca.unwatched).toEqual(['BTC/USD']);
  });

  it('knows which symbols it can stream, and ends the stream for any it cannot', () => {
    const noGold = new LiveFeedService([new FakeLiveFeed('alpaca')]);
    expect(noGold.canStream('BTCUSD')).toBe(true);
    expect(noGold.canStream('XAUUSD')).toBe(false);
    expect(noGold.canStream('NOPE')).toBe(false);
    const events: LiveEvent[] = [];
    let completed = false;
    noGold.watch('XAUUSD').subscribe({ next: (e) => events.push(e), complete: () => (completed = true) });
    expect(events).toEqual([{ type: 'status', live: false }]);
    expect(completed).toBe(true);
  });

  it('closes every feed on shutdown', () => {
    const { service, alpaca, twelve } = setup();
    service.onApplicationShutdown();
    expect(alpaca.closed && twelve.closed).toBe(true);
  });

  describe('kept live from the start', () => {
    it('subscribes every instrument of each provider as the app starts, before anyone watches', () => {
      const { service, alpaca, twelve } = setup();
      service.onApplicationBootstrap();
      expect(alpaca.watched).toEqual(ALPACA_ALL);
      expect(twelve.watched).toEqual(['XAU/USD', 'GBP/JPY', 'EUR/USD', 'GBP/USD', 'CHF/JPY', 'AUD/USD', 'CAD/JPY']);
    });

    it('has the price of a market ready, so whoever opens it is live straight away', () => {
      const { service, twelve } = setup();
      service.onApplicationBootstrap();
      twelve.push('EUR/USD', 1.0705, 777); // flowing while nobody is looking
      const opened = listen(service, 'EURUSD');
      expect(opened.events).toEqual([
        { type: 'status', live: false },
        { type: 'tick', price: 1.0705, time: 777 },
        { type: 'status', live: true },
      ]);
    });

    it('subscribes each instrument once, however many people then watch it, and never lets go of it', () => {
      const { service, twelve } = setup();
      service.onApplicationBootstrap();
      const first = listen(service, 'GBPJPY');
      const second = listen(service, 'GBPJPY');
      expect(twelve.watched.filter((s) => s === 'GBP/JPY')).toHaveLength(1);
      first.stop();
      second.stop();
      vi.advanceTimersByTime(10 * 60_000);
      expect(twelve.unwatched).toEqual([]);
      const later = listen(service, 'GBPJPY');
      twelve.push('GBP/JPY', 207.12);
      expect(later.events.at(-1)).toEqual({ type: 'status', live: true });
    });

    it('does not subscribe a provider that is not there (its key is missing)', () => {
      const alpaca = new FakeLiveFeed('alpaca');
      const service = new LiveFeedService([alpaca]);
      service.onApplicationBootstrap();
      expect(alpaca.watched).toEqual(ALPACA_ALL);
      expect(service.canStream('EURUSD')).toBe(false);
    });
  });

  it('says a market cannot be streamed once its provider has refused it, so its watchers are not left waiting', () => {
    const twelve = new FakeLiveFeed('twelvedata');
    const refusing = Object.assign(twelve, { refuses: (symbol: string) => symbol === 'GBP/JPY' });
    const service = new LiveFeedService([refusing]);
    expect(service.canStream('GBPJPY')).toBe(false);
    expect(service.canStream('EURUSD')).toBe(true);
  });
});
