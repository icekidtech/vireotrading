import { z } from 'zod';
import { DEFAULT_CANDLES, MAX_CANDLES } from './market-data.service.js';
import { TIMEFRAMES } from './market-data.types.js';

export const candlesQuerySchema = z.object({
  symbol: z.string().min(1).max(20),
  timeframe: z.enum(TIMEFRAMES),
  limit: z.coerce.number().int().min(1).max(MAX_CANDLES).default(DEFAULT_CANDLES),
  /** Seconds since 1970. Only candles that opened before this time: how older history is loaded. */
  before: z.coerce.number().int().positive().optional(),
});
export type CandlesQuery = z.infer<typeof candlesQuerySchema>;

export const quotesQuerySchema = z.object({
  /** Market ids, comma separated: EURUSD,BTCUSD. */
  symbols: z
    .string()
    .max(1000)
    .transform((text) => text.split(',').map((id) => id.trim().toUpperCase()).filter(Boolean))
    .pipe(z.array(z.string().regex(/^[A-Z0-9]{3,20}$/)).min(1).max(40)),
});
export type QuotesQuery = z.infer<typeof quotesQuerySchema>;
