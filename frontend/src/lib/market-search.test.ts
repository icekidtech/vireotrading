import { describe, expect, it } from "vitest";
import { filterMarkets } from "./market-search";
import type { MarketSymbol } from "./market";

const m = (id: string, name: string, category: string): MarketSymbol => ({ id, name, category, decimals: 2 });
const all = [
  m("XAUUSD", "Gold / US Dollar", "metal"),
  m("BTCUSD", "Bitcoin / US Dollar", "crypto"),
  m("BCHUSD", "Bitcoin Cash / US Dollar", "crypto"),
  m("EURUSD", "Euro / US Dollar", "forex"),
  m("GBPJPY", "British Pound / Japanese Yen", "forex"),
];
const ids = (list: MarketSymbol[]) => list.map((s) => s.id);

describe("filterMarkets", () => {
  it("returns everything for an empty search, or only the chosen category", () => {
    expect(ids(filterMarkets(all, "", "all"))).toHaveLength(5);
    expect(ids(filterMarkets(all, "  ", "crypto"))).toEqual(["BTCUSD", "BCHUSD"]);
  });

  it("finds a market however the user writes it", () => {
    for (const q of ["eurusd", "EUR/USD", "eur usd", "Euro"]) expect(ids(filterMarkets(all, q, "all")), q).toContain("EURUSD");
    expect(ids(filterMarkets(all, "yen", "all"))).toEqual(["GBPJPY"]);
    expect(ids(filterMarkets(all, "gold", "all"))).toEqual(["XAUUSD"]);
  });

  it("puts ids that start with the search first, and keeps the category", () => {
    expect(ids(filterMarkets(all, "b", "crypto"))).toEqual(["BTCUSD", "BCHUSD"]);
    expect(ids(filterMarkets(all, "usd", "forex"))).toEqual(["EURUSD"]);
    expect(ids(filterMarkets(all, "bitcoin", "all"))).toEqual(["BTCUSD", "BCHUSD"]);
  });

  it("returns nothing when nothing matches", () => {
    expect(filterMarkets(all, "zzz", "all")).toEqual([]);
    expect(filterMarkets(all, "!!", "all")).toHaveLength(5); // only symbols typed: nothing to search for
  });
});
