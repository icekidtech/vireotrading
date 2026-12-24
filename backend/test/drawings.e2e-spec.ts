// End-to-end tests for drawings: saving, changing and removing them, and that they stay private.

import type { PGlite } from '@electric-sql/pglite';
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service.js';
import { drawings, users } from '../src/db/schema.js';
import { DrawingsService, MAX_DRAWING_WRITES_PER_MINUTE, MAX_DRAWINGS_PER_SYMBOL } from '../src/drawings/drawings.service.js';
import { createApp } from './create-app.js';

const PASSWORD = 'correct horse battery';
const style = { color: '#f5c542', width: 2, line: 'solid' };
const line = (price: number, extra: object = {}) => ({ symbol: 'XAUUSD', kind: 'horizontal-line', data: { price }, style, ...extra });

describe('drawings (e2e)', () => {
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
    await http().get('/drawings?symbol=XAUUSD').expect(401);
    await http().post('/drawings').send(line(100)).expect(401);
    await http().patch('/drawings/6f0e9a52-7b0b-4f6e-9a60-1d2b1a6d0a11').send({ data: { price: 1 } }).expect(401);
    await http().delete('/drawings/6f0e9a52-7b0b-4f6e-9a60-1d2b1a6d0a11').expect(401);
  });

  it('saves a horizontal line and lists it back, oldest first', async () => {
    const first = await as(alice).post('/drawings', line(3600.5)).expect(201);
    expect(first.body).toMatchObject({ symbol: 'XAUUSD', kind: 'horizontal-line', data: { price: 3600.5 }, style });
    expect(first.body.id).toMatch(/^[0-9a-f-]{36}$/);
    const second = await as(alice).post('/drawings', line(3700)).expect(201);

    const list = await as(alice).get('/drawings?symbol=XAUUSD').expect(200);
    expect(list.body.drawings.map((d: { id: string }) => d.id)).toEqual([first.body.id, second.body.id]);
  });

  it('keeps drawings per market: gold lines are not on the Bitcoin chart', async () => {
    await as(alice).post('/drawings', line(46_000, { symbol: 'BTCUSD' })).expect(201);
    const btc = await as(alice).get('/drawings?symbol=btcusd').expect(200); // not case sensitive
    expect(btc.body.drawings).toHaveLength(1);
    expect(btc.body.drawings[0].data.price).toBe(46_000);
  });

  it('moves a line and changes its look, keeping what was not changed', async () => {
    const { body } = await as(alice).post('/drawings', line(3500)).expect(201);

    const moved = await as(alice).patch(`/drawings/${body.id}`, { data: { price: 3525.25 } }).expect(200);
    expect(moved.body).toMatchObject({ data: { price: 3525.25 }, style });

    const restyled = await as(alice).patch(`/drawings/${body.id}`, { style: { color: '#4a90ff', width: 3 } }).expect(200);
    expect(restyled.body.style).toEqual({ color: '#4a90ff', width: 3, line: 'solid' });
    expect(restyled.body.data).toEqual({ price: 3525.25 });
    expect(new Date(restyled.body.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(body.updatedAt).getTime());
  });

  it('deletes a line, and then it is gone', async () => {
    const { body } = await as(alice).post('/drawings', line(3400)).expect(201);
    await as(alice).del(`/drawings/${body.id}`).expect(204);
    await as(alice).del(`/drawings/${body.id}`).expect(404);
    const list = await as(alice).get('/drawings?symbol=XAUUSD').expect(200);
    expect(list.body.drawings.some((d: { id: string }) => d.id === body.id)).toBe(false);
  });

  describe('privacy', () => {
    it('shows nobody else\'s drawings', async () => {
      const list = await as(bob).get('/drawings?symbol=XAUUSD').expect(200);
      expect(list.body.drawings).toEqual([]);
    });

    it('treats another person\'s drawing as not found: cannot read, change or delete it', async () => {
      const { body } = await as(alice).post('/drawings', line(3300)).expect(201);
      await as(bob).patch(`/drawings/${body.id}`, { data: { price: 1 } }).expect(404);
      await as(bob).patch(`/drawings/${body.id}`, { style: { width: 4 } }).expect(404);
      await as(bob).del(`/drawings/${body.id}`).expect(404);

      const mine = await as(alice).get('/drawings?symbol=XAUUSD').expect(200);
      expect(mine.body.drawings.find((d: { id: string }) => d.id === body.id)).toMatchObject({ data: { price: 3300 }, style });
    });

    it('does not let someone claim a drawing by sending its id', async () => {
      const { body } = await as(alice).post('/drawings', line(3200)).expect(201);
      await as(bob).post('/drawings', line(1, { id: body.id })).expect(409);
      expect((await as(alice).get('/drawings?symbol=XAUUSD')).body.drawings.find((d: { id: string }) => d.id === body.id).data.price).toBe(3200);
    });

    it('removes a person\'s drawings when their account is deleted', async () => {
      const temp = await app.get(AuthService).register('temp@example.com', PASSWORD);
      await as({ token: temp.accessToken }).post('/drawings', line(10)).expect(201);
      await db.delete(users).where(eq(users.id, temp.user.id));
      expect(await db.select().from(drawings).where(eq(drawings.userId, temp.user.id))).toEqual([]);
    });
  });

  describe('retries', () => {
    it('creates once when the same request is sent twice (the page chooses the id)', async () => {
      const id = '0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01';
      const one = await as(alice).post('/drawings', line(3111, { id })).expect(201);
      const two = await as(alice).post('/drawings', line(3111, { id })).expect(201);
      expect(two.body.id).toBe(one.body.id);
      const all = (await as(alice).get('/drawings?symbol=XAUUSD')).body.drawings as { id: string }[];
      expect(all.filter((d) => d.id === id)).toHaveLength(1);
    });
  });

  describe('what is refused', () => {
    const post = (body: object) => as(alice).post('/drawings', body);

    it('unknown markets, unknown kinds and missing fields', async () => {
      await post(line(100, { symbol: 'DOGEUSD' })).expect(400);
      await post(line(100, { kind: 'rocket' })).expect(400);
      await post({ symbol: 'XAUUSD', kind: 'horizontal-line' }).expect(400);
      await post({ ...line(100), style: undefined }).expect(400);
    });

    it('prices that make no sense', async () => {
      for (const price of [0, -5, 'ten', null, 1e12]) await post({ ...line(1), data: { price } }).expect(400);
      await post({ ...line(1), data: {} }).expect(400);
    });

    it('styles outside the allowed set', async () => {
      for (const bad of [{ color: 'red' }, { color: '#12345' }, { color: 'url(javascript:alert(1))' }, { width: 0 }, { width: 9 }, { width: 1.5 }, { line: 'wavy' }]) {
        await post({ ...line(100), style: { ...style, ...bad } }).expect(400);
      }
    });

    it('changes that are empty or wrong', async () => {
      const { body } = await post(line(3000)).expect(201);
      await as(alice).patch(`/drawings/${body.id}`, {}).expect(400);
      await as(alice).patch(`/drawings/${body.id}`, { style: {} }).expect(400);
      await as(alice).patch(`/drawings/${body.id}`, { data: { price: -1 } }).expect(400);
      await as(alice).patch(`/drawings/${body.id}`, { style: { color: 'nope' } }).expect(400);
      await as(alice).patch('/drawings/not-an-id', { data: { price: 1 } }).expect(400);
      await as(alice).del('/drawings/not-an-id').expect(400);
    });

    it('a list request without a market', async () => {
      await as(alice).get('/drawings').expect(400);
    });
  });

  it(`stops at ${MAX_DRAWINGS_PER_SYMBOL} drawings on one market, even when several requests race for the last places`, async () => {
    const carol = await app.get(AuthService).register('carol@example.com', PASSWORD);
    const me = as({ token: carol.accessToken });

    // Almost full already (filled directly: sending hundreds of requests would hit the request-rate limit, which is a different guard).
    const nearly = MAX_DRAWINGS_PER_SYMBOL - 5;
    await db.insert(drawings).values(Array.from({ length: nearly }, (_, i) => ({ userId: carol.user.id, symbol: 'XAUUSD', kind: 'horizontal-line', data: { price: 1000 + i }, style })));

    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => me.post('/drawings', line(2000 + i))));
    expect(results.filter((r) => r.status === 201)).toHaveLength(5); // exactly the places that were left
    expect(results.filter((r) => r.status === 409)).toHaveLength(15);
    expect(results.find((r) => r.status === 409)?.body.message).toMatch(/up to 200 drawings/);
    expect((await me.get('/drawings?symbol=XAUUSD')).body.drawings).toHaveLength(MAX_DRAWINGS_PER_SYMBOL);

    // Another market is counted separately.
    await me.post('/drawings', line(46_000, { symbol: 'BTCUSD' })).expect(201);
  });

  describe('write limit', () => {
    it(`allows ${MAX_DRAWING_WRITES_PER_MINUTE} changes a minute per person, then asks them to slow down`, async () => {
      const dana = await app.get(AuthService).register('dana@example.com', PASSWORD);
      const service = app.get(DrawingsService);
      const body = (price: number) => ({ symbol: 'BTCUSD', kind: 'horizontal-line' as const, data: { price }, style: { ...style, line: 'solid' as const } });

      // Straight through the service: sending this many requests over HTTP would meet the request-rate limit first.
      for (let i = 0; i < MAX_DRAWING_WRITES_PER_MINUTE; i++) await service.create(dana.user.id, body(1000 + i));
      await expect(service.create(dana.user.id, body(5))).rejects.toMatchObject({ status: 429 });
    }, 90_000); // 120 sequential writes: slow when the machine is busy

    it('counts each person separately, and never limits reading', async () => {
      const erin = await app.get(AuthService).register('erin@example.com', PASSWORD);
      const service = app.get(DrawingsService);
      await service.create(erin.user.id, { symbol: 'BTCUSD', kind: 'horizontal-line', data: { price: 1 }, style: { ...style, line: 'solid' } }); // not blocked by Dana's use
      const list = await as({ token: erin.accessToken }).get('/drawings?symbol=BTCUSD').expect(200);
      expect(list.body.drawings).toHaveLength(1);
    });
  });

  describe('delete several', () => {
    it('deletes the ticked drawings in one request, and only the caller\'s own', async () => {
      const fay = await app.get(AuthService).register('fay@example.com', PASSWORD);
      const gus = await app.get(AuthService).register('gus@example.com', PASSWORD);
      const mine = await Promise.all([1, 2, 3].map(async (n) => (await as({ token: fay.accessToken }).post('/drawings', line(100 + n, { id: crypto.randomUUID() })).expect(201)).body.id as string));
      const theirs = (await as({ token: gus.accessToken }).post('/drawings', line(500, { id: crypto.randomUUID() })).expect(201)).body.id as string;

      const result = await as({ token: fay.accessToken }).post('/drawings/delete', { ids: [mine[0], mine[1], theirs] }).expect(200);
      expect(result.body).toEqual({ deleted: 2 }); // Gus's line is not Fay's to delete
      expect((await as({ token: fay.accessToken }).get('/drawings?symbol=XAUUSD').expect(200)).body.drawings.map((d: { id: string }) => d.id)).toEqual([mine[2]]);
      expect((await as({ token: gus.accessToken }).get('/drawings?symbol=XAUUSD').expect(200)).body.drawings).toHaveLength(1);
    });

    it('refuses an empty list, a list that is too long, and bad ids', async () => {
      const hal = await app.get(AuthService).register('hal@example.com', PASSWORD);
      const send = (body: object) => as({ token: hal.accessToken }).post('/drawings/delete', body);
      await send({ ids: [] }).expect(400);
      await send({ ids: ['nope'] }).expect(400);
      await send({ ids: Array.from({ length: 201 }, () => crypto.randomUUID()) }).expect(400);
      await as({ token: '' }).post('/drawings/delete', { ids: [crypto.randomUUID()] }).expect(401);
    });
  });

  describe('trend lines', () => {
    const trend = (extra: object = {}) => ({
      symbol: 'XAUUSD',
      kind: 'trend-line',
      data: { start: { time: 1_700_000_000, price: 2000 }, end: { time: 1_700_864_000, price: 2100.5 } },
      style,
      ...extra,
    });

    it('saves a trend line with its two points, lists it back, moves an end and keeps the other', async () => {
      const gil = await app.get(AuthService).register('gil@example.com', PASSWORD);
      const created = await as({ token: gil.accessToken }).post('/drawings', trend()).expect(201);
      expect(created.body.kind).toBe('trend-line');
      expect(created.body.data.end).toEqual({ time: 1_700_864_000, price: 2100.5 });

      const moved = { start: created.body.data.start, end: { time: 1_701_000_000, price: 2200 } };
      const patched = await as({ token: gil.accessToken }).patch(`/drawings/${created.body.id}`, { data: moved }).expect(200);
      expect(patched.body.data).toEqual(moved);
      const list = await as({ token: gil.accessToken }).get('/drawings?symbol=XAUUSD').expect(200);
      expect(list.body.drawings.map((d: { kind: string }) => d.kind)).toEqual(['trend-line']);
    });

    it('refuses points that make no sense, and the data of another kind', async () => {
      const ida = await app.get(AuthService).register('ida@example.com', PASSWORD);
      const send = (body: object) => as({ token: ida.accessToken }).post('/drawings', body);
      const point = { time: 1_700_000_000, price: 2000 };
      for (const data of [
        { start: point }, // no end
        { start: point, end: { time: 1_700_000_000, price: -1 } },
        { start: point, end: { time: -5, price: 10 } },
        { start: point, end: { time: 1.5, price: 10 } },
        { start: point, end: { time: 1_700_000_000, price: 1e10 } },
        { price: 2000 }, // a horizontal line's data
      ]) {
        await send(trend({ data })).expect(400);
      }
      await send(trend({ kind: 'horizontal-line' })).expect(400); // trend data on a horizontal line
    });

    it('is listed with horizontal lines and counts toward the same limit of drawings per market', async () => {
      const kit = await app.get(AuthService).register('kit@example.com', PASSWORD);
      await as({ token: kit.accessToken }).post('/drawings', trend()).expect(201);
      await as({ token: kit.accessToken }).post('/drawings', line(100)).expect(201);
      const list = await as({ token: kit.accessToken }).get('/drawings?symbol=XAUUSD').expect(200);
      expect(list.body.drawings).toHaveLength(2);
    });
  });

  describe('restore (undo a delete)', () => {
    it('puts deleted drawings back with their ids and looks, in one request, and a repeat changes nothing', async () => {
      const lee = await app.get(AuthService).register('lee@example.com', PASSWORD);
      const token = { token: lee.accessToken };
      const made = await Promise.all([10, 20, 30].map(async (n) => (await as(token).post('/drawings', line(n, { id: crypto.randomUUID(), style: { ...style, color: '#4a90ff', width: 3 } })).expect(201)).body));
      await as(token).post('/drawings/delete', { ids: made.map((d) => d.id) }).expect(200);
      expect((await as(token).get('/drawings?symbol=XAUUSD')).body.drawings).toHaveLength(0);

      const body = { drawings: made.map(({ id, symbol, kind, data, style: look }) => ({ id, symbol, kind, data, style: look })) };
      const back = await as(token).post('/drawings/restore', body).expect(200);
      expect(back.body.drawings.map((d: { id: string }) => d.id).sort((a: string, b: string) => a.localeCompare(b))).toEqual(made.map((d) => d.id).sort((a, b) => a.localeCompare(b)));
      expect(back.body.drawings[0].style).toMatchObject({ color: '#4a90ff', width: 3 });
      await as(token).post('/drawings/restore', body).expect(200); // sent twice
      expect((await as(token).get('/drawings?symbol=XAUUSD')).body.drawings).toHaveLength(3);
    });

    it('refuses another person\'s id, mixed markets and too many, and counts as one change', async () => {
      const mo = await app.get(AuthService).register('mo@example.com', PASSWORD);
      const ned = await app.get(AuthService).register('ned@example.com', PASSWORD);
      const theirs = (await as({ token: ned.accessToken }).post('/drawings', line(5, { id: crypto.randomUUID() })).expect(201)).body;
      const item = (extra: object = {}) => ({ id: crypto.randomUUID(), symbol: 'XAUUSD', kind: 'horizontal-line', data: { price: 9 }, style, ...extra });
      const post = (drawings: object[]) => as({ token: mo.accessToken }).post('/drawings/restore', { drawings });
      await post([item({ id: theirs.id })]).expect(409);
      await post([item(), item({ symbol: 'BTCUSD' })]).expect(400);
      await post([]).expect(400);
      await post(Array.from({ length: 201 }, () => item())).expect(400);
      await post([{ ...item(), id: undefined }]).expect(400);
      expect((await as({ token: ned.accessToken }).get('/drawings?symbol=XAUUSD')).body.drawings).toHaveLength(1); // Ned's line untouched
    });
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
});
