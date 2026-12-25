import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { socketFactory } from '../../../test/support/fake-socket.js';
import { AlpacaFeed } from './alpaca-feed.js';
import { TwelveDataFeed } from './twelvedata-feed.js';
import type { Tick } from './live.types.js';

const credentials = { keyId: 'KEY-ID', secretKey: 'SECRET-KEY' };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function collect(feed: { ticks$: { subscribe: (next: (t: Tick) => void) => unknown } }) {
  const ticks: Tick[] = [];
  feed.ticks$.subscribe((t) => ticks.push(t));
  return ticks;
}

describe('AlpacaFeed', () => {
  function setup() {
    const sockets = socketFactory();
    const feed = new AlpacaFeed(credentials, sockets.make);
    return { feed, sockets, ticks: collect(feed) };
  }
  const handshake = (socket: ReturnType<typeof socketFactory>['sockets'][number]) => {
    socket.open();
    socket.receive([{ T: 'success', msg: 'connected' }]);
    socket.receive([{ T: 'success', msg: 'authenticated' }]);
  };

  it('opens no connection until something is watched', () => {
    const { sockets } = setup();
    expect(sockets.sockets).toHaveLength(0);
  });

  it('logs in when greeted, then subscribes to what is watched, keeping the keys out of the address', () => {
    const { feed, sockets } = setup();
    feed.watch('BTC/USD');
    const socket = sockets.last();
    expect(socket.url).not.toContain('KEY');
    socket.open();
    socket.receive([{ T: 'success', msg: 'connected' }]);
    expect(socket.sent).toEqual([{ action: 'auth', key: 'KEY-ID', secret: 'SECRET-KEY' }]);
    socket.receive([{ T: 'success', msg: 'authenticated' }]);
    expect(socket.sent[1]).toEqual({ action: 'subscribe', quotes: ['BTC/USD'] });
  });

  it('turns a bid and ask into one price, the midpoint', () => {
    const { feed, sockets, ticks } = setup();
    feed.watch('BTC/USD');
    handshake(sockets.last());
    sockets.last().receive([{ T: 'q', S: 'BTC/USD', bp: 46865, ap: 46880, t: '2026-12-23T18:53:47.423Z' }]);
    expect(ticks).toEqual([{ symbol: 'BTC/USD', price: 46872.5, time: Date.parse('2026-12-23T18:53:47.423Z') }]);
  });

  it('ignores quotes it cannot use, and messages it cannot read, without stopping', () => {
    const { feed, sockets, ticks } = setup();
    feed.watch('BTC/USD');
    handshake(sockets.last());
    const socket = sockets.last();
    socket.receive('not json at all');
    socket.receive({ not: 'an array' });
    socket.receive([{ T: 'q', S: 'BTC/USD', bp: 0, ap: 5, t: '2026-12-23T18:53:47Z' }]); // zero bid
    socket.receive([{ T: 'q', S: 'BTC/USD', bp: 5, ap: 6, t: 'yesterday' }]); // bad time
    socket.receive([{ T: 'q', S: 'BTC/USD', bp: 'x', ap: 6, t: '2026-12-23T18:53:47Z' }]); // bad number
    socket.receive([{ T: 'error', code: 406, msg: 'connection limit exceeded' }]);
    expect(ticks).toHaveLength(0);
    socket.receive([{ T: 'q', S: 'BTC/USD', bp: 5, ap: 7, t: '2026-12-23T18:53:47Z' }]);
    expect(ticks).toHaveLength(1);
  });

  it('subscribes and unsubscribes more instruments on the open connection, and closes when none are left', () => {
    const { feed, sockets } = setup();
    feed.watch('BTC/USD');
    handshake(sockets.last());
    const socket = sockets.last();
    feed.watch('ETH/USD');
    expect(socket.sent.at(-1)).toEqual({ action: 'subscribe', quotes: ['ETH/USD'] });
    feed.unwatch('ETH/USD');
    expect(socket.sent.at(-1)).toEqual({ action: 'unsubscribe', quotes: ['ETH/USD'] });
    expect(socket.closed).toBe(false);
    feed.unwatch('BTC/USD');
    expect(socket.closed).toBe(true);
  });

  it('reconnects after a drop with a growing pause, and subscribes again', () => {
    const { feed, sockets } = setup();
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    feed.watch('BTC/USD');
    handshake(sockets.last());
    sockets.last().drop();
    expect(sockets.sockets).toHaveLength(1);

    vi.advanceTimersByTime(999);
    expect(sockets.sockets).toHaveLength(1);
    vi.advanceTimersByTime(1); // 1 s
    expect(sockets.sockets).toHaveLength(2);
    sockets.last().drop(); // fails again straight away
    vi.advanceTimersByTime(1999);
    expect(sockets.sockets).toHaveLength(2);
    vi.advanceTimersByTime(1); // 2 s this time
    expect(sockets.sockets).toHaveLength(3);

    handshake(sockets.last());
    expect(sockets.last().sent.at(-1)).toEqual({ action: 'subscribe', quotes: ['BTC/USD'] });
    expect(warn).toHaveBeenCalledTimes(1); // one warning per outage, not one per retry
  });

  it('backs off further when connections keep dropping soon after they open, and says why after a few', () => {
    const { feed, sockets } = setup();
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    feed.watch('BTC/USD');
    const waits: number[] = [];
    for (let i = 0; i < 4; i++) {
      handshake(sockets.last());
      sockets.last().drop(); // dropped right after it became ready: another copy of the app may be kicking it off
      const before = sockets.sockets.length;
      let waited = 0;
      while (sockets.sockets.length === before && waited < 60_000) {
        vi.advanceTimersByTime(500);
        waited += 500;
      }
      waits.push(waited);
    }
    expect(waits).toEqual([1000, 2000, 4000, 8000]); // the pause keeps growing, not back to 1 s each time
    const hint = warn.mock.calls.map((c) => String(c[0])).find((m) => m.includes('one connection per account'));
    expect(hint).toBeDefined();
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('one connection per account'))).toHaveLength(1); // said once
  });

  it('starts the pause over once a connection has stayed up for a while', () => {
    const { feed, sockets } = setup();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    feed.watch('BTC/USD');
    handshake(sockets.last());
    sockets.last().drop();
    vi.advanceTimersByTime(1000); // reconnect #2 after 1 s
    handshake(sockets.last());
    vi.advanceTimersByTime(40_000); // stays up for 40 s: healthy
    sockets.last().drop();
    vi.advanceTimersByTime(999);
    expect(sockets.sockets).toHaveLength(2);
    vi.advanceTimersByTime(1); // 1 s again, not 2 s
    expect(sockets.sockets).toHaveLength(3);
  });

  it('does not reconnect once closed, or when nothing is watched any more', () => {
    const { feed, sockets } = setup();
    feed.watch('BTC/USD');
    handshake(sockets.last());
    feed.close();
    vi.advanceTimersByTime(120_000);
    expect(sockets.sockets).toHaveLength(1);
  });
});

