import { z } from "zod";
import { drawingStyleSchema } from "./drawings";

// Indicators: lines worked out from the candles on the chart. The settings are saved to the account; the lines are
// worked out in the browser, from whatever candles are on screen, so they are always in step with the prices.

export const MA_TYPES = ["sma", "ema", "wma"] as const;
export const MA_SOURCES = ["close", "open", "high", "low", "hl2"] as const;
export const MAX_MA_PERIOD = 500;
export const MAX_INDICATORS = 20;

export const MA_TYPE_NAMES: Record<(typeof MA_TYPES)[number], string> = { sma: "Simple", ema: "Exponential", wma: "Weighted" };
export const MA_SOURCE_NAMES: Record<(typeof MA_SOURCES)[number], string> = { close: "Close", open: "Open", high: "High", low: "Low", hl2: "High + low / 2" };

export const maParamsSchema = z.object({
  type: z.enum(MA_TYPES),
  period: z.number().int().min(1).max(MAX_MA_PERIOD),
  source: z.enum(MA_SOURCES),
});
export type MaParams = z.infer<typeof maParamsSchema>;

/** An indicator's line: colour, thickness, style. */
export const indicatorStyleSchema = drawingStyleSchema.pick({ color: true, width: true, line: true });
export type IndicatorStyle = z.infer<typeof indicatorStyleSchema>;

export const indicatorSchema = z.object({
  id: z.uuid(),
  kind: z.literal("moving-average"),
  params: maParamsSchema,
  style: indicatorStyleSchema,
  visible: z.boolean(),
});
export type Indicator = z.infer<typeof indicatorSchema>;
export const indicatorListSchema = z.object({ indicators: z.array(indicatorSchema) });

/** What the page may ask the app's server to create or change. The backend validates it again. */
export const createIndicatorSchema = z.object({
  id: z.uuid(),
  kind: z.literal("moving-average"),
  params: maParamsSchema,
  style: indicatorStyleSchema,
  visible: z.boolean().optional(),
});
export const updateIndicatorSchema = z
  .object({ params: maParamsSchema.optional(), style: indicatorStyleSchema.partial().optional(), visible: z.boolean().optional() })
  .refine((value) => value.params !== undefined || value.visible !== undefined || (value.style !== undefined && Object.keys(value.style).length > 0));

/** The colours a new moving average takes in turn, so the first few are easy to tell apart. */
export const INDICATOR_COLORS = ["#f5c542", "#4a90ff", "#a56bff", "#ff9f43", "#0f969c", "#f6465d"] as const;

export interface PricePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface LinePoint {
  time: number;
  value: number;
}

/** The price a moving average is worked out from. */
export function priceOf(candle: PricePoint, source: MaParams["source"]): number {
  return source === "hl2" ? (candle.high + candle.low) / 2 : candle[source];
}

/**
 * The line of a moving average over the candles (oldest first). It starts once there are enough candles to fill the
 * period, so a period longer than the candles on the chart gives an empty line.
 */
export function movingAverage(candles: readonly PricePoint[], { type, period, source }: MaParams): LinePoint[] {
  const n = candles.length;
  if (period < 1 || n < period) return [];
  const values = candles.map((candle) => priceOf(candle, source));
  const out: LinePoint[] = [];

  if (type === "sma") {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += values[i]!;
      if (i >= period) sum -= values[i - period]!;
      if (i >= period - 1) out.push({ time: candles[i]!.time, value: sum / period });
    }
  } else if (type === "ema") {
    const k = 2 / (period + 1);
    let ema = 0;
    for (let i = 0; i < period; i++) ema += values[i]!;
    ema /= period; // starts from the simple average of the first period, as most charting tools do
    out.push({ time: candles[period - 1]!.time, value: ema });
    for (let i = period; i < n; i++) {
      ema = values[i]! * k + ema * (1 - k);
      out.push({ time: candles[i]!.time, value: ema });
    }
  } else {
    const weights = (period * (period + 1)) / 2;
    for (let i = period - 1; i < n; i++) {
      let total = 0;
      for (let j = 0; j < period; j++) total += values[i - period + 1 + j]! * (j + 1); // the newest candle weighs most
      out.push({ time: candles[i]!.time, value: total / weights });
    }
  }
  return out;
}

/** "SMA 20" and what it is worked out from, for lists. */
export function maLabel({ type, period, source }: MaParams): string {
  return `${type.toUpperCase()} ${period}${source === "close" ? "" : ` · ${source}`}`;
}
