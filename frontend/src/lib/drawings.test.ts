import { describe, expect, it } from "vitest";
import {
  createDrawingSchema,
  DEFAULT_STYLE,
  DRAWING_COLORS,
  boxLook,
  DEFAULT_FIB_LEVELS,
  drawingStyleSchema,
  fibExtensionPrice,
  fibPrice,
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

describe("fibonacci retracement", () => {
  const start = { time: 1_700_000_000, price: 2000 };
  const end = { time: 1_700_864_000, price: 2100 };
  const fib = (levels: unknown) => ({ id, symbol: "XAUUSD", kind: "fib-retracement", data: { start, end, levels }, style: DEFAULT_STYLE });

  it("puts level 0 at the end point and level 1 at the start point", () => {
    expect(fibPrice(start, end, 0)).toBe(2100);
    expect(fibPrice(start, end, 1)).toBe(2000);
    expect(fibPrice(start, end, 0.5)).toBe(2050);
    expect(fibPrice(start, end, 0.618)).toBeCloseTo(2038.2);
    // a down move (high first, low second): level 0 is the low
    expect(fibPrice(end, start, 0.618)).toBeCloseTo(2061.8);
    expect(fibPrice(start, end, 1.618)).toBeCloseTo(1938.2); // extension levels go past the start
  });

  it("accepts the levels it offers, once each, and refuses the rest", () => {
    expect(createDrawingSchema.safeParse(fib([...DEFAULT_FIB_LEVELS])).success).toBe(true);
    expect(createDrawingSchema.safeParse(fib([0.5])).success).toBe(true);
    for (const bad of [[], [0.5, 0.5], [0.123], [-1], "0.5", Array.from({ length: 13 }, (_, i) => i / 10)]) {
      expect(createDrawingSchema.safeParse(fib(bad)).success).toBe(false);
    }
    expect(createDrawingSchema.safeParse({ ...fib([0.5]), data: { start, end } }).success).toBe(false); // levels are required
  });

  it("keeps its levels when sent as an update", () => {
    const parsed = updateDrawingSchema.safeParse({ data: { start, end, levels: [0, 0.5, 1] } });
    expect(parsed.success && "levels" in (parsed.data.data ?? {})).toBe(true);
  });
});

describe("rectangles", () => {
  const start = { time: 1_700_000_000, price: 2000 };
  const end = { time: 1_700_864_000, price: 2100 };
  const make = (data: unknown, style: object = DEFAULT_STYLE) => ({ id, symbol: "XAUUSD", kind: "rectangle", data, style });

  it("take two corners, and may carry on to the right", () => {
    expect(createDrawingSchema.safeParse(make({ start, end })).success).toBe(true);
    expect(createDrawingSchema.safeParse(make({ start, end, extendRight: true })).success).toBe(true);
    expect(createDrawingSchema.safeParse(make({ start })).success).toBe(false);
    expect(createDrawingSchema.safeParse(make({ start, end, extendRight: "yes" })).success).toBe(false);
  });

  it("have a fill colour and an opacity between 0 and 1", () => {
    expect(createDrawingSchema.safeParse(make({ start, end }, { ...DEFAULT_STYLE, fill: "#4a90ff", fillOpacity: 0.25 })).success).toBe(true);
    for (const bad of [{ fill: "blue" }, { fill: "#fff" }, { fillOpacity: 1.5 }, { fillOpacity: -0.1 }, { fillOpacity: "0.5" }]) {
      expect(createDrawingSchema.safeParse(make({ start, end }, { ...DEFAULT_STYLE, ...bad })).success).toBe(false);
    }
  });

  it("can have their fill changed on its own, and keep extendRight when moved", () => {
    expect(updateDrawingSchema.safeParse({ style: { fillOpacity: 0.4 } }).success).toBe(true);
    const parsed = updateDrawingSchema.safeParse({ data: { start, end, extendRight: true } });
    expect(parsed.success && (parsed.data.data as { extendRight?: boolean }).extendRight).toBe(true);
  });
});

describe("fair value gaps and breaker blocks", () => {
  const start = { time: 1_700_000_000, price: 2000 };
  const end = { time: 1_700_864_000, price: 2100 };
  const make = (kind: string, data: unknown) => ({ id, symbol: "XAUUSD", kind, data, style: DEFAULT_STYLE });

  it("are boxes that also know which way they point", () => {
    for (const kind of ["fvg", "breaker-block"]) {
      expect(createDrawingSchema.safeParse(make(kind, { start, end, extendRight: true, bias: "bullish" })).success).toBe(true);
      expect(createDrawingSchema.safeParse(make(kind, { start, end, bias: "bearish" })).success).toBe(true);
      expect(createDrawingSchema.safeParse(make(kind, { start, end, bias: "sideways" })).success).toBe(false);
      expect(createDrawingSchema.safeParse(make(kind, { start })).success).toBe(false);
    }
  });

  it("are drawn green when bullish and red when bearish, each in its own manner", () => {
    expect(boxLook("fvg", "bullish")).toMatchObject({ color: "#2ebd85", fill: "#2ebd85", line: "dotted", width: 1 });
    expect(boxLook("fvg", "bearish")).toMatchObject({ color: "#f6465d", fill: "#f6465d" });
    expect(boxLook("breaker-block", "bullish")).toMatchObject({ line: "solid", width: 2 });
    expect(boxLook("breaker-block", "bearish").color).toBe("#f6465d");
  });

  it("keep their direction when moved or resized", () => {
    const parsed = updateDrawingSchema.safeParse({ data: { start, end, extendRight: true, bias: "bearish" } });
    expect(parsed.success && (parsed.data.data as { bias?: string }).bias).toBe("bearish");
  });
});

describe("fibonacci extension", () => {
  const a = { time: 1_700_000_000, price: 2000 };
  const b = { time: 1_700_300_000, price: 2100 };
  const c = { time: 1_700_500_000, price: 2060 };
  const ext = (levels: unknown, extra: object = {}) => ({ id, symbol: "XAUUSD", kind: "fib-extension", data: { a, b, c, levels, ...extra }, style: DEFAULT_STYLE });

  it("projects the move from A to B starting at C: level 0 is C, level 1 a move of the same size", () => {
    expect(fibExtensionPrice(a, b, c, 0)).toBe(2060);
    expect(fibExtensionPrice(a, b, c, 1)).toBe(2160);
    expect(fibExtensionPrice(a, b, c, 1.618)).toBeCloseTo(2221.8);
    expect(fibExtensionPrice(a, b, c, 0.5)).toBe(2110);
    // a down move projects downwards
    expect(fibExtensionPrice(b, a, { ...c, price: 2040 }, 1)).toBe(1940);
  });

  it("takes three points and the levels it offers, once each", () => {
    expect(createDrawingSchema.safeParse(ext([0, 0.618, 1, 1.618, 2.618])).success).toBe(true);
    expect(createDrawingSchema.safeParse(ext([1], { extendRight: false })).success).toBe(true);
    for (const bad of [[], [1, 1], [0.123], [5], "1"]) expect(createDrawingSchema.safeParse(ext(bad)).success).toBe(false);
    expect(createDrawingSchema.safeParse({ ...ext([1]), data: { a, b, levels: [1] } }).success).toBe(false); // no C
  });

  it("keeps its three points and levels when sent as an update, and a retracement can extend right", () => {
    const parsed = updateDrawingSchema.safeParse({ data: { a, b, c, levels: [0, 1], extendRight: true } });
    expect(parsed.success && "c" in (parsed.data.data ?? {})).toBe(true);
    const retracement = updateDrawingSchema.safeParse({ data: { start: a, end: b, levels: [0, 1], extendRight: true } });
    expect(retracement.success && (retracement.data.data as { extendRight?: boolean }).extendRight).toBe(true);
  });
});

describe("the other Fibonacci tools", () => {
  const a = { time: 1_700_000_000, price: 2000 };
  const b = { time: 1_700_300_000, price: 2100 };
  const c = { time: 1_700_500_000, price: 2060 };
  const make = (kind: string, data: unknown) => ({ id, symbol: "XAUUSD", kind, data, style: DEFAULT_STYLE });

  it("a channel takes three points and its own levels", () => {
    expect(createDrawingSchema.safeParse(make("fib-channel", { a, b, c, levels: [0, 0.5, 1, 4.236] })).success).toBe(true);
    expect(createDrawingSchema.safeParse(make("fib-channel", { a, b, levels: [0, 1] })).success).toBe(false);
    expect(createDrawingSchema.safeParse(make("fib-channel", { a, b, c, levels: [0.65] })).success).toBe(false); // a retracement level, not a channel one
  });

  it("a fan takes two points, levels and may extend", () => {
    expect(createDrawingSchema.safeParse(make("fib-fan", { start: a, end: b, levels: [0, 0.25, 0.75, 1], extendRight: false })).success).toBe(true);
    expect(createDrawingSchema.safeParse(make("fib-fan", { start: a, end: b, levels: [0.4] })).success).toBe(false);
    expect(createDrawingSchema.safeParse(make("fib-fan", { start: a, end: b, levels: [] })).success).toBe(false);
  });

  it("time zones count in Fibonacci numbers and circles in ratios", () => {
    expect(createDrawingSchema.safeParse(make("fib-time-zones", { start: a, end: b, levels: [0, 1, 2, 3, 5, 8, 144] })).success).toBe(true);
    expect(createDrawingSchema.safeParse(make("fib-time-zones", { start: a, end: b, levels: [4] })).success).toBe(false);
    expect(createDrawingSchema.safeParse(make("fib-circles", { start: a, end: b, levels: [0.236, 1, 4.236] })).success).toBe(true);
    expect(createDrawingSchema.safeParse(make("fib-circles", { start: a, end: b, levels: [0] })).success).toBe(false);
  });

  it("a spiral takes two points and may be turned clockwise", () => {
    expect(createDrawingSchema.safeParse(make("fib-spiral", { start: a, end: b })).success).toBe(true);
    expect(createDrawingSchema.safeParse(make("fib-spiral", { start: a, end: b, clockwise: true })).success).toBe(true);
    expect(createDrawingSchema.safeParse(make("fib-spiral", { start: a, end: b, clockwise: "yes" })).success).toBe(false);
  });

  it("an update keeps every kind of data it is sent", () => {
    for (const data of [{ a, b, c, levels: [0, 1] }, { start: a, end: b, levels: [0, 1], extendRight: true }, { start: a, end: b, clockwise: true }, { time: 1_700_000_000 }, { price: 5 }]) {
      const parsed = updateDrawingSchema.safeParse({ data });
      expect(parsed.success && JSON.stringify(parsed.data.data)).toBe(JSON.stringify(data));
    }
    expect(updateDrawingSchema.safeParse({ data: { start: { time: -1, price: 5 } } }).success).toBe(false);
  });
});

describe("curves", () => {
  const a = { time: 1_700_000_000, price: 2000 };
  const b = { time: 1_700_300_000, price: 2100 };
  const c = { time: 1_700_150_000, price: 2090 };
  const make = (data: unknown) => ({ id, symbol: "XAUUSD", kind: "curve", data, style: DEFAULT_STYLE });

  it("take a start, an end and a point on the curve", () => {
    expect(createDrawingSchema.safeParse(make({ a, b, c })).success).toBe(true);
    expect(createDrawingSchema.safeParse(make({ a, b })).success).toBe(false);
    expect(createDrawingSchema.safeParse(make({ a, b, c: { time: -1, price: 5 } })).success).toBe(false);
    expect(createDrawingSchema.safeParse(make({ start: a, end: b })).success).toBe(false);
  });

  it("keep all three points when sent as an update", () => {
    const parsed = updateDrawingSchema.safeParse({ data: { a, b, c } });
    expect(parsed.success && JSON.stringify(parsed.data.data)).toBe(JSON.stringify({ a, b, c }));
  });
});
