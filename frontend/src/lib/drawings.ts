import { z } from "zod";

// What a drawing is, shared by the chart, the app's server routes and (mirrored) the backend, which re-checks everything.

export const DRAWING_COLORS = ["#f5c542", "#4a90ff", "#a56bff", "#ff9f43", "#0f969c", "#8a98a2"] as const;
/** Most custom colours kept as presets. */
export const MAX_SAVED_COLORS = 12;
/** The user's own colours: valid hex codes, lower-case, no repeats, newest first. */
export const savedColorsSchema = z
  .array(z.string().regex(/^#[0-9a-fA-F]{6}$/))
  .max(MAX_SAVED_COLORS)
  .transform((colors) => [...new Set(colors.map((color) => color.toLowerCase()))]);

export const LINE_WIDTHS = [1, 2, 3, 4] as const;
export const LINE_STYLES = ["solid", "dashed", "dotted"] as const;

export const drawingStyleSchema = z.object({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  width: z.number().int().min(1).max(4),
  line: z.enum(LINE_STYLES),
  /** For shapes with an inside (rectangles): the fill colour and how opaque it is. Lines ignore both. */
  fill: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  fillOpacity: z.number().min(0).max(1).optional(),
});
export type DrawingStyle = z.infer<typeof drawingStyleSchema>;

export const deleteManySchema = z.object({ ids: z.array(z.uuid()).min(1).max(200) });

export const DEFAULT_STYLE: DrawingStyle = { color: DRAWING_COLORS[0], width: 2, line: "solid" };

export const horizontalLineDataSchema = z.object({ price: z.number().positive().max(1e9) });

/** A place on the chart: a moment (UTC seconds, so it means the same on every timeframe) and a price. */
export const pointSchema = z.object({ time: z.number().int().min(0).max(4_102_444_800), price: z.number().positive().max(1e9) });
export type Point = z.infer<typeof pointSchema>;
export const trendLineDataSchema = z.object({ start: pointSchema, end: pointSchema });
/** The Fibonacci levels that can be switched on, and the ones a new retracement starts with. */
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.65, 0.705, 0.786, 0.886, 1, 1.272, 1.618] as const;
export const DEFAULT_FIB_LEVELS: readonly number[] = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
export const fibDataSchema = z.object({
  start: pointSchema,
  end: pointSchema,
  levels: z
    .array(z.number().refine((level) => (FIB_LEVELS as readonly number[]).includes(level)))
    .min(1)
    .max(FIB_LEVELS.length)
    .refine((levels) => new Set(levels).size === levels.length),
  /** Carry the level lines on to the right edge of the chart. */
  extendRight: z.boolean().optional(),
});

/** The levels a Fibonacci extension offers, and the ones a new one starts with. Level 1 is a move the same size as the first. */
export const FIB_EXTENSION_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.414, 1.618, 2, 2.618, 3.618, 4.236] as const;
export const DEFAULT_FIB_EXTENSION_LEVELS: readonly number[] = [0, 0.618, 1, 1.272, 1.618, 2, 2.618];
export const fibExtensionDataSchema = z.object({
  a: pointSchema,
  b: pointSchema,
  c: pointSchema,
  levels: z
    .array(z.number().refine((level) => (FIB_EXTENSION_LEVELS as readonly number[]).includes(level)))
    .min(1)
    .max(FIB_EXTENSION_LEVELS.length)
    .refine((levels) => new Set(levels).size === levels.length),
  extendRight: z.boolean().optional(),
});
/** The price of an extension level: the move from A to B, repeated from C. Level 0 is C itself and 1 is a move the same size as A to B. */
export const fibExtensionPrice = (a: Point, b: Point, c: Point, level: number) => c.price + (b.price - a.price) * level;
/** The price of a level: 0 is at the end point and 1 at the start point (the move you are measuring retraces from 0 towards 1). */
export const fibPrice = (start: Point, end: Point, level: number) => end.price + (start.price - end.price) * level;

/** A box between two opposite corners; `extendRight` carries it on to the right edge of the chart. */
export const rectangleDataSchema = z.object({
  start: pointSchema,
  end: pointSchema,
  extendRight: z.boolean().optional(),
  /** The direction a fair value gap or breaker block points. Plain rectangles leave it out. */
  bias: z.enum(["bullish", "bearish"]).optional(),
});
export type Bias = NonNullable<z.infer<typeof rectangleDataSchema>["bias"]>;

