import { describe, expect, it } from "vitest";
import { applyTick, candlesResponseSchema, closedText, candlesQuerySchema, candlesToApply, periodStartSeconds, changeFromPrevious, INITIAL_CANDLES, mergeCandles, nextRefreshDelayMs, REFRESH_SECONDS, TIMEFRAMES, type Candle } from "./market";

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

describe("candlesToApply", () => {
  it("passes on the newest candle and anything newer, and drops older ones the chart would refuse", () => {
    const held = [c(1), c(2), c(3)];
    expect(candlesToApply(held, [c(2), c(3), c(4)]).map((x) => x.time)).toEqual([3, 4]);
    expect(candlesToApply(held, [c(1), c(2), c(3)]).map((x) => x.time)).toEqual([3]);
  });

  it("passes everything on when the chart is empty", () => {
    expect(candlesToApply([], [c(1), c(2)])).toHaveLength(2);
  });
});

describe("nextRefreshDelayMs", () => {
  const at = (iso: string) => Date.parse(iso);

  it("on a 1-minute chart, refreshes just after each new minute starts", () => {
    // 12:00:50: the next minute opens in 10 s, so refresh at 12:01:01.5, sooner than the 15 s schedule.
    expect(nextRefreshDelayMs("1m", at("2026-12-23T12:00:50Z"))).toBe(11_500);
  });

  it("otherwise follows the regular schedule", () => {
    expect(nextRefreshDelayMs("1m", at("2026-12-23T12:00:05Z"))).toBe(15_000);
    expect(nextRefreshDelayMs("15m", at("2026-12-23T12:01:00Z"))).toBe(30_000);
  });

  it("lines up with longer candles too, and with the day", () => {
    expect(nextRefreshDelayMs("15m", at("2026-12-23T12:14:50Z"))).toBe(11_500);
    expect(nextRefreshDelayMs("4h", at("2026-12-23T15:59:40Z"))).toBe(21_500);
    expect(nextRefreshDelayMs("1d", at("2026-12-23T23:59:50Z"))).toBe(11_500);
  });

  it("uses the regular schedule for weekly candles, which do not line up with the epoch", () => {
    expect(nextRefreshDelayMs("1w", at("2026-12-20T23:59:59Z"))).toBe(REFRESH_SECONDS["1w"] * 1000);
  });

  it("never waits longer than the regular schedule, and never zero", () => {
    for (const tf of TIMEFRAMES) {
      for (const now of [0, 1, 1_000, 59_999, 60_000, 1_798_000_000_000, 1_798_000_000_001]) {
        const delay = nextRefreshDelayMs(tf, now);
        expect(delay).toBeGreaterThan(0);
        expect(delay).toBeLessThanOrEqual(REFRESH_SECONDS[tf] * 1000);
      }
    }
  });
});

describe("periodStartSeconds", () => {
  const sec = (iso: string) => Date.parse(iso) / 1000;

  it("finds when the candle containing a moment opened", () => {
    expect(periodStartSeconds("1m", sec("2026-12-23T18:39:42Z"))).toBe(sec("2026-12-23T18:39:00Z"));
    expect(periodStartSeconds("15m", sec("2026-12-23T18:44:59Z"))).toBe(sec("2026-12-23T18:30:00Z"));
    expect(periodStartSeconds("4h", sec("2026-12-23T18:44:59Z"))).toBe(sec("2026-12-23T16:00:00Z"));
    expect(periodStartSeconds("1d", sec("2026-12-23T23:59:59Z"))).toBe(sec("2026-12-23T00:00:00Z"));
  });

  it("opens a candle exactly on the boundary", () => {
    expect(periodStartSeconds("1m", sec("2026-12-23T18:40:00Z"))).toBe(sec("2026-12-23T18:40:00Z"));
  });

  it("opens weekly candles on Monday 00:00 UTC", () => {
    // 2026-12-23 is a Wednesday; its week opened Monday 2026-12-21.
    expect(periodStartSeconds("1w", sec("2026-12-23T18:39:42Z"))).toBe(sec("2026-12-21T00:00:00Z"));
    expect(periodStartSeconds("1w", sec("2026-12-21T00:00:00Z"))).toBe(sec("2026-12-21T00:00:00Z"));
    expect(periodStartSeconds("1w", sec("2026-12-20T23:59:59Z"))).toBe(sec("2026-12-14T00:00:00Z"));
  });
});

