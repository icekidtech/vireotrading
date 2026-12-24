import { describe, expect, it } from "vitest";
import { createIndicatorSchema, maLabel, movingAverage, updateIndicatorSchema, type PricePoint } from "./indicators";

const candle = (time: number, close: number, extra: Partial<PricePoint> = {}): PricePoint => ({ time, open: close, high: close, low: close, close, ...extra });
const series = (closes: number[]) => closes.map((close, i) => candle(1000 + i * 60, close));
const values = (line: { value: number }[]) => line.map((point) => Number(point.value.toFixed(4)));

describe("movingAverage", () => {
  it("simple: the plain average of the last `period` candles, starting once there are that many", () => {
    const line = movingAverage(series([1, 2, 3, 4, 5]), { type: "sma", period: 3, source: "close" });
    expect(values(line)).toEqual([2, 3, 4]);
    expect(line[0]!.time).toBe(1000 + 2 * 60); // the first candle that has two before it
  });

  it("exponential: starts at the simple average of the first period, then leans towards the newest", () => {
    // period 3 -> weight 0.5 on the newest candle
    expect(values(movingAverage(series([1, 2, 3, 4, 5]), { type: "ema", period: 3, source: "close" }))).toEqual([2, 3, 4]);
    expect(values(movingAverage(series([1, 2, 3, 10]), { type: "ema", period: 3, source: "close" }))).toEqual([2, 6]);
  });

  it("weighted: the newest candle counts most (weights 1, 2, 3 ...)", () => {
    expect(values(movingAverage(series([1, 2, 3]), { type: "wma", period: 3, source: "close" }))).toEqual([2.3333]);
    expect(values(movingAverage(series([3, 2, 1]), { type: "wma", period: 3, source: "close" }))).toEqual([1.6667]);
  });

  it("a period of 1 is the price itself, for every kind", () => {
    for (const type of ["sma", "ema", "wma"] as const) expect(values(movingAverage(series([4, 7, 5]), { type, period: 1, source: "close" }))).toEqual([4, 7, 5]);
  });

  it("works from the price chosen: open, high, low or the middle of high and low", () => {
    const candles = [candle(1, 10, { open: 8, high: 12, low: 6 }), candle(2, 20, { open: 18, high: 24, low: 16 })];
    expect(values(movingAverage(candles, { type: "sma", period: 2, source: "close" }))).toEqual([15]);
    expect(values(movingAverage(candles, { type: "sma", period: 2, source: "open" }))).toEqual([13]);
    expect(values(movingAverage(candles, { type: "sma", period: 2, source: "high" }))).toEqual([18]);
    expect(values(movingAverage(candles, { type: "sma", period: 2, source: "low" }))).toEqual([11]);
    expect(values(movingAverage(candles, { type: "sma", period: 2, source: "hl2" }))).toEqual([14.5]); // (9 + 20) / 2
  });

  it("gives an empty line when there are fewer candles than the period, or none", () => {
    expect(movingAverage(series([1, 2]), { type: "sma", period: 3, source: "close" })).toEqual([]);
    expect(movingAverage([], { type: "ema", period: 1, source: "close" })).toEqual([]);
  });

  it("copes with a long series quickly and without drifting", () => {
    const closes = Array.from({ length: 5000 }, (_, i) => 100 + Math.sin(i / 20) * 10);
    const started = performance.now();
    const line = movingAverage(series(closes), { type: "sma", period: 200, source: "close" });
    expect(performance.now() - started).toBeLessThan(100);
    expect(line).toHaveLength(5000 - 199);
    const last = closes.slice(-200).reduce((a, b) => a + b, 0) / 200;
    expect(line.at(-1)!.value).toBeCloseTo(last, 8); // the running sum has not drifted from a fresh sum
  });
});

describe("indicator requests", () => {
  const id = "0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01";
  const style = { color: "#f5c542", width: 2, line: "solid" };

  it("accept a moving average with sensible settings and refuse the rest", () => {
    expect(createIndicatorSchema.safeParse({ id, kind: "moving-average", params: { type: "ema", period: 50, source: "hl2" }, style }).success).toBe(true);
    for (const params of [{ type: "sma", period: 0, source: "close" }, { type: "sma", period: 501, source: "close" }, { type: "sma", period: 1.5, source: "close" }, { type: "hull", period: 5, source: "close" }, { type: "sma", period: 5, source: "volume" }]) {
      expect(createIndicatorSchema.safeParse({ id, kind: "moving-average", params, style }).success).toBe(false);
    }
    expect(createIndicatorSchema.safeParse({ id, kind: "rsi", params: {}, style }).success).toBe(false);
  });

  it("an update needs something to change", () => {
    expect(updateIndicatorSchema.safeParse({}).success).toBe(false);
    expect(updateIndicatorSchema.safeParse({ visible: false }).success).toBe(true);
    expect(updateIndicatorSchema.safeParse({ style: { color: "#4a90ff" } }).success).toBe(true);
    expect(updateIndicatorSchema.safeParse({ style: {} }).success).toBe(false);
  });

  it("labels an indicator", () => {
    expect(maLabel({ type: "sma", period: 20, source: "close" })).toBe("SMA 20");
    expect(maLabel({ type: "ema", period: 9, source: "hl2" })).toBe("EMA 9 · hl2");
  });
});
