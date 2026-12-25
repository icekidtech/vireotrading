import { z } from "zod";
import { drawingStyleSchema } from "./drawings";

// Indicators: lines worked out from the candles on the chart. The settings are saved to the account; the lines are
// worked out in the browser, from whatever candles are on screen, so they are always in step with the prices.

export const MA_TYPES = ["sma", "ema", "wma"] as const;
export const MA_SOURCES = ["close", "open", "high", "low", "hl2"] as const;
export const VWAP_ANCHORS = ["day", "week", "month"] as const;
export const MAX_MA_PERIOD = 500;
export const MAX_INDICATORS = 20;

export const MA_TYPE_NAMES: Record<(typeof MA_TYPES)[number], string> = { sma: "Simple", ema: "Exponential", wma: "Weighted" };
export const MA_SOURCE_NAMES: Record<(typeof MA_SOURCES)[number], string> = { close: "Close", open: "Open", high: "High", low: "Low", hl2: "High + low / 2" };
export const VWAP_ANCHOR_NAMES: Record<(typeof VWAP_ANCHORS)[number], string> = { day: "Each day", week: "Each week", month: "Each month" };

const source = z.enum(MA_SOURCES);
export const maParamsSchema = z.object({ type: z.enum(MA_TYPES), period: z.number().int().min(1).max(MAX_MA_PERIOD), source });
export const rsiParamsSchema = z.object({ period: z.number().int().min(2).max(200), source });
export const macdParamsSchema = z
  .object({ fast: z.number().int().min(2).max(200), slow: z.number().int().min(3).max(400), signal: z.number().int().min(1).max(200), source })
  .refine((p) => p.fast < p.slow, { message: "The fast period must be shorter than the slow one", path: ["fast"] });
export const bollingerParamsSchema = z.object({ period: z.number().int().min(2).max(500), multiplier: z.number().min(0.1).max(10), source });
export const volumeParamsSchema = z.object({});
export const vwapParamsSchema = z.object({ anchor: z.enum(VWAP_ANCHORS) });
export type MaParams = z.infer<typeof maParamsSchema>;
export type RsiParams = z.infer<typeof rsiParamsSchema>;
export type MacdParams = z.infer<typeof macdParamsSchema>;
export type BollingerParams = z.infer<typeof bollingerParamsSchema>;
export type VwapParams = z.infer<typeof vwapParamsSchema>;

/** An indicator's line: colour, thickness, style, and a second colour for those with two lines (signal line, middle of the bands). */
export const indicatorStyleSchema = drawingStyleSchema.pick({ color: true, width: true, line: true }).extend({ color2: drawingStyleSchema.shape.color.optional() });
export type IndicatorStyle = z.infer<typeof indicatorStyleSchema>;

const make = <K extends string, P extends z.ZodType>(kind: K, params: P) => z.object({ id: z.uuid(), kind: z.literal(kind), params, style: indicatorStyleSchema, visible: z.boolean() });
export const indicatorSchema = z.discriminatedUnion("kind", [
  make("moving-average", maParamsSchema),
  make("rsi", rsiParamsSchema),
  make("macd", macdParamsSchema),
  make("bollinger", bollingerParamsSchema),
  make("volume", volumeParamsSchema),
  make("vwap", vwapParamsSchema),
]);
export type Indicator = z.infer<typeof indicatorSchema>;
export type IndicatorKind = Indicator["kind"];
export const indicatorListSchema = z.object({ indicators: z.array(indicatorSchema) });

// The most particular settings first: a shorter shape (RSI: period and price) would also match a longer one (Bollinger)
// and quietly drop what it does not know about. The empty settings of the volume match anything, so they go last.
const anyParams = z.union([maParamsSchema, bollingerParamsSchema, macdParamsSchema, rsiParamsSchema, vwapParamsSchema, volumeParamsSchema]);
/** What the page may ask the app's server to create or change. The backend validates it again. */
export const createIndicatorSchema = z.discriminatedUnion("kind", [
  make("moving-average", maParamsSchema).extend({ visible: z.boolean().optional() }),
  make("rsi", rsiParamsSchema).extend({ visible: z.boolean().optional() }),
  make("macd", macdParamsSchema).extend({ visible: z.boolean().optional() }),
  make("bollinger", bollingerParamsSchema).extend({ visible: z.boolean().optional() }),
  make("volume", volumeParamsSchema).extend({ visible: z.boolean().optional() }),
  make("vwap", vwapParamsSchema).extend({ visible: z.boolean().optional() }),
]);
export const updateIndicatorSchema = z
  .object({ params: anyParams.optional(), style: indicatorStyleSchema.partial().optional(), visible: z.boolean().optional() })
  .refine((value) => value.params !== undefined || value.visible !== undefined || (value.style !== undefined && Object.keys(value.style).length > 0));

