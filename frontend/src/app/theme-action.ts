"use server";

import { cookies } from "next/headers";
import { themeSchema } from "@/lib/schemas";
import { THEME_COOKIE } from "@/lib/session-cookies";

/** Remembers the chosen theme in this browser. It is not a secret; only the server reads it. */
export async function setThemeAction(theme: string): Promise<void> {
  const parsed = themeSchema.safeParse(theme);
  if (!parsed.success) return;
  (await cookies()).set(THEME_COOKIE, parsed.data, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
}
