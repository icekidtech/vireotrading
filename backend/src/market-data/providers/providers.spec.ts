import { describe, expect, it, vi } from 'vitest';
import { ProviderError, ProviderLimitError, ProviderUnavailableError } from '../market-data.types.js';
import { AlpacaProvider } from './alpaca.provider.js';
import { parseTwelveDataTime, TwelveDataProvider } from './twelvedata.provider.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('AlpacaProvider', () => {
  const credentials = { keyId: 'KEY', secretKey: 'SECRET' };
  const bars = { bars: { 'BTC/USD': [{ t: '2026-12-23T14:15:00Z', o: 3, h: 4, l: 2, c: 3.5, v: 10 }, { t: '2026-12-23T14:00:00Z', o: 1, h: 2, l: 0.5, c: 1.5, v: 8 }] } };

  it('turns bars into candles, oldest first', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(bars));
    const candles = await new AlpacaProvider(credentials, fetchImpl).fetchCandles({ providerSymbol: 'BTC/USD', timeframe: '15m', limit: 2 });
    expect(candles).toEqual([
      { time: Date.parse('2026-12-23T14:00:00Z') / 1000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 8 },
      { time: Date.parse('2026-12-23T14:15:00Z') / 1000, open: 3, high: 4, low: 2, close: 3.5, volume: 10 },
    ]);
  });

  it('asks for the right timeframe, newest first, with the keys in headers and not in the address', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(bars));
    await new AlpacaProvider(credentials, fetchImpl).fetchCandles({ providerSymbol: 'BTC/USD', timeframe: '4h', limit: 300 });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toContain('timeframe=4Hour');
    expect(url).toContain('limit=300');
    expect(url).toContain('sort=desc');
    expect(url).not.toContain('SECRET');
    expect((init as RequestInit).headers).toMatchObject({ 'APCA-API-KEY-ID': 'KEY', 'APCA-API-SECRET-KEY': 'SECRET' });
  });

  it('pages back in time: only candles before the given time', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(bars));
    await new AlpacaProvider(credentials, fetchImpl).fetchCandles({ providerSymbol: 'BTC/USD', timeframe: '1d', limit: 10, before: 1_700_000_000 });
    expect(fetchImpl.mock.calls[0]![0]).toContain(`end=${encodeURIComponent(new Date(1_699_999_999_000).toISOString())}`);
  });

  it('follows Alpaca\'s continuation tokens until it has enough candles, and keeps only the newest', async () => {
    const bar = (minutes: number) => ({ t: new Date(Date.UTC(2026, 11, 23, 14, 0) - minutes * 60_000).toISOString(), o: 1, h: 2, l: 0, c: 1 });
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json({ bars: { 'BTC/USD': [bar(0), bar(30), bar(60)] }, next_page_token: 'PAGE2' }))
      .mockResolvedValueOnce(json({ bars: { 'BTC/USD': [bar(90), bar(120), bar(150)] }, next_page_token: 'PAGE3' }))
      .mockResolvedValueOnce(json({ bars: { 'BTC/USD': [bar(180), bar(210)] }, next_page_token: null }));
    const candles = await new AlpacaProvider(credentials, fetchImpl).fetchCandles({ providerSymbol: 'BTC/USD', timeframe: '30m', limit: 7 });

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl.mock.calls[1]![0]).toContain('page_token=PAGE2');
    expect(fetchImpl.mock.calls[1]![0]).toContain('limit=4'); // only the remainder is asked for
    expect(candles).toHaveLength(7);
    expect(candles.map((c) => c.time)).toEqual(candles.map((c) => c.time).toSorted((a, b) => a - b)); // oldest first
    expect(candles.at(-1)!.time).toBe(Date.UTC(2026, 11, 23, 14, 0) / 1000); // newest kept
  });

  it('estimates how many requests a load will use: many for deep intraday, one for daily', () => {
    const provider = new AlpacaProvider(credentials, vi.fn());
    const cost = (timeframe: '15m' | '30m' | '1h' | '4h' | '1d' | '1w', limit: number) => provider.estimateCost({ providerSymbol: 'BTC/USD', timeframe, limit });
    expect(cost('1d', 1000)).toBe(1);
    expect(cost('1w', 500)).toBe(1);
    expect(cost('4h', 500)).toBe(13); // 12 measured against the real service
    expect(cost('30m', 500)).toBe(2); // 334 per page, measured
    expect(cost('15m', 10)).toBe(1);
    expect(cost('4h', 1000)).toBeLessThanOrEqual(20);
  });

  it('stops asking once it has the candles it needs, and never loops forever', async () => {
    const page = { bars: { 'BTC/USD': [{ t: '2026-12-23T14:00:00Z', o: 1, h: 2, l: 0, c: 1 }] }, next_page_token: 'MORE' };
    const fetchImpl = vi.fn().mockImplementation(async () => json(page));
    const candles = await new AlpacaProvider(credentials, fetchImpl).fetchCandles({ providerSymbol: 'BTC/USD', timeframe: '30m', limit: 1000 });
    expect(fetchImpl.mock.calls.length).toBeLessThanOrEqual(20);
    expect(candles.length).toBeGreaterThan(0);
  });

  it('treats a missing symbol as no candles', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ bars: null }));
    expect(await new AlpacaProvider(credentials, fetchImpl).fetchCandles({ providerSymbol: 'BTC/USD', timeframe: '1d', limit: 5 })).toEqual([]);
  });

  it('separates "try again later" from "this will not work"', async () => {
    const limited = new AlpacaProvider(credentials, vi.fn().mockResolvedValue(json({}, 429)));
    await expect(limited.fetchCandles({ providerSymbol: 'BTC/USD', timeframe: '1d', limit: 1 })).rejects.toBeInstanceOf(ProviderUnavailableError);
    const down = new AlpacaProvider(credentials, vi.fn().mockRejectedValue(new Error('network')));
    await expect(down.fetchCandles({ providerSymbol: 'BTC/USD', timeframe: '1d', limit: 1 })).rejects.toBeInstanceOf(ProviderUnavailableError);
    const denied = new AlpacaProvider(credentials, vi.fn().mockResolvedValue(json({}, 403)));
    const error = await denied.fetchCandles({ providerSymbol: 'BTC/USD', timeframe: '1d', limit: 1 }).catch((e) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).not.toBeInstanceOf(ProviderUnavailableError);
    const odd = new AlpacaProvider(credentials, vi.fn().mockResolvedValue(json({ bars: 'nonsense' })));
    await expect(odd.fetchCandles({ providerSymbol: 'BTC/USD', timeframe: '1d', limit: 1 })).rejects.toBeInstanceOf(ProviderError);
  });
});

