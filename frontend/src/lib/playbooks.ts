import { z } from "zod";
import { TIMEFRAMES } from "./market";

export const LEVELS = ["beginner", "intermediate", "advanced"] as const;
export const STYLES = ["trend", "breakout", "reversal", "pullback", "price-action"] as const;
export type Level = (typeof LEVELS)[number];
export type Style = (typeof STYLES)[number];

export const LEVEL_LABELS: Record<Level, string> = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };
export const STYLE_LABELS: Record<Style, string> = { trend: "Trend", breakout: "Breakout", reversal: "Reversal", pullback: "Pullback", "price-action": "Price action" };
export const DIRECTION_LABELS = { long: "Long only", short: "Short only", both: "Long and short" } as const;
export const MARKET_LABELS = { forex: "Forex", metal: "Metals", crypto: "Crypto" } as const;

const author = z.object({ name: z.string(), kind: z.enum(["house", "contributor"]), profileUrl: z.url({ protocol: /^https?$/ }).optional() });
const markets = z.array(z.enum(["forex", "metal", "crypto"]));
const timeframes = z.array(z.enum(TIMEFRAMES));

export const playbookSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  level: z.enum(LEVELS),
  style: z.enum(STYLES),
  direction: z.enum(["long", "short", "both"]),
  markets,
  timeframes,
  author,
});
export type PlaybookSummary = z.infer<typeof playbookSummarySchema>;

export const playbookSchema = playbookSummarySchema.extend({
  idea: z.array(z.string()),
  setup: z.array(z.string()),
  entry: z.array(z.string()),
  stop: z.array(z.string()),
  target: z.array(z.string()),
  checklist: z.array(z.string()),
  risks: z.array(z.string()),
  mistakes: z.array(z.string()),
  tools: z.array(z.string()),
  practiseOn: z.string(),
  reviewedAt: z.string(),
});
export type Playbook = z.infer<typeof playbookSchema>;

export const playbookListSchema = z.object({ playbooks: z.array(playbookSummarySchema), disclaimer: z.string() });
export const playbookDetailSchema = z.object({ playbook: playbookSchema, disclaimer: z.string() });

export const bookmarkIdsSchema = z.array(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)).max(50);

export interface PlaybookFilters {
  level: Level | "";
  style: Style | "";
  market: keyof typeof MARKET_LABELS | "";
  timeframe: string;
  q: string;
  savedOnly: boolean;
}

export const NO_FILTERS: PlaybookFilters = { level: "", style: "", market: "", timeframe: "", q: "", savedOnly: false };

/** The playbooks that match every filter that is set. The search looks at the title, the summary, the style and the level. */
export function filterPlaybooks(playbooks: PlaybookSummary[], filters: PlaybookFilters, saved: string[]): PlaybookSummary[] {
  const needle = filters.q.trim().toLowerCase();
  return playbooks.filter(
    (p) =>
      (!filters.level || p.level === filters.level) &&
      (!filters.style || p.style === filters.style) &&
      (!filters.market || p.markets.includes(filters.market)) &&
      (!filters.timeframe || p.timeframes.some((t) => t === filters.timeframe)) &&
      (!filters.savedOnly || saved.includes(p.id)) &&
      (!needle || `${p.title} ${p.summary} ${STYLE_LABELS[p.style]} ${LEVEL_LABELS[p.level]}`.toLowerCase().includes(needle)),
  );
}

/** "15m, 1h and 4h": the timeframes as a short phrase. */
export function timeframesText(list: readonly string[]): string {
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

/** "Forex, Metals and Crypto", or "All markets" when it is all of them. */
export function marketsText(list: readonly (keyof typeof MARKET_LABELS)[]): string {
  if (list.length === 3) return "All markets";
  const names = list.map((m) => MARKET_LABELS[m]);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The three playbooks to feature: those the user saved first, then the rest in the usual order. */
export function featured(playbooks: PlaybookSummary[], saved: string[], count = 3): PlaybookSummary[] {
  const savedFirst = playbooks.filter((p) => saved.includes(p.id));
  return [...savedFirst, ...playbooks.filter((p) => !saved.includes(p.id))].slice(0, count);
}
