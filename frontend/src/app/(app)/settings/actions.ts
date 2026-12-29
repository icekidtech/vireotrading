"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { backendFetch } from "@/lib/backend";
import { getClientIp } from "@/lib/dal";
import { changePasswordSchema, deleteAccountSchema, profileSchema, type FormState } from "@/lib/schemas";
import { ACCESS_COOKIE, clearedSessionCookies, parseTokenPair, sessionCookies } from "@/lib/session-cookies";

const GENERIC_ERROR = "Something went wrong. Please try again.";
const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
/** The backend's own words for these two, which are safe to show beside the field. Anything else is not passed on. */
const WRONG_PASSWORD = "Your current password is not right.";
const SAME_PASSWORD = "Choose a password that is different from the current one.";

async function token(): Promise<string | undefined> {
  return (await cookies()).get(ACCESS_COOKIE)?.value;
}

function issues(list: { path: PropertyKey[]; message: string }[]): NonNullable<FormState["fieldErrors"]> {
  const out: NonNullable<FormState["fieldErrors"]> = {};
  for (const issue of list) {
    const key = issue.path[0] as keyof typeof out;
    if (typeof key === "string" && !out[key]) out[key] = issue.message;
  }
  return out;
}

/** Saves the person's name. The backend applies the rules about names that cannot be used and says why. */
export async function updateNameAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "");
  const parsed = profileSchema.safeParse({ name });
  if (!parsed.success) return { name, fieldErrors: issues(parsed.error.issues) };
  const accessToken = await token();
  if (!accessToken) redirect("/session/expired");

  const response = await backendFetch("/account/profile", { method: "PATCH", body: parsed.data, accessToken, clientIp: await getClientIp() });
  if (response.status === 200) {
    revalidatePath("/", "layout"); // the name in the top bar changes with it
    return { name: parsed.data.name, message: "Saved.", done: true };
  }
  if (response.status === 400) {
    const problem = response.data as { field?: unknown; message?: unknown } | null;
    if (problem?.field === "name" && typeof problem.message === "string") return { name, fieldErrors: { name: problem.message } };
  }
  if (response.status === 401) redirect("/session/expired");
  return { name, error: response.status === 429 ? TOO_MANY : GENERIC_ERROR };
}

/** Changes the password. This device stays signed in (it is given a fresh session); every other one is signed out. */
export async function changePasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmNewPassword: formData.get("confirmNewPassword"),
  });
  if (!parsed.success) return { fieldErrors: issues(parsed.error.issues) };
  const accessToken = await token();
  if (!accessToken) redirect("/session/expired");

  const response = await backendFetch("/auth/change-password", {
    method: "POST",
    body: { currentPassword: parsed.data.currentPassword, newPassword: parsed.data.newPassword },
    accessToken,
    clientIp: await getClientIp(),
  });

  if (response.status === 200) {
    const tokens = parseTokenPair(response.data);
    if (!tokens) redirect("/login"); // the password changed but there is no new session to carry on with: sign in again
    const store = await cookies();
    for (const cookie of sessionCookies(tokens)) store.set(cookie.name, cookie.value, cookie.options);
    revalidatePath("/settings", "layout");
    return { done: true, message: "Your password was changed. Every other device has been signed out." };
  }
  if (response.status === 400) {
    const message = (response.data as { message?: unknown } | null)?.message;
    if (message === WRONG_PASSWORD) return { fieldErrors: { currentPassword: WRONG_PASSWORD } };
    if (message === SAME_PASSWORD) return { fieldErrors: { newPassword: SAME_PASSWORD } };
  }
  if (response.status === 401) redirect("/session/expired");
  return { error: response.status === 429 ? TOO_MANY : GENERIC_ERROR };
}

/** Deletes the account for good, after the password is asked for again and the person has ticked that they understand. */
export async function deleteAccountAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = deleteAccountSchema.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { fieldErrors: issues(parsed.error.issues) };
  const accessToken = await token();
  if (!accessToken) redirect("/session/expired");

  const response = await backendFetch("/auth/delete-account", { method: "POST", body: { password: parsed.data.password }, accessToken, clientIp: await getClientIp() });
  if (response.status === 204) {
    const store = await cookies();
    for (const cookie of clearedSessionCookies()) store.set(cookie.name, cookie.value, cookie.options);
    redirect("/login");
  }
  if (response.status === 400 && (response.data as { message?: unknown } | null)?.message === WRONG_PASSWORD) return { fieldErrors: { password: "That password is not right." } };
  if (response.status === 401) redirect("/session/expired");
  return { error: response.status === 429 ? TOO_MANY : GENERIC_ERROR };
}
