"use server";

import { cookies } from "next/headers";
import { backendFetch } from "@/lib/backend";
import { getClientIp } from "@/lib/dal";
import { bookmarkIdsSchema } from "@/lib/playbooks";
import { ACCESS_COOKIE } from "@/lib/session-cookies";

/** Saves the playbooks the user bookmarked to their account. Returns whether it saved. */
export async function savePlaybookBookmarksAction(ids: unknown): Promise<boolean> {
  const parsed = bookmarkIdsSchema.safeParse(ids);
  if (!parsed.success) return false;

  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return false;

  const response = await backendFetch("/account/preferences", { method: "PATCH", body: { playbookBookmarks: parsed.data }, accessToken, clientIp: await getClientIp() });
  return response.status === 200;
}
