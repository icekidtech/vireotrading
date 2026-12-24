import { z } from 'zod';

/** How a line looks. The same for every kind of drawing so far. */
export const styleSchema = z.object({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #f5c542'),
  width: z.number().int().min(1).max(4),
  line: z.enum(['solid', 'dashed', 'dotted']),
  /** For shapes with an inside (rectangles): the fill colour and how opaque it is. Lines ignore both. */
  fill: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #f5c542').optional(),
  fillOpacity: z.number().min(0).max(1).optional(),
});
export type DrawingStyle = z.infer<typeof styleSchema>;

/** Most custom colours a person keeps as presets. */
export const MAX_SAVED_COLORS = 12;
/** The user's own colours, newest first: valid, lower-case, no repeats, at most MAX_SAVED_COLORS. */
export const savedColorsSchema = z
  .array(z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #f5c542'))
  .max(MAX_SAVED_COLORS)
  .transform((colors) => [...new Set(colors.map((color) => color.toLowerCase()))]);

/** The tools that can be pinned to the chart's tool rail: every kind of drawing, the eraser and zoom. */
const TOOL_IDS = ['horizontal-line', 'trend-line', 'extended-line', 'ray', 'vertical-line', 'fib-retracement', 'fib-extension', 'fib-channel', 'fib-fan', 'fib-time-zones', 'fib-circles', 'fib-spiral', 'rectangle', 'fvg', 'breaker-block', 'long-position', 'short-position', 'curve', 'eraser', 'zoom'] as const;
export const MAX_PINNED_TOOLS = 8;
/** The groups the rail puts its tools in, so a stored "last used" tool can be checked to be for a group that exists. */
const TOOL_GROUP_IDS = ['lines', 'fibonacci', 'zones', 'positions', 'tools'] as const;
/** What a person keeps about their tool rail: the tools pinned to it, and the one each group shows. */
export const toolPrefsSchema = z.object({
  pinned: z
    .array(z.enum(TOOL_IDS))
    .max(MAX_PINNED_TOOLS)
    .transform((tools) => [...new Set(tools)]),
  last: z.partialRecord(z.enum(TOOL_GROUP_IDS), z.enum(TOOL_IDS)),
});
export type ToolPrefs = z.infer<typeof toolPrefsSchema>;

/** The shape of each kind of drawing. Adding a tool means adding its entry here, and nowhere else in the API. */
/** A place on the chart: a moment (UTC seconds, so it means the same on every timeframe) and a price. */
const pointSchema = z.object({ time: z.number().int().min(0).max(4_102_444_800), price: z.number().positive().max(1e9) });

/** The Fibonacci levels a person can switch on. Fixed, so a request can't ask for a thousand lines. */
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.65, 0.705, 0.786, 0.886, 1, 1.272, 1.618] as const;
const fibLevelSchema = z.number().refine((level) => (FIB_LEVELS as readonly number[]).includes(level), { message: 'Not an available level' });
/** The levels a Fibonacci extension offers: how far past the first move (1 is a move of the same size) to look. */
export const FIB_EXTENSION_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.414, 1.618, 2, 2.618, 3.618, 4.236] as const;
const fibExtensionLevelSchema = z.number().refine((level) => (FIB_EXTENSION_LEVELS as readonly number[]).includes(level), { message: 'Not an available level' });

/** A list of levels, each one of those on offer, none twice. */
const levelList = (allowed: readonly number[]) =>
  z
    .array(z.number().refine((level) => allowed.includes(level), { message: 'Not an available level' }))
    .min(1)
    .max(allowed.length)
    .refine((levels) => new Set(levels).size === levels.length, { message: 'Levels must not repeat' });

/** The levels each Fibonacci tool offers. Fixed, so a request can't ask for a thousand lines. */
export const FIB_CHANNEL_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618, 2, 2.618, 3.618, 4.236] as const;
export const FIB_FAN_LEVELS = [0, 0.236, 0.25, 0.382, 0.5, 0.618, 0.75, 0.786, 1] as const;
/** The Fibonacci numbers a time zones drawing marks, counted in candles from the first point. */
export const FIB_TIME_ZONE_NUMBERS = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144] as const;
export const FIB_CIRCLE_LEVELS = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618, 2, 2.618, 3.618, 4.236] as const;

/** A box between two corners; shared by the rectangle, the fair value gap and the breaker block. */
const boxSchema = z.object({
  start: pointSchema,
  end: pointSchema,
  /** Carry on to the right edge of the chart. */
  extendRight: z.boolean().optional(),
  /** The direction a gap or block points (they are drawn green or red). Rectangles leave it out. */
  bias: z.enum(['bullish', 'bearish']).optional(),
});

const priceSchema = z.number().positive().max(1e9);
const positionShape = {
  entry: pointSchema,
  stopPrice: priceSchema,
  targetPrice: priceSchema,
  /** The moment the box ends on the right. */
  endTime: pointSchema.shape.time,
};
/** A long position: stop below the entry, target above it. */
const longPositionSchema = z
  .object(positionShape)
  .refine((d) => d.stopPrice < d.entry.price && d.entry.price < d.targetPrice && d.endTime > d.entry.time, {
    message: 'A long position needs the stop below the entry, the entry below the target, and an end after the entry',
  });
/** A short position: target below the entry, stop above it. */
const shortPositionSchema = z
  .object(positionShape)
  .refine((d) => d.targetPrice < d.entry.price && d.entry.price < d.stopPrice && d.endTime > d.entry.time, {
    message: 'A short position needs the target below the entry, the entry below the stop, and an end after the entry',
  });

