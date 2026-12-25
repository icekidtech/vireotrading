import { describe, expect, it } from "vitest";
import {
  bollinger,
  createIndicatorSchema,
  defaultIndicator,
  hasVolume,
  indicatorLabel,
  macd,
  maLabel,
  movingAverage,
  periodOf,
  rsi,
  updateIndicatorSchema,
  volumeBars,
  vwap,
  type PricePoint,
} from "./indicators";

const candle = (time: number, close: number, extra: Partial<PricePoint> = {}): PricePoint => ({ time, open: close, high: close, low: close, close, ...extra });
const series = (closes: number[]) => closes.map((close, i) => candle(1000 + i * 60, close));
const values = (line: { value: number }[]) => line.map((point) => Number(point.value.toFixed(4)));
const DAY = 86_400;

describe("movingAverage", () => {
  it("simple: the plain average of the last `period` candles, starting once there are that many", () => {
    const line = movingAverage(series([1, 2, 3, 4, 5]), { type: "sma", period: 3, source: "close" });
    expect(values(line)).toEqual([2, 3, 4]);
    expect(line[0]!.time).toBe(1000 + 2 * 60);
  });

  it("exponential: starts at the simple average of the first period, then leans towards the newest", () => {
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
    expect(values(movingAverage(candles, { type: "sma", period: 2, source: "hl2" }))).toEqual([14.5]);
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
    expect(line.at(-1)!.value).toBeCloseTo(closes.slice(-200).reduce((a, b) => a + b, 0) / 200, 8);
  });
});

describe("rsi", () => {
  it("is 100 while the price only rises, then smooths towards the falls (Wilder)", () => {
    // period 2, closes 1 2 3 2: changes +1 +1 -1
    const line = rsi(series([1, 2, 3, 2]), { period: 2, source: "close" });
    expect(values(line)).toEqual([100, 50]); // second: gains (1+0)/2 = 0.5, losses (0+1)/2 = 0.5 -> RS 1 -> 50
    expect(line[0]!.time).toBe(1000 + 2 * 60); // first value needs `period` changes
  });

  it("is 0 when the price only falls, and 50 when it does not move", () => {
    expect(values(rsi(series([5, 4, 3, 2]), { period: 2, source: "close" }))).toEqual([0, 0]);
    expect(values(rsi(series([5, 5, 5, 5]), { period: 2, source: "close" }))).toEqual([50, 50]);
  });

  it("stays between 0 and 100 on a long noisy series, and is empty without enough candles", () => {
    const closes = Array.from({ length: 800 }, (_, i) => 100 + Math.sin(i / 7) * 8 + (i % 5));
    for (const point of rsi(series(closes), { period: 14, source: "close" })) {
      expect(point.value).toBeGreaterThanOrEqual(0);
      expect(point.value).toBeLessThanOrEqual(100);
    }
    expect(rsi(series([1, 2]), { period: 2, source: "close" })).toEqual([]);
  });
});

describe("macd", () => {
  it("is the fast average minus the slow one, with a signal line and the gap between them", () => {
    // fast 2 (k 2/3), slow 3 (k 1/2), signal 2, closes 1..6: fast 1.5 2.5 3.5 4.5 5.5 from the 2nd, slow 2 3 4 5 from the 3rd
    const lines = macd(series([1, 2, 3, 4, 5, 6]), { fast: 2, slow: 3, signal: 2, source: "close" });
    expect(values(lines.macd)).toEqual([0.5, 0.5, 0.5, 0.5]);
    expect(values(lines.signal)).toEqual([0.5, 0.5, 0.5]); // starts once two MACD values exist
    expect(values(lines.histogram)).toEqual([0, 0, 0]);
    expect(lines.macd[0]!.time).toBe(1000 + 2 * 60);
    expect(lines.signal[0]!.time).toBe(1000 + 3 * 60);
  });

  it("the histogram is the MACD above or below its signal line", () => {
    const lines = macd(series([1, 2, 3, 4, 5, 6, 7, 3, 2, 1]), { fast: 2, slow: 3, signal: 2, source: "close" });
    const last = lines.macd.at(-1)!.value - lines.signal.at(-1)!.value;
    expect(lines.histogram.at(-1)!.value).toBeCloseTo(last, 10);
    expect(lines.histogram.at(-1)!.value).toBeLessThan(0); // the price turned down, so the MACD fell below its signal
  });

  it("is empty with too few candles", () => {
    expect(macd(series([1, 2]), { fast: 2, slow: 3, signal: 2, source: "close" })).toEqual({ macd: [], signal: [], histogram: [] });
  });
});

