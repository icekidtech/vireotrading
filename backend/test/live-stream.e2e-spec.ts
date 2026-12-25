// End-to-end tests for the live price stream: a real HTTP connection to the running app, reading
// server-sent events, with live feeds that send the prices a test tells them to.

import http from 'node:http';
import type { PGlite } from '@electric-sql/pglite';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service.js';
import { createApp } from './create-app.js';
import type { FakeLiveFeed } from './support/fake-live-feed.js';

interface SseEvent {
  type: string;
  data: Record<string, unknown>;
}

/** Opens the stream like a browser does, and collects the events as they arrive. */
function openStream(base: string, path: string, token: string) {
  const events: SseEvent[] = [];
  let buffer = '';
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; events: SseEvent[]; close: () => void; waitFor: (predicate: (e: SseEvent[]) => boolean) => Promise<void> }>((resolve, reject) => {
    const req = http.get(`${base}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' } }, (res) => {
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        buffer += chunk;
        let end: number;
        while ((end = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const type = /^event: (.+)$/m.exec(block)?.[1] ?? 'message';
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (data) events.push({ type, data: JSON.parse(data) });
        }
      });
      const waitFor = async (predicate: (e: SseEvent[]) => boolean) => {
        for (let i = 0; i < 100; i++) {
          if (predicate(events)) return;
          await new Promise((r) => setTimeout(r, 20));
        }
        throw new Error(`Timed out waiting; got ${JSON.stringify(events)}`);
      };
      resolve({ status: res.statusCode ?? 0, headers: res.headers, events, close: () => req.destroy(), waitFor });
    });
    req.on('error', (error) => {
      if ((error as NodeJS.ErrnoException).code !== 'ECONNRESET') reject(error);
    });
  });
}

describe('live price stream (e2e)', () => {
  let app: INestApplication;
  let client: PGlite;
  let alpacaLive: FakeLiveFeed;
  let twelveLive: FakeLiveFeed;
  let logLines: Record<string, unknown>[];
  let base: string;
  let token: string;
  const open: { close: () => void }[] = [];

  beforeAll(async () => {
    const created = await createApp();
    ({ app, client, alpacaLive, twelveLive, logLines } = created);
    await app.listen(0, '127.0.0.1');
    base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
    token = (await app.get(AuthService).register('stream@example.com', 'correct horse battery')).accessToken;
  });
  // Each test closes what it opened, so tests do not use up one another's per-person limit.
  afterEach(async () => {
    for (const stream of open.splice(0)) stream.close();
    await new Promise((r) => setTimeout(r, 100));
  });
  afterAll(async () => {
    await app.close();
    await client.close();
  });

  const stream = async (symbol: string, accessToken = token) => {
    const s = await openStream(base, `/market/stream?symbol=${symbol}`, accessToken);
    open.push(s);
    return s;
  };

  it('needs a signed-in user', async () => {
    await request(app.getHttpServer()).get('/market/stream?symbol=BTCUSD').expect(401);
  });

  it('refuses a symbol we do not offer, or a malformed one, with an ordinary error (so the browser does not retry forever)', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    await request(app.getHttpServer()).get('/market/stream?symbol=NOTAMARKET').set(auth).expect(404);
    await request(app.getHttpServer()).get('/market/stream?symbol=bad/symbol').set(auth).expect(400);
    await request(app.getHttpServer()).get('/market/stream').set(auth).expect(400);
  });

  it('opens an event stream, says it is not live yet, then sends each price with the live flag', async () => {
    const s = await stream('BTCUSD');
    expect(s.status).toBe(200);
    expect(s.headers['content-type']).toContain('text/event-stream');
    expect(s.headers['cache-control']).toContain('no-cache');
    expect(s.headers['x-request-id']).toBeDefined();
    await s.waitFor((e) => e.length >= 1);
    expect(s.events[0]).toEqual({ type: 'status', data: { live: false } });

    alpacaLive.push('BTC/USD', 46_800.5, 1_798_000_000_000);
    await s.waitFor((e) => e.some((x) => x.type === 'tick'));
    expect(s.events.find((x) => x.type === 'tick')).toEqual({ type: 'tick', data: { price: 46_800.5, time: 1_798_000_000_000 } });
    await s.waitFor((e) => e.some((x) => x.type === 'status' && x.data.live === true));
  });

  it('sends gold prices on the gold stream only', async () => {
    const gold = await stream('XAUUSD');
    const btc = await stream('BTCUSD');
    twelveLive.push('XAU/USD', 3601.25);
    await gold.waitFor((e) => e.some((x) => x.type === 'tick'));
    await new Promise((r) => setTimeout(r, 100));
    expect(gold.events.some((x) => x.type === 'tick' && x.data.price === 3601.25)).toBe(true);
    expect(btc.events.some((x) => x.type === 'tick' && x.data.price === 3601.25)).toBe(false);
  });

  it('sends at most a few prices a second even if the provider sends hundreds', async () => {
    const s = await stream('BTCUSD');
    await s.waitFor((e) => e.length >= 1);
    s.events.length = 0;
    for (let i = 1; i <= 200; i++) alpacaLive.push('BTC/USD', 50_000 + i);
    await new Promise((r) => setTimeout(r, 700));
    const ticks = s.events.filter((e) => e.type === 'tick');
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.length).toBeLessThanOrEqual(4);
    expect(ticks.at(-1)!.data.price).toBe(50_200); // the newest price always gets through
  });

  it('never loses the live flag, even when prices keep arriving right after it', async () => {
    const s = await stream('XAUUSD');
    await s.waitFor((e) => e.length >= 1);
    for (let i = 0; i < 30; i++) twelveLive.push('XAU/USD', 3600 + i);
    await s.waitFor((e) => e.some((x) => x.type === 'status' && x.data.live === true));
    await s.waitFor((e) => e.some((x) => x.type === 'tick' && x.data.price === 3629));
  });

  it('allows a few open streams per person, then says to close one, and frees the place when one closes', async () => {
    const { accessToken } = await app.get(AuthService).register('streams-limit@example.com', 'correct horse battery');
    const opened = [];
    for (let i = 0; i < 4; i++) opened.push(await stream('BTCUSD', accessToken));
    expect(opened.every((s) => s.status === 200)).toBe(true);

    const refused = await request(app.getHttpServer()).get('/market/stream?symbol=BTCUSD').set('Authorization', `Bearer ${accessToken}`).expect(429);
    expect(refused.body.message).toMatch(/too many open price streams/i);

    opened[0]!.close();
    await new Promise((r) => setTimeout(r, 200));
    const again = await stream('BTCUSD', accessToken);
    expect(again.status).toBe(200);
  });

  it('does not log a closed stream as a dropped request', async () => {
    const { accessToken } = await app.get(AuthService).register('stream-log@example.com', 'correct horse battery');
    logLines.length = 0;
    const s = await stream('BTCUSD', accessToken);
    await s.waitFor((e) => e.length >= 1);
    s.close();
    await new Promise((r) => setTimeout(r, 300));
    const line = logLines.find((l) => l.context === 'HTTP' && l.path === '/market/stream');
    expect(line).toBeDefined();
    expect(line!.level).toBe('log');
    expect(line!.aborted).toBeUndefined();
  });
});
