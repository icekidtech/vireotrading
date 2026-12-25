import { afterEach, describe, expect, it } from "vitest";
import { chartPriceFormat, formatPrice, priceDecimals, priceTick, roundPrice, setPriceDecimals } from "./precision";

afterEach(() => setPriceDecimals(2));

describe("price precision", () => {
  it("starts at two decimals, as for gold and Bitcoin", () => {
    expect(priceDecimals()).toBe(2);
    expect(roundPrice(4333.7919)).toBe(4333.79);
    expect(formatPrice(4333.7)).toBe("4,333.70");
    expect(priceTick()).toBeCloseTo(0.01, 12);
  });

  it("keeps five decimals for a dollar pair, so a move of one pip is not lost", () => {
    setPriceDecimals(5);
    expect(roundPrice(1.085234567)).toBe(1.08523);
    expect(roundPrice(1.08524 - 1.08523)).toBeCloseTo(0.00001, 10);
    expect(formatPrice(1.0852)).toBe("1.08520");
    expect(priceTick()).toBeCloseTo(0.00001, 12);
  });

  it("keeps three decimals for a yen pair", () => {
    setPriceDecimals(3);
    expect(roundPrice(191.23456)).toBe(191.235);
    expect(formatPrice(191.2)).toBe("191.200");
    expect(chartPriceFormat()).toEqual({ type: "price", precision: 3, minMove: 0.001 });
  });

  it("ignores an impossible number of decimals", () => {
    setPriceDecimals(4);
    for (const bad of [-1, 2.5, 9, Number.NaN, Infinity]) setPriceDecimals(bad);
    expect(priceDecimals()).toBe(4);
  });
});