describe("applyTick", () => {
  const at = (iso: string) => Date.parse(iso);
  const candle = (time: string): Candle => ({ time: Date.parse(time) / 1000, open: 100, high: 110, low: 90, close: 105 });

  it("moves the candle being formed: close follows the price, high and low stretch when it goes beyond them", () => {
    const held = [candle("2026-12-23T18:38:00Z"), candle("2026-12-23T18:39:00Z")];
    const up = applyTick(held, { price: 120, time: at("2026-12-23T18:39:30Z") }, "1m")!;
    expect(up.candle).toEqual({ time: held[1]!.time, open: 100, high: 120, low: 90, close: 120 });
    const down = applyTick(up.candles, { price: 80, time: at("2026-12-23T18:39:40Z") }, "1m")!;
    expect(down.candle).toEqual({ time: held[1]!.time, open: 100, high: 120, low: 80, close: 80 });
    const inside = applyTick(down.candles, { price: 100, time: at("2026-12-23T18:39:50Z") }, "1m")!;
    expect(inside.candle).toMatchObject({ high: 120, low: 80, close: 100 });
    expect(inside.candles).toHaveLength(2); // the same candle, not a new one
  });

  it("opens a new candle when a new period begins, at the price", () => {
    const held = [candle("2026-12-23T18:39:00Z")];
    const next = applyTick(held, { price: 111, time: at("2026-12-23T18:40:01Z") }, "1m")!;
    expect(next.candle).toEqual({ time: Date.parse("2026-12-23T18:40:00Z") / 1000, open: 111, high: 111, low: 111, close: 111 });
    expect(next.candles).toHaveLength(2);
    expect(next.candles[0]).toBe(held[0]); // earlier candles are untouched
  });

  it("works on longer timeframes: a price inside the 15-minute candle updates it, a price after it opens the next", () => {
    const held = [candle("2026-12-23T18:30:00Z")];
    expect(applyTick(held, { price: 107, time: at("2026-12-23T18:44:00Z") }, "15m")!.candles).toHaveLength(1);
    expect(applyTick(held, { price: 107, time: at("2026-12-23T18:45:00Z") }, "15m")!.candles).toHaveLength(2);
  });

  it("ignores a price older than the newest candle, and does nothing without candles", () => {
    const held = [candle("2026-12-23T18:39:00Z")];
    expect(applyTick(held, { price: 100, time: at("2026-12-23T18:38:59Z") }, "1m")).toBeNull();
    expect(applyTick([], { price: 100, time: at("2026-12-23T18:38:59Z") }, "1m")).toBeNull();
  });

  it("does not change the list it is given", () => {
    const held = [candle("2026-12-23T18:39:00Z")];
    const snapshot = JSON.stringify(held);
    applyTick(held, { price: 500, time: at("2026-12-23T18:39:30Z") }, "1m");
    applyTick(held, { price: 500, time: at("2026-12-23T18:41:30Z") }, "1m");
    expect(JSON.stringify(held)).toBe(snapshot);
  });
});

describe("closedText", () => {
  it("says nothing about a market that is trading, or that we know nothing about", () => {
    expect(closedText({ open: true })).toBeNull();
    expect(closedText(null)).toBeNull();
    expect(closedText(undefined)).toBeNull();
  });

  it("says why a market is closed and when it opens, in UTC", () => {
    const sunday = Date.UTC(2026, 11, 27, 22, 0);
    expect(closedText({ open: false, reason: "weekend", opensAt: sunday })).toBe("Market closed for the weekend · opens Sun 22:00 UTC");
    expect(closedText({ open: false, reason: "daily break", opensAt: Date.UTC(2026, 11, 23, 23, 0) })).toBe("Market on its daily break · opens Wed 23:00 UTC");
    expect(closedText({ open: false, reason: "weekend" })).toBe("Market closed for the weekend");
  });

  it("comes with the candles, and an older answer without it still reads", () => {
    const base = { symbol: "EURUSD", timeframe: "1d", candles: [], stale: false, fetchedAt: 1 };
    expect(candlesResponseSchema.safeParse({ ...base, market: { open: false, reason: "weekend", opensAt: 5, closedAt: 3 } }).success).toBe(true);
    expect(candlesResponseSchema.safeParse(base).success).toBe(true);
    expect(candlesResponseSchema.safeParse({ ...base, market: { open: "no" } }).success).toBe(false);
  });
});
