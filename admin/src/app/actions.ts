"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { call } from "@/lib/api";
import { backendFetch } from "@/lib/backend";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "@/lib/session";

// Everything that changes something. The backend checks the admin role on each call; nothing is trusted from here.

const id = (form: FormData) => z.uuid().parse(form.get("id"));

export async function signOut() {
  const jar = await cookies();
  const refreshToken = jar.get(REFRESH_COOKIE)?.value;
  if (refreshToken) await backendFetch("/auth/logout", { method: "POST", body: { refreshToken } });
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
  redirect("/login");
}

export interface Result {
  error?: string;
  done?: string;
}

function outcome(status: number, data: unknown, done: string): Result {
  if (status === 401 || status === 403) redirect("/session-ended");
  revalidatePath("/", "layout");
  if (status < 300) return { done };
  // A refusal with a reason ("You cannot change your own role") is written for people.
  const message = status === 409 ? (data as { message?: string } | null)?.message : undefined;
  return { error: message ?? "That did not work. Try again." };
}

export async function accountAction(_previous: Result, form: FormData): Promise<Result> {
  const user = id(form);
  const what = z.enum(["suspend", "unsuspend", "sign-out", "confirm-email", "make-admin", "remove-admin", "delete"]).parse(form.get("what"));
  if (what === "delete") {
    // Typed by hand: there is no undo.
    if (String(form.get("confirm")).trim().toLowerCase() !== String(form.get("email")).toLowerCase()) return { error: "The email you typed does not match." };
    const response = await call(`/admin/users/${user}`, { method: "DELETE" });
    if (response.status === 204) redirect("/users?deleted=1");
    return outcome(response.status, response.data, "");
  }
  const response =
    what === "make-admin" || what === "remove-admin"
      ? await call(`/admin/users/${user}/role`, { method: "PATCH", body: { role: what === "make-admin" ? "admin" : "user" } })
      : await call(`/admin/users/${user}/${what}`, { method: "POST" });
  return outcome(response.status, response.data, "Done.");
}

export async function replyAction(_previous: Result, form: FormData): Promise<Result> {
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { error: "Write a reply first." };
  const response = await call(`/admin/conversations/${id(form)}`, { method: "POST", body: { body } });
  return outcome(response.status === 201 ? 204 : response.status, response.data, "Sent.");
}

export async function handleAction(form: FormData) {
  const kind = z.enum(["feedback", "contacts"]).parse(form.get("kind"));
  const response = await call(`/admin/${kind}/${id(form)}`, { method: "PATCH", body: { handled: form.get("handled") === "true" } });
  outcome(response.status, response.data, "");
}
