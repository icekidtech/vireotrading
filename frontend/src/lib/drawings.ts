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
});
export type DrawingStyle = z.infer<typeof drawingStyleSchema>;

export const deleteManySchema = z.object({ ids: z.array(z.uuid()).min(1).max(200) });

export const DEFAULT_STYLE: DrawingStyle = { color: DRAWING_COLORS[0], width: 2, line: "solid" };

export const horizontalLineDataSchema = z.object({ price: z.number().positive().max(1e9) });

export const drawingSchema = z.object({
  id: z.uuid(),
  symbol: z.string(),
  kind: z.literal("horizontal-line"),
  data: horizontalLineDataSchema,
  style: drawingStyleSchema,
});
export type Drawing = z.infer<typeof drawingSchema>;

export const drawingListSchema = z.object({ drawings: z.array(drawingSchema) });

/** What the page may ask the app's server to create or change. The backend validates it again. */
export const createDrawingSchema = z.object({
  id: z.uuid(),
  symbol: z.string().regex(/^[A-Za-z0-9]{3,20}$/),
  kind: z.literal("horizontal-line"),
  data: horizontalLineDataSchema,
  style: drawingStyleSchema,
});
export const updateDrawingSchema = z
  .object({ data: horizontalLineDataSchema.optional(), style: drawingStyleSchema.partial().optional() })
  .refine((value) => value.data !== undefined || (value.style !== undefined && Object.keys(value.style).length > 0));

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

/** The id of the line closest to the pointer, if any is within `threshold` pixels. Lines are given with their screen position. */
export function nearestLine(lines: { id: string; y: number }[], pointerY: number, threshold: number): string | null {
  let best: { id: string; distance: number } | null = null;
  for (const line of lines) {
    const distance = Math.abs(line.y - pointerY);
    if (distance <= threshold && (!best || distance < best.distance)) best = { id: line.id, distance };
  }
  return best?.id ?? null;
}
