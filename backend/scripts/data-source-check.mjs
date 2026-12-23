// Data source check: how much history do Twelve Data (XAU/USD) and Alpaca (BTC/USD)
// return for the timeframes the first tester uses, and when do their candles open?
//
// Run from backend/:  node scripts/data-source-check.mjs
// Needs Node 20.12+ and a backend/.env file (see .env.example).
// Read-only: it only requests market data. API keys are never printed.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const envPath = join(dirname(fileURLToPath(import.meta.url)), '..', '.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);

const TWELVE_KEY = process.env.TWELVE_DATA_API_KEY?.trim();
const ALPACA_ID = process.env.ALPACA_API_KEY_ID?.trim();
const ALPACA_SECRET = process.env.ALPACA_API_SECRET_KEY?.trim();

// Timeframes: tester priority is 1D, 4H, 30m, 15m; 1m and 5m added for lower-timeframe depth; 1W for completeness.
const TIMEFRAMES = [
  { label: '1m', twelve: '1min', alpaca: '1Min' },
  { label: '5m', twelve: '5min', alpaca: '5Min' },
  { label: '15m', twelve: '15min', alpaca: '15Min' },
  { label: '30m', twelve: '30min', alpaca: '30Min' },
  { label: '4H', twelve: '4h', alpaca: '4Hour' },
  { label: '1D', twelve: '1day', alpaca: '1Day' },
  { label: '1W', twelve: '1week', alpaca: '1Week' },
];

const FETCH_TIMEOUT_MS = 20_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function describeError(err) {
  const c = err.cause;
  return c ? `${err.message} (${c.code ?? c.name}: ${c.message})` : err.message;
}

// Retries network-level failures (not HTTP error responses) up to 3 attempts.
async function getJson(url, headers) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      const text = await res.text();
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        body = { raw: text.slice(0, 200) };
      }
      return { status: res.status, body };
    } catch (err) {
      lastErr = err;
      await sleep(1000 * attempt);
    }
  }
  throw new Error(describeError(lastErr));
}

const toUtc = (iso) => new Date(iso).toISOString().replace('.000Z', 'Z');
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 86_400_000);
const fmt = (c) =>
  `${c.t}  O ${c.o}  H ${c.h}  L ${c.l}  C ${c.c}`;

function report(provider, symbol, tf, candles) {
  if (!candles.length) {
    console.log(`  ${tf.label.padEnd(4)} no candles returned`);
    return;
  }
  const oldest = candles[0];
  const newest = candles[candles.length - 1];
  console.log(
    `  ${tf.label.padEnd(4)} ${String(candles.length).padStart(5)} candles` +
      `  ${oldest.t} -> ${newest.t}  (${days(oldest.t, newest.t)} days)`,
  );
  for (const c of candles.slice(-3)) console.log(`         ${fmt(c)}`);
}

// ---- Twelve Data -----------------------------------------------------------
async function checkTwelveData() {
  console.log('\n=== Twelve Data: XAU/USD (times in UTC) ===');
  if (!TWELVE_KEY) {
    console.log('  SKIPPED: TWELVE_DATA_API_KEY is not set in backend/.env');
    return;
  }
  for (const tf of TIMEFRAMES) {
    const url =
      'https://api.twelvedata.com/time_series?' +
      new URLSearchParams({
        symbol: 'XAU/USD',
        interval: tf.twelve,
        outputsize: '5000',
        timezone: 'UTC',
        order: 'asc',
      });
    try {
      const { status, body } = await getJson(url, { Authorization: `apikey ${TWELVE_KEY}` });
      if (status !== 200 || body.status === 'error' || !Array.isArray(body.values)) {
        console.log(`  ${tf.label.padEnd(4)} ERROR (HTTP ${status}): ${body.message ?? body.raw ?? 'unexpected response'}`);
      } else {
        const candles = body.values.map((v) => ({
          t: toUtc(`${v.datetime.replace(' ', 'T')}${v.datetime.length > 10 ? '' : 'T00:00:00'}Z`),
          o: v.open,
          h: v.high,
          l: v.low,
          c: v.close,
        }));
        report('twelve', 'XAU/USD', tf, candles);
      }
    } catch (err) {
      console.log(`  ${tf.label.padEnd(4)} FAILED: ${err.message}`);
    }
    await sleep(1500); // stay well under the free plan's 8 requests/minute
  }
}

// ---- Alpaca ----------------------------------------------------------------
async function alpacaBars(tf, params) {
  const url =
    'https://data.alpaca.markets/v1beta3/crypto/us/bars?' +
    new URLSearchParams({ symbols: 'BTC/USD', timeframe: tf.alpaca, ...params });
  const headers = ALPACA_ID && ALPACA_SECRET
    ? { 'APCA-API-KEY-ID': ALPACA_ID, 'APCA-API-SECRET-KEY': ALPACA_SECRET }
    : {};
  return getJson(url, headers);
}

async function checkAlpaca() {
  console.log('\n=== Alpaca: BTC/USD (times in UTC) ===');
  if (!ALPACA_ID || !ALPACA_SECRET) {
    console.log('  SKIPPED: ALPACA_API_KEY_ID / ALPACA_API_SECRET_KEY are not set in backend/.env');
    return;
  }
  for (const tf of TIMEFRAMES) {
    try {
      // Oldest bar available, then the most recent three.
      const first = await alpacaBars(tf, { start: '2015-01-01T00:00:00Z', limit: '1', sort: 'asc' });
      const last = await alpacaBars(tf, { start: '2015-01-01T00:00:00Z', limit: '3', sort: 'desc' });
      for (const r of [first, last]) {
        if (r.status !== 200) {
          throw new Error(`HTTP ${r.status}: ${r.body.message ?? r.body.raw ?? 'unexpected response'}`);
        }
      }
      const oldest = first.body.bars?.['BTC/USD']?.[0];
      const recent = (last.body.bars?.['BTC/USD'] ?? []).reverse();
      if (!oldest || !recent.length) {
        console.log(`  ${tf.label.padEnd(4)} no candles returned`);
        continue;
      }
      const toC = (b) => ({ t: toUtc(b.t), o: b.o, h: b.h, l: b.l, c: b.c });
      const o = toC(oldest);
      const n = toC(recent[recent.length - 1]);
      console.log(`  ${tf.label.padEnd(4)} oldest ${o.t}  newest ${n.t}  (${days(o.t, n.t)} days of history available)`);
      for (const b of recent) console.log(`         ${fmt(toC(b))}`);
    } catch (err) {
      console.log(`  ${tf.label.padEnd(4)} FAILED: ${err.message}`);
    }
  }
}

console.log('Data source check. Compare the candle open times above with TradingView.');
await checkTwelveData();
await checkAlpaca();
console.log('\nDone.');
