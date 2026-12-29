"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { clientIp } from "@/lib/api";
import { backendFetch } from "@/lib/backend";
import { parseSession, sessionCookie } from "@/lib/session";

const credentials = z.object({ email: z.email().max(254), password: z.string().min(1).max(128) });

export async function signIn(_previous: string | null, form: FormData): Promise<string> {
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return "Enter your email and password.";
  const response = await backendFetch("/admin/auth/login", { method: "POST", body: parsed.data, clientIp: await clientIp() });
  if (response.status === 429) return "Too many attempts. Wait a few minutes.";
  // One answer for a wrong password, an unknown email and a locked account, on purpose.
  if (response.status === 401) return "Invalid email or password, or the account is locked after too many tries. Wait 15 minutes and try again.";
  if (response.status === 403) return "This account is suspended.";
  const session = response.status === 200 ? parseSession(response.data) : null;
  if (!session) return "Could not reach the server. Try again.";
  const cookie = sessionCookie(session);
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
  redirect("/");
}