describe("bollinger", () => {
  it("has the average in the middle, and bands that many standard deviations of those candles away", () => {
    const lines = bollinger(series([1, 2, 3, 4, 5]), { period: 3, multiplier: 2, source: "close" });
    expect(values(lines.basis)).toEqual([2, 3, 4]);
    const spread = Math.sqrt(2 / 3) * 2; // the spread of 1, 2, 3 is sqrt(2/3)
    expect(values(lines.upper)).toEqual([Number((2 + spread).toFixed(4)), Number((3 + spread).toFixed(4)), Number((4 + spread).toFixed(4))]);
    expect(values(lines.lower)).toEqual([Number((2 - spread).toFixed(4)), Number((3 - spread).toFixed(4)), Number((4 - spread).toFixed(4))]);
  });

  it("has no width when the price is flat, and is empty without enough candles", () => {
    const flat = bollinger(series([7, 7, 7, 7]), { period: 3, multiplier: 2, source: "close" });
    expect(values(flat.upper)).toEqual(values(flat.lower));
    expect(bollinger(series([1, 2]), { period: 3, multiplier: 2, source: "close" }).basis).toEqual([]);
  });
});

describe("vwap", () => {
  const at = (day: number, hour: number, close: number, volume?: number, extra: Partial<PricePoint> = {}) => candle(day * DAY + hour * 3600, close, { volume, ...extra });

  it("weights each candle's typical price by its volume, adding up through the day", () => {
    const candles = [at(10, 0, 10, 1, { high: 12, low: 8 }), at(10, 1, 20, 3, { high: 22, low: 18 })]; // typical prices 10 and 20
    expect(values(vwap(candles, { anchor: "day" }))).toEqual([10, 17.5]); // (10*1 + 20*3) / 4
  });

  it("starts again at the beginning of the next day", () => {
    // day 11 since 1970 is a Monday and day 12 a Tuesday: two days, one week
    const candles = [at(11, 22, 10, 1), at(11, 23, 20, 1), at(12, 0, 40, 1)];
    expect(values(vwap(candles, { anchor: "day" }))).toEqual([10, 15, 40]);
    expect(values(vwap(candles, { anchor: "week" }))).toEqual([10, 15, 23.3333]);
    // day 10 is the Sunday before: a different week from the Monday after it
    expect(values(vwap([at(10, 23, 10, 1), at(11, 0, 30, 1)], { anchor: "week" }))).toEqual([10, 30]);
  });

  it("knows the start of a week (Monday) and of a month, in UTC", () => {
    const monday = Date.UTC(2026, 11, 21) / 1000; // 21 Dec 2026 is a Monday
    expect(periodOf(monday - 1, "week")).toBe(periodOf(monday - 7 * DAY, "week")); // Sunday the 20th belongs to the week that began on Monday the 14th
    expect(periodOf(monday, "week")).toBe(periodOf(monday + 6 * DAY + 3600, "week"));
    expect(periodOf(monday, "week")).not.toBe(periodOf(monday - 1, "week"));
    expect(periodOf(Date.UTC(2026, 11, 31, 23) / 1000, "month")).not.toBe(periodOf(Date.UTC(2027, 0, 1) / 1000, "month"));
  });

  it("skips candles without volume, and gives nothing for a market that reports none", () => {
    expect(vwap([at(10, 0, 10), at(10, 1, 20)], { anchor: "day" })).toEqual([]);
    expect(values(vwap([at(10, 0, 10, 2), at(10, 1, 99), at(10, 2, 20, 2)], { anchor: "day" }))).toEqual([10, 15]);
  });
});

describe("volume", () => {
  it("gives each candle's volume and whether it rose, leaving out candles without any", () => {
    const candles = [candle(1, 10, { open: 9, volume: 5 }), candle(2, 8, { open: 9, volume: 7 }), candle(3, 8)];
    expect(volumeBars(candles)).toEqual([{ time: 1, value: 5, up: true }, { time: 2, value: 7, up: false }]);
    expect(hasVolume(candles)).toBe(true);
    expect(hasVolume([candle(1, 1), candle(2, 2, { volume: 0 })])).toBe(false);
  });
});