describe('TwelveDataProvider', () => {
  const values = {
    status: 'ok',
    values: [
      { datetime: '2026-12-23 14:15:00', open: '3580.5', high: '3590.5', low: '3570.5', close: '3585.5' },
      { datetime: '2026-12-23 14:00:00', open: '3570.1', high: '3581.1', low: '3560.1', close: '3580.1' },
    ],
  };

  it('reads times as UTC, with and without a clock time', () => {
    expect(parseTwelveDataTime('2026-12-23 14:15:00')).toBe(Date.parse('2026-12-23T14:15:00Z') / 1000);
    expect(parseTwelveDataTime('2026-12-23')).toBe(Date.parse('2026-12-23T00:00:00Z') / 1000);
  });

  it('turns values into candles, oldest first, with no volume when the market has none', async () => {
    const candles = await new TwelveDataProvider('KEY', vi.fn().mockResolvedValue(json(values))).fetchCandles({ providerSymbol: 'XAU/USD', timeframe: '15m', limit: 2 });
    expect(candles).toEqual([
      { time: Date.parse('2026-12-23T14:00:00Z') / 1000, open: 3570.1, high: 3581.1, low: 3560.1, close: 3580.1 },
      { time: Date.parse('2026-12-23T14:15:00Z') / 1000, open: 3580.5, high: 3590.5, low: 3570.5, close: 3585.5 },
    ]);
  });

  it('keeps the key in a header, asks for UTC and newest first, and pages with end_date', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(values));
    await new TwelveDataProvider('SECRETKEY', fetchImpl).fetchCandles({ providerSymbol: 'XAU/USD', timeframe: '1d', limit: 100, before: Date.parse('2026-12-23T00:00:00Z') / 1000 });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).not.toContain('SECRETKEY');
    expect((init as RequestInit).headers).toMatchObject({ Authorization: 'apikey SECRETKEY' });
    expect(url).toContain('timezone=UTC');
    expect(url).toContain('order=desc');
    expect(url).toContain('interval=1day');
    expect(url).toContain('end_date=2026-12-22+23%3A59%3A59');
  });

  it('caps one request at what Twelve Data allows', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(values));
    await new TwelveDataProvider('K', fetchImpl).fetchCandles({ providerSymbol: 'XAU/USD', timeframe: '1m', limit: 9000 });
    expect(fetchImpl.mock.calls[0]![0]).toContain('outputsize=5000');
  });

  it('reads errors in the body, even when the status is 200', async () => {
    const limited = new TwelveDataProvider('K', vi.fn().mockResolvedValue(json({ status: 'error', code: 429, message: 'out of credits' })));
    await expect(limited.fetchCandles({ providerSymbol: 'XAU/USD', timeframe: '1d', limit: 1 })).rejects.toBeInstanceOf(ProviderUnavailableError);
    const none = new TwelveDataProvider('K', vi.fn().mockResolvedValue(json({ status: 'error', code: 400, message: 'No data is available on the specified dates' })));
    expect(await none.fetchCandles({ providerSymbol: 'XAU/USD', timeframe: '1d', limit: 1 })).toEqual([]);
    const refused = new TwelveDataProvider('K', vi.fn().mockResolvedValue(json({ status: 'error', code: 401, message: 'bad key' })));
    const error = await refused.fetchCandles({ providerSymbol: 'XAU/USD', timeframe: '1d', limit: 1 }).catch((e) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).not.toBeInstanceOf(ProviderUnavailableError);
    expect(String(error.message)).not.toContain('bad key'); // provider text is not passed on
  });

  it('drops candles it cannot read', async () => {
    const odd = { status: 'ok', values: [{ datetime: '2026-12-23 14:00:00', open: 'x', high: '1', low: '1', close: '1' }, values.values[1]] };
    const candles = await new TwelveDataProvider('K', vi.fn().mockResolvedValue(json(odd))).fetchCandles({ providerSymbol: 'XAU/USD', timeframe: '15m', limit: 2 });
    expect(candles).toHaveLength(1);
  });
});

