"use server";

import { redirect } from "next/navigation";
import { clientIp } from "@/lib/api";
import { backendFetch } from "@/lib/backend";

const MIN_PASSWORD_LENGTH = 8; // the backend enforces it too

/** Choosing a password from an emailed link: the first one (an invitation) or a new one (a reset). Same rules, different wording. */
export async function acceptInvite(_previous: string | null, form: FormData): Promise<string> {
  const token = String(form.get("token") ?? "");
  const reset = form.get("mode") === "reset";
  const password = String(form.get("password") ?? "");
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password !== String(form.get("confirmPassword") ?? "")) return "The two passwords are not the same.";
  const response = await backendFetch(reset ? "/admin/auth/reset-password" : "/admin/auth/accept-invite", { method: "POST", body: { token, password }, clientIp: await clientIp() });
  if (response.status === 204) redirect(reset ? "/login?reset=1" : "/login?welcome=1");
  if (response.status === 429) return "Too many attempts. Wait a few minutes.";
  if (response.status === 400) {
    const message = (response.data as { message?: unknown } | null)?.message;
    return typeof message === "string" ? message : "This link is no longer valid. Ask for a new one.";
  }
  return "Could not reach the server. Try again.";
}
