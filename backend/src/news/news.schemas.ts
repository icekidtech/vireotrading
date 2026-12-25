import { z } from 'zod';

export const newsQuerySchema = z.object({
  /** A currency or asset code: EUR, USD, XAU, BTC. */
  currency: z.string().regex(/^[A-Za-z]{2,6}$/).optional(),
  /** A market id: EURUSD. Its currencies are used. */
  market: z.string().regex(/^[A-Za-z0-9]{3,20}$/).optional(),
  source: z.enum(['fed', 'ecb', 'currents', 'tradingview']).optional(),
  q: z.string().trim().min(1).max(60).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  /** Milliseconds since 1970. */
  before: z.coerce.number().int().positive().optional(),
});
export type NewsQueryParams = z.infer<typeof newsQuerySchema>;

export const calendarQuerySchema = z.object({
  currency: z.string().regex(/^[A-Za-z]{2,6}$/).optional(),
  market: z.string().regex(/^[A-Za-z0-9]{3,20}$/).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type CalendarQueryParams = z.infer<typeof calendarQuerySchema>;
