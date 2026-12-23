import { describe, expect, it } from "vitest";
import { candlesQuerySchema, changeFromPrevious, INITIAL_CANDLES, mergeCandles, TIMEFRAMES, type Candle } from "./market";

const c = (time: number, close = 1): Candle => ({ time, open: 1, high: 2, low: 0.5, close });

describe("mergeCandles", () => {
  it("joins older and newer candles, oldest first", () => {
    expect(mergeCandles([c(3), c(4)], [c(1), c(2)]).map((x) => x.time)).toEqual([1, 2, 3, 4]);
  });

  it("keeps one candle per time, the newer copy winning (the latest candle keeps changing)", () => {
    const merged = mergeCandles([c(1, 10), c(2, 20)], [c(2, 25), c(3, 30)]);
    expect(merged.map((x) => [x.time, x.close])).toEqual([[1, 10], [2, 25], [3, 30]]);
  });

  it("does not change what it is given", () => {
    const existing = [c(2)];
    mergeCandles(existing, [c(1)]);
    expect(existing).toHaveLength(1);
  });
});

describe("changeFromPrevious", () => {
  it("is the percent move from the previous close to the latest", () => {
    expect(changeFromPrevious([c(1, 100), c(2, 110)])).toEqual({ price: 110, percent: 10 });
    expect(changeFromPrevious([c(1, 200), c(2, 150)])?.percent).toBe(-25);
  });

  it("is null without two candles, or with a zero previous close", () => {
    expect(changeFromPrevious([])).toBeNull();
    expect(changeFromPrevious([c(1)])).toBeNull();
    expect(changeFromPrevious([c(1, 0), c(2, 5)])).toBeNull();
  });
});

describe("candlesQuerySchema", () => {
  it("accepts a good request and applies the default size", () => {
    expect(candlesQuerySchema.parse({ symbol: "XAUUSD", timeframe: "15m" })).toEqual({ symbol: "XAUUSD", timeframe: "15m", limit: 500 });
    expect(candlesQuerySchema.parse({ symbol: "BTCUSD", timeframe: "1d", limit: "200", before: "1700000000" })).toMatchObject({ limit: 200, before: 1_700_000_000 });
  });

  it.each([
    { symbol: "XAU/USD", timeframe: "15m" },
    { symbol: "XAUUSD; DROP", timeframe: "15m" },
    { symbol: "XAUUSD", timeframe: "2m" },
    { symbol: "XAUUSD", timeframe: "15m", limit: "5000" },
    { symbol: "XAUUSD", timeframe: "15m", limit: "0" },
    { symbol: "XAUUSD", timeframe: "15m", before: "-5" },
    { timeframe: "15m" },
  ])("refuses %j", (input) => {
    expect(candlesQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe("first load sizes", () => {
  it("has one for every timeframe, never above what the API allows", () => {
    for (const tf of TIMEFRAMES) {
      expect(INITIAL_CANDLES[tf]).toBeGreaterThan(0);
      expect(INITIAL_CANDLES[tf]).toBeLessThanOrEqual(1000);
    }
  });
});
