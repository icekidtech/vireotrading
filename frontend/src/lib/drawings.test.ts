import { describe, expect, it } from "vitest";
import {
  createDrawingSchema,
  DEFAULT_STYLE,
  DRAWING_COLORS,
  drawingStyleSchema,
  nearestLine,
  readableTextOn,
  roundPrice,
  updateDrawingSchema,
} from "./drawings";

const id = "0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01";
const good = { id, symbol: "XAUUSD", kind: "horizontal-line", data: { price: 3600 }, style: DEFAULT_STYLE };

describe("nearestLine", () => {
  const lines = [
    { id: "a", y: 100 },
    { id: "b", y: 110 },
    { id: "c", y: 300 },
  ];

  it("finds the line the pointer is on", () => {
    expect(nearestLine(lines, 301, 6)).toBe("c");
    expect(nearestLine(lines, 100, 6)).toBe("a");
  });

  it("picks the closer one when two are in reach", () => {
    expect(nearestLine(lines, 107, 6)).toBe("b");
    expect(nearestLine(lines, 103, 6)).toBe("a");
  });

  it("finds nothing when no line is within reach, or there are none", () => {
    expect(nearestLine(lines, 200, 6)).toBeNull();
    expect(nearestLine([], 100, 6)).toBeNull();
    expect(nearestLine(lines, 107, 2)).toBeNull();
  });

  it("gives a finger more reach than a mouse when asked to", () => {
    expect(nearestLine(lines, 312, 6)).toBeNull();
    expect(nearestLine(lines, 312, 14)).toBe("c");
  });
});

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
