import { describe, expect, it } from "vitest";
import { createDrawingSchema, DEFAULT_STYLE } from "./drawings";
import { clampEntry, clampStop, clampTarget, isOrdered, positionStats, sideOf } from "./position";

const id = "0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01";
const entry = { time: 1_700_000_000, price: 2000 };
const make = (kind: string, data: object) => ({ id, symbol: "XAUUSD", kind, data, style: DEFAULT_STYLE });

describe("position data", () => {
  it("a long needs stop < entry < target, a short target < entry < stop, and an end after the entry", () => {
    const long = { entry, stopPrice: 1950, targetPrice: 2100, endTime: 1_700_900_000 };
    const short = { entry, stopPrice: 2050, targetPrice: 1900, endTime: 1_700_900_000 };
    expect(createDrawingSchema.safeParse(make("long-position", long)).success).toBe(true);
    expect(createDrawingSchema.safeParse(make("short-position", short)).success).toBe(true);
    expect(createDrawingSchema.safeParse(make("long-position", short)).success).toBe(false); // the wrong way round
    expect(createDrawingSchema.safeParse(make("short-position", long)).success).toBe(false);
    expect(createDrawingSchema.safeParse(make("long-position", { ...long, endTime: entry.time })).success).toBe(false);
    expect(createDrawingSchema.safeParse(make("long-position", { ...long, stopPrice: 2000 })).success).toBe(false); // stop at the entry
    expect(createDrawingSchema.safeParse(make("long-position", { ...long, targetPrice: -5 })).success).toBe(false);
    expect(createDrawingSchema.safeParse(make("long-position", { entry })).success).toBe(false);
  });
});

describe("position helpers", () => {
  it("knows which prices are the right way round", () => {
    expect(isOrdered("long", 100, 90, 120)).toBe(true);
    expect(isOrdered("long", 100, 110, 120)).toBe(false);
    expect(isOrdered("short", 100, 110, 80)).toBe(true);
    expect(isOrdered("short", 100, 90, 80)).toBe(false);
    expect(sideOf("long-position")).toBe("long");
    expect(sideOf("short-position")).toBe("short");
  });

  it("keeps a stop, a target and an entry on their side", () => {
    expect(clampStop("long", 100, 95)).toBe(95);
    expect(clampStop("long", 100, 105)).toBe(99.99); // can't go above the entry
    expect(clampStop("short", 100, 105)).toBe(105);
    expect(clampStop("short", 100, 95)).toBe(100.01);
    expect(clampTarget("long", 100, 90)).toBe(100.01);
    expect(clampTarget("short", 100, 90)).toBe(90);
    expect(clampEntry(90, 120, 130)).toBe(119.99); // can't leave the space between stop and target
    expect(clampEntry(90, 120, 50)).toBe(90.01);
    expect(clampEntry(110, 80, 95)).toBe(95);
  });

  it("works out the distances and the reward-to-risk ratio", () => {
    const stats = positionStats({ entry, stopPrice: 1950, targetPrice: 2100, endTime: 1_700_900_000 });
    expect(stats.risk).toBe(50);
    expect(stats.reward).toBe(100);
    expect(stats.ratio).toBe(2);
    expect(stats.riskPercent).toBeCloseTo(2.5);
    expect(stats.rewardPercent).toBeCloseTo(5);
    expect(positionStats({ entry, stopPrice: 2000, targetPrice: 2100, endTime: 1 }).ratio).toBe(0); // no risk: no ratio, not infinity
  });
});
