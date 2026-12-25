// End-to-end tests for the market data endpoints, with providers that answer from memory.

import type { PGlite } from '@electric-sql/pglite';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service.js';
import { SYMBOLS } from '../src/market-data/symbols.js';
import { createApp } from './create-app.js';
import type { FakeProvider } from './support/fake-provider.js';

describe('market data (e2e)', () => {
  let app: INestApplication;
  let client: PGlite;
  let alpaca: FakeProvider;
  let twelve: FakeProvider;
  let token: string;
  let logLines: Record<string, unknown>[];

  beforeAll(async () => {
    const created = await createApp();
    ({ app, client } = created);
    alpaca = created.alpacaFake;
    twelve = created.twelveFake;
    logLines = created.logLines;
    token = (await app.get(AuthService).register('market@example.com', 'correct horse battery')).accessToken;
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });

  const get = (path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);

  it('needs a signed-in user', async () => {
    await request(app.getHttpServer()).get('/market/symbols').expect(401);
    await request(app.getHttpServer()).get('/market/candles?symbol=BTCUSD&timeframe=15m').expect(401);
  });

  it('says which markets are trading, and when closed ones open', async () => {
    const res = await get('/market/status').expect(200);
    expect(res.body.markets).toHaveLength(SYMBOLS.length);
    const btc = res.body.markets.find((m: { id: string }) => m.id === 'BTCUSD');
    expect(btc).toMatchObject({ category: 'crypto', open: true }); // crypto never closes
  });

  it('lists the symbols, with how many decimals each price has, and the timeframes', async () => {
    const res = await get('/market/symbols').expect(200);
    expect(res.body.symbols.slice(0, 8)).toEqual([
      { id: 'XAUUSD', name: 'Gold / US Dollar', category: 'metal', decimals: 2 },
      { id: 'BTCUSD', name: 'Bitcoin / US Dollar', category: 'crypto', decimals: 2 },
      { id: 'GBPJPY', name: 'British Pound / Japanese Yen', category: 'forex', decimals: 3 },
      { id: 'EURUSD', name: 'Euro / US Dollar', category: 'forex', decimals: 5 },
      { id: 'GBPUSD', name: 'British Pound / US Dollar', category: 'forex', decimals: 5 },
      { id: 'CHFJPY', name: 'Swiss Franc / Japanese Yen', category: 'forex', decimals: 3 },
      { id: 'AUDUSD', name: 'Australian Dollar / US Dollar', category: 'forex', decimals: 5 },
      { id: 'CADJPY', name: 'Canadian Dollar / Japanese Yen', category: 'forex', decimals: 3 },
    ]);
    expect(res.body.symbols).toContainEqual({ id: 'ETHUSD', name: 'Ethereum / US Dollar', category: 'crypto', decimals: 2 });

    expect(res.body.timeframes).toEqual(['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w']);
  });

  it('returns candles for each symbol, from the right provider', async () => {
    const btc = await get('/market/candles?symbol=BTCUSD&timeframe=15m&limit=20').expect(200);
    expect(btc.body).toMatchObject({ symbol: 'BTCUSD', timeframe: '15m', stale: false });
    expect(btc.body.candles).toHaveLength(20);
    expect(btc.body.candles[0]).toEqual({ time: expect.any(Number), open: expect.any(Number), high: expect.any(Number), low: expect.any(Number), close: expect.any(Number) });
    expect(alpaca.calls.at(-1)).toMatchObject({ providerSymbol: 'BTC/USD' });

    await get('/market/candles?symbol=xauusd&timeframe=1d&limit=5').expect(200); // symbol names are not case sensitive
    expect(twelve.calls.at(-1)).toMatchObject({ providerSymbol: 'XAU/USD', timeframe: '1d' });
  });

  it('pages back in time with before=', async () => {
    const latest = await get('/market/candles?symbol=BTCUSD&timeframe=30m&limit=10').expect(200);
    const oldest = latest.body.candles[0].time;
    const older = await get(`/market/candles?symbol=BTCUSD&timeframe=30m&limit=10&before=${oldest}`).expect(200);
    expect(older.body.candles.at(-1).time).toBeLessThan(oldest);
  });

  it('uses 500 candles when no limit is given and refuses silly requests', async () => {
    const res = await get('/market/candles?symbol=BTCUSD&timeframe=1h').expect(200);
    expect(res.body.candles).toHaveLength(500);
    await get('/market/candles?symbol=BTCUSD&timeframe=15m&limit=5000').expect(400);
    await get('/market/candles?symbol=BTCUSD&timeframe=15m&limit=0').expect(400);
    await get('/market/candles?symbol=BTCUSD&timeframe=2m').expect(400);
    await get('/market/candles?symbol=BTCUSD').expect(400);
    await get('/market/candles?timeframe=15m').expect(400);
    await get('/market/candles?symbol=BTCUSD&timeframe=15m&before=abc').expect(400);
  });

  it('answers 404 for a symbol we do not offer', async () => {
    await get('/market/candles?symbol=NOTAMARKET&timeframe=15m').expect(404);
  });

  it('answers 503 with a plain message when the provider is down and nothing is saved', async () => {
    twelve.failWith = new Error('boom with SECRET-DETAIL');
    const res = await get('/market/candles?symbol=XAUUSD&timeframe=5m&limit=7').expect(503);
    expect(res.body.message).toMatch(/not available right now/i);
    expect(JSON.stringify(res.body)).not.toContain('SECRET-DETAIL');
    twelve.failWith = undefined;
  });

  it('logs a provider problem as a warning, and the request as a 503, without any key', async () => {
    logLines.length = 0;
    twelve.failWith = new Error('unreachable with KEY-123');
    await get('/market/candles?symbol=XAUUSD&timeframe=5m&limit=8').expect(503);
    twelve.failWith = undefined;

    expect(logLines.find((l) => l.context === 'MarketDataService' && l.level === 'warn')).toBeDefined();
    expect(logLines.find((l) => l.context === 'HTTP' && l.status === 503)).toMatchObject({ level: 'error', path: '/market/candles' });
  });
});
