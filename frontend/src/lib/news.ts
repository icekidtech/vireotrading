import { z } from "zod";

// Headlines and the economic calendar, as the backend sends them. Parsed on the way in, so the page only ever holds
// what it expects, and a link can only be a web address.

const webUrl = z.url({ protocol: /^https?$/ });

export const newsItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string().optional(),
  url: webUrl,
  source: z.string(),
  publisher: z.string(),
  publishedAt: z.number(),
  currencies: z.array(z.string()).catch([]),
});
export type NewsItem = z.infer<typeof newsItemSchema>;

export const sourceSchema = z.object({
  id: z.string(),
  label: z.string(),
  credit: z.object({ text: z.string(), url: webUrl }).optional(),
  updatedAt: z.number().nullable().catch(null),
});
export type NewsSource = z.infer<typeof sourceSchema>;

export const newsResponseSchema = z.object({
  items: z.array(newsItemSchema),
  hasMore: z.boolean().catch(false),
  sources: z.array(sourceSchema).catch([]),
});
export type NewsResponse = z.infer<typeof newsResponseSchema>;

export const calendarEventSchema = z.object({
  id: z.string(),
  title: z.string(),
  country: z.string(),
  currency: z.string(),
  at: z.number(),
  importance: z.enum(["low", "medium", "high"]),
});
export type CalendarEvent = z.infer<typeof calendarEventSchema>;

export const calendarResponseSchema = z.object({ events: z.array(calendarEventSchema), updatedAt: z.number().nullable().catch(null) });

export const marketStatusSchema = z.object({
  markets: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: z.string(),
      open: z.boolean(),
      opensAt: z.number().optional(),
      reason: z.enum(["weekend", "daily break"]).optional().catch(undefined),
    }),
  ),
});
export type MarketStatus = z.infer<typeof marketStatusSchema>["markets"][number];

/** What the news page may ask the server for. */
export const newsQuerySchema = z.object({
  currency: z.string().regex(/^[A-Za-z]{2,6}$/).optional(),
  market: z.string().regex(/^[A-Za-z0-9]{3,20}$/).optional(),
  source: z.enum(["fed", "ecb", "currents", "tradingview"]).optional(),
  q: z.string().trim().min(1).max(60).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: z.coerce.number().int().positive().optional(),
});
export type NewsQuery = z.infer<typeof newsQuerySchema>;

/** The filters offered above the headlines: the currencies our markets are made of, plus gold and crypto. */
export const CURRENCY_FILTERS = [
  { code: "", label: "All" },
  { code: "USD", label: "USD" },
  { code: "EUR", label: "EUR" },
  { code: "GBP", label: "GBP" },
  { code: "JPY", label: "JPY" },
  { code: "CHF", label: "CHF" },
  { code: "AUD", label: "AUD" },
  { code: "CAD", label: "CAD" },
  { code: "XAU", label: "Gold" },
  { code: "BTC", label: "Bitcoin" },
] as const;

/** "5 min ago", "3 h ago", "2 d ago": how old a headline is. */
export function timeAgo(then: number, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "Fri 26 Dec" and "13:30": release times are shown in UTC, like the chart. */
export const eventDay = (at: number) => DAY.format(at).replace(",", "");
export const eventTime = (at: number) => `${CLOCK.format(at)} UTC`;

export interface MarketGroup {
  category: string;
  label: string;
  count: number;
  open: boolean;
  /** For a closed group: when it opens again. */
  opensAt?: number;
  reason?: "weekend" | "daily break";
}

const GROUP_LABELS: Record<string, string> = { forex: "Forex", metal: "Gold", crypto: "Crypto" };

/** One line per kind of market: open or closed, and when the closed ones open. A group is open if any of its markets is. */
export function groupMarkets(markets: MarketStatus[]): MarketGroup[] {
  const order = ["forex", "metal", "crypto"];
  const groups = new Map<string, MarketStatus[]>();
  for (const market of markets) groups.set(market.category, [...(groups.get(market.category) ?? []), market]);
  return [...groups.entries()]
    .sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
    .map(([category, list]) => {
      const open = list.some((market) => market.open);
      const next = list.filter((market) => !market.open && market.opensAt !== undefined).sort((a, b) => a.opensAt! - b.opensAt!)[0];
      return { category, label: GROUP_LABELS[category] ?? category, count: list.length, open, ...(!open && next && { opensAt: next.opensAt, reason: next.reason }) };
    });
}

export interface FrontPage {
  /** The newest few, for the strip across the top. */
  ticker: NewsItem[];
  /** The featured story: the newest official one with a summary, else the newest official one, else the newest. */
  hero: NewsItem | null;
  /** Cards for "Don't miss": the newest of each source in turn, so one busy source does not fill the page. */
  cards: NewsItem[];
  /** The next few newest, for the numbered list. */
  top: NewsItem[];
}

const OFFICIAL_SOURCES = new Set(["fed", "ecb"]);

/** Chooses what goes where on the news page, from the newest stories (newest first). Each story appears once below the strip. */
export function frontPage(items: NewsItem[], cardCount = 6, topCount = 5): FrontPage {
  const ticker = items.slice(0, 4);
  const hero = items.find((i) => OFFICIAL_SOURCES.has(i.source) && i.summary) ?? items.find((i) => OFFICIAL_SOURCES.has(i.source)) ?? items[0] ?? null;
  const rest = items.filter((i) => i.id !== hero?.id);

  const bySource = new Map<string, NewsItem[]>();
  for (const item of rest) bySource.set(item.source, [...(bySource.get(item.source) ?? []), item]);
  const queues = [...bySource.values()].sort((a, b) => b[0]!.publishedAt - a[0]!.publishedAt);
  const cards: NewsItem[] = [];
  for (let round = 0; cards.length < cardCount && queues.some((q) => q[round]); round++) {
    for (const queue of queues) if (queue[round] && cards.length < cardCount) cards.push(queue[round]!);
  }
  cards.sort((a, b) => b.publishedAt - a.publishedAt);

  const taken = new Set(cards.map((c) => c.id));
  const top = rest.filter((i) => !taken.has(i.id)).slice(0, topCount);
  return { ticker, hero, cards, top };
}