/** The colours a new indicator takes in turn, so the first few are easy to tell apart. */
export const INDICATOR_COLORS = ["#f5c542", "#4a90ff", "#a56bff", "#ff9f43", "#0f969c", "#f6465d"] as const;
/** The second colour of an indicator with two lines, until it is changed. */
export const DEFAULT_COLOR2 = "#ff9f43";

/** What each kind of indicator is called in the "add" list, and what it does in a few words. */
export const INDICATOR_NAMES: Record<IndicatorKind, { name: string; about: string }> = {
  "moving-average": { name: "Moving average", about: "Smooths the price to show the trend" },
  rsi: { name: "RSI", about: "How stretched the price is, 0 to 100" },
  macd: { name: "MACD", about: "Momentum: two averages and their gap" },
  bollinger: { name: "Bollinger bands", about: "An average with a band either side" },
  volume: { name: "Volume", about: "How much was traded in each candle" },
  vwap: { name: "VWAP", about: "The average price, weighted by volume" },
};

/** Where each kind of indicator is drawn: on the price chart, or in a pane of its own below it. */
export const OWN_PANE: Record<IndicatorKind, boolean> = { "moving-average": false, rsi: true, macd: true, bollinger: false, volume: true, vwap: false };

type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

/** What a new indicator of each kind starts with. */
export function defaultIndicator(kind: IndicatorKind, count: number): WithoutId<Indicator> {
  const style: IndicatorStyle = { color: INDICATOR_COLORS[count % INDICATOR_COLORS.length]!, width: 2, line: "solid" };
  switch (kind) {
    case "moving-average":
      return { kind, params: { type: "sma", period: 20, source: "close" }, style, visible: true };
    case "rsi":
      return { kind, params: { period: 14, source: "close" }, style: { ...style, color: "#a56bff", width: 1 }, visible: true };
    case "macd":
      return { kind, params: { fast: 12, slow: 26, signal: 9, source: "close" }, style: { ...style, color: "#4a90ff", color2: DEFAULT_COLOR2, width: 1 }, visible: true };
    case "bollinger":
      return { kind, params: { period: 20, multiplier: 2, source: "close" }, style: { ...style, color: "#4a90ff", color2: DEFAULT_COLOR2, width: 1 }, visible: true };
    case "volume":
      return { kind, params: {}, style, visible: true };
    case "vwap":
      return { kind, params: { anchor: "day" }, style: { ...style, color: "#0f969c" }, visible: true };
  }
}

export interface PricePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Not every market reports volume (spot gold does not). */
  volume?: number;
}

export interface LinePoint {
  time: number;
  value: number;
}

/** The price an indicator is worked out from. */
export function priceOf(candle: PricePoint, from: MaParams["source"]): number {
  return from === "hl2" ? (candle.high + candle.low) / 2 : candle[from];
}

/** Whether any candle reports a volume: without one, the volume and VWAP have nothing to show. */
export const hasVolume = (candles: readonly PricePoint[]) => candles.some((candle) => (candle.volume ?? 0) > 0);

/**
 * The line of a moving average over the candles (oldest first). It starts once there are enough candles to fill the
 * period, so a period longer than the candles on the chart gives an empty line.
 */
export function movingAverage(candles: readonly PricePoint[], { type, period, source: from }: MaParams): LinePoint[] {
  const n = candles.length;
  if (period < 1 || n < period) return [];
  const values = candles.map((candle) => priceOf(candle, from));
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

/** An exponential average of numbers, lined up with them: null until there are `period` of them to start from. */
function emaOf(values: readonly (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = values.map(() => null);
  const k = 2 / (period + 1);
  let ema: number | null = null;
  const seed: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (value === null || value === undefined) continue;
    if (ema === null) {
      seed.push(value);
      if (seed.length === period) {
        ema = seed.reduce((a, b) => a + b, 0) / period;
        out[i] = ema;
      }
    } else {
      ema = value * k + ema * (1 - k);
      out[i] = ema;
    }
  }
  return out;
}

/** Relative strength index, 0 to 100 (Wilder's smoothing). It starts once there are `period` changes to average. */
export function rsi(candles: readonly PricePoint[], { period, source: from }: RsiParams): LinePoint[] {
  const n = candles.length;
  if (n <= period) return [];
  const values = candles.map((candle) => priceOf(candle, from));
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i]! - values[i - 1]!;
    if (change >= 0) gain += change;
    else loss -= change;
  }
  gain /= period;
  loss /= period;
  const level = () => (gain === 0 && loss === 0 ? 50 : loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  const out: LinePoint[] = [{ time: candles[period]!.time, value: level() }];
  for (let i = period + 1; i < n; i++) {
    const change = values[i]! - values[i - 1]!;
    gain = (gain * (period - 1) + Math.max(change, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-change, 0)) / period;
    out.push({ time: candles[i]!.time, value: level() });
  }
  return out;
}

export interface MacdLines {
  macd: LinePoint[];
  signal: LinePoint[];
  histogram: LinePoint[];
}

