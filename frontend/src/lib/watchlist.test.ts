import { describe, expect, it } from "vitest";
import { directionOf, formatChange, formatLast, formatPercent, groupWatchlist, priceNote, quotesResponseSchema, watchlistIdsSchema } from "./watchlist";
import type { MarketSymbol } from "./market";

const sym = (id: string, category: string, decimals = 2): MarketSymbol => ({ id, name: id, category, decimals });

describe("formatting", () => {
  it("prints a price with its market's decimals, and a dash when unknown", () => {
    expect(formatLast(50176.556, 2)).toBe("50,176.56");
    expect(formatLast(1.07044, 5)).toBe("1.07044");
    expect(formatLast(0.00000319, 8)).toBe("0.00000319");
    expect(formatLast(null, 2)).toBe("—");
  });

  it("signs a change with a real minus, and does not sign a zero", () => {
    expect(formatChange(52.494, 2)).toBe("+52.49");
    expect(formatChange(-0.00027, 5)).toBe("−0.00027");
    expect(formatChange(0, 2)).toBe("0.00");
    expect(formatChange(-0.001, 2)).toBe("0.00"); // rounds to nothing: no minus on a zero
    expect(formatChange(null, 2)).toBe("—");
  });

  it("prints percentages to two places", () => {
    expect(formatPercent(0.7143)).toBe("+0.71%");
    expect(formatPercent(-5.481)).toBe("−5.48%");
    expect(formatPercent(0.001)).toBe("0.00");
    expect(formatPercent(null)).toBe("—");
  });

  it("says which way a price moved", () => {
    expect(directionOf(3)).toBe("up");
    expect(directionOf(-3)).toBe("down");
    expect(directionOf(0)).toBe("flat");
    expect(directionOf(null)).toBe("flat");
  });
});

describe("groupWatchlist", () => {
  const symbols = [sym("EURUSD", "forex", 5), sym("XAUUSD", "metal"), sym("BTCUSD", "crypto"), sym("ETHUSD", "crypto"), sym("GBPJPY", "forex", 3)];
  it("sections the list by kind in a fixed order, keeping the owner's order inside each", () => {
    const groups = groupWatchlist(["ETHUSD", "GBPJPY", "BTCUSD", "XAUUSD", "EURUSD"], symbols);
    expect(groups.map((g) => g.label)).toEqual(["Forex", "Metals", "Crypto"]);
    expect(groups[0]!.markets.map((m) => m.id)).toEqual(["GBPJPY", "EURUSD"]);
    expect(groups[2]!.markets.map((m) => m.id)).toEqual(["ETHUSD", "BTCUSD"]);
  });

  it("leaves out markets that are not offered, and gives nothing for an empty list", () => {
    expect(groupWatchlist(["NOPE"], symbols)).toEqual([]);
    expect(groupWatchlist([], symbols)).toEqual([]);
  });
});

describe("schemas", () => {
  it("accepts what the backend sends and refuses nonsense", () => {
    const quote = { symbol: "BTCUSD", last: 1, previousClose: 1, change: 0, changePercent: 0, live: true, at: 5, open: true };
    expect(quotesResponseSchema.parse({ quotes: [quote] }).quotes).toHaveLength(1);
    expect(quotesResponseSchema.safeParse({ quotes: [{ ...quote, live: "yes" }] }).success).toBe(false);
    expect(watchlistIdsSchema.safeParse(["BTCUSD", "<script>"]).success).toBe(false);
    expect(watchlistIdsSchema.safeParse(Array.from({ length: 31 }, () => "BTCUSD")).success).toBe(false);
  });

  it("describes where a price comes from", () => {
    const base = { symbol: "X", last: 1, previousClose: 1, change: 0, changePercent: 0, at: 1 };
    expect(priceNote({ ...base, live: true, open: true })).toBe("Live price");
    expect(priceNote({ ...base, live: false, open: true })).toBe("Updates every few minutes");
    expect(priceNote({ ...base, live: false, open: false })).toBe("Market closed");
    expect(priceNote(undefined)).toBe("No price yet");
  });
});
