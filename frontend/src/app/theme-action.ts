"use server";

import { cookies } from "next/headers";
import { backendFetch } from "@/lib/backend";
import { getClientIp } from "@/lib/dal";
import { themeSchema } from "@/lib/schemas";
import { ACCESS_COOKIE, THEME_COOKIE, themeCookieOptions } from "@/lib/session-cookies";

/**
 * Saves the chosen theme to the user's account, so it follows them to every device, and remembers it
 * in this browser's cookie. Returns whether it was saved; the page puts the old theme back if not.
 */
export async function setThemeAction(theme: string): Promise<boolean> {
  const parsed = themeSchema.safeParse(theme);
  if (!parsed.success) return false;

  const store = await cookies();
  const accessToken = store.get(ACCESS_COOKIE)?.value;
  if (!accessToken) return false;

  const response = await backendFetch("/account/preferences", {
    method: "PATCH",
    body: { theme: parsed.data },
    accessToken,
    clientIp: await getClientIp(),
  });
  if (response.status !== 200) return false;

  store.set(THEME_COOKIE, parsed.data, themeCookieOptions());
  return true;
}
