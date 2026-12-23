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
});
export type CandlesResponse = z.infer<typeof candlesResponseSchema>;

export const symbolsResponseSchema = z.object({
  symbols: z.array(z.object({ id: z.string(), name: z.string(), category: z.string() })),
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
