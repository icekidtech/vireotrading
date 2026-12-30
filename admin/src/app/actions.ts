"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { call } from "@/lib/api";
import { backendFetch } from "@/lib/backend";
import { SESSION_COOKIE, clearedSessionCookie } from "@/lib/session";

// Everything that changes something. The backend checks the permission on each call; nothing is trusted from here.

const id = (form: FormData) => z.uuid().parse(form.get("id"));

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await backendFetch("/admin/auth/logout", { method: "POST", accessToken: token });
  const cleared = clearedSessionCookie();
  jar.set(cleared.name, cleared.value, cleared.options);
  redirect("/login");
}

export interface Result {
  error?: string;
  done?: string;
}

function outcome(status: number, data: unknown, done: string): Result {
  if (status === 401) redirect("/session-ended");
  revalidatePath("/", "layout");
  if (status < 300) return { done };
  if (status === 403) return { error: "You are not allowed to do that." };
  // A refusal with a reason ("A role with this name already exists") is written for people.
  const message = [400, 409, 503].includes(status) ? (data as { message?: unknown } | null)?.message : undefined;
  return { error: typeof message === "string" ? message : "That did not work. Try again." };
}

export async function accountAction(_previous: Result, form: FormData): Promise<Result> {
  const user = id(form);
  const what = z.enum(["suspend", "unsuspend", "sign-out", "confirm-email", "send-confirmation", "delete", "cancel-deletion"]).parse(form.get("what"));
  if (what === "delete") {
    // Typed by hand, so it is never a slip of the mouse. This starts the 30 days; it does not delete anything yet.
    if (String(form.get("confirm")).trim().toLowerCase() !== String(form.get("email")).toLowerCase()) return { error: "The email you typed does not match." };
    const response = await call(`/admin/users/${user}`, { method: "DELETE" });
    return outcome(response.status, response.data, "Deletion is scheduled. The account is closed now and will be deleted in 30 days.");
  }
  const response = await call(`/admin/users/${user}/${what}`, { method: "POST" });
  const done: Record<string, string> = {
    "send-confirmation": "A confirmation email is on its way.",
    "confirm-email": "The email is marked as confirmed.",
    "cancel-deletion": "Deletion cancelled. The account works again.",
    "sign-out": "Signed out everywhere.",
  };
  return outcome(response.status, response.data, done[what] ?? "Done.");
}

export async function replyAction(_previous: Result, form: FormData): Promise<Result> {
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { error: "Write a reply first." };
  const response = await call(`/admin/tickets/${id(form)}/messages`, { method: "POST", body: { body } });
  return outcome(response.status === 201 ? 204 : response.status, response.data, "Sent.");
}

export async function resolveAction(_previous: Result, form: FormData): Promise<Result> {
  const response = await call(`/admin/tickets/${id(form)}/resolve`, { method: "POST", body: { resolved: form.get("resolved") === "true" } });
  return outcome(response.status, response.data, "");
}

export async function noteAction(_previous: Result, form: FormData): Promise<Result> {
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { error: "Write the note first." };
  const response = await call(`/admin/tickets/${id(form)}/notes`, { method: "POST", body: { body } });
  return outcome(response.status === 201 ? 204 : response.status, response.data, "Note saved.");
}

export async function feedbackReplyAction(_previous: Result, form: FormData): Promise<Result> {
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { error: "Write your reply first." };
  const response = await call(`/admin/feedback/${id(form)}/reply`, { method: "POST", body: { body } });
  return outcome(response.status, response.data, "Saved. The person sees it under their feedback.");
}

export async function handleAction(form: FormData) {
  const kind = z.enum(["feedback", "contacts"]).parse(form.get("kind"));
  const response = await call(`/admin/${kind}/${id(form)}`, { method: "PATCH", body: { handled: form.get("handled") === "true" } });
  outcome(response.status, response.data, "");
}

// ---- The admin's own account ----

export async function changePasswordAction(_previous: Result, form: FormData): Promise<Result> {
  const newPassword = String(form.get("newPassword") ?? "");
  if (newPassword !== String(form.get("confirmPassword") ?? "")) return { error: "The two new passwords are not the same." };
  const response = await call("/admin/auth/change-password", { method: "POST", body: { currentPassword: String(form.get("currentPassword") ?? ""), newPassword } });
  return outcome(response.status, response.data, "Your password is changed. Your other browsers were signed out.");
}

export async function updateProfileAction(_previous: Result, form: FormData): Promise<Result> {
  const response = await call("/admin/auth/profile", { method: "PATCH", body: { name: String(form.get("name") ?? "") } });
  return outcome(response.status, response.data, "Your name is saved.");
}

export async function signOutOthersAction(): Promise<Result> {
  const response = await call("/admin/auth/sign-out-others", { method: "POST" });
  return outcome(response.status, response.data, "Every other browser is signed out.");
}

// ---- The team and roles (super admin only; the backend enforces it) ----

const permissions = (form: FormData) => form.getAll("permissions").map(String);
const optionalId = (form: FormData) => {
  const value = String(form.get("roleId") ?? "");
  return value ? z.uuid().parse(value) : null;
};

export async function inviteAdminAction(_previous: Result, form: FormData): Promise<Result> {
  const response = await call("/admin/team", {
    method: "POST",
    body: { email: String(form.get("email") ?? ""), name: String(form.get("name") ?? ""), roleId: optionalId(form), permissions: permissions(form) },
  });
  return outcome(response.status, response.data, "Invitation sent. The link works once and expires in 48 hours.");
}

export async function updateAdminAction(_previous: Result, form: FormData): Promise<Result> {
  const response = await call(`/admin/team/${id(form)}`, { method: "PATCH", body: { name: String(form.get("name") ?? ""), roleId: optionalId(form), permissions: permissions(form) } });
  return outcome(response.status, response.data, "Saved. It applies on their next click.");
}

export async function adminStatusAction(_previous: Result, form: FormData): Promise<Result> {
  const target = id(form);
  const what = z.enum(["suspend", "unsuspend", "invite", "delete"]).parse(form.get("what"));
  const response = what === "delete" ? await call(`/admin/team/${target}`, { method: "DELETE" }) : await call(`/admin/team/${target}/${what}`, { method: "POST" });
  return outcome(response.status, response.data, what === "invite" ? "A new invitation was sent." : "Done.");
}

export async function saveRoleAction(_previous: Result, form: FormData): Promise<Result> {
  const body = { name: String(form.get("name") ?? ""), permissions: permissions(form) };
  const existing = String(form.get("id") ?? "");
  const response = existing ? await call(`/admin/roles/${z.uuid().parse(existing)}`, { method: "PATCH", body }) : await call("/admin/roles", { method: "POST", body });
  return outcome(response.status === 201 ? 204 : response.status, response.data, existing ? "Saved. Everyone with this role gets the change now." : "Role created.");
}

export async function deleteRoleAction(_previous: Result, form: FormData): Promise<Result> {
  const response = await call(`/admin/roles/${id(form)}`, { method: "DELETE" });
  return outcome(response.status, response.data, "Role deleted.");
}
