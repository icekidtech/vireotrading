import { z } from 'zod';
import { styleSchema } from '../drawings/drawings.schemas.js';

/** What a moving average is worked out from. `hl2` is the middle of the candle's high and low. */
export const MA_SOURCES = ['close', 'open', 'high', 'low', 'hl2'] as const;
export const MA_TYPES = ['sma', 'ema', 'wma'] as const;
/** The longest period a moving average may have: more than the candles the chart ever holds. */
export const MAX_MA_PERIOD = 500;

/** The settings of each kind of indicator. Adding an indicator means adding its entry here, and nowhere else in the API. */
export const PARAM_SCHEMAS = {
  'moving-average': z.object({
    type: z.enum(MA_TYPES),
    period: z.number().int().min(1).max(MAX_MA_PERIOD),
    source: z.enum(MA_SOURCES),
  }),
} as const;
export type IndicatorKind = keyof typeof PARAM_SCHEMAS;
export const KINDS = Object.keys(PARAM_SCHEMAS) as [IndicatorKind, ...IndicatorKind[]];

/** An indicator's line: colour, thickness, style. (Drawings' fill settings are not used and are ignored.) */
export const indicatorStyleSchema = styleSchema.pick({ color: true, width: true, line: true });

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
