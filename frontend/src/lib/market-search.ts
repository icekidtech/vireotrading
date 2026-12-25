import type { MarketSymbol } from "./market";

export const MARKET_CATEGORIES: { id: string; label: string }[] = [
  { id: "all", label: "All" },
  { id: "forex", label: "Forex" },
  { id: "crypto", label: "Crypto" },
  { id: "metal", label: "Metals" },
];

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The markets that match what the user typed, in the chosen category. The search ignores case, slashes and spaces
 * ("eur/usd", "EUR USD" and "eurusd" all find EURUSD) and looks in the id and the name. Ids that start with the
 * search come before the rest, so "eth" finds Ethereum before Ethereum-something-else.
 */
export function filterMarkets(symbols: MarketSymbol[], query: string, category: string): MarketSymbol[] {
  const inCategory = category === "all" ? symbols : symbols.filter((s) => s.category === category);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).map(squash).filter(Boolean);
  if (words.length === 0) return inCategory;
  const whole = squash(query);
  const matches = inCategory.filter((s) => {
    const haystack = squash(`${s.id} ${s.name}`);
    return haystack.includes(whole) || words.every((word) => haystack.includes(word));
  });
  const rank = (s: MarketSymbol) => (squash(s.id).startsWith(whole) ? 0 : squash(s.name).startsWith(whole) ? 1 : 2);
  return matches.map((s, index) => ({ s, index })).sort((a, b) => rank(a.s) - rank(b.s) || a.index - b.index).map((x) => x.s);
}
