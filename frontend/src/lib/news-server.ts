import "server-only";
import { cookies } from "next/headers";
import { backendFetch } from "./backend";
import { getClientIp } from "./dal";
import { quotesResponseSchema, type Quote } from "./watchlist";
import {
  calendarResponseSchema,
  marketStatusSchema,
  newsResponseSchema,
  type CalendarEvent,
  type MarketStatus,
  type NewsResponse,
} from "./news";
import { ACCESS_COOKIE } from "./session-cookies";

// What the pages read on the server for the signed-in user. Each returns null when the backend cannot answer, and the
// page says so in its own words: nothing the backend said is passed on.

/** The time the page is built, for "5 min ago". */
export const serverNow = (): number => Date.now();

async function get(path: string): Promise<unknown | null> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return null;
  const response = await backendFetch(path, { accessToken, clientIp: await getClientIp() });
  return response.status === 200 ? response.data : null;
}

export async function loadNews(limit: number): Promise<NewsResponse | null> {
  const parsed = newsResponseSchema.safeParse(await get(`/news?limit=${limit}`));
  return parsed.success ? parsed.data : null;
}

export async function loadCalendar(limit: number): Promise<{ events: CalendarEvent[]; updatedAt: number | null } | null> {
  const parsed = calendarResponseSchema.safeParse(await get(`/news/calendar?limit=${limit}`));
  return parsed.success ? parsed.data : null;
}

export async function loadMarketStatus(): Promise<MarketStatus[] | null> {
  const parsed = marketStatusSchema.safeParse(await get("/market/status"));
  return parsed.success ? parsed.data.markets : null;
}

/** The watchlist's first prices, so the panel is filled when the page arrives. Empty if the backend cannot say. */
export async function loadQuotes(ids: string[]): Promise<Quote[]> {
  if (ids.length === 0) return [];
  const parsed = quotesResponseSchema.safeParse(await get(`/market/quotes?symbols=${encodeURIComponent(ids.join(","))}`));
  return parsed.success ? parsed.data.quotes : [];
}