/** MACD: the fast average minus the slow one, its own average (the signal line), and the gap between the two. */
export function macd(candles: readonly PricePoint[], { fast, slow, signal, source: from }: MacdParams): MacdLines {
  const values = candles.map((candle) => priceOf(candle, from));
  const fastLine = emaOf(values, fast);
  const slowLine = emaOf(values, slow);
  const gap = values.map((_, i) => (fastLine[i] !== null && slowLine[i] !== null ? fastLine[i]! - slowLine[i]! : null));
  const signalLine = emaOf(gap, signal);
  const out: MacdLines = { macd: [], signal: [], histogram: [] };
  candles.forEach((candle, i) => {
    if (gap[i] !== null) out.macd.push({ time: candle.time, value: gap[i]! });
    if (signalLine[i] !== null) {
      out.signal.push({ time: candle.time, value: signalLine[i]! });
      out.histogram.push({ time: candle.time, value: gap[i]! - signalLine[i]! });
    }
  });
  return out;
}

export interface BollingerLines {
  basis: LinePoint[];
  upper: LinePoint[];
  lower: LinePoint[];
}

/** Bollinger bands: the simple average, and a band above and below it `multiplier` standard deviations wide. */
export function bollinger(candles: readonly PricePoint[], { period, multiplier, source: from }: BollingerParams): BollingerLines {
  const n = candles.length;
  const out: BollingerLines = { basis: [], upper: [], lower: [] };
  if (n < period) return out;
  const values = candles.map((candle) => priceOf(candle, from));
  for (let i = period - 1; i < n; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += values[j]!;
    const mean = sum / period;
    let squares = 0;
    for (let j = i - period + 1; j <= i; j++) squares += (values[j]! - mean) ** 2;
    const spread = Math.sqrt(squares / period) * multiplier; // the spread of these candles themselves, not an estimate for more
    const time = candles[i]!.time;
    out.basis.push({ time, value: mean });
    out.upper.push({ time, value: mean + spread });
    out.lower.push({ time, value: mean - spread });
  }
  return out;
}

/** The moment a day, week or month begins (UTC) that a candle falls in: VWAP starts again when this changes. */
export function periodOf(time: number, anchor: VwapParams["anchor"]): number {
  if (anchor === "day") return Math.floor(time / 86_400);
  if (anchor === "week") return Math.floor((time / 86_400 + 3) / 7); // 1 January 1970 was a Thursday: weeks start on Monday
  const date = new Date(time * 1000);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

/**
 * Volume-weighted average price: the typical price of each candle (high, low and close averaged), weighted by its
 * volume, added up since the day, week or month began. Candles without volume have no say, and a market that reports
 * none gives an empty line.
 */
export function vwap(candles: readonly PricePoint[], { anchor }: VwapParams): LinePoint[] {
  const out: LinePoint[] = [];
  let period: number | null = null;
  let priceTimesVolume = 0;
  let volume = 0;
  for (const candle of candles) {
    const here = periodOf(candle.time, anchor);
    if (here !== period) {
      period = here;
      priceTimesVolume = 0;
      volume = 0;
    }
    const traded = candle.volume ?? 0;
    if (traded <= 0) continue;
    priceTimesVolume += ((candle.high + candle.low + candle.close) / 3) * traded;
    volume += traded;
    out.push({ time: candle.time, value: priceTimesVolume / volume });
  }
  return out;
}

export interface VolumeBar {
  time: number;
  value: number;
  /** The candle closed at or above where it opened. */
  up: boolean;
}

/** The volume of each candle that has one, and whether the candle rose. */
export function volumeBars(candles: readonly PricePoint[]): VolumeBar[] {
  return candles.filter((candle) => (candle.volume ?? 0) > 0).map((candle) => ({ time: candle.time, value: candle.volume!, up: candle.close >= candle.open }));
}

/** A short name for lists: "SMA 20", "RSI 14", "MACD 12 26 9". */
export function indicatorLabel(indicator: Indicator): string {
  switch (indicator.kind) {
    case "moving-average": {
      const { type, period, source: from } = indicator.params;
      return `${type.toUpperCase()} ${period}${from === "close" ? "" : ` · ${from}`}`;
    }
    case "rsi":
      return `RSI ${indicator.params.period}`;
    case "macd":
      return `MACD ${indicator.params.fast} ${indicator.params.slow} ${indicator.params.signal}`;
    case "bollinger":
      return `Bollinger ${indicator.params.period} · ${indicator.params.multiplier}`;
    case "volume":
      return "Volume";
    case "vwap":
      return `VWAP · ${indicator.params.anchor}`;
  }
}

/** The older name for a moving average's label, kept for the code that still uses it. */
export const maLabel = (params: MaParams): string => indicatorLabel({ id: "", kind: "moving-average", params, style: { color: "#000000", width: 1, line: "solid" }, visible: true });
