import { describe, expect, it } from "vitest";
import { calendarResponseSchema, eventDay, eventTime, frontPage, groupMarkets, newsQuerySchema, newsResponseSchema, timeAgo, type MarketStatus, type NewsItem } from "./news";

const item = { id: "a", title: "ECB holds", url: "https://example.com/a", source: "ecb", publisher: "European Central Bank", publishedAt: 1, currencies: ["EUR"] };

describe("newsResponseSchema", () => {
  it("accepts what the backend sends", () => {
    const parsed = newsResponseSchema.parse({ items: [item], hasMore: true, sources: [{ id: "currents", label: "Currents", credit: { text: "Powered by Currents News API", url: "https://currentsapi.services/" }, updatedAt: 5 }] });
    expect(parsed.items).toHaveLength(1);
    expect(parsed.sources[0]!.credit!.text).toBe("Powered by Currents News API");
  });

  it("refuses a link that is not a web address, so a page can never be given a script link", () => {
    for (const url of ["javascript:alert(1)", "data:text/html,x", "/relative", "ftp://x.com/a"]) {
      expect(newsResponseSchema.safeParse({ items: [{ ...item, url }], hasMore: false, sources: [] }).success, url).toBe(false);
    }
  });

  it("copes with missing optional parts", () => {
    const parsed = newsResponseSchema.parse({ items: [{ ...item, currencies: undefined }] });
    expect(parsed.items[0]!.currencies).toEqual([]);
    expect(parsed.hasMore).toBe(false);
  });
});

describe("calendarResponseSchema", () => {
  it("accepts events and refuses an unknown importance", () => {
    const event = { id: "1", title: "CPI", country: "DE", currency: "EUR", at: 5, importance: "high" };
    expect(calendarResponseSchema.parse({ events: [event], updatedAt: null }).events).toHaveLength(1);
    expect(calendarResponseSchema.safeParse({ events: [{ ...event, importance: "huge" }], updatedAt: null }).success).toBe(false);
  });
});

describe("newsQuerySchema", () => {
  it("bounds what can be asked", () => {
    expect(newsQuerySchema.parse({}).limit).toBe(20);
    expect(newsQuerySchema.safeParse({ limit: "500" }).success).toBe(false);
    expect(newsQuerySchema.safeParse({ currency: "<script>" }).success).toBe(false);
    expect(newsQuerySchema.safeParse({ source: "nope" }).success).toBe(false);
    expect(newsQuerySchema.safeParse({ q: "x".repeat(61) }).success).toBe(false);
    expect(newsQuerySchema.parse({ q: "  rates ", currency: "EUR", before: "123" })).toMatchObject({ q: "rates", currency: "EUR", before: 123 });
  });
});

describe("timeAgo", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  it("says how old a headline is", () => {
    expect(timeAgo(now - 20_000, now)).toBe("just now");
    expect(timeAgo(now - 5 * 60_000, now)).toBe("5 min ago");
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe("3 h ago");
    expect(timeAgo(now - 49 * 3_600_000, now)).toBe("2 d ago");
    expect(timeAgo(now + 60_000, now)).toBe("just now"); // a clock a little ahead is not "in the future"
  });
});

describe("event times", () => {
  it("are shown in UTC", () => {
    const at = Date.parse("2026-12-26T13:30:00Z");
    expect(eventDay(at)).toBe("Sat 26 Dec");
    expect(eventTime(at)).toBe("13:30 UTC");
  });
});

describe("groupMarkets", () => {
  const m = (id: string, category: string, open: boolean, opensAt?: number, reason?: "weekend" | "daily break"): MarketStatus => ({ id, name: id, category, open, opensAt, reason });
  it("gives one line per kind, open if any market of it is, and when a closed kind opens", () => {
    const groups = groupMarkets([m("BTCUSD", "crypto", true), m("EURUSD", "forex", false, 200, "weekend"), m("GBPJPY", "forex", false, 100, "weekend"), m("XAUUSD", "metal", false, 150, "weekend")]);
    expect(groups.map((g) => [g.label, g.open, g.count])).toEqual([["Forex", false, 2], ["Gold", false, 1], ["Crypto", true, 1]]);
    expect(groups[0]).toMatchObject({ opensAt: 100, reason: "weekend" });
    expect(groups[2]!.opensAt).toBeUndefined();
  });
});

describe("frontPage", () => {
  const story = (id: string, source: string, minutesAgo: number, summary?: string): NewsItem => ({ id, title: id, url: "https://example.com/" + id, source, publisher: source, publishedAt: 1_000_000 - minutesAgo * 60_000, currencies: [], ...(summary && { summary }) });

  it("features the newest official story that has a summary, and shows nothing twice below the strip", () => {
    const items = [story("t1", "tradingview", 1), story("t2", "tradingview", 2), story("e1", "ecb", 3), story("e2", "ecb", 4, "A summary"), story("f1", "fed", 5, "Another"), story("c1", "currents", 6), story("t3", "tradingview", 7), story("t4", "tradingview", 8), story("t5", "tradingview", 9), story("t6", "tradingview", 10)];
    const page = frontPage(items);
    expect(page.hero!.id).toBe("e2");
    expect(page.ticker.map((i) => i.id)).toEqual(["t1", "t2", "e1", "e2"]);
    const below = [...page.cards, ...page.top].map((i) => i.id);
    expect(new Set(below).size).toBe(below.length);
    expect(below).not.toContain("e2");
    expect(page.cards).toHaveLength(6);
    expect(page.cards.map((i) => i.source)).toEqual(expect.arrayContaining(["tradingview", "ecb", "fed", "currents"]));
    expect(page.cards.map((i) => i.publishedAt)).toEqual([...page.cards.map((i) => i.publishedAt)].sort((a, b) => b - a));
  });

  it("falls back to the newest story, and copes with few or none", () => {
    expect(frontPage([story("t1", "tradingview", 1), story("t2", "tradingview", 2)]).hero!.id).toBe("t1");
    expect(frontPage([story("e1", "ecb", 1)]).hero!.id).toBe("e1");
    expect(frontPage([])).toEqual({ ticker: [], hero: null, cards: [], top: [] });
  });
});
