import { describe, expect, it } from "vitest";
import { createDrawingSchema } from "./drawings";
import type { Candle } from "./market";
import { findPatterns, isAlreadyDrawn, patternDrawing, type Pattern } from "./patterns";

type Shape = [open: number, high: number, low: number, close: number];

const candles = (shapes: Shape[]): Candle[] => shapes.map(([open, high, low, close], i) => ({ time: 1_700_000_000 + i * 3600, open, high, low, close }));
/** Quiet candles with a range of 2, enough for an average range before the pattern. */
const quiet: Shape[] = Array.from({ length: 16 }, () => [100, 101, 99, 100]);
const flip = (shapes: Shape[]): Shape[] => shapes.map(([o, h, l, c]) => [200 - o, 200 - l, 200 - h, 200 - c]);
const only = (all: Pattern[], kind: Pattern["kind"]) => all.filter((p) => p.kind === kind);

// First candle's high is 101 and the third's low is 104: a gap of 3.
const gap: Shape[] = [...quiet, [100, 108, 100, 107], [107, 109, 104, 108]];

describe("fair value gaps", () => {
  it("marks the space between the first candle's high and the third's low", () => {
    const found = only(findPatterns(candles(gap)), "fvg");
    expect(found).toEqual([{ kind: "fvg", bias: "bullish", time: candles(gap)[15]!.time, top: 104, bottom: 101 }]);
  });

  it("finds the bearish one in the mirror image", () => {
    const found = only(findPatterns(candles(flip(gap))), "fvg");
    expect(found).toMatchObject([{ bias: "bearish", top: 99, bottom: 96 }]);
  });

  it("ignores a gap narrower than a quarter of the average range", () => {
    const tiny: Shape[] = [...quiet, [100, 103, 100, 102], [102, 103, 101.4, 102]];
    expect(only(findPatterns(candles(tiny)), "fvg")).toEqual([]);
  });

  it("keeps a gap a wick has gone through, and drops it once a candle closes beyond it", () => {
    const wick: Shape[] = [...gap, [108, 108, 100, 106]];
    expect(only(findPatterns(candles(wick)), "fvg")).toHaveLength(1);
    const closed: Shape[] = [...gap, [108, 108, 100, 100.5]];
    expect(only(findPatterns(candles(closed)), "fvg").filter((p) => p.bias === "bullish")).toEqual([]);
  });
});

// A swing low at 95, a rally whose last up candle spans 101 to 106, then a close at 93 under the swing low.
const breakdown: Shape[] = [
  ...quiet,
  [100, 100, 97, 98],
  [98, 99, 95, 97],
  [97, 101, 97, 100],
  [100, 103, 99.5, 102],
  [102, 106, 101, 105],
  [105, 105, 98, 99],
  [99, 99, 92, 93],
];
const block = (all: Pattern[]) => only(all, "breaker-block").filter((p) => p.top === 106);

describe("breaker blocks", () => {
  it("is not one until a candle closes back above the order block", () => {
    expect(block(findPatterns(candles([...breakdown, [93, 108, 93, 105.5]])))).toEqual([]);
    expect(block(findPatterns(candles([...breakdown, [93, 108, 93, 107]])))).toEqual([
      { kind: "breaker-block", bias: "bullish", time: candles(breakdown)[20]!.time, top: 106, bottom: 101 },
    ]);
  });

  it("is dropped once a candle closes below it", () => {
    const failed: Shape[] = [...breakdown, [93, 108, 93, 107], [107, 107, 99, 100]];
    expect(block(findPatterns(candles(failed)))).toEqual([]);
  });

  it("finds the bearish one in the mirror image", () => {
    const found = only(findPatterns(candles(flip([...breakdown, [93, 108, 93, 107]]))), "breaker-block");
    expect(found).toContainEqual(expect.objectContaining({ bias: "bearish", top: 99, bottom: 94 }));
  });
});

describe("keeping a mark", () => {
  const pattern: Pattern = { kind: "fvg", bias: "bearish", time: 1_700_000_000, top: 104, bottom: 101 };
  const drawing = patternDrawing(pattern, { id: "0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01", symbol: "XAUUSD", endTime: 1_700_003_600 });

  it("makes a drawing the server accepts, carried on to the right", () => {
    expect(createDrawingSchema.safeParse(drawing).success).toBe(true);
    expect(drawing.data).toMatchObject({ bias: "bearish", extendRight: true });
  });

  it("is not offered again once drawn", () => {
    expect(isAlreadyDrawn(pattern, [])).toBe(false);
    expect(isAlreadyDrawn(pattern, [drawing])).toBe(true);
  });

  it("finds nothing on too few candles", () => {
    expect(findPatterns([])).toEqual([]);
    expect(findPatterns(candles(quiet.slice(0, 3)))).toEqual([]);
  });
});