describe("indicator requests", () => {
  const id = "0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01";
  const style = { color: "#f5c542", width: 2, line: "solid" };
  const create = (kind: string, params: unknown, look: object = style) => createIndicatorSchema.safeParse({ id, kind, params, style: look }).success;

  it("accept each kind with sensible settings and refuse the rest", () => {
    expect(create("moving-average", { type: "ema", period: 50, source: "hl2" })).toBe(true);
    expect(create("rsi", { period: 14, source: "close" })).toBe(true);
    expect(create("macd", { fast: 12, slow: 26, signal: 9, source: "close" })).toBe(true);
    expect(create("bollinger", { period: 20, multiplier: 2.5, source: "close" })).toBe(true);
    expect(create("volume", {})).toBe(true);
    expect(create("vwap", { anchor: "week" })).toBe(true);
    for (const [kind, params] of [
      ["moving-average", { type: "sma", period: 0, source: "close" }],
      ["moving-average", { type: "hull", period: 5, source: "close" }],
      ["rsi", { period: 1, source: "close" }],
      ["macd", { fast: 26, slow: 12, signal: 9, source: "close" }],
      ["bollinger", { period: 20, multiplier: 0, source: "close" }],
      ["bollinger", { period: 20, multiplier: 11, source: "close" }],
      ["vwap", { anchor: "hour" }],
      ["stochastic", {}],
    ] as const) {
      expect(create(kind, params), kind).toBe(false);
    }
  });

  it("accept a second colour, and only a real one", () => {
    expect(create("macd", { fast: 12, slow: 26, signal: 9, source: "close" }, { ...style, color2: "#ff9f43" })).toBe(true);
    expect(create("macd", { fast: 12, slow: 26, signal: 9, source: "close" }, { ...style, color2: "orange" })).toBe(false);
  });

  it("an update needs something to change", () => {
    expect(updateIndicatorSchema.safeParse({}).success).toBe(false);
    expect(updateIndicatorSchema.safeParse({ visible: false }).success).toBe(true);
    expect(updateIndicatorSchema.safeParse({ style: { color2: "#4a90ff" } }).success).toBe(true);
    expect(updateIndicatorSchema.safeParse({ style: {} }).success).toBe(false);
    expect(updateIndicatorSchema.safeParse({ params: { fast: 5, slow: 20, signal: 4, source: "open" } }).success).toBe(true);
    // every kind's settings come through an update whole: none is cut down to a shorter kind's shape
    for (const params of [
      { type: "ema", period: 9, source: "close" },
      { period: 20, multiplier: 1.5, source: "hl2" },
      { fast: 5, slow: 20, signal: 4, source: "open" },
      { period: 14, source: "close" },
      { anchor: "week" },
      {},
    ]) {
      const parsed = updateIndicatorSchema.safeParse({ params });
      expect(parsed.success && parsed.data.params, JSON.stringify(params)).toEqual(params);
    }
  });

  it("every kind has a starting look the server accepts", () => {
    for (const kind of ["moving-average", "rsi", "macd", "bollinger", "volume", "vwap"] as const) {
      const started = defaultIndicator(kind, 2);
      expect(createIndicatorSchema.safeParse({ ...started, id }).success, kind).toBe(true);
    }
  });

  it("labels an indicator", () => {
    expect(maLabel({ type: "sma", period: 20, source: "close" })).toBe("SMA 20");
    expect(maLabel({ type: "ema", period: 9, source: "hl2" })).toBe("EMA 9 · hl2");
    expect(indicatorLabel({ id, ...defaultIndicator("rsi", 0) })).toBe("RSI 14");
    expect(indicatorLabel({ id, ...defaultIndicator("macd", 0) })).toBe("MACD 12 26 9");
    expect(indicatorLabel({ id, ...defaultIndicator("volume", 0) })).toBe("Volume");
    expect(indicatorLabel({ id, ...defaultIndicator("vwap", 0) })).toBe("VWAP · day");
  });
});