describe('TwelveDataProvider with several keys', () => {
  const query = { providerSymbol: 'XAU/USD', timeframe: '1d' as const, limit: 2 };
  const empty = { status: 'ok', values: [] };

  it('sends the key of the slot it is told to use, and the first when not told', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => json(empty));
    const provider = new TwelveDataProvider([{ slot: 1, key: 'KEY-A' }, { slot: 3, key: 'KEY-C' }], fetchImpl);
    expect(provider.keySlots).toEqual([1, 3]);
    await provider.fetchCandles(query, 3);
    await provider.fetchCandles(query);
    const auth = fetchImpl.mock.calls.map((call) => (call[1] as RequestInit).headers as Record<string, string>).map((h) => h.Authorization);
    expect(auth).toEqual(['apikey KEY-C', 'apikey KEY-A']);
    await expect(provider.fetchCandles(query, 2)).rejects.toBeInstanceOf(ProviderError);
  });

  it('says which limit a key hit, for the minute or the day, without printing the key', async () => {
    const out = (message: string) => new TwelveDataProvider([{ slot: 2, key: 'SECRETKEY' }], vi.fn().mockResolvedValue(json({ status: 'error', code: 429, message })));
    const day = await out('You have run out of API credits for the day. 801 API credits were used, with the current limit being 800.').fetchCandles(query, 2).catch((e) => e);
    expect(day).toBeInstanceOf(ProviderLimitError);
    expect(day.resets).toBe('day');
    const minute = await out('You have run out of API credits for the current minute. 9 API credits were used, with the limit being 8.').fetchCandles(query, 2).catch((e) => e);
    expect(minute.resets).toBe('minute');
    expect(minute.message).not.toContain('SECRETKEY');
  });
});

