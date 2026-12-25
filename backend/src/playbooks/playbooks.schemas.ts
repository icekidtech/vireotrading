import { z } from 'zod';
import { TIMEFRAMES } from '../market-data/market-data.types.js';

export const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export const STYLES = ['trend', 'breakout', 'reversal', 'pullback', 'price-action'] as const;

const line = (max: number) => z.string().trim().min(3).max(max);
const lines = (min: number, max: number, each = 320) => z.array(line(each)).min(min).max(max);

/**
 * One playbook: a trading approach written down as rules a person can follow and check. It teaches how an approach
 * works and where it fails; it never states how well it has done, because that would be a claim we cannot back.
 */
export const playbookSchema = z.object({
  /** Lower case words joined by hyphens: the address of the playbook. */
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).min(3).max(60),
  title: line(80),
  summary: line(240),
  level: z.enum(LEVELS),
  style: z.enum(STYLES),
  direction: z.enum(['long', 'short', 'both']),
  markets: z.array(z.enum(['forex', 'metal', 'crypto'])).min(1),
  timeframes: z.array(z.enum(TIMEFRAMES)).min(1),
  /** How it works, in a few short paragraphs. */
  idea: lines(1, 5, 700),
  /** What to look for before any trade. */
  setup: lines(1, 8),
  entry: lines(1, 8),
  stop: lines(1, 8),
  target: lines(1, 8),
  /** Yes/no questions to answer before taking a trade. */
  checklist: lines(3, 10, 180),
  /** Where it goes wrong. */
  risks: lines(2, 8),
  mistakes: lines(2, 8),
  /** The tools and indicators on the chart that the playbook uses. */
  tools: z.array(line(60)).max(8),
  /** A market to practise on, as an example. It is not a claim that the approach works better there. */
  practiseOn: z.string().regex(/^[A-Z0-9]{3,20}$/),
  author: z.object({
    name: line(60),
    kind: z.enum(['house', 'contributor']),
    /** For a contributor who agreed to be credited: where to find them. */
    profileUrl: z.url({ protocol: /^https?$/ }).optional(),
  }),
  /** When the text was last checked, as YYYY-MM-DD. */
  reviewedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type Playbook = z.infer<typeof playbookSchema>;

/** The part of a playbook the list shows. */
export type PlaybookSummary = Pick<Playbook, 'id' | 'title' | 'summary' | 'level' | 'style' | 'direction' | 'markets' | 'timeframes' | 'author'>;

export const DISCLAIMER =
  'Educational material, not investment advice. No approach works every time, and trading can lose money. Test an idea on a chart before risking anything, and never risk more than you can afford to lose.';

export const playbookIdSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).min(3).max(60);

export const playbooksQuerySchema = z.object({
  level: z.enum(LEVELS).optional(),
  style: z.enum(STYLES).optional(),
  market: z.enum(['forex', 'metal', 'crypto']).optional(),
  timeframe: z.enum(TIMEFRAMES).optional(),
  q: z.string().trim().min(1).max(60).optional(),
});
export type PlaybooksQuery = z.infer<typeof playbooksQuerySchema>;

