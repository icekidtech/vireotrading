import { describe, expect, it } from "vitest";
import { createDrawingSchema, DEFAULT_STYLE } from "./drawings";
import { buildDrawing, clicksFor, isMultiClickKind, CLICKS, type MultiClickKind } from "./placing";

const id = "0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01";
const base = { id, symbol: "XAUUSD", style: DEFAULT_STYLE };
const spot = (n: number) => ({ time: 1_700_000_000 + n * 86_400, price: 2000 + n * 10 });

describe("buildDrawing", () => {
  it("makes a drawing the server accepts, for every tool that takes several clicks", () => {
    for (const kind of Object.keys(CLICKS) as MultiClickKind[]) {
      const spots = Array.from({ length: clicksFor(kind) }, (_, i) => spot(i + 1));
      const drawing = buildDrawing(kind, spots, base);
      expect(drawing.kind).toBe(kind);
      expect(createDrawingSchema.safeParse(drawing).success, kind).toBe(true);
    }
  });

  it("takes three clicks for the extension and the channel, and two for the rest", () => {
    expect(clicksFor("fib-extension")).toBe(3);
    expect(clicksFor("fib-channel")).toBe(3);
    for (const kind of ["trend-line", "ray", "fib-retracement", "fib-fan", "fib-time-zones", "fib-circles", "fib-spiral", "rectangle", "fvg"] as const) expect(clicksFor(kind)).toBe(2);
    expect(isMultiClickKind("horizontal-line")).toBe(false);
    expect(isMultiClickKind("fib-spiral")).toBe(true);
  });

  it("puts the clicks where they belong", () => {
    const [a, b, c] = [spot(1), spot(2), spot(3)];
    const channel = buildDrawing("fib-channel", [a, b, c], base);
    expect(channel.kind === "fib-channel" && channel.data).toMatchObject({ a, b, c, extendRight: false });
    const fan = buildDrawing("fib-fan", [a, b], base);
    expect(fan.kind === "fib-fan" && fan.data).toMatchObject({ start: a, end: b });
  });

  it("while placing, repeats the last spot for the ones still to come, and leaves out the levels of a three-click tool", () => {
    const [a, b] = [spot(1), spot(2)];
    const half = buildDrawing("fib-extension", [a, b], base, true);
    expect(half.kind === "fib-extension" && half.data).toMatchObject({ a, b, c: b, levels: [] });
    const full = buildDrawing("fib-extension", [a, b, spot(3)], base, true);
    expect(full.kind === "fib-extension" && full.data.levels.length).toBeGreaterThan(0);
    const channelStart = buildDrawing("fib-channel", [a], base, true);
    expect(channelStart.kind === "fib-channel" && channelStart.data).toMatchObject({ a, b: a, c: a, levels: [] });
  });

  it("builds a long or short from an entry and a stop, with the target at twice the risk", () => {
    const entry = { time: 1_700_000_000, price: 2000 };
    const long = buildDrawing("long-position", [entry, { time: 1_700_500_000, price: 1950 }], base);
    expect(long.kind === "long-position" && long.data).toMatchObject({ stopPrice: 1950, targetPrice: 2100, endTime: 1_700_500_000 });
    const short = buildDrawing("short-position", [entry, { time: 1_700_500_000, price: 2040 }], base);
    expect(short.kind === "short-position" && short.data).toMatchObject({ stopPrice: 2040, targetPrice: 1920 });
    expect(createDrawingSchema.safeParse(long).success && createDrawingSchema.safeParse(short).success).toBe(true);
    // a stop on the wrong side is moved to a hair beyond the entry, and a box with no width gets one
    const wrong = buildDrawing("long-position", [entry, { time: entry.time, price: 2010 }], base, false, 3600);
    expect(wrong.kind === "long-position" && wrong.data).toMatchObject({ stopPrice: 1999.99, endTime: entry.time + 20 * 3600 });
    expect(createDrawingSchema.safeParse(wrong).success).toBe(true);
  });

  it("makes every new drawing stop at its own points: carrying on to the right is something you switch on", () => {
    // Rays and extended lines are the exception: carrying on is what they are.
    for (const kind of Object.keys(CLICKS) as MultiClickKind[]) {
      if (kind === "ray" || kind === "extended-line") continue;
      const spots = Array.from({ length: clicksFor(kind) }, (_, i) => spot(i + 1));
      const drawing = buildDrawing(kind, spots, base);
      expect("extendRight" in drawing.data && drawing.data.extendRight, kind).toBeFalsy();
    }
  });

  it("builds a curve from a start, an end and a point on it; before the third click it is straight", () => {
    const [a, b, c] = [spot(1), spot(5), spot(3)];
    expect(clicksFor("curve")).toBe(3);
    const bent = buildDrawing("curve", [a, b, c], base);
    expect(bent.kind === "curve" && bent.data).toMatchObject({ a, b, c });
    const straight = buildDrawing("curve", [a, b], base, true);
    expect(straight.kind === "curve" && straight.data.c).toEqual({ time: Math.round((a.time + b.time) / 2), price: (a.price + b.price) / 2 }); // halfway, so no bend yet
    expect(createDrawingSchema.safeParse(bent).success).toBe(true);
  });

  it("gives gaps and blocks their own colours, and a rectangle a fill", () => {
    const [a, b] = [spot(1), spot(2)];
    expect(buildDrawing("fvg", [a, b], base).style).toMatchObject({ color: "#2ebd85", line: "dotted" });
    expect(buildDrawing("rectangle", [a, b], base).style).toMatchObject({ fill: DEFAULT_STYLE.color, fillOpacity: 0.15 });
  });
});
