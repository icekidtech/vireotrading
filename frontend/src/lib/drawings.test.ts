import { describe, expect, it } from "vitest";
import {
  createDrawingSchema,
  DEFAULT_STYLE,
  DRAWING_COLORS,
  drawingStyleSchema,
  readableTextOn,
  roundPrice,
  updateDrawingSchema,
} from "./drawings";

const id = "0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01";
const good = { id, symbol: "XAUUSD", kind: "horizontal-line", data: { price: 3600 }, style: DEFAULT_STYLE };

describe("roundPrice", () => {
  it("keeps two decimals, the precision of both markets", () => {
    expect(roundPrice(46812.3719)).toBe(46812.37);
    expect(roundPrice(3600.005)).toBeCloseTo(3600.01, 2);
    expect(roundPrice(100)).toBe(100);
  });
});

describe("readableTextOn", () => {
  it("is dark on light colours and white on dark ones, for every swatch", () => {
    expect(readableTextOn("#f5c542")).toBe("#0b1114"); // yellow
    expect(readableTextOn("#ffffff")).toBe("#0b1114");
    expect(readableTextOn("#000000")).toBe("#ffffff");
    expect(readableTextOn("#a56bff")).toBe("#ffffff"); // purple
    for (const colour of DRAWING_COLORS) expect(["#0b1114", "#ffffff"]).toContain(readableTextOn(colour));
  });
});

describe("drawing schemas", () => {
  it("accept a good line, and every swatch colour", () => {
    expect(createDrawingSchema.safeParse(good).success).toBe(true);
    for (const color of DRAWING_COLORS) expect(drawingStyleSchema.safeParse({ ...DEFAULT_STYLE, color }).success).toBe(true);
  });

  it.each([
    ["no id", { ...good, id: undefined }],
    ["an id that is not an id", { ...good, id: "abc" }],
    ["an odd kind", { ...good, kind: "rocket" }],
    ["a zero price", { ...good, data: { price: 0 } }],
    ["a negative price", { ...good, data: { price: -4 } }],
    ["a text price", { ...good, data: { price: "4" } }],
    ["an enormous price", { ...good, data: { price: 1e12 } }],
    ["a named colour", { ...good, style: { ...DEFAULT_STYLE, color: "red" } }],
    ["a script in the colour", { ...good, style: { ...DEFAULT_STYLE, color: "url(javascript:alert(1))" } }],
    ["a width of 9", { ...good, style: { ...DEFAULT_STYLE, width: 9 } }],
    ["a style we do not have", { ...good, style: { ...DEFAULT_STYLE, line: "wavy" } }],
    ["a symbol with a slash", { ...good, symbol: "XAU/USD" }],
  ])("refuse %s", (_name, input) => {
    expect(createDrawingSchema.safeParse(input).success).toBe(false);
  });

  it("allow a change of price or of part of the style, and refuse an empty change", () => {
    expect(updateDrawingSchema.safeParse({ data: { price: 3500 } }).success).toBe(true);
    expect(updateDrawingSchema.safeParse({ style: { width: 3 } }).success).toBe(true);
    expect(updateDrawingSchema.safeParse({}).success).toBe(false);
    expect(updateDrawingSchema.safeParse({ style: {} }).success).toBe(false);
    expect(updateDrawingSchema.safeParse({ style: { color: "nope" } }).success).toBe(false);
  });
});

describe("trend lines", () => {
  const point = (time: number, price: number) => ({ time, price });
  const trend = { id, symbol: "XAUUSD", kind: "trend-line", data: { start: point(1_700_000_000, 2000), end: point(1_700_864_000, 2100.5) }, style: DEFAULT_STYLE };

  it("are accepted with two points, and refused with anything else", () => {
    expect(createDrawingSchema.safeParse(trend).success).toBe(true);
    const bad = (data: unknown) => createDrawingSchema.safeParse({ ...trend, data }).success;
    expect(bad({ start: point(1, 2) })).toBe(false);
    expect(bad({ start: point(1, 2), end: point(-1, 2) })).toBe(false);
    expect(bad({ start: point(1, 2), end: point(1.5, 2) })).toBe(false);
    expect(bad({ start: point(1, 2), end: point(1, 0) })).toBe(false);
    expect(bad({ price: 5 })).toBe(false);
    expect(createDrawingSchema.safeParse({ ...trend, data: { price: 5 } }).success).toBe(false);
  });

  it("can be moved with new points", () => {
    expect(updateDrawingSchema.safeParse({ data: trend.data }).success).toBe(true);
  });
});

describe("the other lines", () => {
  const point = (time: number, price: number) => ({ time, price });
  const two = { start: point(1_700_000_000, 2000), end: point(1_700_864_000, 2100) };
  const make = (kind: string, data: unknown) => ({ id, symbol: "XAUUSD", kind, data, style: DEFAULT_STYLE });

  it("rays and extended lines take two points, like trend lines", () => {
    for (const kind of ["ray", "extended-line", "trend-line"]) {
      expect(createDrawingSchema.safeParse(make(kind, two)).success).toBe(true);
      expect(createDrawingSchema.safeParse(make(kind, { start: two.start })).success).toBe(false);
    }
  });

  it("vertical lines take one moment", () => {
    expect(createDrawingSchema.safeParse(make("vertical-line", { time: 1_700_000_000 })).success).toBe(true);
    for (const bad of [{ time: -1 }, { time: 1.5 }, { price: 5 }, two, {}]) {
      expect(createDrawingSchema.safeParse(make("vertical-line", bad)).success).toBe(false);
    }
    expect(updateDrawingSchema.safeParse({ data: { time: 1_700_000_000 } }).success).toBe(true);
  });
});