describe('quotes', () => {
  it('Alpaca: the latest trade and yesterday\'s close of many coins from one request, skipping a coin with no previous day', async () => {
    const body = {
      snapshots: {
        'BTC/USD': { latestTrade: { p: 50_176.5, t: '2026-12-25T09:55:14.947385823Z' }, dailyBar: { c: 50_209.1 }, prevDailyBar: { c: 49_182.25 } },
        'SHIB/USD': { latestTrade: { p: 0.00000319, t: '2026-12-24T05:36:34Z' }, prevDailyBar: { c: 0.000003225 } },
        'NEW/USD': { latestTrade: { p: 1, t: '2026-12-25T09:55:14Z' } },
      },
    };
    const fetchImpl = vi.fn().mockResolvedValue(json(body));
    const quotes = await new AlpacaProvider({ keyId: 'KEY', secretKey: 'SECRET' }, fetchImpl).fetchQuotes(['BTC/USD', 'SHIB/USD', 'NEW/USD']);
    expect(Object.keys(quotes)).toEqual(['BTC/USD', 'SHIB/USD']);
    expect(quotes['BTC/USD']).toEqual({ last: 50_176.5, previousClose: 49_182.25, at: Date.parse('2026-12-25T09:55:14.947Z') });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]![0])).toContain('BTC%2FUSD%2CSHIB%2FUSD');
    await expect(new AlpacaProvider({ keyId: 'K', secretKey: 'S' }, vi.fn().mockResolvedValue(json({}, 429))).fetchQuotes(['BTC/USD'])).rejects.toBeInstanceOf(ProviderUnavailableError);
    expect(await new AlpacaProvider({ keyId: 'K', secretKey: 'S' }, vi.fn()).fetchQuotes([])).toEqual({});
  });

  it('Twelve Data: the price and the previous close, with the key in a header', async () => {
    const body = { symbol: 'EUR/USD', close: '1.07044', previous_close: '1.07071', change: '-0.00027', last_quote_at: 1798192500, is_market_open: true };
    const fetchImpl = vi.fn().mockResolvedValue(json(body));
    const quotes = await new TwelveDataProvider([{ slot: 2, key: 'SECRETKEY' }], fetchImpl).fetchQuotes(['EUR/USD'], 2);
    expect(quotes['EUR/USD']).toEqual({ last: 1.07044, previousClose: 1.07071, at: 1798192500000 });
    expect(String(fetchImpl.mock.calls[0]![0])).not.toContain('SECRETKEY');
    expect((fetchImpl.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ Authorization: 'apikey SECRETKEY' });
  });

  it('Twelve Data: says which limit a key hit, and refuses an unexpected reply', async () => {
    const limited = new TwelveDataProvider('K', vi.fn().mockResolvedValue(json({ status: 'error', code: 429, message: 'You have run out of API credits for the day.' })));
    const error = await limited.fetchQuotes(['EUR/USD']).catch((e) => e);
    expect(error).toBeInstanceOf(ProviderLimitError);
    expect(error.resets).toBe('day');
    await expect(new TwelveDataProvider('K', vi.fn().mockResolvedValue(json({ status: 'error', code: 400, message: 'bad' }))).fetchQuotes(['EUR/USD'])).rejects.toBeInstanceOf(ProviderError);
    expect(await new TwelveDataProvider('K', vi.fn().mockResolvedValue(json({ close: '0', previous_close: '1' }))).fetchQuotes(['EUR/USD'])).toEqual({});
  });
});
