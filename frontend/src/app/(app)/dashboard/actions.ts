"use server";

import { cookies } from "next/headers";
import { backendFetch } from "@/lib/backend";
import { getClientIp } from "@/lib/dal";
import { ACCESS_COOKIE } from "@/lib/session-cookies";
import { watchlistIdsSchema } from "@/lib/watchlist";

/** Saves the markets on the watchlist, in order, to the account. Returns whether it saved. */
export async function saveWatchlistAction(ids: unknown): Promise<boolean> {
  const parsed = watchlistIdsSchema.safeParse(ids);
  if (!parsed.success) return false;

  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return false;

  const response = await backendFetch("/account/preferences", { method: "PATCH", body: { watchlist: parsed.data }, accessToken, clientIp: await getClientIp() });
  return response.status === 200;
}
