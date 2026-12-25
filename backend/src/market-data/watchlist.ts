import { z } from 'zod';
import { findSymbol } from './symbols.js';

/** The most markets one person can keep on their watchlist. */
export const MAX_WATCHLIST = 30;

/** What a new account's watchlist holds until its owner changes it. */
export const DEFAULT_WATCHLIST: readonly string[] = ['XAUUSD', 'BTCUSD', 'ETHUSD', 'EURUSD', 'GBPUSD', 'GBPJPY'];

/** A list of market ids: no repeats, and any we do not offer (any more) dropped. */
export const watchlistSchema = z
  .array(z.string().regex(/^[A-Z0-9]{3,20}$/))
  .max(MAX_WATCHLIST)
  .transform((ids) => [...new Set(ids)].filter((id) => findSymbol(id) !== undefined));

/** What is stored, as a list, or the default if nothing valid is stored. An empty list the owner saved stays empty. */
export function cleanWatchlist(raw: unknown): string[] {
  if (raw === null || raw === undefined) return [...DEFAULT_WATCHLIST];
  const parsed = watchlistSchema.safeParse(raw);
  return parsed.success ? parsed.data : [...DEFAULT_WATCHLIST];
}
