// End-to-end tests for indicators: saving, changing and removing them, and that they stay private.

import type { PGlite } from '@electric-sql/pglite';
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service.js';
import { indicators, users } from '../src/db/schema.js';
import { IndicatorsService, MAX_INDICATORS_PER_USER, MAX_INDICATOR_WRITES_PER_MINUTE } from '../src/indicators/indicators.service.js';
import { createApp } from './create-app.js';

const PASSWORD = 'correct horse battery';
const style = { color: '#f5c542', width: 2, line: 'solid' };
const params = { type: 'sma', period: 20, source: 'close' };
const ma = (extra: object = {}) => ({ kind: 'moving-average', params, style, ...extra });

describe('indicators (e2e)', () => {
  let app: INestApplication;
  let db: Awaited<ReturnType<typeof createApp>>['db'];
  let client: PGlite;
  let alice: { id: string; token: string };
  let bob: { id: string; token: string };

  beforeAll(async () => {
    ({ app, db, client } = await createApp());
    const a = await app.get(AuthService).register('alice@example.com', PASSWORD);
    const b = await app.get(AuthService).register('bob@example.com', PASSWORD);
    alice = { id: a.user.id, token: a.accessToken };
    bob = { id: b.user.id, token: b.accessToken };
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });

  const as = (who: { token: string }) => ({
    get: (path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${who.token}`),
    post: (path: string, body: object) => request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${who.token}`).send(body),
    patch: (path: string, body: object) => request(app.getHttpServer()).patch(path).set('Authorization', `Bearer ${who.token}`).send(body),
    del: (path: string) => request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${who.token}`),
  });

  it('needs a signed-in user for everything', async () => {
    const http = () => request(app.getHttpServer());
    await http().get('/indicators').expect(401);
    await http().post('/indicators').send(ma()).expect(401);
    await http().patch('/indicators/6f0e9a52-7b0b-4f6e-9a60-1d2b1a6d0a11').send({ visible: false }).expect(401);
    await http().delete('/indicators/6f0e9a52-7b0b-4f6e-9a60-1d2b1a6d0a11').expect(401);
  });

  it('saves a moving average and lists it back, oldest first, switched on', async () => {
    const first = await as(alice).post('/indicators', ma()).expect(201);
    expect(first.body).toMatchObject({ kind: 'moving-average', params, style, visible: true });
    const second = await as(alice).post('/indicators', ma({ params: { type: 'ema', period: 50, source: 'hl2' } })).expect(201);
    const list = await as(alice).get('/indicators').expect(200);
    expect(list.body.indicators.map((i: { id: string }) => i.id)).toEqual([first.body.id, second.body.id]);
  });

  it('changes the settings, the look and the on/off switch, keeping what was not changed', async () => {
    const made = (await as(bob).post('/indicators', ma()).expect(201)).body;
    const edited = await as(bob).patch(`/indicators/${made.id}`, { params: { type: 'wma', period: 9, source: 'open' }, style: { color: '#4a90ff' } }).expect(200);
    expect(edited.body.params).toEqual({ type: 'wma', period: 9, source: 'open' });
    expect(edited.body.style).toEqual({ color: '#4a90ff', width: 2, line: 'solid' });
    const off = await as(bob).patch(`/indicators/${made.id}`, { visible: false }).expect(200);
    expect(off.body).toMatchObject({ visible: false, params: { type: 'wma' } });
    await as(bob).del(`/indicators/${made.id}`).expect(204);
    await as(bob).del(`/indicators/${made.id}`).expect(404);
  });

  describe('privacy', () => {
    it('shows nobody else\'s indicators, and treats them as not found to change or delete', async () => {
      const mine = (await as(alice).post('/indicators', ma({ id: crypto.randomUUID() })).expect(201)).body;
      expect((await as(bob).get('/indicators').expect(200)).body.indicators.some((i: { id: string }) => i.id === mine.id)).toBe(false);
      await as(bob).patch(`/indicators/${mine.id}`, { visible: false }).expect(404);
      await as(bob).del(`/indicators/${mine.id}`).expect(404);
      expect((await as(alice).get('/indicators')).body.indicators.find((i: { id: string }) => i.id === mine.id).visible).toBe(true);
    });

    it('does not let someone claim an indicator by sending its id', async () => {
      const mine = (await as(alice).post('/indicators', ma({ id: crypto.randomUUID() })).expect(201)).body;
      await as(bob).post('/indicators', ma({ id: mine.id })).expect(409);
    });

    it('removes a person\'s indicators when their account is deleted', async () => {
      const [cy] = await db.insert(users).values({ email: 'cy@example.com', passwordHash: 'x' }).returning({ id: users.id });
      await db.insert(indicators).values({ userId: cy!.id, kind: 'moving-average', params, style });
      await db.delete(users).where(eq(users.id, cy!.id));
      expect(await db.select().from(indicators).where(eq(indicators.userId, cy!.id))).toHaveLength(0);
    });
  });

  it('creates once when the same request is sent twice (the page chooses the id)', async () => {
    const id = crypto.randomUUID();
    const one = await as(alice).post('/indicators', ma({ id })).expect(201);
    const again = await as(alice).post('/indicators', ma({ id })).expect(201);
    expect(again.body.id).toBe(one.body.id);
    expect((await as(alice).get('/indicators')).body.indicators.filter((i: { id: string }) => i.id === id)).toHaveLength(1);
  });

  describe('what is refused', () => {
    const send = (body: object) => as(alice).post('/indicators', body);

    it('unknown kinds and settings that make no sense', async () => {
      await send({ ...ma(), kind: 'stochastic' }).expect(400);
      for (const bad of [
        { type: 'sma', period: 0, source: 'close' },
        { type: 'sma', period: 501, source: 'close' },
        { type: 'sma', period: 2.5, source: 'close' },
        { type: 'hull', period: 20, source: 'close' },
        { type: 'sma', period: 20, source: 'volume' },
        { type: 'sma', period: 20 },
        {},
      ]) {
        await send(ma({ params: bad })).expect(400);
      }
    });

    it('a look outside the allowed set', async () => {
      for (const bad of [{ color: 'red', width: 2, line: 'solid' }, { color: '#f5c542', width: 9, line: 'solid' }, { color: '#f5c542', width: 2, line: 'wavy' }, { color: '#f5c542' }]) {
        await send(ma({ style: bad })).expect(400);
      }
    });

    it('changes that are empty or wrong', async () => {
      const made = (await send(ma()).expect(201)).body;
      await as(alice).patch(`/indicators/${made.id}`, {}).expect(400);
      await as(alice).patch(`/indicators/${made.id}`, { params: { type: 'sma', period: 0, source: 'close' } }).expect(400);
      await as(alice).patch(`/indicators/${made.id}`, { style: { width: 9 } }).expect(400);
      await as(alice).patch('/indicators/not-an-id', { visible: false }).expect(400);
    });
  });

  it(`stops at ${MAX_INDICATORS_PER_USER} indicators for one person`, async () => {
    const dee = await app.get(AuthService).register('dee@example.com', PASSWORD);
    const token = { token: dee.accessToken };
    const service = app.get(IndicatorsService);
    for (let i = 0; i < MAX_INDICATORS_PER_USER; i++) await service.create(dee.user.id, { kind: 'moving-average', params: { ...params, period: i + 1 }, style: { color: '#f5c542', width: 2, line: 'solid' } });
    await as(token).post('/indicators', ma()).expect(409);
  });

  it(`allows ${MAX_INDICATOR_WRITES_PER_MINUTE} changes a minute per person, then asks them to slow down`, async () => {
    const eve = await app.get(AuthService).register('eve@example.com', PASSWORD);
    const service = app.get(IndicatorsService);
    const made = await service.create(eve.user.id, { kind: 'moving-average', params, style: { color: '#f5c542', width: 2, line: 'solid' } });
    for (let i = 1; i < MAX_INDICATOR_WRITES_PER_MINUTE; i++) await service.update(eve.user.id, made.id, { visible: i % 2 === 0 });
    await expect(service.update(eve.user.id, made.id, { visible: true })).rejects.toMatchObject({ status: 429 });
  }, 60_000);

  describe('the other indicators', () => {
    const settings: [string, object][] = [
      ['rsi', { period: 14, source: 'close' }],
      ['macd', { fast: 12, slow: 26, signal: 9, source: 'close' }],
      ['bollinger', { period: 20, multiplier: 2, source: 'close' }],
      ['volume', {}],
      ['vwap', { anchor: 'day' }],
    ];

    it('saves each kind with its own settings, and a second colour where there are two lines', async () => {
      const fay = await app.get(AuthService).register('fay-ind@example.com', PASSWORD);
      const token = { token: fay.accessToken };
      for (const [kind, kindParams] of settings) {
        const made = await as(token).post('/indicators', { kind, params: kindParams, style: { ...style, color2: '#ff9f43' } }).expect(201);
        expect(made.body).toMatchObject({ kind, params: kindParams, style: { color2: '#ff9f43' }, visible: true });
      }
      const list = (await as(token).get('/indicators').expect(200)).body.indicators;
      expect(list.map((i: { kind: string }) => i.kind)).toEqual(settings.map(([kind]) => kind));
      const macd = list.find((i: { kind: string }) => i.kind === 'macd');
      const edited = await as(token).patch(`/indicators/${macd.id}`, { params: { fast: 5, slow: 35, signal: 5, source: 'hl2' }, style: { color2: '#a56bff' } }).expect(200);
      expect(edited.body.params).toEqual({ fast: 5, slow: 35, signal: 5, source: 'hl2' });
      expect(edited.body.style.color2).toBe('#a56bff');
    });

    it('refuses settings that make no sense for the kind, also when changed', async () => {
      const gus = await app.get(AuthService).register('gus-ind@example.com', PASSWORD);
      const token = { token: gus.accessToken };
      const send = (kind: string, bad: object) => as(token).post('/indicators', { kind, params: bad, style });
      await send('rsi', { period: 1, source: 'close' }).expect(400);
      await send('rsi', { period: 14 }).expect(400);
      await send('macd', { fast: 26, slow: 12, signal: 9, source: 'close' }).expect(400); // fast must be shorter than slow
      await send('macd', { fast: 12, slow: 26, signal: 0, source: 'close' }).expect(400);
      await send('bollinger', { period: 20, multiplier: 0, source: 'close' }).expect(400);
      await send('bollinger', { period: 20, multiplier: 11, source: 'close' }).expect(400);
      await send('vwap', { anchor: 'hour' }).expect(400);
      await send('vwap', {}).expect(400);
      await as(token).post('/indicators', { kind: 'rsi', params: { period: 14, source: 'close' }, style: { ...style, color2: 'orange' } }).expect(400);
      const made = (await as(token).post('/indicators', { kind: 'macd', params: { fast: 12, slow: 26, signal: 9, source: 'close' }, style }).expect(201)).body;
      await as(token).patch(`/indicators/${made.id}`, { params: { fast: 30, slow: 20, signal: 9, source: 'close' } }).expect(400);
      await as(token).patch(`/indicators/${made.id}`, { params: { period: 14, source: 'close' } }).expect(400); // another kind's settings
    });
  });
});