/** The drawings that are boxes: a plain rectangle, a fair value gap and a breaker block. */
export const BOX_KINDS = ["rectangle", "fvg", "breaker-block"] as const;
export type BoxKind = (typeof BOX_KINDS)[number];
export const isBoxKind = (kind: string): kind is BoxKind => (BOX_KINDS as readonly string[]).includes(kind);
export type BoxDrawing = Extract<Drawing, { kind: BoxKind }>;
export const isBoxDrawing = (drawing: Drawing): drawing is BoxDrawing => isBoxKind(drawing.kind);
/** What the boxes are called. */
export const BOX_NAMES: Record<BoxKind, string> = { rectangle: "Rectangle", fvg: "FVG box", "breaker-block": "Breaker block" };
const BIAS_COLORS: Record<Bias, string> = { bullish: "#2ebd85", bearish: "#f6465d" };
/** How a new fair value gap or breaker block (or one switched to the other direction) looks. */
export function boxLook(kind: BoxKind, bias: Bias): DrawingStyle {
  const color = BIAS_COLORS[bias];
  return { color, fill: color, fillOpacity: 0.2, width: kind === "fvg" ? 1 : 2, line: kind === "fvg" ? "dotted" : "solid" };
}
/** How opaque a new rectangle's fill is. */
export const DEFAULT_FILL_OPACITY = 0.15;

/** A list of levels, each one of those on offer, none twice. */
const levelList = (allowed: readonly number[]) =>
  z
    .array(z.number().refine((level) => allowed.includes(level)))
    .min(1)
    .max(allowed.length)
    .refine((levels) => new Set(levels).size === levels.length);

/** The levels each of the other Fibonacci tools offers, and the ones a new drawing starts with. */
export const FIB_CHANNEL_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618, 2, 2.618, 3.618, 4.236] as const;
export const DEFAULT_FIB_CHANNEL_LEVELS: readonly number[] = [0, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618];
export const FIB_FAN_LEVELS = [0, 0.236, 0.25, 0.382, 0.5, 0.618, 0.75, 0.786, 1] as const;
export const DEFAULT_FIB_FAN_LEVELS: readonly number[] = [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1];
/** The Fibonacci numbers a time zones drawing marks, counted in candles from the first point. */
export const FIB_TIME_ZONE_NUMBERS = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144] as const;
export const DEFAULT_FIB_TIME_ZONE_NUMBERS: readonly number[] = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55];
export const FIB_CIRCLE_LEVELS = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618, 2, 2.618, 3.618, 4.236] as const;
export const DEFAULT_FIB_CIRCLE_LEVELS: readonly number[] = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
export const fibChannelDataSchema = z.object({ a: pointSchema, b: pointSchema, c: pointSchema, levels: levelList(FIB_CHANNEL_LEVELS), extendRight: z.boolean().optional() });
export const fibFanDataSchema = z.object({ start: pointSchema, end: pointSchema, levels: levelList(FIB_FAN_LEVELS), extendRight: z.boolean().optional() });
export const fibTimeZonesDataSchema = z.object({ start: pointSchema, end: pointSchema, levels: levelList(FIB_TIME_ZONE_NUMBERS) });
export const fibCirclesDataSchema = z.object({ start: pointSchema, end: pointSchema, levels: levelList(FIB_CIRCLE_LEVELS) });
export const fibSpiralDataSchema = z.object({ start: pointSchema, end: pointSchema, clockwise: z.boolean().optional() });

/** What a request to change a drawing's data may look like. Each kind's exact shape is checked again by the server. */
export const anyDrawingDataSchema = z.object({
  price: z.number().positive().max(1e9).optional(),
  time: pointSchema.shape.time.optional(),
  start: pointSchema.optional(),
  end: pointSchema.optional(),
  a: pointSchema.optional(),
  b: pointSchema.optional(),
  c: pointSchema.optional(),
  levels: z.array(z.number()).max(20).optional(),
  extendRight: z.boolean().optional(),
  clockwise: z.boolean().optional(),
  entry: pointSchema.optional(),
  stopPrice: z.number().positive().max(1e9).optional(),
  targetPrice: z.number().positive().max(1e9).optional(),
  endTime: pointSchema.shape.time.optional(),
  bias: z.enum(["bullish", "bearish"]).optional(),
});

const positionShape = {
  entry: pointSchema,
  stopPrice: z.number().positive().max(1e9),
  targetPrice: z.number().positive().max(1e9),
  /** The moment the box ends on the right. */
  endTime: pointSchema.shape.time,
};
const WRONG_WAY = "A long position needs stop < entry < target, a short one target < entry < stop, and the end must be after the entry";
export const longPositionDataSchema = z
  .object(positionShape)
  .refine((d) => d.stopPrice < d.entry.price && d.entry.price < d.targetPrice && d.endTime > d.entry.time, WRONG_WAY);
export const shortPositionDataSchema = z
  .object(positionShape)
  .refine((d) => d.targetPrice < d.entry.price && d.entry.price < d.stopPrice && d.endTime > d.entry.time, WRONG_WAY);

/** A curve from A to B that passes through C, a point on the curve. */
export const curveDataSchema = z.object({ a: pointSchema, b: pointSchema, c: pointSchema });

export const verticalLineDataSchema = z.object({ time: pointSchema.shape.time });

const SYMBOL = /^[A-Za-z0-9]{3,20}$/;
const common = { id: z.uuid(), style: drawingStyleSchema };

