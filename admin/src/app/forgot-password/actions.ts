"use server";

import { z } from "zod";
import { clientIp } from "@/lib/api";
import { backendFetch } from "@/lib/backend";

export interface ForgotState {
  error?: string;
  sent?: boolean;
}

export async function requestReset(_previous: ForgotState, form: FormData): Promise<ForgotState> {
  const email = z.email().max(254).safeParse(String(form.get("email") ?? "").trim());
  if (!email.success) return { error: "Enter the email address of your admin account." };
  const response = await backendFetch("/admin/auth/forgot-password", { method: "POST", body: { email: email.data }, clientIp: await clientIp() });
  if (response.status === 429) return { error: "Too many requests. Wait a few minutes and try again." };
  if (response.status !== 204) return { error: "Could not reach the server. Try again." };
  // The same words whether or not the address belongs to an admin: this page must not tell anyone who is one.
  return { sent: true };
}
