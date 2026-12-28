"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { clientIp } from "@/lib/api";
import { backendFetch } from "@/lib/backend";
import { parseTokenPair, sessionCookies } from "@/lib/session";

const credentials = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });

export async function signIn(_previous: string | null, form: FormData): Promise<string> {
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return "Enter your email and password.";
  const ip = await clientIp();
  const response = await backendFetch("/auth/login", { method: "POST", body: parsed.data, clientIp: ip });
  if (response.status === 429) return "Too many attempts. Wait a few minutes.";
  if (response.status === 401) return "Invalid email or password.";
  if (response.status === 403) return "This account is suspended.";
  const tokens = response.status === 200 ? parseTokenPair(response.data) : null;
  if (!tokens) return "Could not reach the server. Try again.";

  const me = await backendFetch("/admin/me", { accessToken: tokens.accessToken, clientIp: ip });
  if (me.status !== 200) {
    // Not an admin: end the session just made, and keep nothing.
    await backendFetch("/auth/logout", { method: "POST", body: { refreshToken: tokens.refreshToken }, clientIp: ip });
    return me.status === 403 ? "This account is not an admin." : "Could not reach the server. Try again.";
  }
  const jar = await cookies();
  for (const cookie of sessionCookies(tokens)) jar.set(cookie.name, cookie.value, cookie.options);
  redirect("/");
}