/** One kind of drawing: what it is called, and the shape of its data. */
function variant<K extends string, D extends z.ZodType>(kind: K, data: D, symbol: z.ZodString) {
  return z.object({ ...common, symbol, kind: z.literal(kind), data });
}
const variants = (symbol: z.ZodString) =>
  [
    variant("horizontal-line", horizontalLineDataSchema, symbol),
    variant("trend-line", trendLineDataSchema, symbol),
    variant("extended-line", trendLineDataSchema, symbol),
    variant("ray", trendLineDataSchema, symbol),
    variant("fib-retracement", fibDataSchema, symbol),
    variant("fib-extension", fibExtensionDataSchema, symbol),
    variant("curve", curveDataSchema, symbol),
    variant("long-position", longPositionDataSchema, symbol),
    variant("short-position", shortPositionDataSchema, symbol),
    variant("fib-channel", fibChannelDataSchema, symbol),
    variant("fib-fan", fibFanDataSchema, symbol),
    variant("fib-time-zones", fibTimeZonesDataSchema, symbol),
    variant("fib-circles", fibCirclesDataSchema, symbol),
    variant("fib-spiral", fibSpiralDataSchema, symbol),
    variant("rectangle", rectangleDataSchema, symbol),
    variant("fvg", rectangleDataSchema, symbol),
    variant("breaker-block", rectangleDataSchema, symbol),
    variant("vertical-line", verticalLineDataSchema, symbol),
  ] as const;

export const drawingSchema = z.discriminatedUnion("kind", variants(z.string()));
export type Drawing = z.infer<typeof drawingSchema>;
export type DrawingKind = Drawing["kind"];
export type HorizontalLine = Extract<Drawing, { kind: "horizontal-line" }>;
export type VerticalLine = Extract<Drawing, { kind: "vertical-line" }>;

/** The drawings made of two points, and how far each continues past them. */
export const TWO_POINT_EXTENSION = { "trend-line": "none", "extended-line": "both", ray: "end", "fib-retracement": "none", rectangle: "none", fvg: "none", "breaker-block": "none", "fib-fan": "none", "fib-time-zones": "none", "fib-circles": "none", "fib-spiral": "none" } as const;
export type TwoPointKind = keyof typeof TWO_POINT_EXTENSION;
export type Extension = (typeof TWO_POINT_EXTENSION)[TwoPointKind];
export type TwoPointDrawing = Extract<Drawing, { kind: TwoPointKind }>;
export const isTwoPoint = (drawing: Drawing): drawing is TwoPointDrawing => drawing.kind in TWO_POINT_EXTENSION;
export const isTwoPointKind = (kind: string): kind is TwoPointKind => kind in TWO_POINT_EXTENSION;

/** The drawings made of three points, labelled A, B and C. */
export const THREE_POINT_KINDS = ["fib-extension", "fib-channel", "curve"] as const;
export type ThreePointKind = (typeof THREE_POINT_KINDS)[number];
export type ThreePointDrawing = Extract<Drawing, { kind: ThreePointKind }>;
export const isThreePoint = (drawing: Drawing): drawing is ThreePointDrawing => (THREE_POINT_KINDS as readonly string[]).includes(drawing.kind);
/** The drawings that can carry on to the right edge of the chart. */
export const EXTEND_RIGHT_KINDS = ["rectangle", "fvg", "breaker-block", "fib-retracement", "fib-extension", "fib-channel", "fib-fan"] as const;

export const drawingListSchema = z.object({ drawings: z.array(drawingSchema) });

/** What the page may ask the app's server to create or change. The backend validates it again. */
export const createDrawingSchema = z.discriminatedUnion("kind", variants(z.string().regex(SYMBOL)));
export const updateDrawingSchema = z
  .object({ data: anyDrawingDataSchema.optional(), style: drawingStyleSchema.partial().optional() })
  .refine((value) => value.data !== undefined || (value.style !== undefined && Object.keys(value.style).length > 0));

/** Bring back deleted drawings (undo): the same ids and looks, one market at a time. */
export const restoreManySchema = z.object({ drawings: z.array(createDrawingSchema).min(1).max(200) });

export const MAX_DRAWINGS_PER_SYMBOL = 200;

/** The chart library's numbers for line styles: 0 solid, 1 dotted, 2 dashed. */
export const LINE_STYLE_CODE: Record<DrawingStyle["line"], number> = { solid: 0, dotted: 1, dashed: 2 };

/** Prices on both launch markets have two decimals. */
export const roundPrice = (price: number) => Math.round(price * 100) / 100;

/** Black or white, whichever is easier to read on this colour: for the price label on the axis. */
export function readableTextOn(hex: string): "#0b1114" | "#ffffff" {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.4 ? "#0b1114" : "#ffffff";
}

/**
 * Shortest distance, in pixels, from a point to a line through two others: just the segment between them, or the line
 * continuing past the second point (a ray), or past both.
 */
export function distanceToLine(px: number, py: number, ax: number, ay: number, bx: number, by: number, extension: Extension = "none"): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  let t = lengthSquared === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lengthSquared;
  if (extension === "none") t = Math.min(1, Math.max(0, t));
  else if (extension === "end") t = Math.max(0, t);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
