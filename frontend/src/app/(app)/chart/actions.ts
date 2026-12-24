"use server";

import { cookies } from "next/headers";
import { backendFetch } from "@/lib/backend";
import { getClientIp } from "@/lib/dal";
import { drawingStyleSchema, savedColorsSchema } from "@/lib/drawings";
import { cleanToolPrefs } from "@/lib/tool-groups";
import { ACCESS_COOKIE } from "@/lib/session-cookies";

/** Saves the look the user wants for new drawings to their account, so it is the same on every device. Returns whether it saved. */
export async function saveDrawingDefaultsAction(style: unknown): Promise<boolean> {
  const parsed = drawingStyleSchema.safeParse(style);
  if (!parsed.success) return false;

  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return false;

  const response = await backendFetch("/account/preferences", {
    method: "PATCH",
    body: { drawingDefaults: parsed.data },
    accessToken,
    clientIp: await getClientIp(),
  });
  return response.status === 200;
}

/** Saves the colours the user picked themselves (shown as extra presets on every device). Returns whether it saved. */
export async function saveDrawingColorsAction(colors: unknown): Promise<boolean> {
  const parsed = savedColorsSchema.safeParse(colors);
  if (!parsed.success) return false;

  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return false;

  const response = await backendFetch("/account/preferences", {
    method: "PATCH",
    body: { drawingColors: parsed.data },
    accessToken,
    clientIp: await getClientIp(),
  });
  return response.status === 200;
}

/** Saves the tools pinned to the tool rail, and the tool each group shows, to the account. Returns whether it saved. */
export async function saveToolPrefsAction(prefs: unknown): Promise<boolean> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return false;

  const response = await backendFetch("/account/preferences", {
    method: "PATCH",
    body: { toolPrefs: cleanToolPrefs(prefs) },
    accessToken,
    clientIp: await getClientIp(),
  });
  return response.status === 200;
}
