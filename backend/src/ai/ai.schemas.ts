import { z } from 'zod';
import { TIMEFRAMES } from '../market-data/market-data.types.js';

export const MAX_INSTRUCTION_LENGTH = 500;

/** What the chart page sends: which chart, and what the person typed. Candles are never taken from the request. */
export const askSchema = z.object({
  symbol: z.string().regex(/^[A-Za-z0-9]{3,20}$/),
  timeframe: z.enum(TIMEFRAMES),
  instruction: z.string().trim().min(1).max(MAX_INSTRUCTION_LENGTH),
});
export type AskBody = z.infer<typeof askSchema>;

export const MARK_KINDS = ['fvg', 'breaker-block', 'rectangle', 'trend-line', 'horizontal-line', 'fib-retracement'] as const;

/** What the model must answer with. Every field is required: the reply is checked again, mark by mark, afterwards. */
export const answerSchema = z.object({
  reply: z.string().describe('One to three plain sentences for the trader: what you marked and why, or why you marked nothing.'),
  marks: z.array(
    z.object({
      kind: z.enum(MARK_KINDS),
      startTime: z.number().describe('The time of a candle in the data, exactly as given'),
      startPrice: z.number(),
      endTime: z.number().describe('The time of a candle in the data, exactly as given'),
      endPrice: z.number(),
      bias: z.enum(['bullish', 'bearish', 'none']),
      reason: z.string().describe('A short reason the trader can check against the candles'),
    }),
  ),
});
export type Answer = z.infer<typeof answerSchema>;
export type Mark = Answer['marks'][number];
