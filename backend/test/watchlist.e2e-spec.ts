import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_WATCHLIST, DEFAULT_WATCHLIST } from '../src/market-data/watchlist.js';
import { ACCEPTED, createApp } from './create-app.js';

describe('watchlist and quotes (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  let auth: { Authorization: string };
  let other: { Authorization: string };
  const http = () => request(ctx.app.getHttpServer());

  async function signIn(label: string) {
    const email = `${label}-${Date.now()}@example.com`;
    const password = 'a-long-test-password-1';
    await http().post('/auth/register').send({ email, password, ...ACCEPTED }).expect(201);
    const login = await http().post('/auth/login').send({ email, password }).expect(200);
    return { Authorization: `Bearer ${login.body.accessToken}` };
  }

  beforeAll(async () => {
    ctx = await createApp();
    auth = await signIn('watch-a');
    other = await signIn('watch-b');
    ctx.alpacaFake.quotes = { 'BTC/USD': { last: 50_000, previousClose: 49_000, at: Date.now() } };
    ctx.twelveFake.quotes = { 'EUR/USD': { last: 1.0704, previousClose: 1.0707, at: Date.now() } };
  });
  afterAll(async () => ctx.app.close());

  describe('quotes', () => {
    it('needs a signed-in user', async () => {
      await http().get('/market/quotes?symbols=BTCUSD').expect(401);
    });

    it('gives the price and the change since yesterday for the markets asked about', async () => {
      const res = await http().get('/market/quotes?symbols=btcusd,EURUSD').set(auth).expect(200);
      expect(res.body.quotes).toHaveLength(2);
      expect(res.body.quotes[0]).toMatchObject({ symbol: 'BTCUSD', last: 50_000, previousClose: 49_000, change: 1000, live: false, open: true });
      expect(res.body.quotes[0].changePercent).toBeCloseTo(2.04, 1);
      expect(res.body.quotes[1]).toMatchObject({ symbol: 'EURUSD', last: 1.0704 });
      expect(JSON.stringify(res.body)).not.toMatch(/apikey|bearer|secret/i);
    });

    it('turns a live price into the last price', async () => {
      ctx.alpacaLive.push('BTC/USD', 50_500);
      const res = await http().get('/market/quotes?symbols=BTCUSD').set(auth).expect(200);
      expect(res.body.quotes[0]).toMatchObject({ last: 50_500, change: 1500, live: true });
    });

    it('refuses what is malformed, and answers an unknown market with nothing, not an error', async () => {
      for (const bad of ['', 'symbols=', 'symbols=<script>', `symbols=${Array.from({ length: 41 }, (_, i) => `AB${i}`).join(',')}`, `symbols=${'A'.repeat(1100)}`]) {
        await http().get(`/market/quotes?${bad}`).set(auth).expect(400);
      }
      expect((await http().get('/market/quotes?symbols=NOTAMARKET').set(auth).expect(200)).body.quotes).toEqual([]);
    });
  });

  describe('the saved list', () => {
    const me = (headers: { Authorization: string }) => http().get('/auth/me').set(headers).expect(200);
    const save = (headers: { Authorization: string }, watchlist: unknown) => http().patch('/account/preferences').set(headers).send({ watchlist });

    it('starts as the default list', async () => {
      expect((await me(auth)).body.watchlist).toEqual([...DEFAULT_WATCHLIST]);
    });

    it('is saved to the account, in order, without repeats, and without markets we do not offer', async () => {
      const saved = await save(auth, ['SOLUSD', 'EURUSD', 'SOLUSD', 'NOTAMARKET', 'XAUUSD']).expect(200);
      expect(saved.body.watchlist).toEqual(['SOLUSD', 'EURUSD', 'XAUUSD']);
      expect((await me(auth)).body.watchlist).toEqual(['SOLUSD', 'EURUSD', 'XAUUSD']);
      expect((await me(other)).body.watchlist).toEqual([...DEFAULT_WATCHLIST]); // each person has their own
    });

    it('can be emptied, and stays empty', async () => {
      expect((await save(auth, []).expect(200)).body.watchlist).toEqual([]);
      expect((await me(auth)).body.watchlist).toEqual([]);
    });

    it('refuses a list that is too long or has nonsense in it', async () => {
      const ids = ['BTCUSD', 'ETHUSD', 'SOLUSD', 'XRPUSD', 'ADAUSD', 'DOGEUSD', 'EURUSD', 'GBPUSD', 'GBPJPY', 'CHFJPY', 'AUDUSD', 'CADJPY', 'XAUUSD', 'LTCUSD', 'LINKUSD', 'UNIUSD', 'DOTUSD', 'AVAXUSD', 'BCHUSD', 'AAVEUSD', 'ARBUSD', 'BATUSD', 'BONKUSD', 'CRVUSD', 'FILUSD', 'GRTUSD', 'HYPEUSD', 'LDOUSD', 'ONDOUSD', 'PEPEUSD', 'POLUSD'];
      expect(ids.length).toBeGreaterThan(MAX_WATCHLIST);
      await save(auth, ids).expect(400);
      await save(auth, ['<script>']).expect(400);
      await save(auth, 'BTCUSD').expect(400);
      await save(auth, [5]).expect(400);
    });
  });
});
