import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { backendFetch, firstForwardedIp } from "./backend";
import { drawingStyleSchema, savedColorsSchema } from "./drawings";
import { cleanToolPrefs } from "./tool-groups";
import { themeSchema } from "./schemas";
import { bookmarkIdsSchema } from "./playbooks";
import { watchlistIdsSchema } from "./watchlist";
import { ACCESS_COOKIE } from "./session-cookies";

// Data access layer: the only place pages read the signed-in user. It asks the backend, so a
// deleted account or a revoked session stops working immediately, whatever cookies the browser holds.

const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable().catch(null),
  createdAt: z.coerce.date(),
  emailVerified: z.boolean(),
  theme: themeSchema.catch("teal"),
  verifyBannerDismissed: z.boolean().catch(false),
  drawingDefaults: drawingStyleSchema.nullable().catch(null),
  drawingColors: savedColorsSchema.catch([]),
  toolPrefs: z.unknown().transform(cleanToolPrefs),
  /** The markets on the dashboard watchlist, in order. */
  watchlist: watchlistIdsSchema.catch([]),
  /** The playbooks the user saved. */
  playbookBookmarks: bookmarkIdsSchema.catch([]),
});

export type CurrentUser = z.infer<typeof userSchema>;

export async function getClientIp(): Promise<string | undefined> {
  return firstForwardedIp((await headers()).get("x-forwarded-for"));
}

/** The signed-in user, or null. Memoised for one render, so layouts and pages share one call. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return null;

  const response = await backendFetch("/auth/me", { accessToken, clientIp: await getClientIp() });
  if (response.status !== 200) return null;
  const parsed = userSchema.safeParse(response.data);
  return parsed.success ? parsed.data : null;
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  // Not "/login": the browser may still hold a stale cookie, and /login would bounce it straight back here.
  if (!user) redirect("/session/expired");
  return user;
}
