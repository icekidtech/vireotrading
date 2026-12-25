import { z } from 'zod';
import { styleSchema } from '../drawings/drawings.schemas.js';

/** What a moving average is worked out from. `hl2` is the middle of the candle's high and low. */
export const MA_SOURCES = ['close', 'open', 'high', 'low', 'hl2'] as const;
export const MA_TYPES = ['sma', 'ema', 'wma'] as const;
/** The longest period a moving average may have: more than the candles the chart ever holds. */
export const MAX_MA_PERIOD = 500;

/** What the price is anchored to, for VWAP: it starts again at the beginning of each day, week or month (UTC). */
export const VWAP_ANCHORS = ['day', 'week', 'month'] as const;

/** The settings of each kind of indicator. Adding an indicator means adding its entry here, and nowhere else in the API. */
export const PARAM_SCHEMAS = {
  'moving-average': z.object({
    type: z.enum(MA_TYPES),
    period: z.number().int().min(1).max(MAX_MA_PERIOD),
    source: z.enum(MA_SOURCES),
  }),
  /** Relative strength index: how strongly the price has been rising against falling, 0 to 100, in a pane of its own. */
  rsi: z.object({ period: z.number().int().min(2).max(200), source: z.enum(MA_SOURCES) }),
  /** Moving average convergence divergence: the gap between a fast and a slow average, its signal line and the difference. */
  macd: z
    .object({ fast: z.number().int().min(2).max(200), slow: z.number().int().min(3).max(400), signal: z.number().int().min(1).max(200), source: z.enum(MA_SOURCES) })
    .refine((p) => p.fast < p.slow, { message: 'The fast period must be shorter than the slow one', path: ['fast'] }),
  /** Bollinger bands: an average with a band above and below it, a number of standard deviations wide. */
  bollinger: z.object({ period: z.number().int().min(2).max(500), multiplier: z.number().min(0.1).max(10), source: z.enum(MA_SOURCES) }),
  /** The volume traded in each candle, in a pane of its own. Has no settings. */
  volume: z.object({}),
  /** Volume-weighted average price since the start of the day, week or month. */
  vwap: z.object({ anchor: z.enum(VWAP_ANCHORS) }),
} as const;
export type IndicatorKind = keyof typeof PARAM_SCHEMAS;
export const KINDS = Object.keys(PARAM_SCHEMAS) as [IndicatorKind, ...IndicatorKind[]];

/** An indicator's line: colour, thickness, style. (Drawings' fill settings are not used and are ignored.) */
/** `color2` is the second colour of an indicator that has two lines (the signal line, the middle of the bands). */
export const indicatorStyleSchema = styleSchema.pick({ color: true, width: true, line: true }).extend({ color2: styleSchema.shape.color.optional() });

export const createIndicatorSchema = z.object({
  /** The page chooses the id, so a request sent twice creates it once. */
  id: z.uuid().optional(),
  kind: z.enum(KINDS),
  params: z.record(z.string(), z.unknown()),
  style: indicatorStyleSchema,
  visible: z.boolean().optional(),
});
export type CreateIndicatorBody = z.infer<typeof createIndicatorSchema>;

export const updateIndicatorSchema = z
  .object({
    params: z.record(z.string(), z.unknown()).optional(),
    style: indicatorStyleSchema.partial().optional(),
    visible: z.boolean().optional(),
  })
  .refine((value) => value.params !== undefined || value.visible !== undefined || (value.style !== undefined && Object.keys(value.style).length > 0), {
    message: 'Send something to change',
  });
export type UpdateIndicatorBody = z.infer<typeof updateIndicatorSchema>;

export const indicatorIdSchema = z.uuid();
