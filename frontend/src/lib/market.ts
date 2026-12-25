import { z } from "zod";

// zod normally tries `new Function()` to speed itself up. The page's security policy (rightly) forbids that, so switch it off.
z.config({ jitless: true });

export const TIMEFRAMES = ["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
export const timeframeSchema = z.enum(TIMEFRAMES);

export const candleSchema = z.object({
  /** Seconds since 1970, UTC: when the candle opened. */
  time: z.number().int(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  volume: z.number().optional(),
});
export type Candle = z.infer<typeof candleSchema>;

export const candlesResponseSchema = z.object({
  symbol: z.string(),
  timeframe: timeframeSchema,
  candles: z.array(candleSchema),
  /** The provider could not be reached and this is the last saved copy. */
  stale: z.boolean(),
  fetchedAt: z.number(),
  /** Whether the market is trading now, and if not, why and until when (milliseconds since 1970). */
  market: z
    .object({ open: z.boolean(), opensAt: z.number().optional(), closedAt: z.number().optional(), reason: z.enum(["weekend", "daily break"]).optional() })
    .optional(),
});
export type CandlesResponse = z.infer<typeof candlesResponseSchema>;

export const symbolsResponseSchema = z.object({
  symbols: z.array(z.object({ id: z.string(), name: z.string(), category: z.string(), /** How many decimals its prices have. */ decimals: z.number().int().min(0).max(8).catch(2) })),
  timeframes: z.array(z.string()),
});
export type MarketSymbol = z.infer<typeof symbolsResponseSchema>["symbols"][number];

/** What the chart page asks the app's own server for. The server re-checks it, and so does the backend. */
export const candlesQuerySchema = z.object({
  symbol: z.string().regex(/^[A-Za-z0-9]{3,20}$/),
  timeframe: timeframeSchema,
  limit: z.coerce.number().int().min(1).max(1000).default(500),
  before: z.coerce.number().int().positive().optional(),
});

/** First load per timeframe. Deep 4-hour history is slow to fetch, so it starts smaller; older candles load as you scroll back. */
export const INITIAL_CANDLES: Record<Timeframe, number> = { "1m": 500, "5m": 500, "15m": 500, "30m": 500, "1h": 500, "4h": 300, "1d": 500, "1w": 300 };
/** How many older candles each scroll-back loads. */
export const OLDER_PAGE_CANDLES = 300;

/** Joins two runs of candles: oldest first, one per time, the newer copy winning. */
export function mergeCandles(existing: Candle[], incoming: Candle[]): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const candle of existing) byTime.set(candle.time, candle);
  for (const candle of incoming) byTime.set(candle.time, candle);
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

/** Percent change from the previous candle's close to the latest close, or null without two candles. */
export function changeFromPrevious(candles: Candle[]): { price: number; percent: number } | null {
  const last = candles.at(-1);
  const previous = candles.at(-2);
  if (!last || !previous || previous.close === 0) return null;
  return { price: last.close, percent: ((last.close - previous.close) / previous.close) * 100 };
}

/** How often to check for a change in the candle being formed, in seconds. Shorter timeframes move faster. */
export const REFRESH_SECONDS: Record<Timeframe, number> = { "1m": 15, "5m": 30, "15m": 30, "30m": 60, "1h": 60, "4h": 60, "1d": 60, "1w": 60 };

export const PERIOD_SECONDS: Record<Timeframe, number> = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "4h": 14_400, "1d": 86_400, "1w": 604_800 };
/** A moment after a candle opens, so the provider has had time to publish it. */
const NEW_CANDLE_GRACE_MS = 1500;

/**
 * When to refresh next: on the regular schedule, or just after the next candle opens, whichever is sooner. So a
 * 1-minute chart gets its new candle at the start of every minute, not up to a refresh interval late. (Weekly candles
 * do not line up with the epoch, so they use the regular schedule only.)
 */
export function nextRefreshDelayMs(timeframe: Timeframe, nowMs: number): number {
  const regular = REFRESH_SECONDS[timeframe] * 1000;
  if (timeframe === "1w") return regular;
  const period = PERIOD_SECONDS[timeframe] * 1000;
  const untilNextCandle = period - (nowMs % period) + NEW_CANDLE_GRACE_MS;
  return Math.min(regular, untilNextCandle);
}

/**
 * Which of the newly fetched candles can be given to the chart. The chart refuses a candle older than its newest, and
 * stopping at the first refusal is what once froze the live updates, so only the newest candle and anything after it
 * are passed on.
 */
export function candlesToApply(held: Candle[], incoming: Candle[]): Candle[] {
  const newest = held.at(-1)?.time;
  if (newest === undefined) return incoming;
  return incoming.filter((candle) => candle.time >= newest);
}

/** When the candle containing this moment opened, in seconds since 1970 (UTC). Weekly candles open on Monday. */
export function periodStartSeconds(timeframe: Timeframe, seconds: number): number {
  const period = PERIOD_SECONDS[timeframe];
  if (timeframe === "1w") {
    const monday = 4 * 86_400; // 1 January 1970 was a Thursday, so the first Monday is 4 days in
    return Math.floor((seconds - monday) / period) * period + monday;
  }
  return Math.floor(seconds / period) * period;
}

export const tickSchema = z.object({ price: z.number().positive(), time: z.number() });
export type Tick = z.infer<typeof tickSchema>;

/**
 * Applies a live price to the candle being formed. If the newest candle is the current period's, its high, low and
 * close follow the price. If a new period has begun, the price opens a new candle. A price older than the newest
 * candle is ignored. Returns the new list and the candle to draw, or null when nothing changes.
 */
export function applyTick(candles: Candle[], tick: Tick, timeframe: Timeframe): { candles: Candle[]; candle: Candle } | null {
  const last = candles.at(-1);
  if (!last) return null;
  const start = periodStartSeconds(timeframe, Math.floor(tick.time / 1000));

  if (last.time === start) {
    const candle = { ...last, high: Math.max(last.high, tick.price), low: Math.min(last.low, tick.price), close: tick.price };
    return { candles: [...candles.slice(0, -1), candle], candle };
  }
  if (last.time < start) {
    const candle = { time: start, open: tick.price, high: tick.price, low: tick.price, close: tick.price };
    return { candles: [...candles, candle], candle };
  }
  return null;
}

export type MarketState = NonNullable<CandlesResponse["market"]>;

const OPENING = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** What to say about a market that is not trading: "Market closed for the weekend · opens Sun 22:00 UTC". */
export function closedText(market: MarketState | null | undefined): string | null {
  if (!market || market.open) return null;
  const why = market.reason === "daily break" ? "Market on its daily break" : "Market closed for the weekend";
  return market.opensAt ? `${why} · opens ${OPENING.format(market.opensAt).replace(",", "")} UTC` : why;
}
