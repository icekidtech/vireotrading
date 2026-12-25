import { z } from "zod";
import type { MarketSymbol } from "./market";

/** The most markets on one watchlist (the backend checks too). */
export const MAX_WATCHLIST = 30;

export const watchlistIdsSchema = z.array(z.string().regex(/^[A-Z0-9]{3,20}$/)).max(MAX_WATCHLIST);

export const quoteSchema = z.object({
  symbol: z.string(),
  last: z.number().nullable(),
  previousClose: z.number().nullable(),
  change: z.number().nullable(),
  changePercent: z.number().nullable(),
  live: z.boolean(),
  at: z.number().nullable(),
  open: z.boolean(),
});
export type Quote = z.infer<typeof quoteSchema>;

export const quotesResponseSchema = z.object({ quotes: z.array(quoteSchema) });

const formatters = new Map<number, Intl.NumberFormat>();
function numberFormat(decimals: number): Intl.NumberFormat {
  let format = formatters.get(decimals);
  if (!format) formatters.set(decimals, (format = new Intl.NumberFormat("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })));
  return format;
}

/** "1.07044", "50,176.56": a price with its market's decimals. A dash while nothing is known. */
export const formatLast = (last: number | null, decimals: number): string => (last === null ? "—" : numberFormat(decimals).format(last));

/** "+0.00027", "−0.27" (a real minus sign). A dash while nothing is known. */
export function formatChange(change: number | null, decimals: number): string {
  if (change === null) return "—";
  const text = numberFormat(decimals).format(Math.abs(change));
  const zero = Number(text.replace(/,/g, "")) === 0;
  return zero ? text : `${change > 0 ? "+" : "−"}${text}`;
}

export function formatPercent(percent: number | null): string {
  if (percent === null) return "—";
  const text = numberFormat(2).format(Math.abs(percent));
  return text === "0.00" ? text : `${percent > 0 ? "+" : "−"}${text}%`;
}

export type Direction = "up" | "down" | "flat";
export function directionOf(change: number | null): Direction {
  return change === null || change === 0 ? "flat" : change > 0 ? "up" : "down";
}

const CATEGORY_LABELS: Record<string, string> = { forex: "Forex", metal: "Metals", crypto: "Crypto" };
const CATEGORY_ORDER = ["forex", "metal", "crypto"];

export interface WatchGroup {
  category: string;
  label: string;
  markets: MarketSymbol[];
}

/** The watchlist's markets in sections by kind, keeping the owner's order inside each. Ids we do not know are left out. */
export function groupWatchlist(ids: string[], symbols: MarketSymbol[]): WatchGroup[] {
  const byId = new Map(symbols.map((symbol) => [symbol.id, symbol]));
  const groups = new Map<string, MarketSymbol[]>();
  for (const id of ids) {
    const symbol = byId.get(id);
    if (symbol) groups.set(symbol.category, [...(groups.get(symbol.category) ?? []), symbol]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (CATEGORY_ORDER.indexOf(a) + 1 || 99) - (CATEGORY_ORDER.indexOf(b) + 1 || 99))
    .map(([category, markets]) => ({ category, label: CATEGORY_LABELS[category] ?? category, markets }));
}

/** How a row describes where its price comes from. */
export function priceNote(quote: Quote | undefined): string {
  if (!quote || quote.last === null) return "No price yet";
  if (quote.live) return "Live price";
  if (!quote.open) return "Market closed";
  return "Updates every few minutes";
}
