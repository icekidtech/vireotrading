// End-to-end tests for each kind of drawing: that it saves with its own shape of data, and that wrong data is refused.
// (In a file of their own because the app limits how many requests one address may make a minute.)

import type { PGlite } from '@electric-sql/pglite';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service.js';
import { createApp } from './create-app.js';

const PASSWORD = 'correct horse battery';
const style = { color: '#f5c542', width: 2, line: 'solid' };

describe('drawing kinds (e2e)', () => {
  let app: INestApplication;
  let client: PGlite;

  beforeAll(async () => {
    ({ app, client } = await createApp());
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });

  const as = (who: { token: string }) => ({
    get: (path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${who.token}`),
    post: (path: string, body: object) => request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${who.token}`).send(body),
    patch: (path: string, body: object) => request(app.getHttpServer()).patch(path).set('Authorization', `Bearer ${who.token}`).send(body),
  });

  describe('rays, extended lines and vertical lines', () => {
    const two = { start: { time: 1_700_000_000, price: 2000 }, end: { time: 1_700_864_000, price: 2100 } };

    it('saves, lists and moves each kind with its own shape of data', async () => {
      const pat = await app.get(AuthService).register('pat@example.com', PASSWORD);
      const token = { token: pat.accessToken };
      const ray = (await as(token).post('/drawings', { symbol: 'XAUUSD', kind: 'ray', data: two, style }).expect(201)).body;
      const extended = (await as(token).post('/drawings', { symbol: 'XAUUSD', kind: 'extended-line', data: two, style }).expect(201)).body;
      const vertical = (await as(token).post('/drawings', { symbol: 'XAUUSD', kind: 'vertical-line', data: { time: 1_700_000_000 }, style }).expect(201)).body;
      expect([ray.kind, extended.kind, vertical.kind]).toEqual(['ray', 'extended-line', 'vertical-line']);

      const moved = await as(token).patch(`/drawings/${vertical.id}`, { data: { time: 1_701_000_000 } }).expect(200);
      expect(moved.body.data).toEqual({ time: 1_701_000_000 });
      expect((await as(token).get('/drawings?symbol=XAUUSD')).body.drawings).toHaveLength(3);
    });

    it('refuses the wrong data for a kind', async () => {
      const quin = await app.get(AuthService).register('quin@example.com', PASSWORD);
      const send = (kind: string, data: object) => as({ token: quin.accessToken }).post('/drawings', { symbol: 'XAUUSD', kind, data, style });
      await send('vertical-line', two).expect(400);
      await send('vertical-line', { time: -5 }).expect(400);
      await send('vertical-line', { price: 10 }).expect(400);
      await send('ray', { time: 1_700_000_000 }).expect(400);
      await send('extended-line', { start: two.start }).expect(400);
    });
  });

  describe('fibonacci retracement', () => {
    const two = { start: { time: 1_700_000_000, price: 2000 }, end: { time: 1_700_864_000, price: 2100 } };
    const fib = (levels: unknown) => ({ symbol: 'XAUUSD', kind: 'fib-retracement', data: { ...two, levels }, style });

    it('saves its levels, and a change of levels is kept', async () => {
      const rue = await app.get(AuthService).register('rue@example.com', PASSWORD);
      const token = { token: rue.accessToken };
      const made = (await as(token).post('/drawings', fib([0, 0.5, 0.618, 1])).expect(201)).body;
      expect(made.data.levels).toEqual([0, 0.5, 0.618, 1]);
      const changed = await as(token).patch(`/drawings/${made.id}`, { data: { ...two, levels: [0.382, 0.618] } }).expect(200);
      expect(changed.body.data.levels).toEqual([0.382, 0.618]);
      expect((await as(token).get('/drawings?symbol=XAUUSD')).body.drawings[0].data.levels).toEqual([0.382, 0.618]);
    });

    it('refuses levels that are not on offer, repeated, missing or too many', async () => {
      const sam = await app.get(AuthService).register('sam@example.com', PASSWORD);
      const send = (body: object) => as({ token: sam.accessToken }).post('/drawings', body);
      for (const levels of [[], [0.5, 0.5], [0.123], [-1], '0.5', Array.from({ length: 13 }, () => 0.5)]) await send(fib(levels)).expect(400);
      await send({ symbol: 'XAUUSD', kind: 'fib-retracement', data: two, style }).expect(400); // no levels
    });
  });

  describe('rectangles', () => {
    const two = { start: { time: 1_700_000_000, price: 2000 }, end: { time: 1_700_864_000, price: 2100 } };
    const box = (extra: object = {}, look: object = {}) => ({ symbol: 'XAUUSD', kind: 'rectangle', data: { ...two, ...extra }, style: { ...style, ...look } });

    it('saves corners, fill and extend-right, and changes the fill on its own', async () => {
      const tia = await app.get(AuthService).register('tia@example.com', PASSWORD);
      const token = { token: tia.accessToken };
      const made = (await as(token).post('/drawings', box({ extendRight: true }, { fill: '#4a90ff', fillOpacity: 0.3 })).expect(201)).body;
      expect(made.data.extendRight).toBe(true);
      expect(made.style).toMatchObject({ fill: '#4a90ff', fillOpacity: 0.3, color: '#f5c542' });

      const faded = await as(token).patch(`/drawings/${made.id}`, { style: { fillOpacity: 0.05 } }).expect(200);
      expect(faded.body.style).toMatchObject({ fill: '#4a90ff', fillOpacity: 0.05, width: 2 }); // the rest of the look is kept
      const resized = await as(token).patch(`/drawings/${made.id}`, { data: { ...two, end: { time: 1_701_000_000, price: 2200 } } }).expect(200);
      expect(resized.body.data.end.price).toBe(2200);
      expect(resized.body.data.extendRight).toBeUndefined(); // data is replaced as sent, so the switch has to be sent too
    });

    it('refuses a fill that is not a colour or an opacity outside 0 to 1, and a missing corner', async () => {
      const una = await app.get(AuthService).register('una@example.com', PASSWORD);
      const send = (body: object) => as({ token: una.accessToken }).post('/drawings', body);
      await send(box({}, { fill: 'blue' })).expect(400);
      await send(box({}, { fillOpacity: 2 })).expect(400);
      await send(box({}, { fillOpacity: -1 })).expect(400);
      await send({ symbol: 'XAUUSD', kind: 'rectangle', data: { start: two.start }, style }).expect(400);
      await send(box({ extendRight: 'yes' })).expect(400);
    });
  });

  describe('fair value gaps and breaker blocks', () => {
    const two = { start: { time: 1_700_000_000, price: 2000 }, end: { time: 1_700_864_000, price: 2100 } };

    it('save with a direction, and flipping the direction changes the data and the colours in one request', async () => {
      const val = await app.get(AuthService).register('val@example.com', PASSWORD);
      const token = { token: val.accessToken };
      const gap = (await as(token).post('/drawings', { symbol: 'XAUUSD', kind: 'fvg', data: { ...two, extendRight: true, bias: 'bullish' }, style: { ...style, color: '#2ebd85', fill: '#2ebd85', fillOpacity: 0.2 } }).expect(201)).body;
      const block = (await as(token).post('/drawings', { symbol: 'XAUUSD', kind: 'breaker-block', data: { ...two, bias: 'bearish' }, style }).expect(201)).body;
      expect([gap.kind, block.kind]).toEqual(['fvg', 'breaker-block']);

      const flipped = await as(token).patch(`/drawings/${gap.id}`, { data: { ...two, extendRight: true, bias: 'bearish' }, style: { color: '#f6465d', fill: '#f6465d' } }).expect(200);
      expect(flipped.body.data.bias).toBe('bearish');
      expect(flipped.body.style).toMatchObject({ color: '#f6465d', fill: '#f6465d', fillOpacity: 0.2, width: 2 });
    });

    it('refuses a direction that is not bullish or bearish', async () => {
      const wes = await app.get(AuthService).register('wes@example.com', PASSWORD);
      const send = (kind: string, bias: unknown) => as({ token: wes.accessToken }).post('/drawings', { symbol: 'XAUUSD', kind, data: { ...two, bias }, style });
      await send('fvg', 'sideways').expect(400);
      await send('breaker-block', 5).expect(400);
    });
  });

  describe('fibonacci extension', () => {
    const pts = { a: { time: 1_700_000_000, price: 2000 }, b: { time: 1_700_300_000, price: 2100 }, c: { time: 1_700_500_000, price: 2060 } };
    const ext = (levels: unknown, extra: object = {}) => ({ symbol: 'XAUUSD', kind: 'fib-extension', data: { ...pts, levels, ...extra }, style });

    it('saves three points and its levels, and a retracement can be told to extend right', async () => {
      const xia = await app.get(AuthService).register('xia@example.com', PASSWORD);
      const token = { token: xia.accessToken };
      const made = (await as(token).post('/drawings', ext([0, 0.618, 1, 1.618], { extendRight: true })).expect(201)).body;
      expect(made.data).toMatchObject({ ...pts, levels: [0, 0.618, 1, 1.618], extendRight: true });
      const changed = await as(token).patch(`/drawings/${made.id}`, { data: { ...pts, levels: [1, 2.618], extendRight: false } }).expect(200);
      expect(changed.body.data).toMatchObject({ levels: [1, 2.618], extendRight: false });

      const two = { start: pts.a, end: pts.b };
      const retr = (await as(token).post('/drawings', { symbol: 'XAUUSD', kind: 'fib-retracement', data: { ...two, levels: [0, 0.5, 1], extendRight: true }, style }).expect(201)).body;
      expect(retr.data.extendRight).toBe(true);
    });

    it('refuses a missing C, levels that are not offered, repeats and too many', async () => {
      const yan = await app.get(AuthService).register('yan@example.com', PASSWORD);
      const send = (body: object) => as({ token: yan.accessToken }).post('/drawings', body);
      for (const levels of [[], [1, 1], [0.123], [5], '1', Array.from({ length: 15 }, () => 1)]) await send(ext(levels)).expect(400);
      await send({ symbol: 'XAUUSD', kind: 'fib-extension', data: { a: pts.a, b: pts.b, levels: [1] }, style }).expect(400);
    });
  });

  describe('the other Fibonacci tools', () => {
    const a = { time: 1_700_000_000, price: 2000 };
    const b = { time: 1_700_300_000, price: 2100 };
    const c = { time: 1_700_500_000, price: 2060 };
    const kinds: [string, object][] = [
      ['fib-channel', { a, b, c, levels: [0, 0.5, 1, 4.236], extendRight: true }],
      ['fib-fan', { start: a, end: b, levels: [0, 0.25, 0.75, 1], extendRight: true }],
      ['fib-time-zones', { start: a, end: b, levels: [0, 1, 2, 3, 5, 8, 144] }],
      ['fib-circles', { start: a, end: b, levels: [0.236, 1, 4.236] }],
      ['fib-spiral', { start: a, end: b, clockwise: true }],
    ];

    it('save with their own shape of data, list back, and take a change of data', async () => {
      const zed = await app.get(AuthService).register('zed@example.com', PASSWORD);
      const token = { token: zed.accessToken };
      for (const [kind, data] of kinds) {
        const made = (await as(token).post('/drawings', { symbol: 'XAUUSD', kind, data, style }).expect(201)).body;
        expect(made.kind).toBe(kind);
        expect(made.data).toMatchObject(data);
        const moved = { ...data, ...('start' in data ? { end: { ...b, price: 2222 } } : { c: { ...c, price: 2222 } }) };
        const changed = await as(token).patch(`/drawings/${made.id}`, { data: moved }).expect(200);
        expect(changed.body.data).toMatchObject(moved);
      }
      expect((await as(token).get('/drawings?symbol=XAUUSD')).body.drawings.map((d: { kind: string }) => d.kind)).toEqual(kinds.map(([kind]) => kind));
    });

    it('refuse levels that are not on offer for that tool, repeats, none, and missing points', async () => {
      const ada = await app.get(AuthService).register('ada@example.com', PASSWORD);
      const send = (kind: string, data: object) => as({ token: ada.accessToken }).post('/drawings', { symbol: 'XAUUSD', kind, data, style });
      await send('fib-channel', { a, b, c, levels: [0.65] }).expect(400); // a retracement level
      await send('fib-channel', { a, b, levels: [0, 1] }).expect(400);
      await send('fib-fan', { start: a, end: b, levels: [0.4] }).expect(400);
      await send('fib-fan', { start: a, end: b, levels: [] }).expect(400);
      await send('fib-time-zones', { start: a, end: b, levels: [4] }).expect(400);
      await send('fib-time-zones', { start: a, end: b, levels: [1, 1] }).expect(400);
      await send('fib-circles', { start: a, end: b, levels: [0] }).expect(400);
      await send('fib-spiral', { start: a, end: b, clockwise: 'yes' }).expect(400);
      await send('fib-spiral', { start: a }).expect(400);
    });
  });

  describe('long and short positions', () => {
    const entry = { time: 1_700_000_000, price: 2000 };
    const long = { entry, stopPrice: 1950, targetPrice: 2100, endTime: 1_700_900_000 };
    const short = { entry, stopPrice: 2050, targetPrice: 1900, endTime: 1_700_900_000 };

    it('save the entry, stop, target and end, and take a change of prices', async () => {
      const bea = await app.get(AuthService).register('bea@example.com', PASSWORD);
      const token = { token: bea.accessToken };
      const buy = (await as(token).post('/drawings', { symbol: 'XAUUSD', kind: 'long-position', data: long, style }).expect(201)).body;
      const sell = (await as(token).post('/drawings', { symbol: 'XAUUSD', kind: 'short-position', data: short, style }).expect(201)).body;
      expect([buy.kind, sell.kind]).toEqual(['long-position', 'short-position']);
      const moved = await as(token).patch(`/drawings/${buy.id}`, { data: { ...long, targetPrice: 2200, stopPrice: 1980 } }).expect(200);
      expect(moved.body.data).toMatchObject({ targetPrice: 2200, stopPrice: 1980 });
    });

    it('refuse a position the wrong way round, or ending before it starts, also when changed', async () => {
      const cyd = await app.get(AuthService).register('cyd@example.com', PASSWORD);
      const token = { token: cyd.accessToken };
      const send = (kind: string, data: object) => as(token).post('/drawings', { symbol: 'XAUUSD', kind, data, style });
      await send('long-position', short).expect(400); // a short's prices on a long
      await send('short-position', long).expect(400);
      await send('long-position', { ...long, stopPrice: 2000 }).expect(400); // stop at the entry
      await send('long-position', { ...long, targetPrice: 1990 }).expect(400);
      await send('long-position', { ...long, endTime: entry.time }).expect(400);
      await send('long-position', { entry }).expect(400);
      await send('long-position', { ...long, stopPrice: -1 }).expect(400);
      const made = (await send('long-position', long).expect(201)).body;
      await as(token).patch(`/drawings/${made.id}`, { data: { ...long, stopPrice: 2100 } }).expect(400); // stop moved above the entry
    });
  });

  describe('curves', () => {
    const a = { time: 1_700_000_000, price: 2000 };
    const b = { time: 1_700_300_000, price: 2100 };
    const c = { time: 1_700_150_000, price: 2090 };

    it('save three points, and bending the curve (moving C) is kept', async () => {
      const dot = await app.get(AuthService).register('dot@example.com', PASSWORD);
      const token = { token: dot.accessToken };
      const made = (await as(token).post('/drawings', { symbol: 'XAUUSD', kind: 'curve', data: { a, b, c }, style }).expect(201)).body;
      expect(made.data).toEqual({ a, b, c });
      const bent = await as(token).patch(`/drawings/${made.id}`, { data: { a, b, c: { ...c, price: 2150 } } }).expect(200);
      expect(bent.body.data.c.price).toBe(2150);
    });

    it('refuse a missing point or a bad one', async () => {
      const eli = await app.get(AuthService).register('eli@example.com', PASSWORD);
      const send = (data: object) => as({ token: eli.accessToken }).post('/drawings', { symbol: 'XAUUSD', kind: 'curve', data, style });
      await send({ a, b }).expect(400);
      await send({ a, b, c: { time: -1, price: 5 } }).expect(400);
      await send({ a, b, c: { time: 1, price: 0 } }).expect(400);
      await send({ start: a, end: b }).expect(400);
    });
  });
});