export const DATA_SCHEMAS = {
  'horizontal-line': z.object({ price: z.number().positive().max(1e9) }),
  /** A segment between two points. */
  'trend-line': z.object({ start: pointSchema, end: pointSchema }),
  /** A line through two points, continuing past both. */
  'extended-line': z.object({ start: pointSchema, end: pointSchema }),
  /** A line from the first point through the second, continuing past the second. */
  ray: z.object({ start: pointSchema, end: pointSchema }),
  /** Fibonacci retracement: levels between two points (0 at the end point, 1 at the start point). */
  'fib-retracement': z.object({
    start: pointSchema,
    end: pointSchema,
    levels: z
      .array(fibLevelSchema)
      .min(1)
      .max(FIB_LEVELS.length)
      .refine((levels) => new Set(levels).size === levels.length, { message: 'Levels must not repeat' }),
    /** Carry the level lines on to the right edge of the chart. */
    extendRight: z.boolean().optional(),
  }),
  /** Fibonacci extension: three points (the move A to B, then where it pulled back to, C) and levels projected from C. */
  'fib-extension': z.object({
    a: pointSchema,
    b: pointSchema,
    c: pointSchema,
    levels: z
      .array(fibExtensionLevelSchema)
      .min(1)
      .max(FIB_EXTENSION_LEVELS.length)
      .refine((levels) => new Set(levels).size === levels.length, { message: 'Levels must not repeat' }),
    extendRight: z.boolean().optional(),
  }),
  /** Fibonacci channel: a line through A and B, and parallel lines beside it, spaced by how far C is from the line. */
  'fib-channel': z.object({ a: pointSchema, b: pointSchema, c: pointSchema, levels: levelList(FIB_CHANNEL_LEVELS), extendRight: z.boolean().optional() }),
  /** Fibonacci speed resistance fan: lines from the first point through levels of the move to the second. */
  'fib-fan': z.object({ start: pointSchema, end: pointSchema, levels: levelList(FIB_FAN_LEVELS), extendRight: z.boolean().optional() }),
  /** Fibonacci time zones: vertical lines at Fibonacci multiples of the distance between two points. */
  'fib-time-zones': z.object({ start: pointSchema, end: pointSchema, levels: levelList(FIB_TIME_ZONE_NUMBERS) }),
  /** Fibonacci circles: circles around the middle of two points, at Fibonacci ratios of their distance. */
  'fib-circles': z.object({ start: pointSchema, end: pointSchema, levels: levelList(FIB_CIRCLE_LEVELS) }),
  /** Fibonacci spiral: a golden spiral from the first point, through the second. */
  'fib-spiral': z.object({ start: pointSchema, end: pointSchema, clockwise: z.boolean().optional() }),
  /** A curve from A to B that passes through C, a point on the curve (a smooth bend, drawn as an arc). */
  curve: z.object({ a: pointSchema, b: pointSchema, c: pointSchema }),
  /** A long position: where to buy, where to give up, and where to take profit. */
  'long-position': longPositionSchema,
  /** A short position: where to sell, where to give up, and where to take profit. */
  'short-position': shortPositionSchema,
  /** A box between two opposite corners. */
  rectangle: boxSchema,
  /** A fair value gap: a box, marked as one, with the direction it points. */
  fvg: boxSchema,
  /** A breaker block: a box, marked as one, with the direction it points. */
  'breaker-block': boxSchema,
  /** A vertical line at one moment. */
  'vertical-line': z.object({ time: pointSchema.shape.time }),
} as const;
export type DrawingKind = keyof typeof DATA_SCHEMAS;
export const KINDS = Object.keys(DATA_SCHEMAS) as [DrawingKind, ...DrawingKind[]];

export const createDrawingSchema = z.object({
  /** Chosen by the page so a retried request cannot create the drawing twice. */
  id: z.uuid().optional(),
  symbol: z.string().regex(/^[A-Za-z0-9]{3,20}$/),
  kind: z.enum(KINDS),
  data: z.record(z.string(), z.unknown()),
  style: styleSchema,
});
export type CreateDrawingBody = z.infer<typeof createDrawingSchema>;

export const updateDrawingSchema = z
  .object({
    data: z.record(z.string(), z.unknown()).optional(),
    style: styleSchema.partial().optional(),
  })
  .refine((value) => value.data !== undefined || (value.style !== undefined && Object.keys(value.style).length > 0), {
    message: 'Send something to change',
  });
export type UpdateDrawingBody = z.infer<typeof updateDrawingSchema>;

export const listDrawingsQuerySchema = z.object({ symbol: z.string().regex(/^[A-Za-z0-9]{3,20}$/) });
export const drawingIdSchema = z.uuid();

/** Bring back drawings that were deleted (undo): the same ids and looks, all on one market, in one request. */
export const restoreManySchema = z.object({
  drawings: z
    .array(createDrawingSchema.extend({ id: z.uuid() }))
    .min(1)
    .max(200)
    .refine((items) => new Set(items.map((item) => item.symbol.toUpperCase())).size === 1, { message: 'Restore one market at a time' }),
});
export type RestoreManyBody = z.infer<typeof restoreManySchema>;

/** Delete several drawings in one request: one database statement and one count against the write limit. */
export const deleteManySchema = z.object({ ids: z.array(z.uuid()).min(1).max(200) });
export type DeleteManyBody = z.infer<typeof deleteManySchema>;