describe('TwelveDataFeed', () => {
  function setup() {
    const sockets = socketFactory();
    const feed = new TwelveDataFeed('SECRET-API-KEY', sockets.make);
    return { feed, sockets, ticks: collect(feed) };
  }

  it('connects with the key in the address (the only way Twelve Data takes it) and subscribes when open', () => {
    const { feed, sockets } = setup();
    feed.watch('XAU/USD');
    expect(sockets.last().url).toContain('apikey=SECRET-API-KEY');
    sockets.last().open();
    expect(sockets.last().sent).toEqual([{ action: 'subscribe', params: { symbols: 'XAU/USD' } }]);
  });

  it('turns a price message into a price, with the time in milliseconds', () => {
    const { feed, sockets, ticks } = setup();
    feed.watch('XAU/USD');
    sockets.last().open();
    sockets.last().receive({ event: 'price', symbol: 'XAU/USD', price: 3607.11, timestamp: 1_798_051_980 });
    expect(ticks).toEqual([{ symbol: 'XAU/USD', price: 3607.11, time: 1_798_051_980_000 }]);
  });

  it('ignores other events and bad prices', () => {
    const { feed, sockets, ticks } = setup();
    feed.watch('XAU/USD');
    sockets.last().open();
    sockets.last().receive({ event: 'heartbeat', status: 'ok' });
    sockets.last().receive({ event: 'price', symbol: 'XAU/USD', price: -1, timestamp: 1 });
    sockets.last().receive({ event: 'price', symbol: 'XAU/USD', price: 'x', timestamp: 1 });
    expect(ticks).toHaveLength(0);
  });

  it('sends a heartbeat every 10 seconds while connected, and stops when the connection drops', () => {
    const { feed, sockets } = setup();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    feed.watch('XAU/USD');
    const socket = sockets.last();
    socket.open();
    vi.advanceTimersByTime(30_000);
    expect(socket.sent.filter((m) => (m as { action: string }).action === 'heartbeat')).toHaveLength(3);
    socket.drop();
    vi.advanceTimersByTime(9_000); // before the reconnect at 1 s the old heartbeat is gone, and the new one is not due
    expect(socket.sent.filter((m) => (m as { action: string }).action === 'heartbeat')).toHaveLength(3);
  });

  it('says so when the plan does not stream an instrument, without printing the key', () => {
    const { feed, sockets } = setup();
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    feed.watch('XAU/USD');
    sockets.last().open();
    sockets.last().receive({ event: 'subscribe-status', status: 'error', success: [], fails: [{ symbol: 'XAU/USD' }] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('XAU/USD'));
    expect(JSON.stringify(warn.mock.calls)).not.toContain('SECRET-API-KEY');
  });

  it('does not ask again for an instrument the plan refused: not now, not after a reconnect, not when someone watches it', () => {
    const { feed, sockets } = setup();
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    feed.watch('XAU/USD');
    feed.watch('GBP/JPY');
    sockets.last().open();
    sockets.last().receive({ event: 'subscribe-status', status: 'error', success: [{ symbol: 'XAU/USD' }], fails: [{ symbol: 'GBP/JPY' }] });
    expect(feed.refuses('GBP/JPY')).toBe(true);
    expect(feed.refuses('XAU/USD')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);

    sockets.last().receive({ event: 'subscribe-status', status: 'error', success: [], fails: [{ symbol: 'GBP/JPY' }] }); // said again: not logged again
    expect(warn).toHaveBeenCalledTimes(1);

    sockets.last().drop();
    vi.advanceTimersByTime(2000);
    sockets.last().open();
    expect(sockets.last().sent).toEqual([{ action: 'subscribe', params: { symbols: 'XAU/USD' } }]); // after the reconnect only the one it accepted

    const before = sockets.last().sent.length;
    feed.watch('GBP/JPY');
    expect(sockets.last().sent).toHaveLength(before);
  });

  it('keeps the key out of its logs when the connection fails', () => {
    const { feed, sockets } = setup();
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    feed.watch('XAU/USD');
    sockets.last().onerror?.({ message: `connect failed: ${sockets.last().url}` });
    sockets.last().drop();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('SECRET-API-KEY');
  });
});
