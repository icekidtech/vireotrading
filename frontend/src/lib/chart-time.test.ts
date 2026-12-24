import { describe, expect, it } from "vitest";
import { distanceToLine } from "./drawings";
import { logicalToTime, timeToLogical, type TimeAxis } from "./chart-time";

const day = 86_400;
const axis = (times: number[], barSeconds = day): TimeAxis => ({ candles: times.map((time) => ({ time })), barSeconds });
const weekdays = axis([0, day, 2 * day, 5 * day, 6 * day]); // a weekend gap between the third and fourth candle

describe("timeToLogical / logicalToTime", () => {
  it("puts a moment on a candle at that candle's number", () => {
    expect(timeToLogical(weekdays, 0)).toBe(0);
    expect(timeToLogical(weekdays, 5 * day)).toBe(3);
  });

  it("puts a moment between two candles between their numbers, even across a gap", () => {
    expect(timeToLogical(weekdays, day * 1.5)).toBe(1.5);
    expect(timeToLogical(weekdays, 3.5 * day)).toBeCloseTo(2.5); // half way through the gap: half way between candles 2 and 3
  });

  it("continues at one candle's width past the newest and before the oldest candle", () => {
    expect(timeToLogical(weekdays, 8 * day)).toBe(6); // 4 (last) + 2 candles
    expect(timeToLogical(weekdays, -3 * day)).toBe(-3);
    expect(logicalToTime(weekdays, 6)).toBe(8 * day);
    expect(logicalToTime(weekdays, -3)).toBe(-3 * day);
  });

  it("round-trips inside and outside the loaded candles", () => {
    for (const time of [0, 1234, day, 2.5 * day, 4 * day, 6 * day, 7 * day + 99, -day]) {
      expect(logicalToTime(weekdays, timeToLogical(weekdays, time)!)).toBe(time);
    }
  });

  it("keeps a moment's meaning when the timeframe changes: the same time lands inside the same bigger candle", () => {
    const hour = 3600;
    const hourly = axis(Array.from({ length: 48 }, (_, i) => i * hour), hour);
    const daily = axis([0, day, 2 * day], day);
    const moment = 30 * hour; // six hours into the second day
    expect(timeToLogical(hourly, moment)).toBe(30);
    expect(timeToLogical(daily, moment)).toBeCloseTo(1.25); // a quarter of the way through the second daily candle
  });

  it("has no answer without candles", () => {
    expect(timeToLogical(axis([]), 5)).toBeNull();
    expect(logicalToTime(axis([]), 5)).toBeNull();
  });
});

describe("distanceToLine", () => {
  it("measures to the nearest point of the segment, and to its ends beyond it", () => {
    expect(distanceToLine(5, 3, 0, 0, 10, 0)).toBe(3);
    expect(distanceToLine(-3, 4, 0, 0, 10, 0)).toBe(5);
    expect(distanceToLine(13, 4, 0, 0, 10, 0)).toBe(5);
    expect(distanceToLine(2, 2, 1, 1, 1, 1)).toBeCloseTo(Math.SQRT2); // a segment that is a single point
  });

  it("follows a ray past its second point but not before its first", () => {
    expect(distanceToLine(50, 2, 0, 0, 10, 0, "end")).toBe(2); // far beyond the end: still on the line
    expect(distanceToLine(-3, 4, 0, 0, 10, 0, "end")).toBe(5); // before the start: measured to the start
  });

  it("follows an extended line in both directions", () => {
    expect(distanceToLine(-50, 2, 0, 0, 10, 0, "both")).toBe(2);
    expect(distanceToLine(50, 2, 0, 0, 10, 0, "both")).toBe(2);
    expect(distanceToLine(5, 5, 0, 0, 10, 10, "both")).toBe(0); // on the diagonal
  });
});
